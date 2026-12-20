"use client"

import { activeSigner } from "../../../../utils/activeSigner"
import QuantityDialog from "../../QuantityDialog"
import useMintInfo from "./useMintInfo"
import MintArtwork from "./MintArtwork";
import { ethers } from "ethers"
import Image from 'next/image'
import { useState } from "react"
import { contractAdds } from "../../../../utils/contractAdds"
import abi from "../../../../utils/newAbis/sauceabi"

const arrowright = "/art/projectImages/arrowright.png"

import { useGlobalContext } from "../../../../context/MainContext"

import { useAccount } from 'wagmi'
import Swal from 'sweetalert2'

const error = "/art/ui/oops.png"

async function sauceMintSetup(address) {

    const add = contractAdds.sauce;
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

export default function SauceMint() {
    const [amount, setAmount] = useState(1);
    const [amountBoxShow, setAmountBoxShow] = useState(false);
    const { address, isConnected } = useAccount()
    const { supply, paused, balance } = useMintInfo(contractAdds.sauce, address)

    const { setLoader } = useGlobalContext();

    async function mint() {
        setLoader(true)
        const contract = await sauceMintSetup(address);
        if (!contract) { setLoader(false); return }
        console.log("inside mint", contract);
        await contract.safeMint(amount).then(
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
        ).catch((err) => {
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

    async function changeAmount(val) {
        if (amount >= 1 && balance + amount < 3)
            setAmount(amount + val);
        
        if (amount == 0 && val == 1)
            setAmount(1);
        if(val == -1 && amount != 0){
            setAmount(amount+val);
        }
    }

    return (
        <section className="mint-panel">
            {!paused && <button onClick={() => { isConnected && setAmountBoxShow(true) }} className=" absolute bg-transparent z-10 w-screen h-screen"></button>}

            {!paused && isConnected && <button onClick={() => setAmountBoxShow(true)} className="phone-mint hidden group">
                <MintArtwork />
            </button>}

            <div className="bg-yellow-400 text-center translate-y-32 px-4 py-2 text-xl rounded-xl border-2 text-black border-yellow-600 w-fit flex mx-auto">
                Minted: {supply}/200
            </div>

            <div className="bg-yellow-400 text-center translate-y-36 px-4 py-2 text-lg rounded-xl border-2 text-black border-yellow-600 w-fit flex mx-auto">
                Price: 4000 $GUAC
            </div>

            <div className="bg-red-400 text-center translate-y-36 mt-4 px-4 py-2 text-lg rounded-xl border-2 text-black border-red-600 w-fit flex mx-auto">
                Balance: {balance}/3
            </div>

            {amountBoxShow &&
                <QuantityDialog close={() => setAmountBoxShow(false)}>
                    <div className="relative flex flex-col items-center w-full p-4 pt-12">
                        <div className="grid grid-flow-col grid-cols-3 items-center gap-5">
                            <button disabled={amount <= 1} aria-label="Decrease quantity" onClick={() => { changeAmount(-1) }} className="p-3">
                                <Image width={1920} height={1080} src={arrowright} alt="" className="w-[3rem] rotate-180" />
                            </button>
                            <div className="text-[2.5rem] text-center text-black">{amount}</div>
                            <button aria-label="Increase quantity" onClick={() => { changeAmount(1) }} className="p-3">
                                <Image width={1920} height={1080} src={arrowright} alt="" className="w-[3rem]" />
                            </button>
                        </div>
                        <button onClick={() => { setAmountBoxShow(false); mint() }} className='mt-5 group'>
                            <MintArtwork />
                        </button>
                    </div>
                </QuantityDialog>}
        </section>
    )
}