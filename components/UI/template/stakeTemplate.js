import CollectionPortrait from "../Staking/CollectionPortrait";


import { ethers } from "ethers";
import { useEffect, useRef, useState } from "react";
import { isWalletSelection } from "../../../utils/activeSigner";
import { useGlobalContext } from "../../../context/MainContext";


import { contractAdds } from "../../../utils/contractAdds";
import sauceInfoabi from "../../../utils/newAbis/sauceInfoabi"
import SoftStake from "../Buttons/StakingButtons/SoftStake";
import abinew from "../../../utils/newAbis/consolidationabi";
import NotStaked from "../Buttons/StakingButtons/NotStaked";
import { useAccount } from "wagmi";
import { RiLoader5Fill } from "react-icons/ri";
import { SiOpensea } from "react-icons/si";
import { stakingCollectionUrl } from "../../../utils/stakingLinks.mjs";


import { polygonReads } from "../../../utils/polygonReads"
import { readHoldings } from "../../../utils/readHoldings.mjs"

export default function StakeTemplate({ tacoType }) {
  const { address, connector } = useAccount()
  const { refreshGuac } = useGlobalContext()
  const [holdings, setHoldings] = useState(null)
  const [retry, setRetry] = useState(0)
  const scope = useRef({ address, connector, tacoType })
  scope.current = { address, connector, tacoType }
  const isCurrentSelection = () => isWalletSelection(address, connector) &&
    scope.current.address === address && scope.current.connector === connector && scope.current.tacoType === tacoType
  const refreshHoldings = () => {
    if (!isCurrentSelection()) return
    setHoldings(null)
    setRetry(value => value + 1)
    refreshGuac()
  }
  const current = holdings?.address === address && holdings?.connector === connector && holdings?.type === tacoType ? holdings : null
  const holdingValue = current?.items || []
  const loading = !current
  const balance = holdingValue.length

  const nameArr = ["Taco Tribe", "Doodle Tacos", "", "Pixel Tacos", "Pixel Doodle Tacos", "Baby Tacos", "Guaco Tribe", "Guac vs Sour Cream", "Taco Sauce"]
  const rewardAmount = [10, 10, 0, 3, 3, 5, 5, 5, 5];

  const reward = rewardAmount[tacoType]

  useEffect(() => {
    if (!address || !connector) return
    let cancelled = false
    const contract = tacoType === 8
      ? new ethers.Contract(contractAdds.sauceInfo, sauceInfoabi, polygonReads())
      : new ethers.Contract(contractAdds.consolidation, abinew, polygonReads())
    readHoldings(contract, tacoType, address).then(items => {
      if (!cancelled && isCurrentSelection()) setHoldings({ address, connector, type: tacoType, items })
    }).catch(() => {
      if (!cancelled && isCurrentSelection()) setHoldings({ address, connector, type: tacoType, error: true })
    })
    return () => { cancelled = true }
  }, [address, connector, tacoType, retry])

  const [nftType, setNftType] = useState(1);


  return (
    <div className="w-full">
      <div className="portal-stake-summary w-[95%] md:w-[700px] mx-auto bg-yellow-400 mb-10 overflow-hidden items-center justify-center grid grid-cols-2 max-md:grid-flow-row max-md:grid-cols-1 gap-x-5 p-5 rounded-[32px]">
        <CollectionPortrait type={tacoType} name={nameArr[tacoType]} />
        <div className="flex flex-col max-md:text-center max-md:items-center gap-2 h-fit w-full md:w-[80%] mx-auto my-auto">
          <div className="bg-white rounded-full w-full px-4 py-2 shadow shadow-black/20 text-black text-xl"><h2 >{nameArr[tacoType]}</h2></div>
          <div className="bg-white rounded-full w-full px-4 py-2 shadow shadow-black/20 text-black text-xl"><h2 >Available NFTs: {loading || current.error ? "..." : balance}</h2></div>
          <div className="w-fit py-1 text-lime-900 text-xl md:text-3xl"><h2 >Stake your NFTs and earn {reward} $GUAC per NFT</h2></div>
          <div className="flex flex-wrap gap-2 max-md:justify-center">
            <a className="bg-white rounded-full px-4 py-1 shadow shadow-black/20 text-black hover:bg-white/80" href="https://nft.tacotribe.shop/perks/#section2">Learn More</a>
            {stakingCollectionUrl(tacoType) && <a className="bg-white rounded-full px-4 py-1 shadow shadow-black/20 text-black hover:bg-white/80 inline-flex items-center gap-1.5"
              href={stakingCollectionUrl(tacoType)} target="_blank" rel="noopener noreferrer"
              aria-label={nameArr[tacoType]+" on OpenSea"}><SiOpensea className="text-blue-500" aria-hidden="true"/>View on OpenSea</a>}
          </div>
        </div>
        
      </div>

      {/* <div className="text-black text-center text-lg">
        <ol>
          <li>Not Staked: This section shows</li>
        </ol>
      </div> */}

      <div className="stake-tabs grid grid-cols-2 gap-5 max-md:gap-5 max-md:text-sm w-fit mx-auto text-lg bg-yellow-200 rounded-full">
        <button onClick={()=>{setNftType(0)}} className={`rounded-full py-2 ${nftType == 0 && "bg-yellow-400 border-2 border-black"} px-10 text-black hover:scale-105 transition-all duration-300 ease-out`}>Not Staked</button>
        <button onClick={()=>{setNftType(1)}} className={`rounded-full py-2 ${nftType == 1 && "bg-yellow-400 border-2 border-black"} px-10 text-black hover:scale-105 transition-all duration-300 ease-out`}>Soft Staked</button>
        {/* <button onClick={()=>{setNftType(2)}} className={`rounded-full py-2 ${nftType == 2 && "bg-yellow-400 border-2 border-black"} px-10 text-black hover:scale-105 transition-all duration-300 ease-out`}>Hard Staked</button> */}
      </div>

      <div className="portal-stake-holdings border-2 border-white bg-white mx-auto w-full py-5 flex gap-5 px-2 md:px-5 items-center justify-center text-center">
        <div className="flex w-full min-w-0 flex-row flex-wrap gap-4 items-center justify-center">

            {current?.error ? <button className="text-black" onClick={() => {
              setHoldings(null)
              setRetry(value => value + 1)
            }}>Could not load holdings. Try again</button> : !loading ? <>
              {(nftType==0) &&<NotStaked holding={holdingValue} tacoType={tacoType} onRefresh={refreshHoldings}/>}
              {(nftType==1) && <SoftStake holding={holdingValue} tacoType={tacoType} onRefresh={refreshHoldings}/>}
              {/* {(nftType==2)&& <HardStake tacoType = {tacoType}/>} */}
            </> : 
            <RiLoader5Fill className="animate-spin text-5xl text-black"/>
            }

        </div>
      </div>
    </div>
  )
}
