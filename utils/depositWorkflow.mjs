import {ethers} from "ethers"
import {same,parseListing,openSea} from "./listingActions.mjs"
import {contributorAddress} from "./proposals.mjs"
import {authorized,inboxTargets} from "./inbox.mjs"

export const depositPath="inbox/deposits-v1.json"
export const depositDuration=7*86400000
const terminal=["published","returned","cancelled"]
const hashPattern=/^0x[0-9a-f]{64}$/i
const idPattern=/^0x[0-9a-f]{64}$/i
const addr=v=>ethers.utils.getAddress(v)
const key=item=>item.collection.toLowerCase()+":"+item.id
const fail=(status,message)=>{throw Object.assign(Error(message),{status})}
const now=()=>Date.now()
const check=(ok,msg="Deposit unavailable.")=>{if(!ok)fail(409,msg)}
const publicRow=({signature,...row})=>row
export function intentText({scope,owner,item,expires,nonce}){
  return ["Taco Tribe NFT deposit intent | dapps.tacotribe.shop","Polygon (137)",
    "Contributor: "+contributorAddress.toLowerCase(),"Recipient: "+owner.toLowerCase(),
    "Listing contract: "+inboxTargets[scope].toLowerCase(),
    "NFT: "+item.collection.toLowerCase()+" #"+item.id,
    "GUAC "+(scope==="minimart"?"price":"per ticket")+": "+item.price,
    ...(scope==="raffle"?["Total tickets: "+item.total,"Limit per wallet: "+item.limit]:[]),
    "Submitting a separate wallet transfer gives ownership to the recipient. Mini Mart sale proceeds go to the current owner. Return requires recipient's separate signed transfer.",
    "This message does not itself authorize a transfer, approval or listing.",
    "Expires: "+new Date(expires).toISOString(),"Nonce: "+nonce].join("\n")
}
export async function signDeposit(signer,{scope,owner,item}){
  if(!same(await signer.getAddress(),contributorAddress))throw Error("Connect contributor wallet.")
  const intent={scope,owner:addr(owner),item,expires:now()+depositDuration,nonce:ethers.utils.hexlify(ethers.utils.randomBytes(32))}
  return {...intent,signature:await signer.signMessage(intentText(intent))}
}
export function verifyIntent(raw,expired=false){
  if(!raw || !Object.hasOwn(inboxTargets,raw.scope)||!Number.isSafeInteger(raw.expires)||
    (!expired&&raw.expires<=now())||raw.expires>now()+depositDuration+300000||!idPattern.test(raw.nonce)||typeof raw.signature!=="string")throw Error("Invalid deposit intent")
  const owner=addr(raw.owner)
  if(same(owner,ethers.constants.AddressZero)||same(owner,contributorAddress))throw Error("Invalid recipient")
  const item=parseListing({...raw.item,url:""},raw.scope==="minimart")
  const intent={scope:raw.scope,owner,item,expires:raw.expires,nonce:raw.nonce}
  if(!same(ethers.utils.verifyMessage(intentText(intent),raw.signature),contributorAddress))throw Error("Invalid signature")
  return {...intent,signature:raw.signature,id:ethers.utils.id(intentText(intent))}
}
export function actorAuthorized(row,body,kind){
  if(kind==="deposit"){
    try{if(body.intent && verifyIntent(body.intent,true).id===row.id)return true}catch{}
    return authorized(body.auth,contributorAddress,true)
  }
  return authorized(body.auth,row.owner)
}
const expectedKind=(row,kind)=>kind==="deposit"?row.state==="intent":
  kind==="publish"?row.state==="deposited":kind==="return"?row.state==="rejected":false
