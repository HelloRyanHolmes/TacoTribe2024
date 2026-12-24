import { ethers } from "ethers"
import { stakingMethod, verifyStake } from "./stakingAlerts.mjs"
import { delegatedEnvelope, delegatedMintRecipient, delegatedClaimCall, delegationTraceParams, delegatedReceiptType, delegatedRuntimeProof } from "./delegatedClaims.mjs"

export const ORIGIN = "https://dapps.tacotribe.shop"
export const MARKET = "0x9c998aE8f5D156B54163990DDcfE97da242A499B"
export const GUAC = "0x6FE947Ffd91aE3A7C8a6090B692cA2BDeCD30269"
export const STAKING = "0x3Dc1642f53EE8546D2908ecD0D6A31e961f71E3D"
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
  "function owner() view returns (address)",
  "function declareWinner(uint256)",
  "function buyMinimartItem(uint256,uint256)",
  "function fetchEndedRaffles() view returns (tuple(address,uint256,address)[])",
  "function endRaffleIndex() view returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "function name() view returns (string)",
  "function claim(uint256,uint256)",
  "function claimAll(uint256,uint256[])",
  "function enterGuacRaffle(uint256,uint256)"
])
const labels = Object.fromEntries(Object.entries({
  "0x47faE0155F418F7355b1ca8e46589811C272a7a8":"Taco Tribe",
  "0x0c0c19675311323eBB19C44318CE00d53Ff65982":"Doodle Tacos",
  "0x577eFe0525c83D2Bf2f8e9EfB1e41bA3FcB84c86":"Pixel Tacos",
  "0x81c5a21e50F5D1e8cE0008E744285392e07Ed982":"Pixel Doods",
  "0xE0620C9F85a8e13F50cDA8d8306209B25D027D51":"Baby Tacos",
  "0xAdfcdE93709670E2fC8501A5631842A43BF7133F":"Guaco Tribe",
  "0x4c4b675bFc5e9C5AfD3aF683366E627CB527626c":"GUAC vs Sour Cream",
  "0x257963e33fdA191C648704F19c9d23AEFE706855":"Taco Sauce",
  "0x76840d45545c525be93576864288a7e2800144c7":"Pearls"
}).map(([k,v])=>[k.toLowerCase(),v]))
const stakingCollections={
  0:"0x47fae0155f418f7355b1ca8e46589811c272a7a8",
  1:"0x0c0c19675311323ebb19c44318ce00d53ff65982",
  3:"0x577efe0525c83d2bf2f8e9efb1e41ba3fcb84c86",
  4:"0x81c5a21e50f5d1e8ce0008e744285392e07ed982",
  5:"0xe0620c9f85a8e13f50cda8d8306209b25d027d51",
  6:"0xadfcde93709670e2fc8501a5631842a43bf7133f",
  7:"0x4c4b675bfc5e9c5afd3af683366e627cb527626c",
  8:"0x257963e33fda191c648704f19c9d23aefe706855"
}
const done = status => ({status})
const tag = n => ethers.utils.hexValue(n)
const finite = v => Number.isSafeInteger(v) && v >= 0

