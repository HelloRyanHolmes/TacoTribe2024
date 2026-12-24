import test from "node:test"
import assert from "node:assert/strict"
import {ethers} from "ethers"
import {MARKET,RAFFLE,verifyListing,dispatchListing,announcement,sendDiscord,makeHintGuard} from "../utils/discordAnnouncements.mjs"
const hash="0x"+"11".repeat(32), blockHash="0x"+"22".repeat(32), owner="0x"+"33".repeat(20), nft="0x"+"44".repeat(20)
const amount=ethers.utils.parseEther("120")
const iface=new ethers.utils.Interface([
  "function setMinimartItem(address,uint256,uint256)",
  "function setRaffleItem(uint256,address,uint256,string,uint256,uint256,uint256)",
  "function owner() view returns (address)",
  "function name() view returns (string)",
  "function fetchData() view returns (tuple(address,uint256,address,uint256)[])",
  "function fetchActiveRaffles() view returns (tuple(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,string,tuple(address,uint256)[])[])"
])
function fixture(market=true,changes={}){
  const to=market?MARKET:RAFFLE, blockNumber="0x64"
  const tx={hash,to,from:owner,blockHash,blockNumber,input:iface.encodeFunctionData(market?"setMinimartItem":"setRaffleItem",
    market?[nft,42,amount]:[0,nft,2,"https://not-trusted.example",42,100,amount]),...changes.tx}
  const receipt={transactionHash:hash,to,from:owner,blockHash,blockNumber,status:"0x1",...changes.receipt}
  const row=market?[nft,42,owner,amount]:[nft,42,0,0,100,0,2,amount,"untrusted",[[]].slice(0,0)]
  return async(method,params)=>{
    if(method==="eth_chainId")return changes.chain||"0x89"
    if(method==="eth_getTransactionByHash")return changes.noTx?null:tx
    if(method==="eth_getTransactionReceipt")return changes.noReceipt?null:receipt
    if(method==="eth_blockNumber")return changes.head||"0x90"
    if(method==="eth_getBlockByNumber")return {hash:changes.canonical||blockHash}
    if(method==="eth_call"){
      const method=iface.getFunction(params[0].data.slice(0,10)).name
      if(method==="owner")return iface.encodeFunctionResult(method,[changes.owner||owner])
      if(method==="name")return iface.encodeFunctionResult(method,[changes.name||"NFT"])
      const rows=params[1]==="0x63"?(changes.before?[row]:[]):params[1]==="0x64"&&changes.noAfter?[]:params[1]!=="0x64"&&changes.noCurrent?[]:[row]
      return iface.encodeFunctionResult(method,[rows])
    }
    throw Error(method)
  }
}
test("verified Mini Mart and raffle build safe embeds with canonical fields",async()=>{
  for(const market of [true,false]){
    const result=await verifyListing(hash,fixture(market),90)
    assert.equal(result.status,"verified")
    assert.equal(result.listing.market,market)
    const p=announcement(result.listing)
    assert.deepEqual(p.allowed_mentions,{parse:[]})
    assert.equal(p.embeds[0].footer.text,"Taco Tribe - confirmed on Polygon")
    assert.match(p.embeds[0].fields.at(-1).value,/ \| \[OpenSea\]/)
    assert.ok(!/[\x00-\x1f\x7f\ufffd]/.test(JSON.stringify(p)))
    assert.ok(JSON.stringify(p).includes("120.0 GUAC"))
    assert.ok(JSON.stringify(p).includes("/api/discord-art/"))
    assert.ok(!JSON.stringify(p).includes("not-trusted"))
    if(!market)assert.ok(JSON.stringify(p).includes("Total tickets"))
  }
})
test("failed/old/unrelated/purchase/malformed/owner mismatch and inactive ignored",async()=>{
  for(const change of [{receipt:{status:0}},{tx:{to:nft}},{tx:{input:"0x12345678"}},{tx:{input:iface.encodeFunctionData("setMinimartItem",[nft,42,amount])+"00"}},{owner:nft},{before:true},{noAfter:true},{noCurrent:true}]){
    assert.equal((await verifyListing(hash,fixture(true,change),90)).status,"ignored")
  }
  assert.equal((await verifyListing(hash,fixture(),101)).status,"ignored")
  await assert.rejects(()=>verifyListing(hash,fixture(true,{chain:"0x1"}),90),/Wrong chain/)
})
test("unconfirmed, missing receipt, and reorg wait; no notification",async()=>{
  for(const change of [{head:"0x65"},{noReceipt:true},{canonical:"0x"+"55".repeat(32)}])
    assert.equal((await verifyListing(hash,fixture(true,change),90)).status,"pending")
})
function memory(){
  let record=null,version=0
  return {
    async read(){return record?structuredClone(record):null},
    async write(_path,value,expected){
      if((record?.version||null)!==expected)return false
      record={value:structuredClone(value),version:String(++version)}
      return true
    }
  }
}
const listing=async()=> (await verifyListing(hash,fixture(),90)).listing
test("concurrent/replayed hashes send only once; successful ID persisted",async()=>{
  const db=memory(),l=await listing();let sends=0
  const send=async()=>{++sends;await new Promise(r=>setTimeout(r,10));return {status:"sent",messageId:"123456789012345678"}}
  await Promise.all(Array.from({length:20},()=>dispatchListing(l,db,send,100)))
  assert.equal(sends,1);assert.equal((await db.read()).value.status,"sent")
  assert.equal((await dispatchListing(l,db,send,200)).status,"sent");assert.equal(sends,1)
})
test("ambiguous timeout quarantined and never automatically sent again",async()=>{
  const db=memory(),l=await listing();let sends=0
  const send=async()=>{++sends;throw Error("timeout")}
  assert.equal((await dispatchListing(l,db,send,100)).status,"quarantined")
  assert.equal((await dispatchListing(l,db,send,200)).status,"quarantined")
  assert.equal(sends,1)
})
test("rate limit retries only after delay; invalid webhook terminal",async()=>{
  const db=memory(),l=await listing();let sends=0
  const send=async()=>++sends===1?{status:"retry",retryMs:5000}:{status:"failed"}
  assert.equal((await dispatchListing(l,db,send,100)).status,"pending")
  assert.equal((await dispatchListing(l,db,send,5099)).status,"pending")
  assert.equal(sends,1)
  assert.equal((await dispatchListing(l,db,send,5100)).status,"failed")
  assert.equal((await dispatchListing(l,db,send,6000)).status,"failed");assert.equal(sends,2)
})
test("Discord transport waits for message ID; no network (mock fetch)",async()=>{
  const fake="https://discord.com/api/webhooks/123456789012345678/mock_test"
  const p=announcement(await listing())
  const mock=async(url,options)=>{
    assert.equal(url.searchParams.get("wait"),"true")
    assert.equal(JSON.parse(options.body).allowed_mentions.parse.length,0)
    assert.equal(options.redirect,"error")
    return {ok:true,status:200,json:async()=>({id:"123456789012345678"})}
  }
  assert.deepEqual(await sendDiscord(fake,p,mock),{status:"sent",messageId:"123456789012345678"})
  assert.deepEqual(await sendDiscord("https://evil.example/path",p,()=>assert.fail()),{status:"failed"})
  assert.equal((await sendDiscord(fake,p,async()=>({status:429,headers:new Headers(),json:async()=>({retry_after:2.5})}))).retryMs,2500)
  assert.equal((await sendDiscord(fake,p,async()=>({status:500,ok:false}))).status,"quarantined")
})

