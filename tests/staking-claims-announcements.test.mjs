import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {ethers} from "ethers"
import {verifyListing,announcement,dispatchListing,GUAC} from "../utils/discordAnnouncements.mjs"
const load=kind=>JSON.parse(fs.readFileSync(new URL("./fixtures/claim-"+kind+".json",import.meta.url),"utf8"))
const iface=new ethers.utils.Interface(["function claim(uint256,uint256)","function claimAll(uint256,uint256[])"])
const topic=ethers.utils.id("Transfer(address,address,uint256)")
const guac=log=>log.address.toLowerCase()===GUAC.toLowerCase()&&log.topics[0]===topic
const productionCutoff=99608918
function fixture(kind,mutate=(m,p,v)=>v){
 const {hash,block,data}=load(kind)
 return {hash,block,rpc:async(method,params)=>{
   const key=JSON.stringify([method,params])
   if(!(key in data))throw Error("Unexpected read-only fixture RPC: "+method)
   return mutate(method,params,structuredClone(data[key]))
 }}
}
const proof=({hash,block,rpc})=>verifyListing(hash,rpc,0,32,block-1)
const examples={
 single:{amount:"2085000000000000000000",display:"2,085 GUAC",count:1,id:"2",wallet:"0x0b7c...4403",full:"0x0b7cfd7f8182f0e537d5ca181bff594075fa4403"},
 all:{amount:"915000000000000000000",display:"915 GUAC",count:3,wallet:"0x250b...3cea",full:"0x250b69c90f40a4b7d358923d2673500f81553cea"}
}
for(const [kind,expect] of Object.entries(examples)){
 test("historical "+kind+" verifies exact receipt, private display and artwork; activation blocks replay",async()=>{
   const f=fixture(kind),{hash,block,rpc}=f
   const result=await proof(f)
   assert.equal(result.status,"verified")
   assert.equal(result.listing.amount,expect.amount);assert.equal(result.listing.count,expect.count)
   assert.equal(result.listing.id,expect.id)
   assert.equal(result.listing.representativeId,kind==='all'?'94':undefined)
   const embed=announcement(result.listing)
   assert.deepEqual(embed.allowed_mentions,{parse:[]})
   const p=embed.embeds[0]
   assert.equal(p.title,"GUAC claimed!")
   assert.deepEqual(p.fields,[
     {name:"GUAC received",value:expect.display,inline:true},
     {name:"NFTs included",value:String(expect.count),inline:true}
   ])
   assert.ok(p.description.includes("GUAC vs Sour Cream"+(kind==="single"?" #2":"")+" | Wallet "+expect.wallet))
   assert.ok(!JSON.stringify(embed).includes(expect.full))
   assert.ok(p.description.includes("[Stake your Tacos and claim your GUAC](https://dapps.tacotribe.shop/stake)"))
   assert.ok(p.description.includes(hash))
   assert.equal(p.image,undefined)
   assert.equal(p.thumbnail.url,kind==="single"?"https://dapps.tacotribe.shop/api/discord-art/0x4c4b675bfc5e9c5afd3af683366e627cb527626c/2":"https://dapps.tacotribe.shop/api/discord-art/0x4c4b675bfc5e9c5afd3af683366e627cb527626c/94")
   assert.equal((await verifyListing(hash,rpc,block-1,32,productionCutoff)).status,"ignored")
   assert.equal((await verifyListing(hash,rpc,block-1,32,0)).status,"ignored")
   assert.equal((await verifyListing(hash,rpc,productionCutoff,32,block-1)).status,"verified")
 })
 test(kind+" rejects failed, admin/direct mint, invalid selector, wrong collection and forged calldata",async()=>{
  const bad=[
   (m,p,v)=>m==="eth_getTransactionReceipt"?{...v,status:"0x0"}:v,
   (m,p,v)=>m==="eth_getTransactionByHash"||m==="eth_getTransactionReceipt"?{...v,to:GUAC}:v,
   (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:"0xdfda169a"+v.input.slice(10)}:v,
   (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:iface.encodeFunctionData("claim",[2,1])}:v,
   (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:v.input+"00"}:v,
   (m,p,v)=>m==="eth_getTransactionByHash"?{...v,input:iface.encodeFunctionData("claimAll",[7,[2,2]])}:v,
  ]
  for(const change of bad)assert.equal((await proof(fixture(kind,change))).status,"ignored")
 })
 test(kind+" requires positive distinct mint receipts from zero to actual caller",async()=>{
  const out="0x"+"11".repeat(32)
  const updates=[
   logs=>logs.filter(x=>!guac(x)),
   logs=>logs.map(x=>guac(x)?{...x,data:"0x"+"00".repeat(32)}:x),
   logs=>logs.map(x=>guac(x)?{...x,topics:[x.topics[0],out,x.topics[2]]}:x),
   logs=>logs.map(x=>guac(x)?{...x,topics:[x.topics[0],x.topics[1],out]}:x),
   logs=>logs.map(x=>guac(x)?{...x,removed:true}:x),
   logs=>logs.map(x=>guac(x)?{...x,transactionHash:out}:x),
   logs=>logs.map(x=>guac(x)?{...x,blockHash:out}:x),
   logs=>[...logs,...logs.filter(guac)],
   ...(kind==="all"?[logs=>logs.map(x=>guac(x)?{...x,logIndex:"0x01"}:x)]:[])
  ]
  for(const change of updates){
   assert.equal((await proof(fixture(kind,(m,p,v)=>m==="eth_getTransactionReceipt"?{...v,logs:change(v.logs)}:v))).status,"ignored")
  }
 })
 test(kind+" waits for canonical chain and 32 confirmations",async()=>{
   for(const change of [
      (m,p,v)=>m==="eth_blockNumber"?ethers.utils.hexValue(load(kind).block+1):v,
      (m,p,v)=>m==="eth_getBlockByNumber"?{...v,hash:"0x"+"00".repeat(32)}:v,
      (m,p,v)=>m==="eth_getTransactionReceipt"?null:v
   ])assert.equal((await proof(fixture(kind,change))).status,"pending")
 })
}
test("claim receipts are durable, independent by hash, duplicate safe (no Discord network)",async()=>{
 const records=new Map();let sequence=0,sends=0
 const store={
  read:async path=>records.has(path)?structuredClone(records.get(path)):null,
  write:async(path,value,version)=>{
    if((records.get(path)?.version||null)!==version)return false
    records.set(path,{value:structuredClone(value),version:String(++sequence)});return true
  }
 }
 for(const kind of ["single","all"]){
   const {listing}=await proof(fixture(kind))
   const send=async payload=>{sends++;assert.equal(payload.embeds[0].title,"GUAC claimed!");return {status:"sent",messageId:"123456789012345678"}}
   await Promise.all(Array.from({length:12},()=>dispatchListing(listing,store,send,100)))
   assert.equal((await dispatchListing(listing,store,send,200)).status,"sent")
 }
 assert.equal(sends,2);assert.equal(records.size,2)
})
