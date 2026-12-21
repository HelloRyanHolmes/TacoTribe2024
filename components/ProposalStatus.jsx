"use client"

import {useEffect,useRef,useState} from "react"
import {same} from "../utils/listingActions.mjs"
import {activeSigner} from "../utils/activeSigner"
import {sendRequestedNFT} from "../utils/sendRequestedNFT.mjs"
import {polygonReads} from "../utils/polygonReads"

export default function ProposalStatus({row,owner,account,check,busy,run}){
  const [result,setResult]=useState(null)
  const [loading,setLoading]=useState(false)
  const [expired,setExpired]=useState(false)
  const [message,setMessage]=useState("")
  const [hash,setHash]=useState("")
  const current=useRef(false)
  const key="taco-transfer-137-"+row.id
  function saved(){
    try{
      const value=localStorage.getItem(key)
      if(/^0x[a-f0-9]{64}$/i.test(value))return value
    }catch{}
    return ""
  }
  function remember(value){
    try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key)}catch{}
    setHash(value)
  }
  useEffect(()=>{
    setHash(saved())
    current.current=row.requested && !row.closed
    const clear=()=>setResult(null)
    document.addEventListener("visibilitychange",clear)
    const timer=setTimeout(()=>setExpired(true),Math.max(0,row.expires-Date.now()))
    return ()=>{
      current.current=false
      clearTimeout(timer)
      document.removeEventListener("visibilitychange",clear)
    }
  },[row.expires,row.requested,row.closed,key])
  useEffect(()=>{
    if(!result || result.state!=="requested")return
    const timer=setTimeout(()=>setResult(null),45000)
    return ()=>clearTimeout(timer)
  },[result])

  async function verify(review=false){
    setLoading(true)
    setResult(null)
    setMessage("")
    try{
      const next=await check(row.id)
      if(next.state==="requested" && !same(next.owner,owner))throw Error()
      const previous=hash || saved()
      if(previous && next.state==="requested"){
        const receipt=await polygonReads().getTransactionReceipt(previous)
        if(receipt?.status===0)remember("")
        else{
          setHash(previous)
          setMessage("A transfer was submitted. Check PolygonScan before taking further action.")
          return
        }
      }
      if(!document.hidden)setResult(next.state==="requested" && !review ? {state:"ready"} : next)
    }catch{setResult({state:"failed"})}
    finally{setLoading(false)}
  }

  async function send(){
    setMessage("Checking Polygon and the signed request...")
    setResult(null)
    let tx
    try{
      tx=await sendRequestedNFT({row,owner,account,check,activeSigner,
        isCurrent:()=>current.current && !document.hidden && !hash && !saved()})
    }catch(err){
      setMessage(err.code===4001 || err.code==="ACTION_REJECTED" ?
        "Transfer cancelled." : "Could not confirm submission. Check wallet activity and refresh the request before retrying.")
      return
    }
    remember(tx.hash)
    setMessage("Transfer submitted. Waiting for Polygon confirmation.")
    try{
      const receipt=await tx.wait()
      if(receipt.status===0){
        remember("")
        setMessage("Transfer failed. Check the request before retrying.")
        return
      }
      if(current.current)await verify()
    }catch{
      setMessage("Confirmation unavailable. Check PolygonScan or refresh the transfer status.")
    }
  }

  if(row.closed)return row.tx?
    <p>Marked published · <a href={"https://polygonscan.com/tx/"+row.tx} target="_blank" rel="noopener noreferrer">View transaction</a></p>:
    <p>Archived by owner. Do not send.</p>
  if(expired)return <p>Expired. Do not send.</p>
  if(!row.requested)return <p>Awaiting review. Do not send.</p>
  return <div aria-live="polite">
    <strong>Owner requested this NFT</strong>
    {result?.state==="requested" && !hash && <>
      <p>Transfer NFT #{row.item.id} on Polygon to the contract owner</p>
      <code>{owner}</code>
      <p>Check the NFT and full address in your wallet. This transfer is permanent and costs network gas. Publication is separate.</p>
      <button disabled={busy || loading} onClick={()=>run(send)}>Confirm in wallet</button>
      <button disabled={busy || loading} onClick={()=>setResult(null)}>Cancel transfer</button>
    </>}
    {result?.state==="received" && <p>Received by owner. Awaiting publication. Do not send again.</p>}
    {result?.state==="other" && <p>Neither wallet holds this NFT. Do not send.</p>}
    {result?.state==="failed" && <p>Verification failed. Do not send. Refresh proposals.</p>}
    {message && <p>{message}</p>}
    {hash && <p><a href={"https://polygonscan.com/tx/"+hash} target="_blank" rel="noopener noreferrer">View transfer on PolygonScan</a></p>}
    {result?.state==="ready" && <p>Request verified. You still hold this NFT.</p>}
    {result?.state!=="requested" && <>
      {!hash && (!result || result.state==="ready") &&
        <button disabled={loading || busy} onClick={()=>verify(true)}>Send NFT</button>}
      <button disabled={loading || busy} onClick={()=>verify()}>
        {loading?"Checking Polygon...":"Check transfer status"}
      </button>
    </>}
  </div>
}
