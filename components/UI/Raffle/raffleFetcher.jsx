import { activeSigner } from "../../../utils/activeSigner"
import QuantityDialog from "../QuantityDialog"
import CollectionArt from "../CollectionArt";
import { contractAdds } from "../../../utils/contractAdds"
import raffleabi from "../../../utils/newAbis/raffleabi"
import useCollectionName from "../useCollectionName"
import erc20abi from "../../../utils/newAbis/erc20abi"
import { useState } from "react"
import Image from "next/image"
import {useAccount} from "wagmi"
import {ethers} from "ethers"
import { MutatingDots } from "react-loader-spinner"

export default function RaffleFetcher({data, number}){

    const contractAdd = data[0]
    const name = useCollectionName(contractAdd)
    const tokenId = String(data[1])
    const entrants = Number(data[2])
    const ticketsSold = Number(data[3])
    const limit = Number(data[4])
    const holding = Number(data[5])
    const limitPerWallet = Number(data[6])
    const price = ethers.utils.formatEther(data[7])
    const link = data[8]
    const [amount, setAmount] = useState(1)
    const [loading, setLoading] = useState(false)

    const arrowright = "/art/projectImages/arrowright.png"

    const[ticketModal, setTicketModal] = useState(false);
    
    const{ address } = useAccount();

    async function setRaffle() {
        const signer = await activeSigner(address)
        return new ethers.Contract(contractAdds.raffle, raffleabi, signer)
    }

    async function setERC20() {
        const signer = await activeSigner(address)
        return new ethers.Contract(contractAdds.guacToken, erc20abi, signer)
    }

    const [notice, setNotice] = useState("")

    async function changeAmount(val){
        if(amount>=1)
        setAmount(amount+val);
        if(amount == 0 && val == 1)
        setAmount(1);
    }

    async function approve(){
        try{
            setNotice("")
            setLoading(true);
            
            const erc20contract = await setERC20();

            const allowance = await erc20contract.allowance(address, contractAdds.raffle);
            console.log(Number(allowance));
            if(Number(ethers.utils.formatEther(String(allowance))) < amount*price){
                console.log("HELLLLO")
                const txn = await erc20contract?.approve(contractAdds.raffle, ethers.utils.parseEther(String(amount*price)));
                await txn.wait().then((res)=>{
                    buytickets();
                })
            }

            else{
                buytickets();
            }
        }
        catch(err){
            setNotice("Check your wallet and Polygon network, then try again.")
            setLoading(false);
        }
    }

    async function buytickets(){
        try{
            const contract = await setRaffle();
            
            const txn = await contract?.enterGuacRaffle(number, amount);
            await txn.wait().then((res)=>{
                setLoading(false);
                window.location.reload();
            })
        }
        catch(err){
            setNotice("Check your wallet and Polygon network, then try again.")
            setLoading(false);
        }


    }

    return(
        <div className="flex min-w-0 max-w-full w-[340px]">
            <div className="min-w-0 bg-gradient-to-b from-purple-500 shadow-xl shadow-black/40 to-lime-400 py-2 px-2 rounded-2xl border-2 border-black w-full p-2 mx-auto">
                <CollectionArt address={data[0]} tokenId={data[1]} name={(name || "Prize") + " #" + data[1]}
                  className="w-full h-auto aspect-square object-contain bg-white mx-auto rounded-2xl border-2 border-black" />
                <h2 className="text-2xl bg-white w-fit max-w-full mx-auto px-4 rounded-full my-2 border-2 border-black">{name} #{tokenId}</h2>
                <a target="_blank" className="text-blue-500 underline" href={link}>Check Item</a>

                <div className="grid grid-cols-2 gap-2">
                    <h2 className="bg-yellow-400 border-2 border-black text-black rounded-xl p-2">Participants: <br /> {entrants}</h2>
                    <h2 className="bg-yellow-400 border-2 border-black text-black rounded-xl p-2">Tickets Sold: <br /> {ticketsSold}/{limit}</h2>
                    <h2 className="bg-purple-400 col-span-2 text-white border-2 border-black rounded-xl py-2 w-full mx-auto">Your Tickets: {holding}/{limitPerWallet}</h2>
                </div>
                <h2 className="text-black bg-white w-fit rounded-t-none rounded-xl py-2 px-4 mx-auto text-[1.2rem] border-x-2 max-w-full border-black border-b-2">Price: {price} $GUAC</h2>
                
                <button disabled={loading} onClick={()=>{
                    setTicketModal(true);
                }} className="text-3xl bg-red-500 hover:bg-red-600 duration-200 text-white px-5 py-3 mt-4 rounded-xl border-2 border-black ">Buy Tickets</button>
                
                
            </div> 
            

                {ticketModal && <QuantityDialog close={() => setTicketModal(false)}>
                    <div className="relative flex flex-col items-center w-full p-4 pt-12">
                        <div className="grid grid-flow-col grid-cols-3 items-center gap-5">
                            <button disabled={loading || amount <= 1} aria-label="Decrease quantity" onClick={() => { changeAmount(-1)}} className="p-3">
                                <Image width={1920} height={1080} src={arrowright} alt="" className="w-[3rem] rotate-180"/>
                            </button>
                            <div className="text-[2.5rem] text-center text-black">{amount}</div>
                            <button disabled={loading} aria-label="Increase quantity" onClick={() => { changeAmount(1)}} className="p-3">
                                <Image width={1920} height={1080} src={arrowright} alt="" className="w-[3rem]"/>
                            </button>
                        </div>
                        
                        {notice && <p role="alert" className="text-center text-black">{notice}</p>}
                        {!loading ? <button onClick={approve} className={` group py-4 px-8 text-white rounded-xl border-2 border-black text-3xl bg-blue-400`}>
                        Buy
                        </button>:
                         
                        <MutatingDots
                        visible={true}
                        height="100"
                        width="100"
                        color="#a855f7"
                        secondaryColor="#fff"
                        radius="12.5"
                        ariaLabel="mutating-dots-loading"
                        wrapperStyle={{}}
                        wrapperClass=""
                        />
                        }
                        
                    </div>
                </QuantityDialog>}
        </div>
    )
}