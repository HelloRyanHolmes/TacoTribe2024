import OwnerTools from "../../components/OwnerTools"
import { polygonReads } from "../../utils/polygonReads"
import Image from "next/image"
import { useEffect, useState } from "react"
import RaffleFetcher from "../../components/UI/Raffle/raffleFetcher"
import PastWinners from "../../components/UI/Raffle/pastwinners"
import { contractAdds } from "../../utils/contractAdds";
import { ethers } from "ethers";
import noraffle from "../../assets/raffle_comingsoon.png"


import raffleabi from "../../utils/newAbis/raffleabi";

const banner = "/fast/v1/ui/taco-raffle.webp";
const guacLogo = "/fast/v1/ui/guac-coin.webp";

export default function RaffleListings({ address }) {
  const [raffles, setRaffles] = useState(null)
  const [endedRaffles, setEndedRaffles] = useState(null)



  useEffect(() => {
    if (!address) return
    let cancelled = false
    const contract = new ethers.Contract(contractAdds.raffle, raffleabi, polygonReads())
    setRaffles(null)
    setEndedRaffles(null)
    contract.fetchActiveRaffles({ from: address }).then(items => {
      if (!cancelled) setRaffles(items)
    }).catch(() => { if (!cancelled) setRaffles(undefined) })
    contract.fetchEndedRaffles({ from: address }).then(items => {
      if (!cancelled) setEndedRaffles(items.filter(item => item[0] !== ethers.constants.AddressZero))
    }).catch(() => { if (!cancelled) setEndedRaffles(undefined) })
    return () => { cancelled = true }
  }, [address])

  return (
    <main className="raffle-listings flex flex-col items-center gap-10 w-full max-[1240px]:h-fit relative">
        <div className="relative w-[50%] max-md:w-[90%] pt-20 md:pt-16 md:mt-10 ">
          <Image width={2801} height={520} src={banner} alt="Taco Raffle" className="w-full h-auto" />
        </div>
        <OwnerTools key={address} />
        <div className="text-black text-center">
          <h1 className="text-4xl max-sm:px-10 max-sm:text-3xl">Purchase Tickets Using<span className=" inline-block ml-2 "><Image alt="" className="w-10" width={100} height={100} src={guacLogo}></Image></span> $Guac!</h1>

          <div className="flex flex-wrap gap-4 item-center justify-center mt-5 md:mt-10">
            {raffles === null && <p>Loading raffles...</p>}
            {raffles === undefined && <p>Could not load raffles. Please refresh.</p>}
            {raffles?.map((item, i)=>(
              <RaffleFetcher key={item[0] + ":" + item[1]} data={item} number={i} />
            ))}
            {raffles?.length == 0 && <div className="bg-gradient-to-b from-purple-500 to-lime-400 shadow-xl shadow-black/40 h-fit w-fit rounded-2xl border-2 border-black p-5 mx-auto flex items-center justify-center">
                <Image width={1920} height={1080} src={noraffle} alt="Raffle coming soon" className="w-96 border-2 border-black bg-white rounded-lg "/>
                </div>}
          </div>

        </div>
        <div className=" text-black mt-5 text-center">
          <h1 className="text-5xl">PREVIOUS WINNERS:</h1>

          <div className="flex flex-wrap gap-4 items-center justify-center relative mx-auto mt-5 md:mt-10">
            {endedRaffles === null && <p>Loading winners...</p>}
            {endedRaffles === undefined && <p>Could not load winners. Please refresh.</p>}
            {endedRaffles?.slice().reverse().slice(endedRaffles.length-4, endedRaffles.length-1).map((item, i)=>(
              <PastWinners key={item[0] + ":" + item[1] + ":" + i} data={item}/>
            ))}
            {endedRaffles?.length == 0 && <h2>NOTHING TO LOOK AT</h2>}
          </div>
        </div>


      </main>
  )
}
