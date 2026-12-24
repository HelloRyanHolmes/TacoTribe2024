"use client"
import { useEffect, useRef, useState } from "react"
import { ethers } from "ethers"
import { activeSigner } from "../utils/activeSigner"
import { polygonReads } from "../utils/polygonReads"
import { contractAdds } from "../utils/contractAdds"
import raffleABI from "../utils/newAbis/raffleabi"
import marketABI from "../utils/newAbis/minimartabi"
import { maxRaffles, inventory, nftABI, openSea, openSeaFields, parseListing, ownerTerms, planAction, same } from "../utils/listingActions.mjs"
import Art from "./UI/CollectionArt"
import { nftKey } from "../utils/gallery.mjs"
import { verifyProposal, contributorAddress } from "../utils/proposals.mjs"
import ProposalStatus from "./ProposalStatus"
import useProposalInbox from "./useProposalInbox"
import WalletGallery from "./WalletGallery"
import DepositPanel from "./DepositPanel"
import { submitDeposit } from "../utils/depositClient"
import { queueAnnouncement } from "../utils/announcementClient"
import styles from "./ListingManager.module.css"

const labels = {
  approve:"Approve this NFT", setMinimartItem:"List NFT", setRaffleItem:"Create raffle",
  unListItem:"Unlist NFT", declareWinner:"Declare winner", deleteRaffle:"Delete raffle"
}

function contracts(market, provider) {
  const raffle = new ethers.Contract(contractAdds.raffle, raffleABI, provider)
  const shop = new ethers.Contract(contractAdds.minimart, marketABI, provider)
  return market ? {app:shop, other:raffle} : {app:raffle, other:shop}
}

