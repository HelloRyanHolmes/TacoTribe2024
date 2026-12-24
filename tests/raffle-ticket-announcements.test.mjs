import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {ethers} from "ethers"
import {verifyListing,announcement,dispatchListing,GUAC,RAFFLE} from "../utils/discordAnnouncements.mjs"
const load=kind=>JSON.parse(fs.readFileSync(new URL("./fixtures/tickets-"+kind+".json",import.meta.url),"utf8"))
const iface=new ethers.utils.Interface([
 "function enterGuacRaffle(uint256,uint256)","function declareWinner(uint256)",
 "function fetchActiveRaffles() view returns (tuple(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,string,tuple(address,uint256)[])[])",
 "function owner() view returns (address)"
])
const topic=ethers.utils.id("Transfer(address,address,uint256)")
const guac=log=>log.address.toLowerCase()===GUAC.toLowerCase()&&log.topics[0]===topic
const productionCutoff=99608918, buyer="0x6f51e654c61972e0115a87aa05cd66471b146d8c", owner="0xf07f26f6500b72fefce1243ac75fc77e9c477a9d"
function fixture(kind,mutate=(m,p,v)=>v){
 const {hash,block,data}=load(kind)
 return {hash,block,rpc:async(method,params)=>{
  const key=JSON.stringify([method,params])
  if(!(key in data))throw Error("Unexpected read-only fixture RPC: "+method)
  return mutate(method,params,structuredClone(data[key]))
 }}
}
const proof=({hash,block,rpc})=>verifyListing(hash,rpc,0,32,0,block-1)
const cases={
 octopeeps:{name:"OctoPeeps Kingdoms",id:"2043",remaining:"480",collection:"0xa657e5e2ef8aec8f54d5e136fec40f296425881a",slot:2},
 taco:{name:"Taco Tribe",id:"5309",remaining:"470",collection:"0x47fae0155f418f7355b1ca8e46589811c272a7a8",slot:1}
}
for(const [kind,expected] of Object.entries(cases)){
 test(kind+" historical canonical ticket payment, exact remaining and independent cutoff",async()=>{
  const f=fixture(kind),{hash,block,rpc}=f,result=await proof(f)
  assert.equal(result.status,"verified")
  const l=result.listing
  assert.equal(l.kind,"tickets");assert.equal(l.count,"20")
  assert.equal(l.cost,"40000000000000000000000");assert.equal(l.remaining,expected.remaining)
  assert.equal(l.id,expected.id);assert.equal(l.collection,expected.collection)
  const p=announcement(l),e=p.embeds[0]
  assert.deepEqual(p.allowed_mentions,{parse:[]})
  assert.equal(e.title,"Raffle tickets purchased!")
  assert.ok(e.description.includes(expected.name+" #"+expected.id+" | Buyer 0x6f51...6d8c"))
  assert.deepEqual(e.fields,[
    {name:"Tickets",value:"20",inline:true},
    {name:"Spent",value:"40,000 GUAC",inline:true},
    {name:"Tickets remaining",value:expected.remaining,inline:true}
  ])
  assert.equal(e.image,undefined)
  assert.equal(e.thumbnail.url,"https://dapps.tacotribe.shop/api/discord-art/"+expected.collection+"/"+expected.id)
  assert.ok(e.description.includes("[Enter the raffle](https://dapps.tacotribe.shop/raffle)"))
  assert.ok(e.description.includes(hash))
  assert.ok(!JSON.stringify(p).includes(buyer))
  assert.equal((await verifyListing(hash,rpc,block-1,32,0,0)).status,"ignored")
  assert.equal((await verifyListing(hash,rpc,block-1,32,0,productionCutoff)).status,"ignored")
  assert.equal((await verifyListing(hash,rpc,productionCutoff,32,0,block-1)).status,"verified")
 })
 test(kind+" rejects failed receipt, wrong method/target/count/slot and malformed input",async()=>{
  for(const change of [
    (m,p,v)=>m==="eth_getTransactionReceipt"?{...v,status:"0x0"}:v,
    (m,p,v)=>m==="eth_getTransactionByHash"||m==="eth_getTransactionReceipt"?{...v,to:GUAC}:v,
    (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:"0x12345678"}:v,
    (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:iface.encodeFunctionData("enterGuacRaffle",[expected.slot,0])}:v,
    (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:iface.encodeFunctionData("enterGuacRaffle",[10,20])}:v,
    (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:v.input+"00"}:v,
  ])assert.equal((await proof(fixture(kind,change))).status,"ignored")
 })
 test(kind+" rejects missing or forged payment, wrong buyer, wrong owner, duplicate or removed logs",async()=>{
  const invalid="0x"+"11".repeat(32)
  for(const change of [
   logs=>logs.filter(x=>!guac(x)),
   logs=>logs.map(x=>guac(x)?{...x,data:"0x"+"00".repeat(32)}:x),
   logs=>logs.map(x=>guac(x)?{...x,topics:[x.topics[0],invalid,x.topics[2]]}:x),
   logs=>logs.map(x=>guac(x)?{...x,topics:[x.topics[0],x.topics[1],invalid]}:x),
   logs=>logs.map(x=>guac(x)?{...x,removed:true}:x),
   logs=>logs.map(x=>guac(x)?{...x,transactionHash:invalid}:x),
   logs=>[...logs,...logs.filter(guac)]
  ])assert.equal((await proof(fixture(kind,(m,p,v)=>m==="eth_getTransactionReceipt"?{...v,logs:change(v.logs)}:v))).status,"ignored")
 })
 test(kind+" waits for canonical block, correct position, receipt and 32 confirmations",async()=>{
  for(const change of [
    (m,p,v)=>m==="eth_blockNumber"?ethers.utils.hexValue(load(kind).block+1):v,
    (m,p,v)=>m==="eth_getBlockByNumber"?{...v,hash:"0x"+"00".repeat(32)}:v,
    (m,p,v)=>m==="eth_getTransactionReceipt"?null:v,
    (m,p,v)=>m==="eth_getTransactionReceipt"?{...v,transactionIndex:"0xffff"}:v
  ])assert.equal((await proof(fixture(kind,change))).status,"pending")
 })
}
function mutateBlock(v,change){
 const i=v.transactions.findIndex(t=>t.to?.toLowerCase()!==RAFFLE.toLowerCase())
 assert.ok(i>=0)
 v.transactions[i]={...v.transactions[i],...change}
 return v
}
function mutateRow(v,slot,change){
 const rows=iface.decodeFunctionResult("fetchActiveRaffles",v)[0].map(r=>Array.from(r))
 change(rows[slot]);return iface.encodeFunctionResult("fetchActiveRaffles",[rows])
}
function isPostState(kind,m,p){
 return m==="eth_call"&&p[0].data===iface.getSighash("fetchActiveRaffles")&&p[1]===ethers.utils.hexValue(load(kind).block)
}
test("same-block other ticket purchases, owner activity, uncertain state or contract owner code omit remaining",async()=>{
 const kind="octopeeps"
 for(const change of [
  (m,p,v)=>m==="eth_getBlockByNumber"&&p[1]===true?mutateBlock(v,{to:RAFFLE,input:iface.encodeFunctionData("enterGuacRaffle",[2,1])}):v,
  (m,p,v)=>m==="eth_getBlockByNumber"&&p[1]===true?mutateBlock(v,{from:owner}):v,
  (m,p,v)=>isPostState(kind,m,p)?mutateRow(v,2,row=>{row[3]=row[3].add(1)}):v,
  (m,p,v)=>m==="eth_getCode"?"0x1234":v,
 ]){
  const result=await proof(fixture(kind,change))
  assert.equal(result.status,"verified")
  assert.equal(result.listing.remaining,undefined)
  assert.ok(!announcement(result.listing).embeds[0].fields.some(f=>f.name==="Tickets remaining"))
 }
})
test("same-block lifecycle mutation, changed prize, price, owner and missing buyer/sold increase reject entirely",async()=>{
 const kind="octopeeps"
 for(const change of [
  (m,p,v)=>m==="eth_getBlockByNumber"&&p[1]===true?mutateBlock(v,{to:RAFFLE,input:iface.encodeFunctionData("declareWinner",[2])}):v,
  (m,p,v)=>isPostState(kind,m,p)?mutateRow(v,2,row=>{row[1]=row[1].add(1)}):v,
  (m,p,v)=>isPostState(kind,m,p)?mutateRow(v,2,row=>{row[7]=row[7].add(1)}):v,
  (m,p,v)=>isPostState(kind,m,p)?mutateRow(v,2,row=>{row[3]=row[3].sub(20)}):v,
  (m,p,v)=>isPostState(kind,m,p)?mutateRow(v,2,row=>{row[5]=row[5].sub(20)}):v,
  (m,p,v)=>m==="eth_call"&&p[0].data===iface.getSighash("owner")?iface.encodeFunctionResult("owner",[buyer]):v,
 ])assert.equal((await proof(fixture(kind,change))).status,"ignored")
})
test("ticket notifications deduplicate durably across concurrent hints and replay",async()=>{
 const {listing}=await proof(fixture("octopeeps"))
 let record=null,version=0,sends=0
 const store={read:async()=>record?structuredClone(record):null,
  write:async(path,value,expected)=>{
    if((record?.version||null)!==expected)return false
    record={value:structuredClone(value),version:String(++version)};return true
  }}
 const send=async payload=>{sends++;assert.equal(payload.embeds[0].title,"Raffle tickets purchased!");return {status:"sent",messageId:"123456789012345678"}}
 await Promise.all(Array.from({length:12},()=>dispatchListing(listing,store,send,100)))
 assert.equal((await dispatchListing(listing,store,send,200)).status,"sent")
 assert.equal(sends,1)
})
