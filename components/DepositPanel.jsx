"use client"
import {useEffect,useRef,useState} from "react"
import {activeSigner} from "../utils/activeSigner"
import {accessText,authorized,sessionLength} from "../utils/inbox.mjs"
import {contributorAddress} from "../utils/proposals.mjs"
import {same,openSea} from "../utils/listingActions.mjs"
import {depositAPI,executeDeposit,reconcileDeposit,savedDepositHash} from "../utils/depositClient"
import styles from "./ListingManager.module.css"

export default function DepositPanel({account,market}){
  const contributor=same(account,contributorAddress),scope=market?"minimart":"raffle"
  const [auth,setAuth]=useState(null),[rows,setRows]=useState([]),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false)
  const [hashes,setHashes]=useState({})
  const loading=useRef(false)
  const storageKey=(contributor?"taco-mine-":"taco-inbox-")+account.toLowerCase()
  useEffect(()=>{
    function sync(){try{
      const a=JSON.parse(sessionStorage.getItem(storageKey))
      if(authorized(a,account,contributor))setAuth(old=>old?.signature===a.signature?old:a)
      else setAuth(null)
    }catch{}}
    sync()
    window.addEventListener("proposal-auth-refresh",sync)
    return()=>window.removeEventListener("proposal-auth-refresh",sync)
  },[storageKey,account,contributor])
  async function load(a=auth){
    if(!a)return
    if(!authorized(a,account,contributor)){setAuth(null);setRows([]);return}
    if(loading.current)return
    loading.current=true
    try{
      const data=await depositAPI("list",{scope,account,auth:a})
      setRows(data.rows)
      const pending=data.rows.find(r=>r.attempt?.hash&&(!contributor||r.attempt.kind==="deposit"))
      if(pending){
        try{
          const updated=await reconcileDeposit(pending,pending.attempt.kind,pending.attempt.hash,{auth:a})
          setRows(old=>old.map(r=>r.id===updated.id?updated:r))
        }catch{/* pending or unavailable; manual reconciliation remains available */}
      }
    }catch(err){setMsg(err.message)}finally{loading.current=false}
  }
  useEffect(()=>{
    if(!auth)return
    let active=true
    const refresh=()=>{if(active&&!document.hidden)void load(auth)}
    refresh();window.addEventListener("deposit-refresh",refresh);window.addEventListener("focus",refresh)
    const timer=setInterval(refresh,30000)
    return()=>{active=false;clearInterval(timer);window.removeEventListener("deposit-refresh",refresh);window.removeEventListener("focus",refresh)}
  },[auth,scope,account])
  async function run(fn){
    if(busy)return
    setBusy(true);setMsg("")
    try{await fn()}catch(e){setMsg(e.message||"Action interrupted. Reconcile before trying again.")}
    finally{setBusy(false);await load()}
  }
  async function unlock(){
    const signer=await activeSigner(account),expires=Date.now()+sessionLength
    const a={expires,signature:await signer.signMessage(accessText(account,expires,contributor))}
    if(!authorized(a,account,contributor))throw Error("Wrong wallet.")
    try{sessionStorage.setItem(storageKey,JSON.stringify(a))}catch{}
    setAuth(a)
    window.dispatchEvent(new Event("proposal-auth-refresh"))
  }
  const kinds={intent:"deposit",deposited:"publish",rejected:"return"}
  const labels={intent:"Awaiting contributor transfer",deposited:"Received — review before publishing",rejected:"Rejected — return pending",published:"Published",returned:"Returned",cancelled:"Cancelled without transfer"}
  return <details className={styles.panel}><summary>{contributor?"My NFT deposits":"Received NFT deposits / recovery"}</summary>
    <div className={styles.content}>
      {!auth?<button disabled={busy} onClick={()=>run(unlock)}>Unlock deposits (free message)</button>:<>
        <button onClick={()=>run(()=>load())} disabled={busy}>Refresh deposits</button>
        {!rows.length&&<p>No deposit records yet.</p>}
        {rows.map(row=>{
          const kind=row.attempt?.kind||kinds[row.state]||(row.state==="cancelled"?"deposit":null),local=kind?savedDepositHash(row.id,kind):""
          const previous=row.attempt?.hash||local||""
          const hash=hashes[row.id]??previous
          const canAct=kind&&(contributor?kind==="deposit":kind!=="deposit")
          // Either party can reconcile their own action. Original recipients can reconcile
          // a contributor deposit using the immutable signed intent already in the row.
          const canReconcile=kind&&(canAct||(!contributor&&kind==="deposit"))
          const creds={auth}
          return <article key={row.id}>
            <h3>{labels[row.state]}</h3>
            <a href={openSea(row.item.collection,row.item.id)} target="_blank" rel="noopener noreferrer">NFT #{row.item.id}</a>
            <p>{row.item.collection}</p><p>{row.item.price} GUAC{market?"":" per ticket; "+row.item.total+" tickets, "+row.item.limit+" per wallet"}</p>
            <p>Original recipient: <code>{row.owner}</code></p>
            <p>Signed terms cannot be edited. The recipient owns the NFT after transfer. Mini Mart sale GUAC goes to the current owner.</p>
            {row.depositTx&&<p><a href={"https://polygonscan.com/tx/"+row.depositTx} target="_blank" rel="noopener noreferrer">Deposit receipt</a></p>}
            {row.publishTx&&<p><a href={"https://polygonscan.com/tx/"+row.publishTx} target="_blank" rel="noopener noreferrer">Publication receipt</a></p>}
            {row.returnTx&&<p><a href={"https://polygonscan.com/tx/"+row.returnTx} target="_blank" rel="noopener noreferrer">Return receipt</a></p>}
            {row.state==="intent"&&row.expires<=Date.now()&&<p>Intent expired. Do not transfer. Recover any transfer already made below.</p>}
            {canAct&&row.state!=="cancelled"&&!row.attempt&&!previous&&!(kind==="deposit"&&row.expires<=Date.now())&&<button disabled={busy} onClick={()=>run(()=>executeDeposit(row,kind,account,{auth},setMsg))}>{kind==="deposit"?"Transfer NFT to original recipient":kind==="publish"?"Accept & publish signed terms":"Return NFT to contributor"}</button>}
            {!contributor&&row.state==="deposited"&&!row.attempt&&!previous&&<button disabled={busy} onClick={()=>run(async()=>{if(window.confirm("Reject this deposit? You must then sign a separate return transfer."))await depositAPI("reject",{id:row.id,auth})})}>Reject / return</button>}
            {contributor&&row.state==="intent"&&!row.attempt&&!previous&&<button disabled={busy} onClick={()=>run(async()=>{
              if(window.confirm("Confirm you checked wallet activity and have not submitted a transfer. Cancel this unsent intent?"))await depositAPI("abandon",{id:row.id,auth,noTransaction:true})
            })}>Cancel unsent intent</button>}
            {row.attempt&&<p>Action in progress. Do not send twice.</p>}
            {canReconcile&&<div><label>Reconcile {kind} transaction hash
              <input value={hash} placeholder="0x..." onChange={e=>setHashes(h=>({...h,[row.id]:e.target.value.trim()}))}/></label>
              <button disabled={busy||!/^0x[0-9a-f]{64}$/i.test(hash)} onClick={()=>run(async()=>{const next=await reconcileDeposit(row,kind,hash,creds);setMsg(next.attempt?"Waiting for confirmed Polygon receipt.":"Receipt reconciled.");setHashes(h=>({...h,[row.id]:""}))})}>Verify receipt</button>
            </div>}
            {canAct&&row.attempt&&!previous&&<button disabled={busy} onClick={()=>run(async()=>{
              if(window.confirm("Only continue after checking wallet history and confirming you never sent a transaction for this action. Release interrupted action?"))await depositAPI("cancel",{id:row.id,kind,auth,noTransaction:true})
            })}>Release interrupted action (no transaction sent)</button>}
          </article>
        })}
      </>}
      <div role="status">{msg}</div>
    </div>
  </details>
}