export default function ListingManager({account, market, contributor, owner}) {
  const title = market ? "MiniMart" : "Taco Raffle"
  const currency = "GUAC"
  const [incoming,setIncoming] = useState(null)
  const [sent,setSent] = useState(false)
  const [rows,setRows] = useState(null)
  const [draft,setDraft] = useState(null)
  const [review,setReview] = useState(null)
  const [message,setMessage] = useState("")
  const [hash,setHash] = useState("")
  const [busy,setBusy] = useState(false)
  const [pending,setPending] = useState(false)
  const [showGallery,setShowGallery] = useState(false)
  const [picked,setPicked] = useState(null)
  const [manual,setManual] = useState(false)
  const [url,setUrl] = useState("")
  const linked = url.trim() ? openSeaFields(url) : null
  const invalidLink = !!url.trim() && !linked
  const lock = useRef(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])

  async function run(work) {
    if (lock.current || pending) return
    lock.current = true
    setBusy(true)
    setMessage("")
    try { await work() }
    catch (err) {
      const rejected = err.code === 4001 || err.code === "ACTION_REJECTED"
      setMessage(rejected ? "Request cancelled." : err.code ? "Could not complete the request. Check Polygon, the NFT and the transaction status before retrying." : err.message)
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const reload = () => run(async () => {
    setReview(null)
    setRows(await inventory(contracts(market,polygonReads()).app,market,account))
  })

  async function checkDraft(item,provider) {
    const {app,other}=contracts(market,provider)
    const nft=new ethers.Contract(item.collection,nftABI,provider)
    if (!same(account,contributorAddress) || !same(await app.owner(),owner)) throw Error("Wallet or contract owner changed.")
    if (!same(await nft.ownerOf(item.id),account)) throw Error("This wallet does not own the selected NFT.")
    const listed=await Promise.all([inventory(app,market,account),inventory(other,!market,account)])
    if(listed.flat().some(row=>nftKey(row)===nftKey(item)))throw Error("This NFT is already listed.")
  }

  async function prepare(action,item,provider) {
    if(contributor)throw Error("Only the contract owner can publish.")
    const {app,other} = contracts(market,provider)
    const nft = new ethers.Contract(item.collection,nftABI,provider)
    const plan = await planAction({app,other,nft,market,account,action,item})
    return {plan, target:plan.method === "approve" ? nft : app}
  }

  async function inspect(action,item,proposalHash) {
    if(contributor){
      if(action!=="create")throw Error("Only new proposals are available.")
      await checkDraft(item,polygonReads())
      setSent(false)
      setReview({item,action,plan:{method:"proposal"}})
      return
    }
    setHash("")
    setReview(null)
    const {plan} = await prepare(action,item,polygonReads())
    setReview({item,action,plan,proposalHash})
  }

  function submit(event) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    if(!manual && !picked && !url.trim()) {setMessage("Choose a wallet NFT first.");return}
    if(picked)form.url=openSea(picked.collection,picked.id)
    run(() => inspect("create",parseListing(form,market)))
  }

  async function confirm() {
    const {item,action,plan:expected,proposalHash} = review
    if(proposalHash){
      const original=verifyProposal(proposalHash,{market,target:destination,owner})
      if(!incoming || incoming.hash!==proposalHash || JSON.stringify(original.item)!==JSON.stringify(incoming.item))
        throw Error("The proposal changed. Reopen it before publishing.")
      const allowed=incoming.id ? ownerTerms(original.item,item,market) : original.item
      if(JSON.stringify(allowed)!==JSON.stringify(item))throw Error("Invalid proposal terms.")
    }
    const signer = await activeSigner(account)
    if(contributor){
      await checkDraft(item,signer.provider)
      if(!live.current)return
      await submitDeposit({market,owner,item,account,setMessage})
      if(live.current)setSent(true)
      return
    }
    if(action==="create"){
      setMessage("Checking deposit reservations. If needed, sign a free inbox access message first.")
      await inbox.assertManual(item)
    }
    const {plan,target} = await prepare(action,item,signer.provider)
    if (JSON.stringify(plan) !== JSON.stringify(expected)) {
      setReview(null)
      throw Error("Contract state changed. Review the action again.")
    }
    const {method,args} = plan
    const contract = target.connect(signer)
    await contract.callStatic[method](...args)
    if(proposalHash && incoming?.id)await inbox.requireOpen(proposalHash)
    if (!live.current || !same(await signer.getAddress(),account)) return
    await activeSigner(account)
    if (!live.current) return
    setMessage("Confirm in your wallet on Polygon.")
    const tx = await contract[method](...args)
    setPending(true)
    setHash(tx.hash)
    setMessage("Waiting for confirmation on Polygon…")
    let receipt
    try { receipt = await tx.wait() }
    catch {
      throw Error("Confirmation unavailable. Check the transaction on PolygonScan and refresh before retrying.")
    }
    if (receipt.status === 1 && (method === "setMinimartItem" || method === "setRaffleItem" || method === "declareWinner")) queueAnnouncement(receipt.transactionHash || tx.hash)
    if (!live.current) return
    if (!receipt.status) throw Error("Transaction failed. Check the receipt.")
    setPending(false)
    setReview(null)
    if (method === "approve") {
      const next = await prepare(action,item,signer.provider)
      if (next.plan.method === "approve") throw Error("Approval not yet visible. Review the NFT again.")
      setReview({item,action,plan:next.plan,proposalHash})
      setMessage("Approval confirmed. Review the separate listing transaction.")
    } else {
      setMessage("Confirmed. Refreshing listings…")
      if(incoming?.id && proposalHash===incoming.hash){
        try{await inbox.archive(incoming.id,tx.hash)}
        catch{
          setIncoming(null)
          setMessage("Listing confirmed. Refresh listings and archive the proposal manually.")
          return
        }
      }
      window.location.reload()
    }
  }

  function summary(item) {
    const {collection,id,price,total,sold,limit} = item
    return <div className={styles.summary}>
      <Art key={collection+id} address={collection} id={id} tokenId={id} alt={"NFT #"+id} name={"NFT #"+id} className={styles.art} />
      <div><a target="_blank" rel="noopener noreferrer" href={openSea(collection,id)}>NFT #{id} ↗</a>
        <p>{collection}</p>
        <strong>{price} {currency}{!market && " per ticket"}</strong>
        {!market && <p>{sold !== undefined ? sold+" of " : ""}{total} tickets{sold !== undefined && " sold"} · {limit} per wallet</p>}
      </div>
    </div>
  }

  const destination = market ? contractAdds.minimart : contractAdds.raffle
  const inbox=useProposalInbox({account,market,owner,contributor,target:destination})
  const selected=inbox.rows.find(row=>row.id===incoming?.id)
  const received=row=>!inbox.error && row.expires>Date.now() && inbox.custody[row.id]==="received"
  const receivedCount=contributor?0:inbox.rows.filter(received).length

  const editLabel=market?"Edit price":"Edit raffle settings"
  const editing=draft && incoming?.hash===draft.hash
  function editTerms(row,item){
    setMessage("")
    setReview(null)
    setIncoming(row)
    setDraft({hash:row.hash,item})
  }

  function reviewTerms(event){
    event.preventDefault()
    const fields=Object.fromEntries(new FormData(event.currentTarget))
    run(async()=>{
      const original=verifyProposal(incoming.hash,{market,target:destination,owner})
      const item=ownerTerms(original.item,fields,market)
      await inbox.requireOpen(incoming.hash)
      await inspect("create",item,incoming.hash)
      setDraft(null)
    })
  }

  function receipt(row){
    if(!row || row.expires<=Date.now())return <p>Proposal closed or expired.</p>
    if(inbox.error)return <p>Inbox unavailable. Refresh before publishing.</p>
    const status=inbox.custody[row.id]
    if(received(row))return <div className={styles.received}>
      <strong>NFT received</strong>
      <button disabled={busy || pending} onClick={()=>editTerms(row,row.item)}>{editLabel}</button>
      <button disabled={busy || pending} onClick={()=>run(async()=>{
        setIncoming(row)
        await inbox.requireOpen(row.hash)
        await inspect("create",row.item,row.hash)
      })}>{market?"Publish to MiniMart":"Publish raffle"}</button>
    </div>
    if(status==="contributor")return <p>{row.requested?"NFT requested. Waiting for transfer.":"Contributor holds this NFT."}</p>
    if(status==="other")return <p>Neither wallet holds this NFT.</p>
    return <p>{status==="unknown"?"Could not verify ownership. Refresh to retry.":"Checking ownership on Polygon..."}</p>
  }

  useEffect(()=>{
    if(!incoming || incoming.hash!==draft?.hash)setDraft(null)
  },[incoming,draft?.hash])
  useEffect(()=>{
    if(!inbox.unlocked && incoming?.id && !busy){
      setIncoming(null)
      setReview(null)
    }
  },[inbox.unlocked,incoming,busy])
  useEffect(()=>{
    if(contributor)return
    function readLink(){
      const hash=window.location.hash
      if(!hash.startsWith("#proposal=")){setIncoming(null);return}
      try{
        const proposal=verifyProposal(hash,{market,target:destination,owner})
        setIncoming({...proposal,hash})
      }catch{setIncoming({invalid:true})}
    }
    readLink()
    window.addEventListener("hashchange",readLink)
    return ()=>window.removeEventListener("hashchange",readLink)
  },[market,destination,owner,contributor])

  return <details className={styles.panel} onToggle={e=>{
    if (e.currentTarget.open) {setShowGallery(true); if(rows === null) reload()}
  }}>
    <summary>{contributor?"Propose a listing / My proposals":incoming?"Review proposal":"Manage "+title}{contributor && !inbox.error && inbox.rows.some(row=>row.requested && !row.closed) && " (NFT requested)"}{!contributor && inbox.pending && (receivedCount?" ("+receivedCount+" received)":" (Pending proposals)")}</summary>
    <div className={styles.content}>
      <DepositPanel account={account} market={market} />
      <p>Polygon · {contributor?"Contributor":"Owner"} wallet {account.slice(0,6)}…{account.slice(-4)}</p>
      {contributor && !review && <section>
        <h3>My legacy proposals</h3>
        {!inbox.unlocked ? <>
          <p>Sign a free message to see your {title} proposals for one hour. Wait for a signed owner request before sending any NFT.</p>
          <button disabled={busy} onClick={()=>run(inbox.unlock)}>View my proposals</button>
        </> : <>
          <p>Updates every minute. Proposals stay visible until their seven-day expiry.</p>
          <button onClick={inbox.retry}>Refresh proposals</button>
          {inbox.error ? <p role="alert">{inbox.error} Do not send.</p> :
            inbox.pending===null ? <p>Checking proposals...</p> :
            !inbox.rows.length ? <p>No recent proposals.</p> :
            inbox.rows.map(row=><article key={row.id}>
              <strong>Originally proposed terms</strong>
              {summary(row.item)}
              <p>Expires {new Date(row.expires).toLocaleString()}</p>
              <ProposalStatus account={account} run={run} busy={busy} row={row} owner={owner} check={inbox.check} />
            </article>)}
        </>}
      </section>}
      {!contributor && !incoming && !review && <section>
        <h3>Proposal inbox</h3>
        {inbox.error && <p role="alert">{inbox.error} <button onClick={inbox.retry}>Retry</button></p>}
        {!inbox.error && inbox.pending===null && <p>Checking for proposals...</p>}
        {!inbox.error && inbox.pending===false && <p>No pending proposals.</p>}
        {!inbox.unlocked && !inbox.error && <>
          <p>Sign a free message to read and archive proposals for one hour.</p>
          <button disabled={busy} onClick={()=>run(inbox.unlock)}>Unlock inbox / manual listing checks</button>
        </>}
        {inbox.unlocked && <>
          <p>Ownership updates every minute. Review the terms before confirming publication in your wallet.</p>
          <button disabled={busy} onClick={inbox.retry}>Refresh proposals</button>
          {inbox.rows.map(row=><article key={row.id}>
            {summary(row.item)}
            {receipt(row)}
            <button disabled={busy} onClick={()=>{setMessage("");setIncoming(row)}}>
              Review NFT #{row.item.id}
            </button>
          </article>)}
        </>}
      </section>}
      {incoming && !review && <section>
        {incoming.invalid ? <p>Invalid or expired proposal. Ask for a new submission.</p> : <>
          <h3>Signed {title} proposal</h3>
          <p>From {contributorAddress}</p>
          {summary(incoming.item)}
          <p>Expires {new Date(incoming.expires).toLocaleString()}</p>
          {editing && <form key={draft.hash} onSubmit={reviewTerms}>
            <fieldset disabled={busy || pending}>
              <legend>{editLabel}</legend>
              <p>These changes apply to publication only. The signed proposal above stays unchanged.</p>
              <label>{market?"Listing price":"Ticket price"} (GUAC)
                <input name="price" inputMode="decimal" defaultValue={draft.item.price} required />
              </label>
              {!market && <div className={styles.grid}>
                <label>Total tickets<input name="total" inputMode="numeric" defaultValue={draft.item.total} required /></label>
                <label>Limit per wallet<input name="limit" inputMode="numeric" defaultValue={draft.item.limit} required /></label>
              </div>}
              <button type="submit">Review changes</button>
              <button type="button" onClick={()=>{setDraft(null);setMessage("")}}>Discard changes</button>
            </fieldset>
          </form>}
          {incoming.id && !editing && <>
            {receipt(selected)}
            <button disabled={busy} onClick={inbox.retry}>Refresh ownership</button>
          </>}
          {!editing && selected && !selected.requested && !inbox.error && inbox.custody[selected.id]==="contributor" &&
            <div>
              <p>Sign a request to tell the contributor to send this NFT to your owner wallet. This does not publish the listing.</p>
              <button disabled={busy || !!inbox.error} onClick={()=>run(async()=>{
                await inbox.ask(incoming)
                setMessage("Request sent to My proposals.")
              })}>Request NFT from contributor</button>
            </div>}
          {!incoming.id && <button disabled={busy} onClick={()=>run(()=>inspect("create",incoming.item,incoming.hash))}>Check ownership and review</button>}
        </>}
        <button disabled={busy} onClick={()=>{window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);setIncoming(null);setMessage("")}}>{incoming.id?"Back to inbox":"Dismiss"}</button>
        {incoming.id && <button disabled={busy} onClick={()=>run(async()=>{
          if(!window.confirm("Archive this proposal without publishing?"))return
          await inbox.archive(incoming.id)
          setIncoming(null)
        })}>Archive proposal</button>}
      </section>}
      <form onSubmit={submit} hidden={!!review || !!incoming}>
        {!market && rows && <p role="status">{rows.length} of {maxRaffles} raffles active{rows.length>=maxRaffles ? ". Finish one before adding another." : ""}</p>}
        <fieldset disabled={busy || pending || (!market && rows?.length>=maxRaffles)}>
          <legend>{market ? "New listing" : "New raffle"}</legend>
          {picked ? <>
            <div className={styles.summary}>
              <Art key={nftKey(picked)} address={picked.collection} id={picked.id} tokenId={picked.id} alt={picked.name} name={picked.name} className={styles.art}/>
              <div>{picked.name} #{picked.id}<p>{picked.collection}</p></div>
            </div>
            <button type="button" onClick={()=>setPicked(null)}>Change NFT</button>
          </> : <>
            <label>OpenSea Polygon link
              <input name="url" value={url} onChange={e=>{setUrl(e.target.value);setMessage("");setManual(false)}}
                placeholder="Paste an OpenSea Polygon item link" aria-invalid={invalidLink} />
            </label>
            {invalidLink && <p role="alert">Use a Polygon item link with a contract address and token ID.</p>}
            {(manual || linked) && <div key={manual?"manual":"linked"} className={styles.grid}>
              <label>NFT contract<input name="collection" required readOnly={!!linked} value={linked?.collection} placeholder="0x…" /></label>
              <label>Token ID<input name="id" inputMode="numeric" required readOnly={!!linked} value={linked?.id} placeholder="0" /></label>
            </div>}
            <button type="button" onClick={()=>{setManual(!manual && !url.trim());setUrl("");setMessage("")}}>
              {manual || url.trim()?"Choose from wallet":"Enter contract manually"}
            </button>
            {!manual && !url.trim() && !incoming && showGallery && <WalletGallery contributor={contributor} account={account} market={market} listed={rows||[]}
              onPick={item=>{setPicked(item);setMessage("")}}/>}
          </>}
          <div className={styles.grid}>
            {!market && <>
              <label>Total tickets<input name="total" inputMode="numeric" required /></label>
              <label>Limit per wallet<input name="limit" inputMode="numeric" required /></label>
            </>}
            <label>{market ? "Price" : "Price per ticket"} ({currency})<input name="price" required inputMode="decimal" /></label>
          </div>
          <button disabled={invalidLink}>Review {contributor ? "proposal" : market ? "listing" : "raffle"}</button>
        </fieldset>
      </form>
      {review && <section>
        <h3>{contributor?"Review proposal":labels[review.plan.method]}</h3>
        {review.proposalHash && incoming?.id && <>
          <p>Contributor proposed {incoming.item.price} GUAC{!market && " per ticket, "+incoming.item.total+" tickets, "+incoming.item.limit+" per wallet"}.</p>
          <strong>Terms to publish</strong>
        </>}
        {summary(review.item)}
        {review.proposalHash && incoming?.id &&
          <button disabled={busy || pending} onClick={()=>editTerms(incoming,review.item)}>{editLabel}</button>}
        <p>{title} contract</p><p>{destination}</p>
        {review.plan.method === "approve" && <p>Allow this contract to transfer only the NFT above. Listing requires a second confirmation. Approval remains if you stop here.</p>}
        {review.action === "winner" && <p>This will finalize the raffle and award the NFT. This cannot be undone.</p>}
        {review.action === "delete" && <p>This permanently removes the empty raffle.</p>}
        {contributor && <>
          <p>Sign immutable terms, then separately confirm the NFT transfer to the contract owner on Polygon. The recipient becomes the NFT owner; Mini Mart sale proceeds go to the current owner. Return requires the original recipient to sign another transfer. This does not publish the NFT yet.</p>
          <p>Exact recipient: <code>{owner}</code>. Check this address in your wallet. Never send twice; use My NFT deposits to reconcile a submitted transaction.</p>
          {sent && <p role="status">Deposit action submitted. Check confirmation and status in My NFT deposits.</p>}
        </>}
        {(!contributor || !sent) && <button disabled={busy || pending} onClick={()=>run(confirm)}>{contributor?"Sign terms & transfer NFT":labels[review.plan.method]+" in wallet"}</button>}
        <button disabled={busy || pending} onClick={()=>{setReview(null);setMessage("");setSent(false)}}>{contributor&&sent?"Done":"Cancel"}</button>
      </section>}
      <div role="status">{message || (busy && "Checking Polygon…")}</div>
      {hash && <a target="_blank" rel="noopener noreferrer" href={"https://polygonscan.com/tx/"+hash}>View transaction ↗</a>}
      {!review && !contributor && !incoming && <section>
        <h3>{market ? "Current listings" : "Active raffles"}</h3>
        <button disabled={busy || pending} onClick={reload}>Refresh</button>
        {rows?.length === 0 && <p>No active listings.</p>}
        {rows?.map(item=><article key={item.index}>
          {!market && <h4>Raffle {item.index+1}</h4>}
          {summary(item)}
          {market ? <button disabled={busy} onClick={()=>run(()=>inspect("unlist",item))}>Review unlisting</button> :
            item.sold === "0" ? <button disabled={busy} onClick={()=>run(()=>inspect("delete",item))}>Review deletion</button> :
            <button disabled={busy} onClick={()=>run(()=>inspect("winner",item))}>Review winner draw</button>}
        </article>)}
      </section>}
    </div>
  </details>
}