// Only authoritative RPC values are used, never the browser's supplied pricing or metadata.
export async function verifyListing(hash, rpc, activation, depth=32, claimActivation=0, ticketActivation=0, stakeActivation=0, traceReader=null) {
  const marketEnabled=finite(activation)&&activation>0
  const claimsEnabled=finite(claimActivation)&&claimActivation>0
  const ticketsEnabled=finite(ticketActivation)&&ticketActivation>0
  const stakesEnabled=finite(stakeActivation)&&stakeActivation>0
  if (!isHash(hash) || (!marketEnabled&&!claimsEnabled&&!ticketsEnabled&&!stakesEnabled) || !finite(depth) || depth < 12) return done("ignored")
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
  if(same(tx.to,STAKING)){
    if(stakingMethod(tx.input||tx.data)){
      if(!stakesEnabled||block<stakeActivation)return done("ignored")
      return verifyStake({hash,rpc,tx,receipt,block,head,depth,collections:stakingCollections,labels})
    }
    if(!claimsEnabled||block<claimActivation)return done("ignored")
    return verifyClaim({hash,rpc,tx,receipt,block,head,depth})
  }
  if(delegatedEnvelope(tx)){
    const recipient=delegatedMintRecipient(receipt,GUAC)
    if(!claimsEnabled||block<claimActivation||!recipient||!delegatedReceiptType(tx,receipt))return done("ignored")
    if(number(tx.type)===2&&!same(tx.from,recipient))return done("ignored")
    if(head-block+1<depth)return done("pending")
    const canonical=await rpc("eth_getBlockByNumber",[tag(block),false])
    if(!canonical||!same(canonical.hash,receipt.blockHash))return done("pending")
    let trace,runtime
    try{
      [trace,runtime]=await Promise.all([
        traceReader?traceReader(hash,{tx,receipt}):rpc("debug_traceTransaction",delegationTraceParams(hash)),
        delegatedRuntimeProof(tx,recipient,block,rpc)
      ])
    }catch{return done("pending")}
    if(!trace)return done("pending")
    if(!runtime)return done("ignored")
    const call=delegatedClaimCall({tx,receipt,trace,staking:STAKING,token:GUAC,
      claimSelectors:[iface.getSighash("claim"),iface.getSighash("claimAll")]})
    if(!call)return done("ignored")
    return verifyClaim({hash,rpc,tx,receipt,block,head,depth,claimCall:call,canonicalChecked:true})
  }
  const market=same(tx.to,MARKET)
  if (!market && !same(tx.to,RAFFLE)) return done("ignored")
  const data=tx.input || tx.data
  const methods=market?["setMinimartItem","buyMinimartItem"]:["setRaffleItem","declareWinner","enterGuacRaffle"]
  const method=typeof data==="string" && methods.find(m=>data.toLowerCase().startsWith(iface.getSighash(m)))
  if (!method) return done("ignored")
  if(method==="enterGuacRaffle"){
    if(!ticketsEnabled||block<ticketActivation)return done("ignored")
  }else if(!marketEnabled||block<activation)return done("ignored")
  if (typeof data!=="string" || data.length>8192 || !data.toLowerCase().startsWith(iface.getSighash(method))) return done("ignored")
  let a
  try{
    a=iface.decodeFunctionData(method,data)
    if (iface.encodeFunctionData(method,a).toLowerCase()!==data.toLowerCase()) return done("ignored")
  }catch{return done("ignored")}
  if (head-block+1<depth) return done("pending")
  const canonical=await rpc("eth_getBlockByNumber",[tag(block),false])
  if (!canonical || !same(canonical.hash,receipt.blockHash)) return done("pending")
  if(method==="enterGuacRaffle")return verifyTickets({hash,rpc,tx,receipt,block,a})
  if (method==="declareWinner" || method==="buyMinimartItem") return verifyCompletion({hash,rpc,tx,receipt,block,market,method,a})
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
    blockHash:receipt.blockHash.toLowerCase(),market,collection,id,cost,total,limit,name:await collectionLabel(collection,block,rpc)}}
}


