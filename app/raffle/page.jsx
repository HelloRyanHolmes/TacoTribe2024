'use client'

import dynamic from "next/dynamic";
import PageBackground from "../../components/PageBackground";

import { useAccount } from 'wagmi'
import { useEffect, useState } from "react";
const RaffleListings = dynamic(() => import("./RaffleListings"))

const bg = "/fast/v1/raffle-bg.webp";
const bgConnected = "/fast/v1/raffle-bgConnected.webp";
const bgMobileConnected = "/fast/v1/raffle-bgMobileConnected.webp";
const bgMobile = "/fast/v1/raffle-bgMobile.webp";

export default function Raffle() {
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

      {isConnected && isClient && <RaffleListings key={address} address={address} />}
    </>
  )
}
