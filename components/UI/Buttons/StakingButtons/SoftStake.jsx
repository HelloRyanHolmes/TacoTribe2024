import { queueAnnouncement } from "../../../../utils/announcementClient"
import { activeSigner } from "../../../../utils/activeSigner"
import TokenArt from "./TokenArt";
import { stakingItemUrl } from "../../../../utils/stakingLinks.mjs";
import Image from "next/image";
import { useMemo } from "react"
import { visibleHoldings } from "../../../../utils/readHoldings.mjs"

import { ethers } from "ethers";
import Swal from 'sweetalert2';
import { useGlobalContext } from "../../../../context/MainContext";
import { contractAdds } from '../../../../utils/contractAdds';
import stakingabi from '../../../../utils/newAbis/stakingabi';

import { useAccount } from "wagmi";

const claimAllUp = "/art/claimAllUp.png"
const claimAllDown = "/art/claimAllDown.png"

const claimUp = "/art/claimUp.png"
const claimDown = "/art/claimDown.png"


const error = "/art/ui/oops.png"



const SoftStake = ({ holding, tacoType, onRefresh }) => {
  const { address, isConnected } = useAccount();
  const displayNFT = useMemo(() => visibleHoldings(holding, tacoType, 1), [holding, tacoType])

  const add = contractAdds.staking;
  const { setLoader } = useGlobalContext();

  async function stakingSetup() {
    try {
      const signer = await activeSigner(address)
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

  async function claim(tokenId) {
    setLoader(true);
    try {
      const contract = await stakingSetup();
      const res = await contract?.claim(tacoType, tokenId);
      const receipt = await res.wait();
      if (receipt.status === 1) queueAnnouncement(receipt.transactionHash || res.hash);

      setLoader(false);
      Swal.fire({
        title: 'GUAC Claimed!',
        text: 'GUAC was claimed!',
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

  }

  async function claimAll() {
    setLoader(true);
    try {
      const contract = await stakingSetup();
      const tokenIds = []

      displayNFT.map((item) => {
        const tokenId = item.tokenId;
        tokenIds.push(tokenId);
      })

      const res = await contract?.claimAll(tacoType, tokenIds);
      const receipt = await res.wait();
      if (receipt.status === 1) queueAnnouncement(receipt.transactionHash || res.hash);

      setLoader(false);
      Swal.fire({
        title: 'GUAC Claimed!',
        text: 'GUAC was claimed!',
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
  //   try {
     
  //       await setApprovalForAll(tacoType, address);
  //       const contract = await stakingSetup();
  //       const res = await contract?.stake(tacoType, tokenId);
  //       await res.wait();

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
  //       }
      
    
  // }

  // async function hardStakeAll() {
  //   try {
      
  //     await setApprovalForAll(tacoType, address);
  //       const contract = await stakingSetup();
  //       const tokenIds = []
  //       displayNFT.map((item) => {
  //         const tokenId = item.tokenId;
  //         tokenIds.push(tokenId);
  //       })
  //       const res = await contract?.stakeAll(tacoType, tokenIds);

  //       await res.wait();

  //     setLoader(false);
  //     Swal.fire({
  //       title: 'Hard Stakedd!',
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
  //   }
  // }

  return (
    <div className="flex flex-col items-center justify-center w-full gap-10">
      <div>
        {displayNFT.length == 0 &&<div>
           <h1 className="text-black text-[1.8rem]">Feels so empty in here!</h1>
           <h1 className="text-black text-[1.5rem]">Soft Stake a Taco to start earning <span className="text-lime-600">$GUAC</span></h1>
           </div>}
        {displayNFT.length > 0 && 
          <button aria-label="Claim all" onClick={claimAll} className='group cursor-pointer'>
            <Image width={800} height={800} src={claimAllUp} alt="" className={"w-40 group-hover:hidden"} />
            <Image width={800} height={800} src={claimAllDown} alt="" className={"w-40 hidden group-hover:block"} />
          </button>
        }
        {/* {displayNFT.length > 0 && <button onClick={hardStakeAll} className="py-2 mx-2 px-4 border-2 border-black text-black mt-4 bg-white rounded-full">Hard Stake All</button>} */}
      </div>
      <div className="stake-cards flex flex-row flex-wrap justify-center w-full gap-10">
        {
          displayNFT.map((item) => (
            <div key={tacoType + ':' + item.tokenId} className='bg-yellow-400 border-4 rounded-2xl border-black p-4'>
              <TokenArt type={tacoType} tokenId={item.tokenId} name={item.name} itemHref={stakingItemUrl(tacoType,item.tokenId)} popOnHover />
              <h2 className='text-black text-[1.7rem] mt-4'>{item.name}</h2>
              <h2 className='text-black text-lg'>{item.unclaimedAmount} $GUAC</h2>
              <button aria-label={"Claim for " + item.name} onClick={()=>{claim(item?.tokenId)}} className=' group cursor-pointer '>
                <Image width={800} height={800} src={claimUp} alt="" className={"w-40 group-hover:hidden"} />
                <Image width={800} height={800} src={claimDown} alt="" className={"w-40 hidden group-hover:block"} />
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

export default SoftStake