export async function depositRequest(body,store){
  const {action,scope,id,kind,hash}=body||{}
  if(!["open","list","prepare","note","proof","cancel","reject","abandon","manual"].includes(action))fail(400,"Invalid deposit request.")
  if(action==="manual"){
    if(!Object.hasOwn(inboxTargets,scope))fail(400,"Invalid scope.")
    const currentOwner=await store.contractOwner(inboxTargets[scope])
    if(!authorized(body.auth,currentOwner))fail(401,"Unlock the existing owner inbox before publishing a manual listing.")
    let item
    try{item=parseListing({collection:body.collection,id:body.tokenId,price:"1"},true)}catch{fail(400,"Invalid NFT identity.")}
    const {entries}=await store.read(depositPath)
    check(!entries.some(r=>key(r.item)===key(item)&&!terminal.includes(r.state)),"This NFT is reserved by a signed deposit. Publish it from Received NFT deposits, or use its return workflow.")
    return {allowed:true}
  }
  let intent
  if(action==="open"){
    try{intent=verifyIntent(body.intent)}catch{fail(403,"Invalid or expired signed intent.")}
    const owner=await store.contractOwner(inboxTargets[intent.scope])
    check(same(owner,intent.owner),"Contract owner changed.")
    check(same(await store.nftOwner(intent.item),contributorAddress),"Contributor no longer owns NFT.")
    check(!await store.listed(intent.item),"NFT already listed.")
    check(!await store.legacyPending(intent.item),"Existing legacy proposal must be resolved first.")
  }
  if(action==="list"){
    const who=body.account
    if(!ethers.utils.isAddress(who)||!authorized(body.auth,who,same(who,contributorAddress)))fail(401,"Unlock deposits with your own wallet.")
    const {entries}=await store.read(depositPath)
    return {rows:entries.filter(r=>(!scope||r.scope===scope)&&(same(who,contributorAddress)||same(who,r.owner))).map(publicRow)}
  }
  for(let n=0;n<4;n++){
    const {entries,version}=await store.read(depositPath)
    let row, next
    if(action==="open"){
      const found=entries.find(r=>r.id===intent.id)
      if(found)return {row:publicRow(found)}
      check(!entries.some(r=>key(r.item)===key(intent.item)&&!terminal.includes(r.state)),"NFT already has a pending deposit in either collection area.")
      check(entries.length<500,"Deposit ledger capacity reached; contact owner before sending.")
      row={...intent,state:"intent",minBlock:await store.head()+1,createdAt:now()}
      next=[row,...entries]
    }else{
      if(!idPattern.test(id||""))fail(400,"Invalid deposit ID.")
      row=entries.find(r=>r.id===id)
      if(!row)fail(409,"Deposit not found. Do not send.")
      if(action==="abandon"){
        if(!actorAuthorized(row,body,"deposit"))fail(401,"Contributor authorization required.")
        check(row.state==="intent"&&!row.attempt&&body.noTransaction===true,"Reconcile any transfer first.")
        check(same(await store.nftOwner(row.item),contributorAddress)&&!await store.listed(row.item),"NFT custody changed. Reconcile transfer instead.")
        row={...row,state:"cancelled",cancelledAt:now()}
      }else if(action==="reject"){
        if(!actorAuthorized(row,body,"return"))fail(401,"Unlock with the original recipient wallet.")
        check(row.state==="deposited"&&!row.attempt,"Deposit is not available to reject.")
        check(same(await store.nftOwner(row.item),row.owner)&&!await store.listed(row.item),"NFT is not available to return.")
        row={...row,state:"rejected",rejectedAt:now()}
      }else{
        if(!["deposit","publish","return"].includes(kind))fail(400,"Invalid deposit action.")
        if(!actorAuthorized(row,body,kind)&&!(action==="proof"&&kind==="deposit"&&authorized(body.auth,row.owner)))fail(401,"Wallet authorization required.")
        if(action==="proof"){
          // Any matching historical proof can reconcile a recorded intent, even after
          // expiry or browser loss; it cannot change terms or overwrite another action.
          if(row[kind+"Tx"]&&same(row[kind+"Tx"],hash))return {row:publicRow(row)}
          const recoverCancelled=kind==="deposit"&&row.state==="cancelled"&&!entries.some(r=>r.id!==row.id&&key(r.item)===key(row.item)&&!terminal.includes(r.state))
          check(expectedKind(row,kind)||recoverCancelled,"Action no longer available.")
          if(!hashPattern.test(hash||""))fail(400,"Transaction hash required.")
          const proof=await store.proof(row,kind,hash)
          if(proof==="unknown")fail(409,"Transaction is not visible on Polygon. Check the exact wallet hash; nothing was changed.")
          if(proof==="invalid")fail(403,"Transaction does not match this deposit or has not been confirmed.")
          if(proof==="pending"){
            check(!row.attempt?.hash||same(row.attempt.hash,hash),"Another transaction is pending; reconcile it first.")
            row={...row,state:recoverCancelled?"intent":row.state,attempt:{kind,hash,startedAt:row.attempt?.startedAt||now()}}
          }else if(proof==="failed"){
            check(!row.attempt?.hash||same(row.attempt.hash,hash),"Another transaction is pending.")
            row={...row,attempt:null}
          }else if(proof==="confirmed"){
            row={...row,attempt:null,[kind+"Tx"]:hash.toLowerCase(),state:{deposit:"deposited",publish:"published",return:"returned"}[kind],[kind+"At"]:now()}
          }else fail(503,"Verification unavailable.")
        }else if(action==="prepare"){
          check(expectedKind(row,kind),"Action is unavailable.")
          check(!row.attempt,"An action is pending. Reconcile its transaction first.")
          if(kind==="deposit"){
            check(row.expires>now(),"Intent expired. Reconcile any transfer already made; do not send again.")
            check(same(await store.contractOwner(inboxTargets[row.scope]),row.owner),"Recipient no longer owns listing contract.")
            check(same(await store.nftOwner(row.item),contributorAddress),"Contributor no longer owns NFT.")
          }else{
            check(same(await store.nftOwner(row.item),row.owner),"Original recipient does not currently hold the NFT.")
            if(kind==="publish")check(same(await store.contractOwner(inboxTargets[row.scope]),row.owner),"Original recipient no longer owns listing contract; reject and return.")
          }
          check(!await store.listed(row.item),"NFT is already listed in Mini Mart or Raffle.")
          row={...row,attempt:{kind,startedAt:now(),token:ethers.utils.hexlify(ethers.utils.randomBytes(32))}}
        }else if(action==="note"){
          check(row.attempt?.kind===kind&&row.attempt.token===body.token,"Action changed. Reconcile instead.")
          if(!hashPattern.test(hash||""))fail(400,"Transaction hash required.")
          check(!row.attempt.hash||same(row.attempt.hash,hash),"Another transaction is pending.")
          row={...row,attempt:{...row.attempt,hash:hash.toLowerCase()}}
        }else if(action==="cancel"){
          check(row.attempt?.kind===kind&&!row.attempt.hash,"Submitted transaction must be reconciled, not cancelled.")
          // Only release when the signer explicitly confirms no transaction was submitted
          // and current custody/active listing show it did not already complete.
          check(body.noTransaction===true,"Verify wallet activity before releasing an interrupted action.")
          const holder=await store.nftOwner(row.item)
          check(same(holder,kind==="deposit"?contributorAddress:row.owner)&&!await store.listed(row.item),"Custody/listing changed. Reconcile transaction instead.")
          row={...row,attempt:null}
        }
      }
      next=entries.map(r=>r.id===row.id?row:r)
    }
    if(await store.write(depositPath,next,version))return {row:publicRow(row)}
  }
  fail(409,"Deposit changed. Refresh before continuing.")
}

