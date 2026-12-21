import { ethers } from "ethers"
import { same } from "./listingActions.mjs"
import { contributorAddress, proposalText, verifyProposal } from "./proposals.mjs"

export const inboxTargets = {
  minimart:"0x9c998aE8f5D156B54163990DDcfE97da242A499B",
  raffle:"0xB55fe6F51E47a691173879A7d47d4F71Ec80a73B"
}
export const sessionLength = 60 * 60 * 1000

export function accessText(owner, expires) {
  return [
    "dapps.tacotribe.shop | Taco Tribe proposal inbox",
    "Allow reading and archiving proposals for MiniMart and Taco Raffle on Polygon (137).",
    "No transfers, approvals or listings are authorized.",
    "Owner: "+owner.toLowerCase(),
    "Expires: "+new Date(expires).toISOString()
  ].join("\n")
}

export function authorized(auth, owner) {
  try {
    const end = auth.expires
    return Number.isSafeInteger(end) && end > Date.now() && end <= Date.now()+sessionLength+60000 &&
      same(ethers.utils.verifyMessage(accessText(owner,end),auth.signature),owner)
  } catch { return false }
}

export function proposalId(proposal,context) {
  return ethers.utils.id(proposalText({...context,...proposal}))
}

function fail(status,message) {
  throw Object.assign(new Error(message),{status})
}

// Each store update compares the previous version, including concurrent submissions.
export async function inboxRequest(body,{read,write,contractOwner,nftOwner}) {
  const {scope,action,auth,hash,id}=body
  if(typeof scope!=="string" || !Object.hasOwn(inboxTargets,scope) ||
     !["status","submit","list","archive"].includes(action)) fail(400,"Invalid inbox request.")
  const target=inboxTargets[scope]
  const owner=(await contractOwner(target)).toLowerCase()
  const context={market:scope==="minimart",target,owner}
  const path="inbox/"+scope+"-"+owner+".json"
  if((action==="list"||action==="archive") && !authorized(auth,owner))
    fail(401,"Unlock the inbox with the current owner wallet.")
  let proposal
  if(action==="submit") {
    try {
      if(typeof hash!=="string") throw Error()
      const verified=verifyProposal(hash,context)
      proposal={hash,id:proposalId(verified,context),expires:verified.expires,
        nft:verified.item.collection.toLowerCase()+"-"+verified.item.id}
      if(!same(await nftOwner(verified.item),contributorAddress)) throw Error()
    } catch {fail(403,"Check the proposal signature, expiry and contributor ownership.")}
  }
  for(let attempt=0;attempt<4;attempt++){
    const {entries,version}=await read(path)
    const current=entries.filter(row=>row.expires>Date.now())
    const open=current.filter(row=>row.hash)
    if(action==="status") return {pending:open.length>0}
    if(action==="list") return {hashes:open.map(row=>row.hash)}
    let next
    if(action==="submit") {
      const found=current.find(row=>row.id===proposal.id)
      if(found?.hash)return {sent:true}
      if(found)fail(409,"This proposal is closed.")
      if(open.some(row=>row.nft===proposal.nft))fail(409,"A proposal for this NFT is already pending.")
      if(current.length>=500)fail(409,"Inbox capacity reached. Try again later.")
      next=[proposal,...current]
    }else{
      if(!open.some(row=>row.id===id))return {closed:true}
      // Retain only a replay marker until the signed proposal expires.
      next=current.map(row=>row.id===id?{id,expires:row.expires}:row)
    }
    if(await write(path,next,version))return action==="submit"?{sent:true}:{closed:true}
  }
  fail(409,"Inbox changed. Please retry.")
}
