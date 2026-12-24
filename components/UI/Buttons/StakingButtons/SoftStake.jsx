import { queueAnnouncement } from "../../../../utils/announcementClient"
import { activeSigner, isWalletSelection } from "../../../../utils/activeSigner"
import TokenArt from "./TokenArt";
import { stakingItemUrl } from "../../../../utils/stakingLinks.mjs";
import Image from "next/image";
import { useMemo, useRef } from "react"
import { claimInBatches, MAX_CLAIM_BATCH, claimTokenIds, claimPlanKey, readClaimPlan, saveClaimPlan } from "../../../../utils/claimBatches.mjs"
import { polygonReads } from "../../../../utils/polygonReads"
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
  const { address, connector } = useAccount();
  const displayNFT = useMemo(() => visibleHoldings(holding, tacoType, 1), [holding, tacoType])

  const add = contractAdds.staking;
  const { setLoader } = useGlobalContext();
  const claimingAll = useRef(false);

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

  async function claim(tokenId) {
    if (claimingAll.current) return;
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
    if (!address || claimingAll.current) return;
    claimingAll.current = true;
    let refresh = false;
    try {
      const key = claimPlanKey(address, tacoType);
      let storage;
      try { storage = window.localStorage; } catch {}
      let plan = readClaimPlan(storage, key);
      const present = new Set(displayNFT.map(item => item.tokenId));
      const claimable = claimTokenIds(displayNFT.filter(item => item.unclaimedAmount > 0).map(item => item.tokenId));
      const notify = (title, text, options = {}) => Swal.fire({
        title, text, confirmButtonColor: "#facc14", confirmButtonText: "OK",
        customClass: { container: "border-8 border-black", popup: "bg-white rounded-2xl border-8 border-black",
          confirmButton: "w-40 text-black" }, ...options
      });

      // Recover a previous in-flight transaction before accepting another
      // Claim All request. Do not assume a missing receipt means it failed.
      if (plan?.pending) {
        setLoader("Checking the previous claim transaction…");
        const pending = plan.pending;
        let receipt;
        try { receipt = await polygonReads().getTransactionReceipt(pending.hash); } catch {}
        setLoader(false);
        if (!receipt || ![0, 1].includes(receipt.status)) {
          await notify("Previous claim pending", "The previous transaction is not yet verified. Check your wallet or PolygonScan before trying again.", {
            icon: "info", footer: '<a target="_blank" rel="noopener noreferrer" href="https://polygonscan.com/tx/' + pending.hash + '">View transaction on PolygonScan</a>'
          });
          return;
        }
        if (receipt.status === 1) {
          const completed = new Set(pending.ids);
          plan.remaining = plan.remaining.filter(id => !completed.has(id));
          queueAnnouncement(receipt.transactionHash || pending.hash);
        }
        plan.pending = null;
        saveClaimPlan(storage, key, plan);
        refresh = true;
        await notify("Previous claim checked", receipt.status === 1
          ? "Your previous batch confirmed. Rewards will refresh; click Claim All again to resume any remaining NFTs."
          : "Your previous batch did not succeed. Rewards will refresh; click Claim All again to retry.");
        return;
      }

      // A deliberate new click resumes the unconfirmed IDs from the saved
      // attempt, but never the already-confirmed ones. A fresh run uses only
      // NFTs with claimable rewards.
      const resumed = Boolean(plan?.remaining?.length);
      const ids = resumed ? plan.remaining.filter(id => present.has(id) && claimable.includes(id)) : claimable;
      if (!ids.length) {
        saveClaimPlan(storage, key, null);
        await notify("No GUAC to claim yet", resumed ? "The remaining NFTs have no claimable rewards right now. Try again when rewards accrue." : "Your staked NFTs have no claimable rewards yet.", { icon: "info" });
        refresh = resumed;
        return;
      }
      const minimumBatches = Math.ceil(ids.length / MAX_CLAIM_BATCH);
      if (minimumBatches > 1 || resumed) {
        const answer = await notify(resumed ? "Resume Claim All?" : "Claim All " + ids.length + " NFTs?",
          ids.length + " NFTs will be claimed in at least " + minimumBatches + " transaction" + (minimumBatches === 1 ? "" : "s") +
          ". Your wallet will ask you to approve each batch, and network fees apply to each. You can reject a later request to stop safely.",
          { icon: "info", showCancelButton: true, confirmButtonText: "Continue" });
        if (!answer.isConfirmed) return;
      }

      plan = { remaining: ids, pending: null };
      saveClaimPlan(storage, key, plan);
      refresh = true;
      const result = await claimInBatches({
        tacoType, tokenIds: ids,
        getContract: async () => new ethers.Contract(add, stakingabi, await activeSigner(address, connector)),
        onProgress: ({ phase, total, completed, count }) => {
          const step = phase === "checking" ? "Checking next batch" : phase === "approve" ? "Approve " + count + " NFTs in your wallet" : phase === "confirming" ? "Confirming " + count + " NFTs" : "Batch confirmed";
          setLoader("Claim All: " + completed + "/" + total + " NFTs confirmed. " + step + "…");
        },
        onPending: pending => {
          plan.pending = pending;
          saveClaimPlan(storage, key, plan);
        },
        onConfirmed: ({ hash, remaining }) => {
          plan = { remaining, pending: null };
          saveClaimPlan(storage, key, plan);
          queueAnnouncement(hash);
        }
      });
      setLoader(false);
      const changed = !isWalletSelection(address, connector);
      const resumeHint = changed
        ? "Return to the original wallet (" + address.slice(0,6) + "..." + address.slice(-4) + ") and then click Claim All to resume. Your current wallet was not changed."
        : "Click Claim All again to resume the remaining NFTs.";
      if (!result.error) {
        await notify("GUAC Claimed!", result.confirmed.length + " NFTs confirmed successfully." + (changed ? " These claims belong to your original wallet." : ""), { icon: "success", confirmButtonText: "LFG!" });
      } else {
        console.log("Claim All stopped", result.error);
        const confirmed = result.confirmed.length;
        const remaining = result.remaining.length;
        if (result.pendingHash) {
          await notify("Claim All paused", confirmed + " NFTs confirmed; " + remaining + " remain unconfirmed (including the pending batch). Check the previous transaction before resuming. " + resumeHint, {
            icon: "warning", footer: '<a target="_blank" rel="noopener noreferrer" href="https://polygonscan.com/tx/' + result.pendingHash + '">View transaction on PolygonScan</a>'
          });
        } else {
          const rejected = [result.error?.code, result.error?.error?.code].some(code => code === 4001 || code === "ACTION_REJECTED");
          await notify("Claim All stopped", confirmed + " NFTs confirmed; " + remaining + " remain. " +
            (rejected ? "Wallet approval was declined. " : "The next batch could not be completed. Check your wallet if it shows a pending request. ") +
            resumeHint, { icon: "warning" });
        }
      }
    } finally {
      setLoader(false);
      claimingAll.current = false;
      if (refresh) onRefresh();
    }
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
        {displayNFT.length > MAX_CLAIM_BATCH && <p className="max-w-sm mx-auto px-2 text-sm text-black">Claim All may require multiple wallet approvals. Each confirmed batch earns its own Discord notification.</p>}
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
