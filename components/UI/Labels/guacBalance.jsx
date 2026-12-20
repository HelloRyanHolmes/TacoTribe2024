"use client"

import { useEffect } from "react";
import { useAccount } from 'wagmi';
import { useGlobalContext } from "../../../context/MainContext";
import { contractAdds } from "../../../utils/contractAdds";
import guacTokenabi from "../../../utils/newAbis/guacTokenabi";

import { ethers } from "ethers";


import { polygonReads } from "../../../utils/polygonReads"

export default function GuacBalance(){

    const { address, isConnected } = useAccount()
    const { guac, setGuac, rfc } = useGlobalContext();


    useEffect(() => {
        if (!isConnected || !address) return
        let cancelled = false
        const contract = new ethers.Contract(contractAdds.guacToken, guacTokenabi, polygonReads())
        contract.balanceOf(address).then(value => {
            if (!cancelled) setGuac(Number(ethers.utils.formatEther(value)))
        }).catch(() => {
            if (!cancelled) setGuac(0)
        })
        return () => { cancelled = true }
    }, [isConnected, address, rfc, setGuac])

    return(
        <div className={`block`}>
            <div className={`guac-pill h-full bg-lime-300 px-3 py-1 rounded-full border-2 shadow-xl shadow-black/20 border-lime-800 flex items-center justify-center `}>
                {address && <div  className=" text-lime-900 ">{`${guac.toFixed(2)} GUAC`}</div>}
            </div>
        </div>
    )
}

