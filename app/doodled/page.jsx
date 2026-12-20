'use client'

import PageBackground from "../../components/PageBackground";
import DoodleMint from "../../components/UI/Buttons/Minting/doodleTacos";


import { useAccount } from 'wagmi'
import { useEffect, useState } from "react";
import DoodlePixelMint from "../../components/UI/Buttons/Minting/doodlepixelTacos";
import { SiOpensea } from "react-icons/si";


const bg = "/fast/v1/doodled-bg.webp";
const bgConnected = "/fast/v1/doodled-bgConnected.webp";
const bgMobile = "/fast/v1/doodled-bgMobile.webp";
const bgMobileConnected = "/fast/v1/doodled-bgMobileConnected.webp";

export default function Doodled() {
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
              <a href="https://opensea.io/collection/doodledtacos" target="_blank" className="text-2xl z-30 fixed bottom-4 left-4 min-[1200px]:hidden rounded-full bg-white p-[1px]">
                <SiOpensea className="text-blue-500 text-3xl hover:scale-[1.10] duration-200 "/>
              </a>

        <DoodleMint/>

    </>
  );
}
