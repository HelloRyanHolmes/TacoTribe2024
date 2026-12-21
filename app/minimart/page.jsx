'use client'

import OwnerTools from "../../components/OwnerTools"
import dynamic from "next/dynamic";
import PageBackground from "../../components/PageBackground";
import Image from "next/image";



import { useEffect, useState } from "react";
import { useAccount } from 'wagmi';

const MinimartAggregator = dynamic(() => import("../../components/UI/Minimart/minimartAggregator"));

import MarketLoop from "./MarketLoop";
const bg = "/fast/v1/market.webp";
const bgConnected = "/fast/v1/minimart-bgConnected.webp";
const bgMobile = "/fast/v1/minimart-bgMobile.webp";
const bgMobileConnected = "/fast/v1/minimart-bgMobileConnected.webp";

const banner = "/fast/v1/ui/minimart.webp";

export default function Minimart() {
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

      {isClient && !isConnected && <MarketLoop />}
      <div className="market-content relative z-10 text-center min-[1200px]:pt-24">
        <div className="relative w-[50%] max-md:w-[90%] mx-auto">
          <Image width={3000} height={460} src={banner} alt="MiniMart" className="w-full h-auto mb-5" />
        </div>
        {isConnected && isClient && <OwnerTools key={address} market />}
        {isConnected && isClient && <MinimartAggregator key={address} />}
      </div>
    </>
  );
}
