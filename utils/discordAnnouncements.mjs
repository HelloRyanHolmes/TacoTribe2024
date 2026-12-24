import { ethers } from "ethers"

export const ORIGIN = "https://dapps.tacotribe.shop"
export const MARKET = "0x9c998aE8f5D156B54163990DDcfE97da242A499B"
export const RAFFLE = "0xB55fe6F51E47a691173879A7d47d4F71Ec80a73B"
export const isHash = v => typeof v === "string" && /^0x[a-f0-9]{64}$/i.test(v)
const same = (a,b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase()
const number = v => ethers.BigNumber.from(v).toNumber()
const str = v => String(v)
const iface = new ethers.utils.Interface([
  "function setMinimartItem(address,uint256,uint256)",
  "function setRaffleItem(uint256,address,uint256,string,uint256,uint256,uint256)",
  "function fetchData() view returns (tuple(address,uint256,address,uint256)[])",
  "function fetchActiveRaffles() view returns (tuple(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,string,tuple(address,uint256)[])[])",
  "function owner() view returns (address)"
])
const labels = Object.fromEntries(Object.entries({
  "0x47faE0155F418F7355b1ca8e46589811C272a7a8":"Taco Tribe",
  "0x0c0c19675311323eBB19C44318CE00d53Ff65982":"Doodle Tacos",
  "0x577eFe0525c83D2Bf2f8e9EfB1e41bA3FcB84c86":"Pixel Tacos",
  "0x81c5a21e50F5D1e8cE0008E744285392e07Ed982":"Pixel Doods",
  "0xE0620C9F85a8e13F50cDA8d8306209B25D027D51":"Baby Tacos",
  "0xAdfcdE93709670E2fC8501A5631842A43BF7133F":"Guaco Tribe",
  "0x4c4b675bFc5e9C5AfD3aF683366E627CB527626c":"GUAC vs Sour Cream",
  "0x257963e33fdA191C648704F19c9d23AEFE706855":"Taco Sauce"
}).map(([k,v])=>[k.toLowerCase(),v]))
const done = status => ({status})
const tag = n => ethers.utils.hexValue(n)
const finite = v => Number.isSafeInteger(v) && v >= 0

// Only authoritative RPC values are used, never the browser's supplied pricing or metadata.
export async function verifyListing(hash, rpc, activation, depth=32) {
  if (!isHash(hash) || !finite(activation) || activation < 1 || !finite(depth) || depth < 12) return done("ignored")
  const [chain,tx,receipt,headHex] = await Promise.all([
    rpc("eth_chainId",[]), rpc("eth_getTransactionByHash",[hash]),
    rpc("eth_getTransactionReceipt",[hash]), rpc("eth_blockNumber",[])
  ])
  if (number(chain)!==137) throw Error("Wrong chain")
  if (!tx || !receipt) return done("pending")
  if (!same(tx.hash,hash) || !same(receipt.transactionHash,hash) ||
      !same(tx.to,receipt.to) || !same(tx.from,receipt.from) || !same(tx.blockHash,receipt.blockHash) ||
      number(tx.blockNumber)!==number(receipt.blockNumber) || number(receipt.status)!==1) return done("ignored")
  const block=number(receipt.blockNumber), head=number(headHex)
  if (block < activation) return done("ignored")
  const market=same(tx.to,MARKET)
  if (!market && !same(tx.to,RAFFLE)) return done("ignored")
  const method=market?"setMinimartItem":"setRaffleItem"
  const data=tx.input || tx.data
  if (typeof data!=="string" || data.length>8192 || !data.toLowerCase().startsWith(iface.getSighash(method))) return done("ignored")
  let a
  try{
    a=iface.decodeFunctionData(method,data)
    if (iface.encodeFunctionData(method,a).toLowerCase()!==data.toLowerCase()) return done("ignored")
  }catch{return done("ignored")}
  if (head-block+1<depth) return done("pending")
  const canonical=await rpc("eth_getBlockByNumber",[tag(block),false])
  if (!canonical || !same(canonical.hash,receipt.blockHash)) return done("pending")
  const collection=str(a[market?0:1]).toLowerCase(), id=str(a[market?1:4]), cost=str(a[market?2:6])
  const total=market?null:str(a[5]), limit=market?null:str(a[2])
  const slot=market?null:number(a[0])
  if (same(collection,ethers.constants.AddressZero) || BigInt(cost)<=0n ||
    (!market && (slot>=10 || BigInt(limit)<=0n || BigInt(limit)>BigInt(total)))) return done("ignored")
  const read=async (name,at)=>{
    const raw=await rpc("eth_call",[{to:tx.to,from:tx.from,data:iface.encodeFunctionData(name,[])},tag(at)])
    return iface.decodeFunctionResult(name,raw)[0]
  }
  const fetchName=market?"fetchData":"fetchActiveRaffles"
  const [owner,before,after,current]=await Promise.all([
    read("owner",block),read(fetchName,block-1),read(fetchName,block),read(fetchName,head)
  ])
  const identity=r=>same(r[0],collection)&&str(r[1])===id
  const terms=r=>identity(r)&&str(r[market?3:7])===cost&&
    (market||(str(r[4])===total&&str(r[6])===limit))
  // Require absence before, one exact listing after, and matching active terms
  // now. Ambiguous same-block changes fail closed rather than announcing edits.
  if (!same(owner,tx.from) || before.some(identity) ||
    after.filter(terms).length!==1 || (!market && (!after[slot] || !terms(after[slot]))) ||
    current.filter(terms).length!==1) return done("ignored")
  const check=await rpc("eth_getBlockByNumber",[tag(block),false])
  if (!check || !same(check.hash,receipt.blockHash)) return done("pending")
  return {status:"verified",listing:{hash:hash.toLowerCase(),contract:tx.to.toLowerCase(),block,
    blockHash:receipt.blockHash.toLowerCase(),market,collection,id,cost,total,limit}}
}

export function announcement(listing) {
  const {market,collection,id,cost,total,limit,hash}=listing
  const url=ORIGIN+(market?"/minimart":"/raffle")
  const title=(market?"New Mini Mart listing":"New Taco Tribe raffle")
  const name=(labels[collection]||"NFT")+" #"+id
  const fields=[
    {name:"NFT",value:name,inline:false},
    {name:market?"Price":"Ticket price",value:ethers.utils.formatEther(cost)+" GUAC",inline:true}
  ]
  if (!market) fields.push({name:"Total tickets",value:total,inline:true},{name:"Per wallet",value:limit,inline:true})
  fields.push({name:"Collection contract",value:"\`"+collection+"\`"},
    {name:"Links",value:"[View "+(market?"Mini Mart":"raffle")+"]("+url+") | [OpenSea](https://opensea.io/item/polygon/"+collection+"/"+id+") | [PolygonScan](https://polygonscan.com/tx/"+hash+")"})
  return {allowed_mentions:{parse:[]},embeds:[{title,url,color:0xfacc14,fields,
    image:{url:ORIGIN+"/api/nft-art/"+collection+"/"+id},footer:{text:"Taco Tribe - confirmed on Polygon"}}]}
}

// CAS is required both when creating and when claiming a pending record.
// Never automatically reclaim a sending state: its request may already have succeeded.
export async function dispatchListing(listing,store,send,now=Date.now()) {
  const path="announcements/v1/137/"+listing.contract+"/"+listing.hash+".json"
  let record=await store.read(path)
  if (!record) {
    if (!await store.write(path,{status:"queued",listing,attempts:0},null)) return done("pending")
    record=await store.read(path)
    if (!record) return done("pending")
  }
  if (record.value.status==="sent") return done("sent")
  if (record.value.status==="sending"||record.value.status==="quarantined") return done("quarantined")
  if (record.value.status==="failed") return done("failed")
  if (record.value.status!=="queued") return done("quarantined")
  if (record.value.listing.blockHash!==listing.blockHash) return done("quarantined")
  if (record.value.nextAt>now) return done("pending")
  const claimed={...record.value,status:"sending",attempts:record.value.attempts+1,claimedAt:now}
  if (!await store.write(path,claimed,record.version)) return done("pending")
  const lock=await store.read(path)
  if (!lock || lock.value.status!=="sending" || lock.value.claimedAt!==now || lock.value.attempts!==claimed.attempts) return done("quarantined")
  let outcome
  try{outcome=await send(announcement(listing))}catch{outcome={status:"quarantined"}}
  let next={...claimed,status:"quarantined"}
  if (outcome.status==="sent" && /^\d{10,25}$/.test(outcome.messageId)) next={...claimed,status:"sent",messageId:outcome.messageId}
  if (outcome.status==="retry") next=claimed.attempts>=5?{...claimed,status:"failed"}:
    {...claimed,status:"queued",nextAt:now+Math.max(1000,Math.min(300000,outcome.retryMs||5000))}
  if (outcome.status==="failed") next={...claimed,status:"failed"}
  // If save fails, durable "sending" record prevents duplicate posts.
  if (!await store.write(path,next,lock.version)) return done("quarantined")
  return done(next.status==="queued"?"pending":next.status)
}

export async function sendDiscord(url,payload,fetcher=fetch) {
  let endpoint
  try{
    endpoint=new URL(url)
    if (endpoint.origin!=="https://discord.com" || !/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(endpoint.pathname) ||
       endpoint.search || endpoint.hash || endpoint.username || endpoint.password) return {status:"failed"}
    endpoint.searchParams.set("wait","true")
  }catch{return {status:"failed"}}
  const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),
    redirect:"error",signal:AbortSignal.timeout(6000)})
  if (response.status===429) {
    let seconds=Number(response.headers?.get("retry-after"))
    try{seconds=Number((await response.json()).retry_after)||seconds}catch{}
    return {status:"retry",retryMs:Number.isFinite(seconds)?seconds*1000:5000}
  }
  if ([400,401,403,404].includes(response.status)) return {status:"failed"}
  if (!response.ok) return {status:"quarantined"}
  const result=await response.json()
  return {status:"sent",messageId:result.id}
}

// Best-effort, bounded per-instance protection. Blob CAS remains the ONLY durable dedupe.
// Same hash coalesces across concurrent requests; cache avoids repeated reads for terminal
// results. Arbitrary random hashes still require a deployment-level WAF/rate-limit policy.
export function makeHintGuard({clock=Date.now,maxInflight=4,burst=8,windowMs=5000,maxCache=256}={}){
  const inflight=new Map(),cached=new Map()
  let starts=[]
  return async (hash,work)=>{
    const key=hash.toLowerCase(),now=clock()
    const hit=cached.get(key)
    if(hit&&hit.until>now)return hit.status
    if(hit)cached.delete(key)
    if(inflight.has(key))return inflight.get(key)
    starts=starts.filter(t=>now-t<windowMs)
    if(inflight.size>=maxInflight||starts.length>=burst)return "pending"
    starts.push(now)
    const task=Promise.resolve().then(work).then(status=>{
      if(cached.size>=maxCache)cached.delete(cached.keys().next().value)
      cached.set(key,{status,until:clock()+(status==="pending"?4000:60000)})
      return status
    }).finally(()=>inflight.delete(key))
    inflight.set(key,task)
    return task
  }
}