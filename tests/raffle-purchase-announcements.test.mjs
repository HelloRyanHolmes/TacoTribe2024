import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {ethers} from "ethers"
import {verifyListing,announcement,dispatchListing,GUAC} from "../utils/discordAnnouncements.mjs"

const activation=99608918
const load=kind=>JSON.parse(fs.readFileSync(new URL("./fixtures/announcement-"+kind+".json",import.meta.url),"utf8"))
function fixture(kind,mutate=(m,p,v)=>v){
 const {hash,block,data}=load(kind)
 return {hash,block,rpc:async(method,params)=>{
   const key=JSON.stringify([method,params])
   if(!(key in data))throw Error("Unrecorded read-only fixture RPC")
   return mutate(method,params,structuredClone(data[key]))
 }}
}
const results={
 draw:{kind:"winner",id:"8013",recipient:"0xb1c2af88ed05bf602b6a0c293737fc3a47bbc0cf",title:"Taco Tribe raffle winner"},
 purchase:{kind:"purchase",id:"416",recipient:"0xcf1998b33fe4c6a3675db7ea32f652345a39d864",title:"Mini Mart NFT sold"}
}
for(const [kind,expect] of Object.entries(results)){
 test("historical "+kind+" exact receipt and state verify but activation blocks production replay",async()=>{
   const {hash,block,rpc}=fixture(kind)
   const replay=await verifyListing(hash,rpc,activation)
   assert.equal(replay.status,"ignored")
   const proof=await verifyListing(hash,rpc,block-1)
   assert.equal(proof.status,"verified")
   const l=proof.listing,p=announcement(l)
   assert.equal(l.kind,expect.kind);assert.equal(l.id,expect.id);assert.equal(l.recipient,expect.recipient)
   assert.equal(p.embeds[0].title,expect.title)
   assert.deepEqual(p.allowed_mentions,{parse:[]})
   if(kind==="purchase"){
     assert.equal(l.cost,"15000000000000000000000")
     assert.ok(JSON.stringify(p).includes("15000.0 GUAC"))
   }else assert.ok(!JSON.stringify(p).includes("Ticket price"))
   assert.ok(JSON.stringify(p).includes(expect.recipient))
 })
 test(kind+" rejects missing NFT proof, failed transaction, wrong recipient and wrong token ownership",async()=>{
   for(const mutate of [
     (m,p,v)=>m==="eth_getTransactionReceipt"?{...v,status:"0x0"}:v,
     (m,p,v)=>m==="eth_getTransactionReceipt"?{...v,logs:[]}:v,
     (m,p,v)=>m==="eth_getTransactionReceipt"?{...v,logs:v.logs.map(x=>x.topics.length===4&&x.topics[0]===ethers.utils.id("Transfer(address,address,uint256)")?{...x,topics:[x.topics[0],x.topics[1],"0x"+"00".repeat(32),x.topics[3]]}:x)}:v,
     (m,p,v)=>m==="eth_call"&&p[0].data.startsWith("0x6352211e")?"0x"+"00".repeat(32):v,
     (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:"0x12345678"}:v,
   ]){
      const {hash,block,rpc}=fixture(kind,mutate)
      assert.equal((await verifyListing(hash,rpc,block-1)).status,"ignored")
   }
 })
 test(kind+" waits for confirmation depth and canonical chain",async()=>{
   for(const mutate of [
      (m,p,v)=>m==="eth_blockNumber"?ethers.utils.hexValue(load(kind).block+1):v,
      (m,p,v)=>m==="eth_getBlockByNumber"?{...v,hash:"0x"+"00".repeat(32)}:v,
      (m,p,v)=>m==="eth_getTransactionReceipt"?null:v
   ]){
     const {hash,block,rpc}=fixture(kind,mutate)
     assert.equal((await verifyListing(hash,rpc,block-1)).status,"pending")
   }
 })
}
test("purchase rejects payment missing, wrong value, wrong recipient and duplicate GUAC transfer",async()=>{
 for(const change of [
   logs=>logs.filter(x=>x.address.toLowerCase()!==GUAC.toLowerCase()),
   logs=>logs.map(x=>x.address.toLowerCase()===GUAC.toLowerCase()&&x.topics[0]===ethers.utils.id("Transfer(address,address,uint256)")?{...x,data:"0x"+"00".repeat(32)}:x),
   logs=>logs.map(x=>x.address.toLowerCase()===GUAC.toLowerCase()&&x.topics[0]===ethers.utils.id("Transfer(address,address,uint256)")?{...x,topics:[x.topics[0],x.topics[1],"0x"+"00".repeat(32)]}:x),
   logs=>[...logs,...logs.filter(x=>x.address.toLowerCase()===GUAC.toLowerCase()&&x.topics[0]===ethers.utils.id("Transfer(address,address,uint256)"))]
 ]){
   const {hash,block,rpc}=fixture("purchase",(m,p,v)=>m==="eth_getTransactionReceipt"?{...v,logs:change(v.logs)}:v)
   assert.equal((await verifyListing(hash,rpc,block-1)).status,"ignored")
 }
})
test("draw rejects invalid end cursor and owner",async()=>{
 for(const selector of ["0xbf0d4510","0x8da5cb5b"]){
    const {hash,block,rpc}=fixture("draw",(m,p,v)=>m==="eth_call"&&p[0].data===selector?"0x"+"00".repeat(32):v)
    assert.equal((await verifyListing(hash,rpc,block-1)).status,"ignored")
 }
})
test("winner and sale use independent durable CAS keys; repeated receipts are not reposted",async()=>{
 const records=new Map();let sequence=0,sends=0
 const store={
  read:async path=>records.has(path)?structuredClone(records.get(path)):null,
  write:async(path,value,version)=> {
   if((records.get(path)?.version||null)!==version)return false
   records.set(path,{value:structuredClone(value),version:String(++sequence)});return true
  }
 }
 for(const kind of ["draw","purchase"]){
   const {hash,block,rpc}=fixture(kind)
   const {listing}=await verifyListing(hash,rpc,block-1)
   const send=async payload=>{sends++;assert.deepEqual(payload.allowed_mentions,{parse:[]});return {status:"sent",messageId:"123456789012345678"}}
   await Promise.all(Array.from({length:12},()=>dispatchListing(listing,store,send,100)))
   assert.equal((await dispatchListing(listing,store,send,200)).status,"sent")
 }
 assert.equal(sends,2);assert.equal(records.size,2)
})