test("per-instance hash guard coalesces, caches, limits concurrency and burst",async()=>{
  let now=100,sends=0,release
  const guard=makeHintGuard({clock:()=>now,maxInflight:1,burst:2})
  const work=()=>{sends++;return new Promise(r=>{release=r})}
  const first=guard(hash,work)
  const second=guard(hash,work)
  assert.equal(await guard("0x"+"66".repeat(32),work),"pending")
  await Promise.resolve()
  assert.equal(sends,1);release("sent")
  assert.equal(await first,"sent");assert.equal(await second,"sent")
  assert.equal(await guard(hash,work),"sent");assert.equal(sends,1)
  assert.equal(await guard("0x"+"66".repeat(32),async()=>{sends++;return "ignored"}),"ignored")
  assert.equal(await guard("0x"+"77".repeat(32),work),"pending")
  now+=5001
  assert.equal(await guard("0x"+"77".repeat(32),async()=>{sends++;return "pending"}),"pending")
  assert.equal(sends,3)
  assert.equal(await guard("0x"+"77".repeat(32),work),"pending");assert.equal(sends,3)
})
test("third-party collection names come from bounded on-chain strings and cannot mention users",async()=>{
  for (const [candidate,expected] of [["Pearls","Pearls"],["@everyone","NFT"],["[Fake](https://example.test)","NFT"],["X".repeat(61),"NFT"]]){
    const r=await verifyListing(hash,fixture(true,{name:candidate}),90)
    assert.equal(r.listing.name,expected)
    const p=announcement(r.listing)
    assert.equal(p.embeds[0].fields[0].value,expected+" #42")
    assert.deepEqual(p.allowed_mentions,{parse:[]})
  }
})
