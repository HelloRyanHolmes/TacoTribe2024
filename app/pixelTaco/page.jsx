'use client'

import PageBackground from "../../components/PageBackground";
import PixelMint from "../../components/UI/Buttons/Minting/pixelTacos";

import { useAccount } from 'wagmi'
import { useEffect, useState } from "react";
import { SiOpensea } from "react-icons/si";

const bg = "/fast/v1/pixelTaco-bg.webp";
const bgConnected = "/fast/v1/pixelTaco-bgConnected.webp";
const bgMobile = "/fast/v1/pixelTaco-bgMobile.webp";
const bgMobileConnected = "/fast/v1/pixelTaco-bgMobileConnected.webp";

export default function PixelTaco() {
  const { isConnected, address } = useAccount()
  const [isClient, setIsClient] = useState(false)

  useEffect(() => {
    setIsClient(true)
  }, [isConnected])

  console.log(isConnected)
  return (
    <>
      {/* Background */}
      <PageBackground
        desktop={isClient && isConnected ? bgConnected : bg}
        mobile={isClient && isConnected ? bgMobileConnected : bgMobile}
      />

      <a href="https://opensea.io/collection/pixeltacotribe" target="_blank" className="text-2xl z-30 fixed bottom-4 left-4 min-[1200px]:hidden rounded-full bg-white p-[1px]">
                      <SiOpensea className="text-blue-500 text-3xl hover:scale-[1.10] duration-200 "/>
                    </a>

      <PixelMint />
      
    </>
  );
}
