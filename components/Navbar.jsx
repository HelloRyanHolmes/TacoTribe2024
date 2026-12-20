"use client"

import Image from 'next/image'
import { usePathname } from 'next/navigation'

// import {sauceUp} from "../assets/sauce_up.png";
// import {sauceDown} from "../assets/sauce_down.png";

//Wagmi
import { useAccount } from 'wagmi'

//Images
// const sauceUp = "https://media.discordapp.net/attachments/1225423312906354788/1238567026570821632/Sauce_Button.png?ex=663fc0ee&is=663e6f6e&hm=850ffd5bf8846685286c1eb52883ce2ffb7a9ed87a191e8de4f7111a5101823d&=&format=webp&quality=lossless&width=2160&height=978";
// const sauceDown = "https://cdn.discordapp.com/attachments/1225423312906354788/1238567027174543472/Sauce_Button_DOWN.png?ex=663fc0ee&is=663e6f6e&hm=d58649298cbb9f1692ce8b7e64ecb3955ca9ddeb5f73ca0577bf729e2da758d4&"

import sauceUp from '../assets/sauce_up.png'
import sauceDown from '../assets/sauce_down.png'

const homeBtnUp = '/art/buttons/homeUpLg.png'
const homeBtnDown = '/art/buttons/homeDownLg.png'

const pixelTacoBtnUp = '/art/buttons/pixelTacoUP.png'
const pixelTacoBtnDown = '/art/buttons/pixelTacoDOWN.png'

const doodledBtnUp = '/art/buttons/doodledUP.png'
const doodledBtnDown = '/art/buttons/doodledDOWN.png'

//Buttons
const pixelDoodBtnUp = '/art/buttons/pixelDoodUP.png'
const pixelDoodBtnDown = '/art/buttons/pixelDoodDOWN.png'

const stakeBtnUp = '/art/buttons/stakeUp.png'
const stakeBtnDown = '/art/buttons/stakeDown.png'

const raffleBtnUp = '/art/buttons/raffleUp.png'
const raffleBtnDown = '/art/buttons/raffleDown.png'

const minimartBtnUp = '/art/buttons/marketUp.png'
const minimartBtnDown = '/art/buttons/marketDown.png'

const backBtnUp = '/art/buttons/backSmallUp.png'
const backBtnDown = '/art/buttons/backSmallDown.png'

const tacoBtnUp = '/art/buttons/Taco-Tribe-UP.png'
const tacoBtnDown = '/art/buttons/Taco-Tribe-DOWN.png'


//Button Layout
import { useEffect, useState } from 'react'
import NavButton from './UI/Buttons/navButton'
import { WalletConnectButton } from "./UI/Buttons/walletConnectButton"
import GuacBalance from "./UI/Labels/guacBalance"
import { SiOpensea } from 'react-icons/si'
// const GuacBalance = dynamic(() => import("./UI/Labels/guacBalance"), { ssr: false });

