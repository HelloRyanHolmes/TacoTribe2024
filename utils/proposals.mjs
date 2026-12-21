import { ethers } from "ethers"
import { parseListing, same } from "./listingActions.mjs"

export const contributorAddress="0x6f51e654c61972e0115a87aa05cd66471b146d8c"
const duration=7*24*60*60*1000
export function proposalText({item,market,target,owner,expires}){
  return [
    "Taco Tribe listing proposal only | dapps.tacotribe.shop",
    "No transfer, approval or purchase is authorized by this message.",
    "Polygon (137) | "+(market?"MiniMart":"Taco Raffle"),
    "Contract: "+target.toLowerCase(),
    "Owner: "+owner.toLowerCase(),
    "NFT: "+item.collection.toLowerCase()+" #"+item.id,
    "GUAC "+(market?"price":"per ticket")+": "+item.price,
    ...(!market?["Total tickets: "+item.total,"Limit per wallet: "+item.limit]:[]),
    "Expires: "+new Date(expires).toISOString()
  ].join("\n")
}

export async function createProposal(signer,context){
  if(!same(await signer.getAddress(),contributorAddress))throw Error("Connect the designated contributor wallet.")
  const expires=Date.now()+duration
  const signature=await signer.signMessage(proposalText({...context,expires}))
  const {collection,id,price,limit,total}=context.item
  const hash="#proposal="+encodeURIComponent(JSON.stringify({collection,id,price,limit,total,expires,signature}))
  verifyProposal(hash,context)
  return hash
}

export function verifyProposal(hash,{market,target,owner}){
  if(!hash.startsWith("#proposal=")||hash.length>2100)throw Error("Invalid proposal.")
  const data=JSON.parse(decodeURIComponent(hash.slice(10)))
  const {expires,signature,collection,id,price,total,limit}=data
  if(!Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+duration+300000)throw Error("Expired or invalid proposal.")
  const item=parseListing({url:"",collection,id,price,total,limit},market)
  const recovered=ethers.utils.verifyMessage(proposalText({item,market,target,owner,expires}),signature)
  if(!same(recovered,contributorAddress))throw Error("Invalid contributor signature.")
  return {item,expires}
}
