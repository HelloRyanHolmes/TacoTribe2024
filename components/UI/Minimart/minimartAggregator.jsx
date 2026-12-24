import { queueAnnouncement } from "../../../utils/announcementClient"
import { activeSigner } from "../../../utils/activeSigner"
import CollectionArt from "../CollectionArt";
import MinimartHolding from "./minimartHolding";

import { contractAdds } from "../../../utils/contractAdds";
import erc20abi from "../../../utils/newAbis/erc20abi";
import { collectionName } from "../useCollectionName"
import { polygonReads } from "../../../utils/polygonReads"
import minimartabi from "../../../utils/newAbis/minimartabi";
import { LineWave, MutatingDots } from "react-loader-spinner";

import { ethers } from "ethers";
import { useEffect, useState } from "react";
import Swal from 'sweetalert2';

import { useAccount } from "wagmi";

const error = "/art/ui/oops.png"

export default function MinimartAggregator() {

  const { address } = useAccount();

  const [loadingNFTs, setLoadingNFTs] = useState(true)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)

  const [loading, setLoading] = useState(false);

  const [displayNFT, setDisplayNFT] = useState([]);


  async function setERC20() {
    try {
      const signer = await activeSigner(address)
      const contract = new ethers.Contract(contractAdds.guacToken, erc20abi, signer);

      return contract;
    }
    catch (err) {
      console.log(err);
    }
  }

  async function approve(price, index) {
    try {
      setLoading(true)
      const contract = await setERC20();

      const allowance = await contract.allowance(address, contractAdds.minimart);
      console.log(Number(allowance));

      if (allowance.lt(ethers.utils.parseEther(String(price)))) {

        const resp = await contract.approve(contractAdds.minimart, ethers.utils.parseEther(String(price)));
        await resp.wait().then((res) => {
          buy(price, index);
        })
      }

      else {
        buy(price, index)
      }

    }

    catch (err) {
      setLoading(false)
      Swal.fire({ icon: "error", text: "Check your wallet and Polygon network, then try again." })
    }

  }

  async function minimartContractSetup() {
    try {
      const signer = await activeSigner(address)
      const contract = new ethers.Contract(contractAdds.minimart, minimartabi, signer);
      return contract;
    }
    catch (err) {


      console.log("Error", err)
      Swal.fire({
        title: 'Error!',
        text: 'Couldn\'t get fetching contract',
        imageUrl: error,
        imageWidth: 200,
        imageHeight: 200,
        imageAlt: "Taco OOPS!",
        confirmButtonText: 'Bruh 😭',
        confirmButtonColor: "#facc14",
        customClass: {
          container: "border-8 border-black",
          popup: "bg-white rounded-2xl border-8 border-black",
          image: "-mb-5",
          confirmButton: "w-40 text-black"
        }
      })
    }
  }

  async function buy(price, index) {
    try {
      const contract = await minimartContractSetup();
      const resp = await contract.buyMinimartItem(ethers.utils.parseEther(String(price)), index);

      await resp.wait().then((receipt) => {
        if (receipt.status === 1) queueAnnouncement(receipt.transactionHash || resp.hash);
        Swal.fire({
          icon: "success",
          title: "Item Bought",
          showConfirmButton: false,
          timer: 1500
        }).then((res) => {
          setLoading(false);
          window.location.reload();
        });


      })
    }
    catch (err) {
      setLoading(false);
      console.log(err);
      Swal.fire({
        icon: "error",
        title: "Couldn't buy Marketplace Item",
        showConfirmButton: false,
        timer: 1500
      });
    }
  }

  async function unList(item) {
    try {
      setLoading(true);
      const contract = await minimartContractSetup();
      const resp = await contract.unListItem(item);

      await resp.wait().then(() => {
        console.log(resp)
        Swal.fire({
          icon: "success",
          title: "Item Unlisted",
          showConfirmButton: false,
          timer: 1500
        }).then((res) => { window.location.reload() }); setLoading(false);
      });
    }
    catch (err) {
      setLoading(false);
      console.log(err);
      Swal.fire({
        icon: "error",
        title: "Couldn't Unlist Marketplace Items",
        showConfirmButton: false,
        timer: 1500
      });
    }
  }

  useEffect(() => {
    let cancelled = false
    let timer
    async function load(attempt) {
      try {
        const minimartContract = new ethers.Contract(contractAdds.minimart, minimartabi, polygonReads())
        const data = await minimartContract.fetchData({ from: address });
        if (cancelled) return
        // Preserve the original contract index even when empty slots are skipped.
        const items = data.map(([contractAdd, id, owner, price], i) => ({
          contractAdd, tokenId: String(id), owner, price: ethers.utils.formatEther(price), i,
        })).filter(item => item.contractAdd !== ethers.constants.AddressZero);

        // A missing ERC-721 name must never block this or any later image.
        setDisplayNFT(items.map(item => ({ ...item, name: 'NFT #' + item.tokenId })));
        const names = new Map();
        for (const { contractAdd } of items) {
          if (!names.has(contractAdd)) {
            names.set(contractAdd, collectionName(contractAdd));
          }
        }
        setLoadingNFTs(false)
        if (!items.length) return
        const resolved = new Map(await Promise.all(
          Array.from(names, async ([address, pending]) => [address, await pending])
        ))
        if (!cancelled) setDisplayNFT(items.map(item => ({
          ...item, name: resolved.get(item.contractAdd) + ' #' + item.tokenId,
        })))
      } catch {
        if (cancelled) return
        if (attempt < 2) timer = setTimeout(() => load(attempt + 1), 1000 * 2 ** attempt)
        else {
          setFailed(true)
          setLoadingNFTs(false)
        }
      }
    }
    setFailed(false)
    setLoadingNFTs(true)
    load(0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [retry, address])

  return (
    <div className="relative w-[90%] mx-auto">
      <div className="flex flex-row items-center justify-center w-full gap-5">
        <h3 className="text-black text-xl mb-10 grow px-4 py-1 bg-yellow-300 w-fit mx-auto border-2 border-black rounded-full"></h3>
        <h1 className="text-black text-3xl mb-10 px-4 py-1 bg-yellow-300 w-fit mx-auto border-2 border-black rounded-full">Listed NFTs</h1>
        <h3 className="text-black text-xl mb-10 grow px-4 py-1 bg-yellow-300 w-fit mx-auto border-2 border-black rounded-full"></h3>
      </div>
      <div className="mt-5 w-full">

        <div className="flex gap-5 items-center flex-wrap">
          {displayNFT.map((item) => (
            <div key={item.contractAdd + ":" + item.tokenId + ":" + item.i} className="mx-auto max-w-full">
              <div className="p-1.5 w-fit mx-auto rounded-3xl shadow-xl shadow-black/30 bg-white relative z-[1]"><CollectionArt address={item.contractAdd} tokenId={item.tokenId} name={item.name} className="shadow-md bg-white shadow-black/30 w-52 h-52 mx-auto rounded-2xl relative z-[2] border-2 border-black" /></div>
              <div className="portal-market-card bg-gradient-to-b from-[#fa9292] to-[#f6c461] w-60 max-w-full px-5 -mt-24 shadow-2xl shadow-black/60 pt-28 border-2 border-black rounded-2xl">
                <h1 className="text-black text-xl rounded-t-xl bg-white w-fit max-w-full px-3 mx-auto border-2 border-black border-b-0">{item.name}</h1>
                <h1 className="text-black bg-yellow-400 border-[2px] py-2 rounded-2xl border-black">{item.price} $GUAC</h1>
                {address.toLowerCase() === item.owner.toLowerCase() ? <button disabled={loading} onClick={() => { unList(item.i) }} className={`bg-red-500 py-2 text-2xl px-5 my-3 duration-300 rounded-2xl border-2 border-black hover:bg-red-600`}>{!loading? "Unlist":
                  <MutatingDots
                  visible={true}
                  height="100"
                  width="100"
                  color="#a855f7"
                  secondaryColor="#fff"
                  radius="12.5"
                  ariaLabel="mutating-dots-loading"
                  wrapperStyle={{}}
                  wrapperClass=""
                  />
                }</button>
                : <button disabled={loading} onClick={() => { approve(item.price, item.i) }} className={`bg-blue-400 duration-300 relative text-2xl py-2 px-5 my-3 text-white rounded-2xl border-2 border-black hover:bg-blue-500`}>{!loading ? "Buy":
                <MutatingDots
                visible={true}
                height="100"
                width="100"
                color="#a855f7"
                secondaryColor="#fff"
                radius="12.5"
                ariaLabel="mutating-dots-loading"
                wrapperStyle={{}}
                wrapperClass=""
                />
                }</button>}
              </div>
            </div>
          ))}

        </div>


        <div className="w-full">
          {failed && <button className="text-black" onClick={() => setRetry(value => value + 1)}>Could not load listings. Try again</button>}
          {(!failed && !loadingNFTs && displayNFT.length === 0) && <h2 className="text-black text-3xl mx-auto text-center w-full">No NFTs Listed! <br /> Come Back Later</h2>}
        </div>

      </div>
        {loadingNFTs &&<div className="w-full flex items-center justify-center mx-auto"> <MutatingDots
                  visible={true}
                  height="100"
                  width="100"
                  color="#ffd000"
                  secondaryColor="#fff"
                  radius="12.5"
                  ariaLabel="mutating-dots-loading"
                  wrapperStyle={{}}
                  wrapperClass=""
                  />
                  <h1 className="animate-pulse text-black">Loading All Items...</h1>
                  </div>}


    </div>
  )
}