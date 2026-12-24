import { activeSigner } from "../../../../utils/activeSigner"
import { queueAnnouncement } from "../../../../utils/announcementClient"
import TokenArt from "./TokenArt";
import { stakingItemUrl } from "../../../../utils/stakingLinks.mjs";
import { ethers } from "ethers";
import Image from "next/image";
import { useMemo } from "react"
import { visibleHoldings } from "../../../../utils/readHoldings.mjs"
import Swal from 'sweetalert2';
import { useGlobalContext } from "../../../../context/MainContext";
import { contractAdds } from '../../../../utils/contractAdds';
import stakingabi from '../../../../utils/newAbis/stakingabi';

import { useAccount } from "wagmi";



const error = "/art/ui/oops.png"


export default function NotStaked({ holding, tacoType, onRefresh }) {
  const { address, connector } = useAccount();

  const { setLoader } = useGlobalContext();


  const displayNFT = useMemo(() => visibleHoldings(holding, tacoType, 0), [holding, tacoType])

  const add = contractAdds.staking;

  async function stakingSetup() {
    try {
      const signer = await activeSigner(address, connector)
      const contract = new ethers.Contract(add, stakingabi, signer);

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

  async function softStake(tokenId) {
    setLoader(true);
    try {
      const contract = await stakingSetup();
      const res = await contract?.softStake(tacoType, tokenId);
      const receipt=await res.wait();
      if(receipt.status===1)queueAnnouncement(receipt.transactionHash||res.hash);
      Swal.fire({
        title: 'Soft Staked!',
        text: 'NFT was Soft Staked!',
        icon: 'success',
        imageAlt: "Taco!",
        confirmButtonText: 'LFG!',
        confirmButtonColor: "#facc14",
        customClass: {
          container: "border-8 border-black",
          popup: "bg-white rounded-2xl border-8 border-black",
          image: "-mb-5",
          confirmButton: "w-40 text-black"
        }
      });
      onRefresh();
    }
    catch (err) {
    setLoader(false);
      console.log(err);
    }
    setLoader(false);
  }


  // async function hardStake(tokenId) {
  //   setLoader(true);
  //   try {
  //     await setApprovalForAll(tacoType, address);
  //     const contract = await stakingSetup();
  //     const res = await contract?.stake(tacoType, tokenId);
  //     await res.wait();
  //     setLoader(false);
  //     Swal.fire({
  //       title: 'Hard Staked!',
  //       text: 'NFT was Hard Staked!',
  //       icon: 'success',
  //       imageAlt: "Taco!",
  //       confirmButtonText: 'LFG!',
  //       confirmButtonColor: "#facc14",
  //       customClass: {
  //         container: "border-8 border-black",
  //         popup: "bg-white rounded-2xl border-8 border-black",
  //         image: "-mb-5",
  //         confirmButton: "w-40 text-black"
  //       }
  //     }).then((res)=>{window.location.reload()});
  //   }
  //   catch (err) {
  //     console.log(err);
  //   setLoader(false);

  //   }
  //   // setLoader(false);

  // }

  async function softStakeAll() {
    setLoader(true);
    try {
      const contract = await stakingSetup();
      const tokenIds = []
      displayNFT.map((item) => {
        const tokenId = item.tokenId;
        tokenIds.push(tokenId);
      })
      const res = await contract?.softStakeAll(tacoType, tokenIds);
      const receipt=await res.wait();
      if(receipt.status===1)queueAnnouncement(receipt.transactionHash||res.hash);
      Swal.fire({
        title: 'Soft Staked!',
        text: 'NFTs were Soft Staked',
        icon: 'success',
        imageAlt: "Taco!",
        confirmButtonText: 'LFG!',
        confirmButtonColor: "#facc14",
        customClass: {
          container: "border-8 border-black",
          popup: "bg-white rounded-2xl border-8 border-black",
          image: "-mb-5",
          confirmButton: "w-40 text-black"
        }
      });
      onRefresh();
    }
    catch (err) {
    setLoader(false);
      console.log(err);
    }
    setLoader(false);
  }

  // async function hardStakeAll() {
  //   setLoader(true);
  //   try {
  //     await setApprovalForAll(tacoType, address);
  //     const contract = await stakingSetup();
  //     const tokenIds = []
  //     displayNFT.map((item) => {
  //       const tokenId = item.tokenId;
  //       tokenIds.push(tokenId);
  //     })
  //     const res = await contract?.stakeAll(tacoType, tokenIds);
  //     await res.wait();
  //     setLoader(false);
  //     Swal.fire({
  //       title: 'Hard Staked!',
  //       text: 'NFTs were Hard Staked!',
  //       icon: 'success',
  //       imageAlt: "Taco!",
  //       confirmButtonText: 'LFG!',
  //       confirmButtonColor: "#facc14",
  //       customClass: {
  //         container: "border-8 border-black",
  //         popup: "bg-white rounded-2xl border-8 border-black",
  //         image: "-mb-5",
  //         confirmButton: "w-40 text-black"
  //       }
  //     }).then((res)=>{window.location.reload()});
  //   }
  //   catch (err) {
  //   setLoader(false);
  //     console.log(err);
      
  //   }
  //   setLoader(false);
  // }



  return (
    <div className="flex flex-col items-center justify-center w-full gap-10">
      <div>
      {displayNFT.length == 0 &&<div>
           <h1 className="text-black text-[1.8rem]">Seems like you are out of Tacos!</h1>
           <h1 className="text-black text-[1.5rem]">Get some now to claim more Daily <span className="text-lime-600">$GUAC</span></h1>
           </div>}
        {/* {displayNFT.length > 0 && <button onClick={hardStakeAll} className="py-2 mx-2 px-4 border-2 border-black text-black mt-4 bg-white rounded-full" >Hard Stake All</button>} */}
        {displayNFT.length > 0 && <button onClick={softStakeAll} className="py-2 mx-2 px-4 border-2 border-black text-black mt-4 bg-white rounded-full" >Soft Stake All</button>}
      </div>
      <div className="stake-cards flex flex-wrap items-center justify-center w-full gap-10">
        {
          displayNFT.map((item) => (
            <div key={tacoType + ':' + item.tokenId} className='bg-red-500 border-4 rounded-2xl border-black p-4'>
              <TokenArt type={tacoType} tokenId={item.tokenId} name={item.name} itemHref={stakingItemUrl(tacoType,item.tokenId)} />
              <h2 className='text-black text-[1.7rem] mt-4'>{item.name}</h2>
              <button onClick={() => { softStake(item.tokenId) }} className="py-2 mx-2 px-4 border-2 border-black text-black mt-4 bg-white rounded-full">
                Soft Stake
              </button>
              {/* <button onClick={() => { hardStake(item.tokenId) }} className="py-2 mx-2 px-4 border-2 border-black text-black mt-4 bg-white rounded-full">
                Hard Stake
              </button> */}
            </div>
          ))
        }
      </div>



    </div>
  )
}
