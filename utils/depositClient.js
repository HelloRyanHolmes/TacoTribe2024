"use client"
import {ethers} from "ethers"
import {activeSigner} from "./activeSigner"
import {contractAdds} from "./contractAdds"
import raffleABI from "./newAbis/raffleabi"
import marketABI from "./newAbis/minimartabi"
import {same,planAction,nftABI,inventory} from "./listingActions.mjs"
import {signDeposit} from "./depositWorkflow.mjs"
import {contributorAddress} from "./proposals.mjs"
import {queueAnnouncement} from "./announcementClient"

const transferABI=["function ownerOf(uint256) view returns(address)","function safeTransferFrom(address,address,uint256)"]
export async function depositAPI(action,fields={}){
  const r=await fetch("/api/deposits",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",
    body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(30000)})
  const j=await r.json()
  if(!r.ok)throw Error(j.error||"Deposit service unavailable.")
  return j
}
const localKey=(id,kind)=>"taco-deposit-137-"+id+"-"+kind
export function savedDepositHash(id,kind){try{return localStorage.getItem(localKey(id,kind))||""}catch{return ""}}
function save(id,kind,hash){try{if(hash)localStorage.setItem(localKey(id,kind),hash);else localStorage.removeItem(localKey(id,kind))}catch{}}
export async function reconcileDeposit(row,kind,hash,credentials){
  const result=await depositAPI("proof",{id:row.id,kind,hash,...credentials})
  if(!result.row.attempt||result.row[kind+"Tx"])save(row.id,kind,"")
  if(kind==="publish"&&result.row.publishTx)queueAnnouncement(result.row.publishTx)
  return result.row
}
export async function executeDeposit(row,kind,account,credentials,setMessage=()=>{}){
  if(savedDepositHash(row.id,kind))throw Error("Reconcile the previous wallet transaction first.")
  const prepared=(await depositAPI("prepare",{id:row.id,kind,...credentials})).row
  let tx, listingAttempted=false
  try{
    const signer=await activeSigner(account)
    const {item,owner,scope}=prepared
    if(kind==="publish"){
      const market=scope==="minimart", target=market?contractAdds.minimart:contractAdds.raffle
      if(!same(account,owner))throw Error("Connect original recipient.")
      const app=new ethers.Contract(target,market?marketABI:raffleABI,signer)
      const other=new ethers.Contract(market?contractAdds.raffle:contractAdds.minimart,market?raffleABI:marketABI,signer)
      const nft=new ethers.Contract(item.collection,nftABI,signer)
      const getPlan=()=>planAction({app,other,nft,market,account,action:"create",item})
      let plan=await getPlan()
      if(plan.method==="approve"){
        setMessage("Approve only this NFT for the listing contract in your wallet. Publication requires another confirmation.")
        await nft.callStatic.approve(...plan.args)
        const current=await activeSigner(account)
        const approval=await nft.connect(current).approve(...plan.args)
        const receipt=await approval.wait()
        if(receipt.status!==1)throw Error("Approval failed.")
        plan=await getPlan()
        if(plan.method==="approve")throw Error("Approval not visible yet. Refresh before publishing.")
      }
      if(!["setMinimartItem","setRaffleItem"].includes(plan.method))throw Error("Invalid listing method.")
      const current=await activeSigner(account)
      await app.connect(current).callStatic[plan.method](...plan.args)
      setMessage("Confirm the final listing in your wallet. Terms are locked to the signed intent.")
      listingAttempted=true
      tx=await app.connect(current)[plan.method](...plan.args)
    }else{
      const from=kind==="deposit"?contributorAddress:owner,to=kind==="deposit"?owner:contributorAddress
      if(!same(account,from))throw Error("Connect the sending wallet.")
      const nft=new ethers.Contract(item.collection,transferABI,signer)
      if(!same(await nft.ownerOf(item.id),from))throw Error("NFT ownership changed.")
      await nft.callStatic.safeTransferFrom(from,to,item.id)
      const current=await activeSigner(account)
      const [marketRows,raffleRows]=await Promise.all([
        inventory(new ethers.Contract(contractAdds.minimart,marketABI,current.provider),true,account),
        inventory(new ethers.Contract(contractAdds.raffle,raffleABI,current.provider),false,account)
      ])
      if([...marketRows,...raffleRows].some(r=>same(r.collection,item.collection)&&r.id===item.id))throw Error("NFT is already listed. Do not transfer.")
      if(!same(await nft.ownerOf(item.id),from))throw Error("NFT custody changed.")
      if(kind==="deposit"){
        const destination=scope==="minimart"?contractAdds.minimart:contractAdds.raffle
        const app=new ethers.Contract(destination,["function owner() view returns(address)"],current.provider)
        if(!same(await app.owner(),owner))throw Error("Listing contract owner changed; do not transfer.")
      }
      setMessage("Confirm the exact NFT transfer and recipient in your wallet.")
      listingAttempted=true
      tx=await nft.connect(current).safeTransferFrom(from,to,item.id)
    }
    save(row.id,kind,tx.hash)
    setMessage("Transaction submitted. Waiting for Polygon. Do not submit another.")
    try{await depositAPI("note",{id:row.id,kind,hash:tx.hash,token:prepared.attempt.token,...credentials})}catch{}
    const receipt=await tx.wait()
    if(kind==="publish"&&receipt.status===1)queueAnnouncement(tx.hash)
    const reconciled=await reconcileDeposit(row,kind,tx.hash,credentials)
    setMessage(reconciled.attempt?"Waiting for confirmations. Use Reconcile when ready.":"Transaction recorded.")
    return reconciled
  }catch(err){
    // Do not release an ambiguous broadcast. A rejection before submission or an error
    // before the final action was even requested is safe to release; otherwise recover.
    if(!tx&&(!listingAttempted||err.code===4001||err.code==="ACTION_REJECTED")){
      try{await depositAPI("cancel",{id:row.id,kind,noTransaction:true,...credentials})}catch{}
    }
    throw err
  }finally{window.dispatchEvent(new Event("deposit-refresh"))}
}
export async function submitDeposit({market,owner,item,account,setMessage}){
  const signer=await activeSigner(account)
  setMessage("Sign the immutable deposit terms. This does not transfer the NFT yet.")
  const intent=await signDeposit(signer,{scope:market?"minimart":"raffle",owner,item})
  const {row}=await depositAPI("open",{intent})
  window.dispatchEvent(new Event("deposit-refresh"))
  if(row.state!=="intent"||row.attempt)throw Error("Existing intent found. Reconcile from the deposits panel.")
  return executeDeposit(row,"deposit",account,{intent},setMessage)
}