// Contract labels are public on-chain claims, not arbitrary browser metadata.
// Keep Discord text inert, bounded, and fall back if a third-party contract reverts.
async function collectionLabel(collection,block,rpc) {
  if (labels[collection]) return labels[collection]
  try {
    const raw=await rpc("eth_call",[{to:collection,data:iface.encodeFunctionData("name",[])},tag(block)])
    if(typeof raw!=="string"||raw.length>2048)return "NFT"
    const name=iface.decodeFunctionResult("name",raw)[0].trim()
    return /^[A-Za-z0-9][A-Za-z0-9 .,'&+()_-]{0,59}$/.test(name)?name:"NFT"
  }catch{return "NFT"}
}
const transferTopic=ethers.utils.id("Transfer(address,address,uint256)")
const addressTopic=a=>ethers.utils.hexZeroPad(a,32).toLowerCase()
function validLog(log,receipt){
  return log && log.removed!==true && same(log.transactionHash,receipt.transactionHash) &&
    same(log.blockHash,receipt.blockHash) && number(log.blockNumber)===number(receipt.blockNumber)
}
function transfers(receipt,collection,id,seller,recipient) {
  const tokenTopic=ethers.utils.hexZeroPad(ethers.BigNumber.from(id).toHexString(),32).toLowerCase()
  return (receipt.logs||[]).filter(log=>same(log.address,collection)&&
    Array.isArray(log.topics)&&log.topics.length===4&&same(log.topics[0],transferTopic)&&
    same(log.topics[1],addressTopic(seller))&&same(log.topics[2],addressTopic(recipient))&&
    same(log.topics[3],tokenTopic)&&log.data==="0x"&&validLog(log,receipt))
}
async function verifyCompletion({hash,rpc,tx,receipt,block,market,method,a}) {
  const purchase=method==="buyMinimartItem"
  const slot=number(a[purchase?1:0])
  if (!finite(slot)||(!purchase&&slot>=10))return done("ignored")
  const read=async(name,at,to=tx.to,args=[])=>{
    const raw=await rpc("eth_call",[{to,from:tx.from,data:iface.encodeFunctionData(name,args)},tag(at)])
    return iface.decodeFunctionResult(name,raw)[0]
  }
  const fetchName=purchase?"fetchData":"fetchActiveRaffles"
  const [owner,before,after]=await Promise.all([read("owner",block),read(fetchName,block-1),read(fetchName,block)])
  const row=before[slot]
  if(!row||same(row[0],ethers.constants.AddressZero))return done("ignored")
  const collection=str(row[0]).toLowerCase(),id=str(row[1])
  const identity=r=>r&&same(r[0],collection)&&str(r[1])===id
  if(before.filter(identity).length!==1 || after.some(identity))return done("ignored")
  const seller=purchase?str(row[2]).toLowerCase():tx.from.toLowerCase()
  const cost=purchase?str(row[3]):null
  let recipient
  if(purchase) {
    recipient=tx.from.toLowerCase()
    if(BigInt(cost)<=0n||str(a[0])!==cost||same(seller,recipient)||same(seller,ethers.constants.AddressZero))return done("ignored")
    const payments=(receipt.logs||[]).filter(log=>same(log.address,GUAC)&&
      Array.isArray(log.topics)&&log.topics.length===3&&same(log.topics[0],transferTopic)&&
      same(log.topics[1],addressTopic(recipient))&&same(log.topics[2],addressTopic(seller))&&
      /^0x[0-9a-f]{64}$/i.test(log.data)&&ethers.BigNumber.from(log.data).eq(cost)&&validLog(log,receipt))
    if(payments.length!==1)return done("ignored")
  } else {
    if(!same(owner,tx.from)||BigInt(str(row[3]))<=0n)return done("ignored")
    const [oldRows,oldIndex,newRows,newIndex]=await Promise.all([
      read("fetchEndedRaffles",block-1),read("endRaffleIndex",block-1),
      read("fetchEndedRaffles",block),read("endRaffleIndex",block)
    ])
    const next=number(oldIndex)
    if(!newRows.length||oldRows.length!==newRows.length||next>=newRows.length||
      number(newIndex)!==(next+1)%newRows.length)return done("ignored")
    const ended=newRows[next]
    if(!identity(ended)||same(ended[2],ethers.constants.AddressZero))return done("ignored")
    recipient=str(ended[2]).toLowerCase()
    if(!row[9].some(holder=>same(holder[0],recipient)&&BigInt(str(holder[1]))>0n))return done("ignored")
  }
  if (transfers(receipt,collection,id,seller,recipient).length!==1)return done("ignored")
  const [formerly,now]=await Promise.all([
    read("ownerOf",block-1,collection,[id]),read("ownerOf",block,collection,[id])
  ])
  if(!same(formerly,seller)||!same(now,recipient))return done("ignored")
  const check=await rpc("eth_getBlockByNumber",[tag(block),false])
  if(!check||!same(check.hash,receipt.blockHash))return done("pending")
  return {status:"verified",listing:{kind:purchase?"purchase":"winner",hash:hash.toLowerCase(),
    contract:tx.to.toLowerCase(),block,blockHash:receipt.blockHash.toLowerCase(),market,
    collection,id,cost,recipient,name:await collectionLabel(collection,block,rpc)}}
}


// Only explicit claim methods at the pinned staking contract may announce.
// Each NFT claim produces a genuine GUAC ERC20 mint from zero to the tx sender.
// Sum distinct receipt logs with integer arithmetic; never trust the UI estimate.
async function verifyClaim({hash,rpc,tx,receipt,block,head,depth,claimCall=null,canonicalChecked=false}){
  const data=claimCall?claimCall.input:tx.input||tx.data
  const caller=claimCall?claimCall.from:tx.from
  const method=typeof data==="string"&&["claim","claimAll"].find(m=>data.toLowerCase().startsWith(iface.getSighash(m)))
  if(!method||data.length>131200||!ethers.utils.isAddress(caller)||same(caller,ethers.constants.AddressZero))return done("ignored")
  let type,ids
  try{
    const args=iface.decodeFunctionData(method,data)
    if(iface.encodeFunctionData(method,args).toLowerCase()!==data.toLowerCase())return done("ignored")
    type=args[0].toString()
    ids=(method==="claimAll"?args[1]:[args[1]]).map(str)
  }catch{return done("ignored")}
  const collection=stakingCollections[type]
  if(!collection||!ids.length||ids.length>2048||new Set(ids).size!==ids.length)return done("ignored")
  if(head-block+1<depth)return done("pending")
  if(!canonicalChecked){
    const canonical=await rpc("eth_getBlockByNumber",[tag(block),false])
    if(!canonical||!same(canonical.hash,receipt.blockHash))return done("pending")
  }
  const recipient=caller.toLowerCase()
  const logs=(receipt.logs||[]).filter(log=>same(log.address,GUAC)&&Array.isArray(log.topics)&&same(log.topics[0],transferTopic))
  if(logs.length!==ids.length)return done("ignored")
  let sum=ethers.constants.Zero
  const indices=new Set()
  try{
    for(const log of logs){
      if(log.topics.length!==3||!same(log.topics[1],addressTopic(ethers.constants.AddressZero))||
         !same(log.topics[2],addressTopic(recipient))||!/^0x[0-9a-f]{64}$/i.test(log.data)||
         !validLog(log,receipt)||!/^0x[0-9a-f]+$/i.test(log.logIndex))return done("ignored")
      const index=number(log.logIndex)
      if(indices.has(index))return done("ignored")
      indices.add(index)
      sum=sum.add(ethers.BigNumber.from(log.data))
    }
  }catch{return done("ignored")}
  if(sum.isZero()||sum.gt(ethers.constants.MaxUint256))return done("ignored")
  const check=await rpc("eth_getBlockByNumber",[tag(block),false])
  if(!check||!same(check.hash,receipt.blockHash))return done("pending")
  return {status:"verified",listing:{kind:"claim",hash:hash.toLowerCase(),
    contract:STAKING.toLowerCase(),block,blockHash:receipt.blockHash.toLowerCase(),
    collection,recipient,amount:sum.toString(),count:ids.length,
    ...(ids.length===1?{id:ids[0]}:{representativeId:ids[0],candidateIds:ids.slice(0,3)}),name:labels[collection]||"NFT"}}
}
function claimEmbed(l){
  const wallet=l.recipient.slice(0,6)+"..."+l.recipient.slice(-4)
  const one=l.count===1
  const [whole,fraction]=ethers.utils.formatEther(l.amount).split(".")
  const amount=whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+(fraction==="0"?"":"."+fraction)
  const description=l.name+(one?" #"+l.id:"")+" | Wallet "+wallet+"\n"+
    "[Stake your Tacos and claim your GUAC]("+ORIGIN+"/stake) | [PolygonScan](https://polygonscan.com/tx/"+l.hash+")"
  return {allowed_mentions:{parse:[]},embeds:[{
    title:"GUAC claimed!",url:ORIGIN+"/stake",color:0x66bb55,description,
    fields:[
      {name:"GUAC received",value:amount+" GUAC",inline:true},
      {name:"NFTs included",value:String(l.count),inline:true}
    ],
    thumbnail:{url:ORIGIN+"/api/discord-art/"+l.collection+"/"+(one?l.id:l.representativeId)},
    footer:{text:"Taco Tribe - confirmed on Polygon"}
  }]}
}


// The raffle currently emits no ticket event; require the canonical transaction,
// exact GUAC payment, and matching pre/post prize and buyer ticket state.
async function verifyTickets({hash,rpc,tx,receipt,block,a}){
  if(a[0].gte(10)||a[1].isZero()||!ethers.utils.isAddress(tx.from))return done("ignored")
  const slot=number(a[0]),count=a[1],buyer=tx.from.toLowerCase()
  const read=async(name,at)=>{
    const raw=await rpc("eth_call",[{to:RAFFLE,from:tx.from,data:iface.encodeFunctionData(name,[])},tag(at)])
    return iface.decodeFunctionResult(name,raw)[0]
  }
  const [before,after,oldOwner,owner,full]=await Promise.all([
    read("fetchActiveRaffles",block-1),read("fetchActiveRaffles",block),
    read("owner",block-1),read("owner",block),
    rpc("eth_getBlockByNumber",[tag(block),true])
  ])
  if(!full||!same(full.hash,receipt.blockHash)||!Array.isArray(full.transactions))return done("pending")
  // Pin this exact transaction at its canonical block position. Other state-changing
  // raffle calls in the same block make prize identity ambiguous: fail closed.
  const index=number(tx.transactionIndex)
  const canonicalTx=full.transactions[index]
  if(number(receipt.transactionIndex)!==index||!canonicalTx||
      !same(canonicalTx.hash,hash)||!same(canonicalTx.to,RAFFLE)||
      !same(canonicalTx.from,buyer)||!same(canonicalTx.input||canonicalTx.data,tx.input||tx.data)||
      number(canonicalTx.transactionIndex)!==index)return done("pending")
  const others=full.transactions.filter(t=>same(t.to,RAFFLE)&&!same(t.hash,hash))
  if(others.some(t=>{
    const data=t.input||t.data
    try{
      const args=iface.decodeFunctionData("enterGuacRaffle",data)
      return iface.encodeFunctionData("enterGuacRaffle",args).toLowerCase()!==data.toLowerCase()
    }catch{return true}
  }))return done("ignored")
  const row=before[slot],next=after[slot]
  if(!row||!next||same(row[0],ethers.constants.AddressZero)||
      !same(oldOwner,owner)||same(owner,ethers.constants.AddressZero)||same(owner,buyer))return done("ignored")
  const collection=str(row[0]).toLowerCase(),id=str(row[1])
  const identity=r=>r&&same(r[0],collection)&&str(r[1])===id
  if(!identity(next)||before.filter(identity).length!==1||after.filter(identity).length!==1||
      [4,6,7].some(i=>str(row[i])!==str(next[i])))return done("ignored")
  const sold=row[3],soldAfter=next[3],total=row[4],held=row[5],heldAfter=next[5],limit=row[6],unit=row[7]
  if(unit.isZero()||total.isZero()||limit.isZero()||limit.gt(total)||
      sold.add(count).gt(total)||held.add(count).gt(limit)||
      soldAfter.lt(sold.add(count))||heldAfter.lt(held.add(count))||
      soldAfter.gt(total)||heldAfter.gt(limit)||held.gt(sold)||heldAfter.gt(soldAfter)||
      heldAfter.sub(held).gt(soldAfter.sub(sold)))return done("ignored")
  const cost=count.mul(unit)
  if(cost.gt(ethers.constants.MaxUint256))return done("ignored")
  const payments=(receipt.logs||[]).filter(log=>same(log.address,GUAC)&&Array.isArray(log.topics)&&same(log.topics[0],transferTopic))
  if(payments.length!==1)return done("ignored")
  const p=payments[0]
  try{
    if(p.topics.length!==3||!same(p.topics[1],addressTopic(buyer))||
        !same(p.topics[2],addressTopic(owner))||!/^0x[0-9a-f]{64}$/i.test(p.data)||
        !ethers.BigNumber.from(p.data).eq(cost)||!validLog(p,receipt)||number(p.transactionIndex)!==index)return done("ignored")
  }catch{return done("ignored")}
  // Remaining means immediately after THIS purchase, never a later block value.
  // With multiple direct entries, owner activity or unexplained state changes,
  // the exact ordering may be unprovable. Omit that field rather than guess.
  let remaining
  const ownerActivity=full.transactions.some(t=>same(t.from,owner)&&!same(t.hash,hash))
  if(!others.length&&!ownerActivity&&soldAfter.eq(sold.add(count))&&heldAfter.eq(held.add(count))){
    try{
      const [priorCode,postCode]=await Promise.all([
        rpc("eth_getCode",[owner,tag(block-1)]),rpc("eth_getCode",[owner,tag(block)])
      ])
      if(priorCode==="0x"&&postCode==="0x")remaining=total.sub(soldAfter).toString()
    }catch{/* remaining omitted without corroboration */}
  }
  const check=await rpc("eth_getBlockByNumber",[tag(block),false])
  if(!check||!same(check.hash,receipt.blockHash))return done("pending")
  return {status:"verified",listing:{kind:"tickets",hash:hash.toLowerCase(),contract:RAFFLE.toLowerCase(),
    block,blockHash:receipt.blockHash.toLowerCase(),market:false,collection,id,
    cost:cost.toString(),count:count.toString(),recipient:buyer,remaining,name:await collectionLabel(collection,block,rpc)}}
}
function ticketEmbed(l){
  const wallet=l.recipient.slice(0,6)+"..."+l.recipient.slice(-4)
  const [whole,fraction]=ethers.utils.formatEther(l.cost).split(".")
  const amount=whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+(fraction==="0"?"":"."+fraction)
  const fields=[
    {name:"Tickets",value:l.count,inline:true},
    {name:"Spent",value:amount+" GUAC",inline:true}
  ]
  if(l.remaining!==undefined)fields.push({name:"Tickets remaining",value:l.remaining,inline:true})
  const description=l.name+" #"+l.id+" | Buyer "+wallet+"\n"+
    "[Enter the raffle]("+ORIGIN+"/raffle) | [PolygonScan](https://polygonscan.com/tx/"+l.hash+")"
  return {allowed_mentions:{parse:[]},embeds:[{title:"Raffle tickets purchased!",url:ORIGIN+"/raffle",color:0xfacc14,description,fields,
    thumbnail:{url:ORIGIN+"/api/discord-art/"+l.collection+"/"+l.id},footer:{text:"Taco Tribe - confirmed on Polygon"}}]}
}

function stakeEmbed(l){
  const wallet=l.recipient.slice(0,6)+"..."+l.recipient.slice(-4)
  return {allowed_mentions:{parse:[]},embeds:[{
    title:l.count===1?"NFT staked!":"NFTs staked!",url:ORIGIN+"/stake",color:0x66bb55,
    description:l.name+(l.count===1?" #"+l.representativeId:"")+" | "+l.count+" NFT"+(l.count===1?"":"s")+"\n"+
      "Wallet: ["+wallet+"](https://polygonscan.com/address/"+l.recipient+")\n"+
      "[Stake your NFTs]("+ORIGIN+"/stake) | [PolygonScan](https://polygonscan.com/tx/"+l.hash+")",
    thumbnail:{url:ORIGIN+"/api/discord-art/"+l.collection+"/"+l.representativeId},
    footer:{text:"Taco Tribe - confirmed on Polygon"}
  }]}
}
export function announcement(listing) {
  if(listing.kind==="stake")return stakeEmbed(listing)
  if(listing.kind==="tickets")return ticketEmbed(listing)
  if(listing.kind==="claim")return claimEmbed(listing)
  const {market,collection,id,cost,total,limit,hash}=listing
  const url=ORIGIN+(market?"/minimart":"/raffle")
  const title=listing.kind==="winner"?"Taco Tribe raffle winner":listing.kind==="purchase"?"Mini Mart NFT sold":(market?"New Mini Mart listing":"New Taco Tribe raffle")
  const name=(labels[collection]||listing.name||"NFT")+" #"+id
  const fields=[
    {name:"NFT",value:name,inline:false}
  ]
  if(listing.kind)fields.push({name:listing.kind==="winner"?"Winner":"Buyer",value:listing.recipient,inline:false})
  if(listing.kind!=="winner")fields.push({name:listing.kind==="purchase"?"Price paid":market?"Price":"Ticket price",value:ethers.utils.formatEther(cost)+" GUAC",inline:true})
  if (!market&&!listing.kind) fields.push({name:"Total tickets",value:total,inline:true},{name:"Per wallet",value:limit,inline:true})
  fields.push({name:"Collection contract",value:"\`"+collection+"\`"},
    {name:"Links",value:"[View "+(market?"Mini Mart":"raffle")+"]("+url+") | [OpenSea](https://opensea.io/item/polygon/"+collection+"/"+id+") | [PolygonScan](https://polygonscan.com/tx/"+hash+")"})
  return {allowed_mentions:{parse:[]},embeds:[{title,url,color:0xfacc14,fields,
    image:{url:ORIGIN+"/api/discord-art/"+collection+"/"+id},footer:{text:"Taco Tribe - confirmed on Polygon"}}]}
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

export async function sendDiscord(url,payload,fetcher=fetch,attachment=null) {
  let endpoint
  try{
    endpoint=new URL(url)
    if (endpoint.origin!=="https://discord.com" || !/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(endpoint.pathname) ||
       endpoint.search || endpoint.hash || endpoint.username || endpoint.password) return {status:"failed"}
    endpoint.searchParams.set("wait","true")
  }catch{return {status:"failed"}}
  // Upload the verified bounded PNG with the message. Discord no longer has
  // to fetch a remote artwork URL after the post has been accepted.
  const options={method:"POST",redirect:"error",signal:AbortSignal.timeout(6000)}
  if(attachment){
    const form=new FormData()
    form.set("payload_json",JSON.stringify(payload))
    form.set("files[0]",new Blob([attachment.bytes],{type:"image/png"}),attachment.filename)
    options.body=form
  }else{
    options.headers={"Content-Type":"application/json"}
    options.body=JSON.stringify(payload)
  }
  const response=await fetcher(endpoint,options)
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
