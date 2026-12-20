'use client'

import PageBackground from "../../components/PageBackground";
import Image from "next/image";

import { useAccount } from 'wagmi'
import { useEffect, useState } from "react";
import RaffleFetcher from "../../components/UI/Raffle/raffleFetcher"
import PastWinners from "../../components/UI/Raffle/pastwinners"
import { contractAdds } from "../../utils/contractAdds";
import { ethers } from "ethers";
import noraffle from "../../assets/raffle_comingsoon.png"


import raffleabi from "../../utils/newAbis/raffleabi";

const contruction = "/art/projectImages/contructiontaco.png"

const bg = "/art/projectImages/taco-raffles/raffleBg.png";
const bgConnected = "/art/projectImages/taco-raffles/raffleLive.png";
const bgMobileConnected = "/art/projectImages/taco-raffles/raffleLiveMobile.png";
const bgMobile = "/art/projectImages/taco-raffles/raffleBgMobile.png";

const banner = "/art/ui/taco-raffle.png";
const guacLogo = "/art/ui/guac-coin.png";

export default function Raffle() {
  const { isConnected, address } = useAccount()
  const [isClient, setIsClient] = useState(false)

  const [raffles, setRaffles] = useState([])
  const [endedRaffles, setEndedRaffles] = useState([])



  useEffect(() => {
    setIsClient(true)
  }, [isConnected])

  async function raffleContract(){
    const provider = new ethers.providers.Web3Provider(window.ethereum);
    const signer = provider.getSigner();

    try {
    const contract = new ethers.Contract(contractAdds.raffle, raffleabi, signer);
    // console.log("raffle", raffleAdd);
    return contract;
    }
    catch(err){
      console.log(err);
    }
  }

  async function fetchRaffles(){
    try{
      setRaffles([])
      const contract = await raffleContract();
      const response = await contract.fetchActiveRaffles();

      setRaffles(response);
    }
    catch(err){
      console.log(err);
    }
  }

  async function fetchEndedRaffles(){
    try{
      setEndedRaffles([])
      const contract = await raffleContract();
      const response = await contract.fetchEndedRaffles();

      setEndedRaffles(response.filter(item => item[0] !== ethers.constants.AddressZero));
    }
    catch(err){
      console.log(err);
    }
  }

  useEffect(()=>{
    fetchRaffles();
    fetchEndedRaffles()
  },[address])

  return (
    <>
      {/* Background */}
      <PageBackground
        desktop={isClient && isConnected ? bgConnected : bg}
        mobile={isClient && isConnected ? bgMobileConnected : bgMobile}
      />

      {isConnected && isClient && <main className="flex flex-col items-center overflow-hidden gap-10 w-screen max-[1240px]:h-fit relative">
        <div className="relative w-[50%] max-md:w-[90%] pt-16 mt-10 ">
          <Image width={2801} height={520} src={banner} alt="Taco Raffle" className="w-full h-auto" />
        </div>
        <div className="text-black text-center">
          <h1 className="text-4xl max-sm:px-10 max-sm:text-3xl">Purchase Tickets Using<span className=" inline-block ml-2 "><Image alt="" className="w-10" width={100} height={100} src={guacLogo}></Image></span> $Guac!</h1>

          <div className="flex flex-wrap gap-4 item-center justify-center mt-10">
            { raffles.map((item, i)=>(
              <RaffleFetcher key={item[0] + ":" + item[1]} data={item} number={i} />
            ))}
            {raffles.length == 0 && <div className="bg-gradient-to-b from-purple-500 to-lime-400 shadow-xl shadow-black/40 h-fit w-fit rounded-2xl border-2 border-black p-5 mx-auto flex items-center justify-center">
                <Image width={1920} height={1080} src={noraffle} alt="Raffle coming soon" className="w-96 border-2 border-black bg-white rounded-lg "/>
                </div>}
          </div>

        </div>
        <div className=" text-black translate-y-5 text-center">
          <h1 className="text-5xl">PREVIOUS WINNERS:</h1>
          
          <div className="flex flex-wrap gap-4 items-center justify-center relative h-full mx-auto mt-10">
            {endedRaffles.slice().reverse().slice(endedRaffles.length-4, endedRaffles.length-1).map((item, i)=>(
              <PastWinners key={item[0] + ":" + item[1] + ":" + i} data={item}/>
            ))}
            {endedRaffles.length == 0 && <h2>NOTHING TO LOOK AT</h2>}
          </div>
        </div>
        

      </main>}

{/* <div className="relative z-10 text-center top-[10rem]">
        <Image width={1920} height={1080} src={contruction} className="w-[20rem] mx-auto"/>
        <h1 className="text-black text-[2rem]">Under Construction!</h1>
      </div> */}

    </>
  );
}
