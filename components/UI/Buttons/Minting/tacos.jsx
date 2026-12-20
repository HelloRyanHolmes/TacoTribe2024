"use client"

import { activeSigner } from "../../../../utils/activeSigner"
import useMintInfo from "./useMintInfo"
import MintArtwork from "./MintArtwork";
import { ethers } from "ethers"
import Image from 'next/image'
import { useState } from "react"
import { contractAdds } from "../../../../utils/contractAdds"
import abi from "../../../../utils/newAbis/tacotribeabi"

const arrowright = "/art/projectImages/arrowright.png"

import { useGlobalContext } from "../../../../context/MainContext"

import { useAccount } from 'wagmi'
import Swal from 'sweetalert2'
import { RiClockwise2Fill, RiTimeFill } from "react-icons/ri"

const error = "/art/ui/oops.png"

export async function tacoMintSetup(address) {

    const add = contractAdds.tacoTribe;

    try {
        const signer = await activeSigner(address)
        const contract = new ethers.Contract(add, abi, signer);

        return contract;
    }
    catch (err) {
        console.log("Error", err)
        Swal.fire({
            title: 'Error!',
            text: 'Couldn\'t Get Contract',
            imageUrl: error,
            imageWidth: 200,
            imageHeight: 200,
            imageAlt: "Taco OOPS!",
            confirmButtonText: 'Bruh 😭',
            confirmButtonColor: "#facc14", 
            customClass: {
                container: "border-8 border-black",
                popup: "bg-white rounded-2xl border-8 border-black",
                image: "-mb-5",
                confirmButton: "w-40 text-black"
            }
        })
    }

}

export default function TacoMint() {

    const [amount, setAmount] = useState(1);
    const [amountBoxShow, setAmountBoxShow] = useState(false);
    const { address, isConnected } = useAccount()
    const { supply } = useMintInfo(contractAdds.tacoTribe)

    const { setLoader } = useGlobalContext();

    const price =20;

    async function mint() {
        setLoader(true)
        const contract = await tacoMintSetup(address);
        if (!contract) { setLoader(false); return }

        await contract.mint(amount, {value: ethers.utils.parseEther(String(price * amount)) }).then(
            (res) => {
                setLoader(false)
                console.log(res);
                Swal.fire({
                    title: 'Success!',
                    text: 'Taco Tribe Minted',
                    icon: 'success',
                    confirmButtonText: 'LFG 🌮'
                })
            }
        ).catch((err)=>{
            setLoader(false)
                        console.log(err)
                        Swal.fire({
                            title: 'Error!',
                            text: 'Couldn\'t Mint Taco tribe',
                            imageUrl: error,
                            imageWidth: 200,
                            imageHeight: 200,
                            imageAlt: "Taco OOPS!",
                            confirmButtonText: 'Bruh 😭',
                            confirmButtonColor: "#facc14", 
                            customClass: {
                                container: "border-8 border-black",
                                popup: "bg-white rounded-2xl border-8 border-black",
                                image: "-mb-5",
                                confirmButton: "w-40 text-black"
                            }
                        })
        }
        )

    }

    async function changeAmount(val){
        if(amount>=1)
        setAmount(amount+val);
        if(amount == 0 && val == 1)
        setAmount(1);
    }

    return (
        <section className="mint-panel">
            <button disabled onClick={() => { isConnected && setAmountBoxShow(true) }} className=" absolute bg-transparent z-10 w-screen h-screen"></button>

            {/* <button onClick={() => { isConnected && setAmountBoxShow(true) }} className={` md:hidden max-[950px]:block group cursor-pointer absolute z-20 -translate-x-1/2 -translate-y-1/2 top-1/2 left-1/2`}>
                <MintArtwork />
            </button> */}

            <div className="bg-yellow-400 text-center translate-y-32 px-4 py-2 text-xl rounded-xl border-2 text-black border-yellow-600 w-fit flex mx-auto">
                Minted: {supply}/8226
            </div>

            <div className="bg-red-500 text-center relative translate-y-36 px-4 py-2 text-lg rounded-xl border-2 text-black border-yellow-600 w-fit flex mx-auto">
            SOLD OUT!
                </div>
            
            {amountBoxShow &&
                <div className="bg-yellow-400 z-20 border-2 border-black rounded-2xl w-[300px] px-0 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-2xl shadow-black">
                    <div className="relative flex flex-col items-center justify-center w-full h-full p-5 pt-10">
                        <h2 onClick={() => { setAmountBoxShow(false) }} className="absolute top-0 right-0 cursor-pointer m-2 mx-4 text-black hover:text-red-600 transform hover:scale-125 transition-all duration-200 ease-in-out">x</h2>
                        {/* <input placeholder="0" type="number" onKeyDown={(e) => { e.preventDefault() }} step={1} min={0} onChange={handleamountChange} value={amount} className="text-black border-2 border-black p-5 py-4 text-center text-3xl block h-fit w-full rounded-xl">
                        </input> */}
                        <div className="grid grid-flow-col grid-cols-3 items-center gap-5">
                            <button onClick={()=>{changeAmount(-1)}} className="p-3">
                                <Image width={1920} height={1080} src={arrowright} className="w-[3rem] rotate-180"/>
                            </button>
                            <div className="text-[2.5rem] text-center text-black">{amount}</div>
                            <button onClick={()=>{changeAmount(1)}} className="p-3">
                                <Image width={1920} height={1080} src={arrowright} className="w-[3rem]"/>
                            </button>
                        </div>
                        <button onClick={mint} className='mt-5 group'>
                            <MintArtwork />
                        </button>
                    </div>
                </div>}
        </section>
    )
}