"use client"

import {useEffect,useState} from "react"
import {activeSigner} from "../utils/activeSigner"
import {accessText,authorized,proposalId,sessionLength} from "../utils/inbox.mjs"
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
  const key="taco-inbox-"+owner.toLowerCase()
  const [auth,setAuth]=useState(null)
  const [rows,setRows]=useState([])
  const [pending,setPending]=useState(null)
  const [error,setError]=useState("")
  const [revision,refresh]=useState(0)
  const retry=()=>refresh(n=>n+1)

  useEffect(()=>{
    if(contributor)return
    try{
      const saved=JSON.parse(sessionStorage.getItem(key))
      if(authorized(saved,owner))setAuth(saved)
      else sessionStorage.removeItem(key)
    }catch{}
  },[key,owner,contributor])

  useEffect(()=>{
    if(contributor)return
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
        const result=await request(scope,auth?"list":"status",{auth})
        if(stopped)return
        if(auth){
          const context={market,target,owner}
          const proposals=result.hashes.map(hash=>{
            const verified=verifyProposal(hash,context)
            return {...verified,hash,id:proposalId(verified,context)}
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

  async function unlock(){
    const signer=await activeSigner(account)
    const expires=Date.now()+sessionLength
    const signature=await signer.signMessage(accessText(owner,expires))
    const next={signature,expires}
    if(!authorized(next,owner))throw Error("Connect the owner wallet.")
    try{sessionStorage.setItem(key,JSON.stringify(next))}catch{}
    setPending(null)
    setAuth(next)
  }
  async function archive(id){
    await request(scope,"archive",{auth,id})
    setRows(old=>old.filter(row=>row.id!==id))
    retry()
  }
  return {unlocked:!!auth,pending,rows,error,retry,unlock,archive,
    submit:hash=>request(scope,"submit",{hash})}
}
