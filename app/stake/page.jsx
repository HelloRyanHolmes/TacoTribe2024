"use client"

import { useEffect, useState } from "react";
import { useAccount } from 'wagmi';

import dynamic from "next/dynamic";
import Image from "next/image";
const StakeTemplate = dynamic(() => import("../../components/UI/template/stakeTemplate"));

import StakeSwitcher from "../../components/UI/Staking/stakeSwitcher";


const banner = "/fast/v1/stake.webp";

const taco1 = "/art/projectImages/staking/StakingDappArt.png"

const stakeUp = "/art/projectImages/staking/Blue-Button-Up.png"
const stakeDown = "/art/projectImages/staking/Blue-Button-DOWN.png"

const claimUp = "/art/projectImages/staking/Tan-Button-UP.png"
const claimDown = "/art/projectImages/staking/Tan-Button-DOWN.png"

const error = "/fast/v1/ui/oops.webp"

// const switchUp = "/art/projectImages/staking/gREEN_bUTTON.png"
// const switchDown = "/art/projectImages/staking/gREEN_Button_DOWN.png"

export default function Stake() {
  const { isConnected, address } = useAccount()
  const [isClient, setIsClient] = useState(false)

  useEffect(() => {
    setIsClient(true)
  }, [isConnected])

  const [stakeButton, setStakeButton] = useState(0)

  const changeButton = (button) => {
    setStakeButton(button)
  }

  return (
    <div className="stake-content min-h-screen bg-amber-50">

      <div className="relative mx-auto w-full max-w-[1920px] px-4 pt-20">
        <Image width={1920} height={1080} priority src={banner} alt="Stake Tacos" className="h-auto w-full" />
      </div>

      {!isConnected && isClient && <div className=" px-3">
        <Image src={error} alt="" width={1920} height={1080} className="w-80 mx-auto my-8"/>
        <h1 className="text-xl md:text-3xl text-black text-center">Seems like you are not connected.<br className=" max-lg:hidden"/><br/><span className="text-3xl md:text-[3rem]">Please Connect Your Wallet!!!</span></h1>
      </div>}

      {isConnected && isClient && <>
        <StakeSwitcher changeButton={changeButton} button={stakeButton} />

        <main className="w-full min-w-0 flex flex-col items-center justify-center">

          <StakeTemplate tacoType={stakeButton} />

          <div className="flex flex-row gap-6 mt-8">
            {/* <button className='group cursor-pointer'>
      <Image width={80} height={80} src={stakeUp} alt="home" className={"w-40 group-hover:hidden"} />
      <Image width={80} height={80} src={stakeDown} alt="home" className={"w-40 hidden group-hover:block"} />
    </button> */}

            {/* <button className='group cursor-pointer'>
      <Image width={80} height={80} src={switchUp} alt="home" className={"w-40 group-hover:hidden"} />
      <Image width={80} height={80} src={switchDown} alt="home" className={"w-40 hidden group-hover:block"} />
    </button> */}

          </div>
        </main>
      </>}

    </div>
  );
}
