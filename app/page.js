"use client"
import PageBackground from "../components/PageBackground";

const bg = "/art/projectImages/taco_collection/taco-truck-night.png";
const bgConnected = "/art/projectImages/taco_collection/tacoOpen.png";
const bgMobile = "/art/projectImages/taco_collection/taco-truck-night-mobile.png";
const bgMobileConnected = "/art/projectImages/taco_collection/taco-truck-day-inside-mobile.png";

import TacoMint from "../components/UI/Buttons/Minting/tacos"
import { useEffect, useState } from "react";
import { useAccount } from 'wagmi'
import { SiOpensea } from "react-icons/si";

export default function Home() {

  const { isConnected, address } = useAccount()
  const [isClient, setIsClient] = useState(false)

  useEffect(() => {
    setIsClient(true)
  }, [isConnected])

  return (
    <>
      
      {/* Background */}
      <PageBackground
        desktop={isClient && isConnected ? bgConnected : bg}
        mobile={isClient && isConnected ? bgMobileConnected : bgMobile}
      />

      <a href="https://opensea.io/collection/tacotribenfts" target="_blank" className="text-2xl z-[2000] absolute bottom-4 left-4 md:hidden rounded-full bg-white p-[1px]">
        <SiOpensea className="text-blue-500 text-3xl hover:scale-[1.10] duration-200 " />
      </a>
    
        <TacoMint/>


    </>
  );
}