const iface=new ethers.utils.Interface([
  "function safeTransferFrom(address,address,uint256)",
  "function setMinimartItem(address,uint256,uint256)",
  "function setRaffleItem(uint256,address,uint256,string,uint256,uint256,uint256)",
  "function ownerOf(uint256) view returns(address)",
  "function fetchData() view returns(tuple(address,uint256,address,uint256)[])",
  "function fetchActiveRaffles() view returns(tuple(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,string,tuple(address,uint256)[])[])",
  "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)"
])
const tag=n=>ethers.utils.hexValue(n)
const num=v=>ethers.BigNumber.from(v).toNumber()
async function read(rpc,to,method,at,args=[]){
  return iface.decodeFunctionResult(method,await rpc("eth_call",[{to,data:iface.encodeFunctionData(method,args)},at]))[0]
}
export async function activeListing(rpc,item){
  const [m,r]=await Promise.all([read(rpc,inboxTargets.minimart,"fetchData","latest"),read(rpc,inboxTargets.raffle,"fetchActiveRaffles","latest")])
  return [...m,...r].some(t=>same(t[0],item.collection)&&String(t[1])===item.id)
}
export async function verifyDepositProof(rpc,row,kind,hash,depth=12){
  if(!hashPattern.test(hash)||!["deposit","publish","return"].includes(kind))return "invalid"
  const [chain,tx,receipt,head]=await Promise.all([rpc("eth_chainId",[]),rpc("eth_getTransactionByHash",[hash]),rpc("eth_getTransactionReceipt",[hash]),rpc("eth_blockNumber",[])])
  if(num(chain)!==137)throw Error("Wrong chain")
  if(!tx)return "unknown"
  const {item,scope,owner}=row
  const market=scope==="minimart",publishing=kind==="publish"
  const from=kind==="deposit"?contributorAddress:owner,to=kind==="deposit"?owner:contributorAddress
  const dest=publishing?inboxTargets[scope]:item.collection
  const method=publishing?(market?"setMinimartItem":"setRaffleItem"):"safeTransferFrom"
  if(!same(tx.hash,hash)||!same(tx.from,from)||!same(tx.to,dest))return "invalid"
  let a
  try{
    a=iface.decodeFunctionData(method,tx.input)
    if(!same(iface.encodeFunctionData(method,a),tx.input))return "invalid"
    if(!publishing&&(!same(a[0],from)||!same(a[1],to)||String(a[2])!==item.id))return "invalid"
    if(publishing){
      if(!same(a[market?0:1],item.collection)||String(a[market?1:4])!==item.id||
        !a[market?2:6].eq(ethers.utils.parseEther(item.price)))return "invalid"
      if(!market&&(String(a[2])!==item.limit||String(a[5])!==item.total||a[3]!==openSea(item.collection,item.id)))return "invalid"
    }
  }catch{return "invalid"}
  if(!receipt)return "pending"
  if(!same(receipt.transactionHash,hash)||!same(receipt.from,from)||!same(receipt.to,dest)||!same(tx.blockHash,receipt.blockHash))return "invalid"
  const block=num(receipt.blockNumber)
  const canonical=await rpc("eth_getBlockByNumber",[tag(block),false])
  if(!canonical||!same(canonical.hash,receipt.blockHash)||num(tx.blockNumber)!==block||block<row.minBlock)return "invalid"
  if(num(head)-block+1<depth)return "pending"
  if(num(receipt.status)!==1)return "failed"
  if(kind!=="deposit"){
    if(!row.depositTx)return "invalid"
    const deposit=await rpc("eth_getTransactionReceipt",[row.depositTx])
    if(!deposit||num(deposit.status)!==1||num(deposit.blockNumber)>block||
       (num(deposit.blockNumber)===block&&num(deposit.transactionIndex)>=num(receipt.transactionIndex)))return "invalid"
    const depositBlock=await rpc("eth_getBlockByNumber",[deposit.blockNumber,false])
    if(!depositBlock||!same(depositBlock.hash,deposit.blockHash))return "pending"
  }
  if(!publishing){
    const matches=receipt.logs.filter(log=>{
      if(!same(log.address,item.collection)||log.topics.length!==4)return false
      try{const t=iface.parseLog(log);return same(t.args.from,from)&&same(t.args.to,to)&&String(t.args.tokenId)===item.id}catch{return false}
    })
    if(matches.length!==1)return "invalid"
  }else{
    const fetchName=market?"fetchData":"fetchActiveRaffles"
    const other=market?inboxTargets.raffle:inboxTargets.minimart
    const otherMethod=market?"fetchActiveRaffles":"fetchData"
    const [before,after,otherBefore,otherAfter]=await Promise.all([read(rpc,dest,fetchName,tag(block-1)),read(rpc,dest,fetchName,tag(block)),
      read(rpc,other,otherMethod,tag(block-1)),read(rpc,other,otherMethod,tag(block))])
    const match=t=>same(t[0],item.collection)&&String(t[1])===item.id
    const terms=t=>match(t)&&t[market?3:7].eq(ethers.utils.parseEther(item.price))&&(market||(String(t[4])===item.total&&String(t[6])===item.limit))
    if(before.some(match)||after.filter(terms).length!==1||otherBefore.some(match)||otherAfter.some(match))return "invalid"
  }
  const again=await rpc("eth_getBlockByNumber",[tag(block),false])
  return again&&same(again.hash,receipt.blockHash)?"confirmed":"pending"
}
