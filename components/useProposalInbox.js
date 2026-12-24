"use client"

import {useEffect,useState} from "react"
import {ethers} from "ethers"
import {polygonReads} from "../utils/polygonReads"
import {same,nftABI} from "../utils/listingActions.mjs"
import {contributorAddress} from "../utils/proposals.mjs"
import {activeSigner} from "../utils/activeSigner"
import {accessText,authorized,proposalId,sessionLength,requestText,validRequest} from "../utils/inbox.mjs"
import {verifyProposal} from "../utils/proposals.mjs"

async function request(scope,action,fields={}){
  const response=await fetch("/api/proposals",{
    method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({scope,action,...fields}),signal:AbortSignal.timeout(30000)
  })
  const data=await response.json()
  if(!response.ok)throw Object.assign(Error(data.error||"Inbox unavailable."),{status:response.status})
  return data
}

export default function useProposalInbox({market,owner,account,contributor,target}){
  const scope=market?"minimart":"raffle"
  const identity=contributor?account:owner
  const key=(contributor?"taco-mine-":"taco-inbox-")+identity.toLowerCase()
  const [auth,setAuth]=useState(null)
  const [rows,setRows]=useState([])
  const [pending,setPending]=useState(null)
  const [error,setError]=useState("")
  const [revision,refresh]=useState(0)
  const retry=()=>refresh(n=>n+1)

  useEffect(()=>{
    function sync(){
      try{
        const saved=JSON.parse(sessionStorage.getItem(key))
        if(authorized(saved,identity,contributor))setAuth(old=>old?.signature===saved.signature?old:saved)
        else{sessionStorage.removeItem(key);setAuth(null)}
      }catch{}
    }
    sync()
    window.addEventListener("proposal-auth-refresh",sync)
    return()=>window.removeEventListener("proposal-auth-refresh",sync)
  },[key,identity,contributor])

  useEffect(()=>{
    if(contributor && !auth)return
    let stopped=false, loading=false
    function lock(){
      try{sessionStorage.removeItem(key)}catch{}
      setRows([])
      setAuth(null)
    }
    async function update(){
      if(auth && auth.expires<=Date.now()){lock();return}
      if(loading || document.hidden)return
      loading=true
      try{
        const result=await request(scope,auth?(contributor?"mine":"list"):"status",{auth})
        if(stopped)return
        if(auth){
          const context={market,target,owner}
          const proposals=result.hashes.map((hash,index)=>{
            const verified=verifyProposal(hash,context)
            const {signature,closed,tx}=result.states[index]
            const requested=!!signature && validRequest(signature,verified,context)
            return {...verified,hash,id:proposalId(verified,context),requested,closed,tx}
          })
          setRows(proposals)
          setPending(proposals.length>0)
        }else setPending(result.pending)
        setError("")
      }catch(err){
        if(stopped)return
        if(err.status===401)lock()
        setError("Could not refresh proposals.")
      }finally{loading=false}
    }
    update()
    const timer=setInterval(update,60000)
    const expiry=auth && setTimeout(lock,Math.max(0,auth.expires-Date.now()))
    window.addEventListener("focus",update)
    document.addEventListener("visibilitychange",update)
    return ()=>{
      stopped=true
      clearInterval(timer)
      clearTimeout(expiry)
      window.removeEventListener("focus",update)
      document.removeEventListener("visibilitychange",update)
    }
  },[scope,auth,market,target,owner,contributor,revision])

  const [custody,setCustody]=useState({})
  useEffect(()=>{
    if(contributor || !auth || error || !rows.length){setCustody({});return}
    let stopped=false
    let index=0
    async function worker(){
      while(!stopped && index<rows.length){
        const row=rows[index++]
        let state="unknown"
        try{
          const nft=new ethers.Contract(row.item.collection,nftABI,polygonReads())
          const holder=await nft.ownerOf(row.item.id)
          state=same(holder,owner)?"received":same(holder,contributorAddress)?"contributor":"other"
        }catch{}
        if(!stopped)setCustody(old=>({...old,[row.id]:state}))
      }
    }
    setCustody({})
    for(let n=0;n<Math.min(4,rows.length);n++)worker()
    return ()=>{stopped=true}
  },[rows,owner,auth,contributor,error])

  async function requireOpen(hash){
    const latest=await request(scope,"list",{auth})
    if(!latest.hashes.includes(hash))throw Error("Proposal closed or expired. Refresh the inbox.")
    verifyProposal(hash,{market,target,owner})
  }

  async function unlock(){
    const signer=await activeSigner(account)
    const expires=Date.now()+sessionLength
    const signature=await signer.signMessage(accessText(identity,expires,contributor))
    const next={signature,expires}
    if(!authorized(next,identity,contributor))throw Error("Reconnect the correct wallet.")
    try{sessionStorage.setItem(key,JSON.stringify(next))}catch{}
    setPending(null)
    setAuth(next)
    window.dispatchEvent(new Event("proposal-auth-refresh"))
    return next
  }
  async function ask(row){
    const signer=await activeSigner(account)
    const signature=await signer.signMessage(requestText(row,{market,target,owner}))
    await request(scope,"request",{auth,id:row.id,signature})
    retry()
  }
  async function archive(id,tx){
    await request(scope,"archive",{auth,id,tx})
    setRows(old=>old.filter(row=>row.id!==id))
    retry()
  }
  return {unlocked:!!auth,pending,rows,error,retry,unlock,archive,ask,custody,requireOpen,
    assertManual:async item=>{
      const session=authorized(auth,identity,contributor)?auth:await unlock()
      const response=await fetch("/api/deposits",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({action:"manual",scope,auth:session,collection:item.collection,tokenId:item.id}),signal:AbortSignal.timeout(30000)})
      const data=await response.json()
      if(!response.ok||!data.allowed)throw Error(data.error||"Could not verify deposit reservations.")
    },
    check:id=>request(scope,"check",{auth,id}),
    submit:async hash=>{await request(scope,"submit",{hash});retry()}}
}
