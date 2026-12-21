import { ethers } from "ethers"
import { same } from "./listingActions.mjs"
import { contributorAddress, proposalText, verifyProposal } from "./proposals.mjs"

export const inboxTargets = {
  minimart:"0x9c998aE8f5D156B54163990DDcfE97da242A499B",
  raffle:"0xB55fe6F51E47a691173879A7d47d4F71Ec80a73B"
}
export const sessionLength = 60 * 60 * 1000

export function accessText(owner, expires, contributor=false) {
  return [
    "dapps.tacotribe.shop | Taco Tribe proposal inbox",
    contributor ? "Read my proposal statuses only for MiniMart and Taco Raffle on Polygon (137)." : "Allow reading and archiving proposals for MiniMart and Taco Raffle on Polygon (137).",
    "No transfers, approvals or listings are authorized.",
    (contributor?"Contributor: ":"Owner: ")+owner.toLowerCase(),
    "Expires: "+new Date(expires).toISOString()
  ].join("\n")
}

export function authorized(auth, owner, contributor=false) {
  try {
    const end = auth.expires
    return Number.isSafeInteger(end) && end > Date.now() && end <= Date.now()+sessionLength+60000 &&
      same(ethers.utils.verifyMessage(accessText(owner,end,contributor),auth.signature),owner)
  } catch { return false }
}

export function proposalId(proposal,context) {
  return ethers.utils.id(proposalText({...context,...proposal}))
}

export function requestText(proposal,context){
  return "I request this NFT from the contributor for the following proposal. Send only to the listed owner on Polygon.\n"+
    proposalText({...context,...proposal})
}

export function validRequest(signature,proposal,context){
  try{
    return same(ethers.utils.verifyMessage(requestText(proposal,context),signature),context.owner)
  }catch{return false}
}

function fail(status,message) {
  throw Object.assign(new Error(message),{status})
}

// Each store update compares the previous version, including concurrent submissions.
export async function inboxRequest(body,{read,write,contractOwner,nftOwner}) {
  const {scope,action,auth,hash,id}=body
  if(typeof scope!=="string" || !Object.hasOwn(inboxTargets,scope) ||
     !["status","submit","list","archive","mine","request","check"].includes(action)) fail(400,"Invalid inbox request.")
  const target=inboxTargets[scope]
  const owner=(await contractOwner(target)).toLowerCase()
  const context={market:scope==="minimart",target,owner}
  const path="inbox/"+scope+"-"+owner+".json"
  if((action==="mine"||action==="check") && !authorized(auth,contributorAddress,true))fail(401,"Unlock your proposals with the contributor wallet.")
  if(["list","archive","request"].includes(action) && !authorized(auth,owner))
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
    const open=current.filter(row=>row.hash && !row.closed)
    if(action==="status") return {pending:open.length>0}
    if(action==="list" || action==="mine"){
      const rows=action==="mine"?current.filter(row=>row.hash):open
      return {hashes:rows.map(row=>row.hash),states:rows.map(({signature,closed,tx})=>({signature,closed,tx}))}
    }
    let next
    if(action==="submit") {
      const found=current.find(row=>row.id===proposal.id)
      if(found?.hash && !found.closed)return {sent:true}
      if(found)fail(409,"This proposal is closed.")
      if(open.some(row=>row.nft===proposal.nft))fail(409,"A proposal for this NFT is already pending.")
      if(current.length>=500)fail(409,"Inbox capacity reached. Try again later.")
      next=[proposal,...current]
    }else if(action==="archive"){
      if(!open.some(row=>row.id===id))return {closed:true}
      const tx=typeof body.tx==="string" && /^0x[a-fA-F0-9]{64}$/.test(body.tx)?body.tx:undefined
      next=current.map(row=>row.id===id?{...row,closed:true,tx}:row)
    }else{
      const row=open.find(row=>row.id===id)
      if(!row)fail(409,"Proposal expired or closed. Refresh proposals.")
      const verified=verifyProposal(row.hash,context)
      const signature=action==="request"?body.signature:row.signature
      if(typeof signature!=="string" || !validRequest(signature,verified,context))
        fail(403,"No valid owner request for this proposal.")
      const holder=await nftOwner(verified.item)
      if(action==="check"){
        if(same(holder,owner))return {state:"received"}
        if(!same(holder,contributorAddress))return {state:"other"}
        return {state:"requested",owner}
      }
      if(!same(holder,contributorAddress))fail(409,"Contributor no longer holds this NFT.")
      next=current.map(entry=>entry.id===id?{...entry,signature}:entry)
    }
    if(await write(path,next,version))return action==="submit"?{sent:true}:action==="request"?{requested:true}:{closed:true}
  }
  fail(409,"Inbox changed. Please retry.")
}