export default function Navbar() {

    const params = usePathname();

    const [openNav, setOpenNav] = useState(false);
    useEffect(() => setOpenNav(false), [params])
    useEffect(() => {
        if (!openNav) return
        const wide = window.matchMedia("(min-width: 1200px)")
        const close = () => setOpenNav(false)
        const escape = event => { if (event.key === "Escape") close() }
        wide.addEventListener("change", close)
        document.addEventListener("keydown", escape)
        return () => {
            wide.removeEventListener("change", close)
            document.removeEventListener("keydown", escape)
        }
    }, [openNav])

    const { address, isConnected, isDisconnected } = useAccount();

    const [isClient, setIsClient] = useState(false)

    useEffect(() => {
        setIsClient(true)
      }, [])

      const link = [
        
        {
            path: '/',
            link: 'https://opensea.io/collection/tacotribenfts'
        },
        {
            path: '/pixelTaco',
            link: 'https://opensea.io/collection/pixeltacotribe'
        },
        {
            path: '/doodled',
            link: 'https://opensea.io/collection/doodledtacos'
        }, 
        {
            path: '/pixelDood',
            link: 'https://opensea.io/collection/pixeldoodledtacos'
        }
      ]

    return (<>
        {openNav && <div onClick={event => { if (event.target.closest("a")) setOpenNav(false) }} className="phone-menu bg-yellow-400"><nav aria-label="Site navigation">
            <NavButton upImage={homeBtnUp} downImage={homeBtnDown} link={'https://www.nft.tacotribe.shop'} />
            <NavButton upImage={tacoBtnUp} downImage={tacoBtnDown} selected={params == "/" ? true : false} link={'/'} />
            <NavButton upImage={pixelTacoBtnUp} downImage={pixelTacoBtnDown} selected={params == "/pixelTaco" ? true : false} link={"/pixelTaco"} />
            {/* <NavButton upImage={sauceUp} downImage={sauceDown} selected={params == "/sauce" ? true : false} link={"/sauce"} /> */}
            <NavButton upImage={doodledBtnUp} downImage={doodledBtnDown} selected={params == "/doodled" ? true : false} link={"/doodled"} />
            <NavButton upImage={pixelDoodBtnUp} downImage={pixelDoodBtnDown} selected={params == "/pixelDood" ? true : false} link={"/pixelDood"} />
            <NavButton upImage={stakeBtnUp} downImage={stakeBtnDown} selected={params == "/stake" ? true : false} link={"/stake"} />
            <NavButton upImage={raffleBtnUp} downImage={raffleBtnDown} selected={params == "/raffle" ? true : false} link={"/raffle"} />
            <NavButton upImage={minimartBtnUp} downImage={minimartBtnDown} selected={params == "/minimart" ? true : false} link={"/minimart"} />
        </nav></div>}

        <div suppressHydrationWarning={true} className="dapp-header w-full flex items-center justify-between fixed z-[70] top-0 left-0">


            <div className='min-[1200px]:hidden'>
                <button aria-label={openNav ? "Close menu" : "Open menu"} aria-expanded={openNav} onClick={() => { setOpenNav(prev => !prev) }} className='group cursor-pointer'>
                    <Image width={80} height={80} src={backBtnUp} alt="home" className={"w-10 group-hover:hidden"} />
                    <Image width={80} height={80} src={backBtnDown} alt="home" className={"w-10 hidden group-hover:block"} />
                </button>
            </div>

            <div className="w-fit max-[1200px]:hidden flex flex-row items-center justify-center gap-5 max-[1060px]:gap-2 max-lg:gap-1">
                <NavButton upImage={homeBtnUp} downImage={homeBtnDown} link={'https://www.nft.tacotribe.shop'} />
                <NavButton upImage={tacoBtnUp} downImage={tacoBtnDown} selected={params == "/" ? true : false} link={'/'} />
                <NavButton upImage={pixelTacoBtnUp} downImage={pixelTacoBtnDown} selected={params == "/pixelTaco" ? true : false} link={"/pixelTaco"} />
                {/* <NavButton upImage={sauceUp} downImage={sauceDown} selected={params == "/sauce" ? true : false} link={"/sauce"} /> */}
                <NavButton upImage={doodledBtnUp} downImage={doodledBtnDown} selected={params == "/doodled" ? true : false} link={"/doodled"} />
                <NavButton upImage={pixelDoodBtnUp} downImage={pixelDoodBtnDown} selected={params == "/pixelDood" ? true : false} link={"/pixelDood"} />
                <NavButton upImage={stakeBtnUp} downImage={stakeBtnDown} selected={params == "/stake" ? true : false} link={"/stake"} />
                <NavButton upImage={raffleBtnUp} downImage={raffleBtnDown} selected={params == "/raffle" ? true : false} link={"/raffle"} />
                <NavButton upImage={minimartBtnUp} downImage={minimartBtnDown} selected={params == "/minimart" ? true : false} link={"/minimart"} />
            </div>
            <div suppressHydrationWarning={true} className='wallet-row flex flex-row gap-2 items-center'>
                {params !== "/raffle" && params !== "/sauce" && params !== "/minimart" && <a href={(link.find((item)=>item.path == params))?.link} target="_blank" className="bg-white rounded-full p-[1px] max-[1200px]:hidden text-2xl">
                        <SiOpensea className="text-blue-400 text-3xl hover:scale-[1.10] duration-200 " />
                      </a>}
                <WalletConnectButton />
                {isClient && isConnected ? <GuacBalance /> : <></>}
            </div>
        </div>
    </>
    )
}

