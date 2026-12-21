"use client"

import {useEffect,useState} from "react"
import {same} from "../utils/listingActions.mjs"

export default function ProposalStatus({row,owner,check}){
  const [result,setResult]=useState(null)
  const [loading,setLoading]=useState(false)
  const [expired,setExpired]=useState(false)
  useEffect(()=>{
    const clear=()=>setResult(null)
    document.addEventListener("visibilitychange",clear)
    const timer=setTimeout(()=>setExpired(true),Math.max(0,row.expires-Date.now()))
    return ()=>{
      clearTimeout(timer)
      document.removeEventListener("visibilitychange",clear)
    }
  },[row.expires])
  useEffect(()=>{
    if(!result)return
    const timer=setTimeout(()=>setResult(null),45000)
    return ()=>clearTimeout(timer)
  },[result])

  async function verify(){
    setLoading(true)
    setResult(null)
    try{
      const next=await check(row.id)
      if(next.state==="requested" && !same(next.owner,owner))throw Error()
      if(!document.hidden)setResult(next)
    }catch{setResult({state:"failed"})}
    finally{setLoading(false)}
  }

  if(row.closed)return row.tx?
    <p>Marked published · <a href={"https://polygonscan.com/tx/"+row.tx} target="_blank" rel="noopener noreferrer">View transaction</a></p>:
    <p>Archived by owner. Do not send.</p>
  if(expired)return <p>Expired. Do not send.</p>
  if(!row.requested)return <p>Awaiting review. Do not send.</p>
  return <div aria-live="polite">
    <strong>Owner requested this NFT</strong>
    {result?.state==="requested" && <>
      <p>Send only this NFT on Polygon to the verified owner below. Check the full address in your wallet. If a transfer is pending, do not send again.</p>
      <code>{owner}</code>
    </>}
    {result?.state==="received" && <p>Received by owner. Awaiting publication. Do not send again.</p>}
    {result?.state==="other" && <p>Neither wallet holds this NFT. Do not send.</p>}
    {result?.state==="failed" && <p>Verification failed. Do not send. Refresh proposals.</p>}
    {!result && <p>Check ownership and destination before sending.</p>}
    <button disabled={loading} onClick={verify}>{loading?"Checking Polygon...":"Check transfer status"}</button>
  </div>
}
