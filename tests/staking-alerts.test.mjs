import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {ethers} from "ethers"
import {verifyListing,announcement,dispatchListing,STAKING} from "../utils/discordAnnouncements.mjs"

const code=fs.readFileSync(new URL("./fixtures/polygon-multicall3-code.txt",import.meta.url),"utf8")
const wallet="0x"+"11".repeat(20),other="0x"+"22".repeat(20)
const collection="0x47fae0155f418f7355b1ca8e46589811c272a7a8"
const hash="0x"+"33".repeat(32),blockHash="0x"+"44".repeat(32),otherHash="0x"+"55".repeat(32)
const block=99620000,stamp=1798100000,activation=block-1
const abi=new ethers.utils.Interface(["function softStake(uint256,uint256)","function softStakeAll(uint256,uint256[])","function stake(uint256,uint256)","function stakeAll(uint256,uint256[])","function claim(uint256,uint256)","function tacoContract(uint256) view returns(address)","function ownerOf(uint256) view returns(address)","function tokenSoftStakedAt(uint256,uint256) view returns(uint256)","function tokenHardStakedAt(uint256,uint256) view returns(uint256)","function tokenOwnerOf(uint256,uint256) view returns(address)","event Transfer(address indexed from,address indexed to,uint256 indexed id)"])
const multi=new ethers.utils.Interface(["function aggregate3(tuple(address target,bool allowFailure,bytes callData)[] calls) payable returns(tuple(bool success,bytes returnData)[])"])
const hex=ethers.utils.hexValue
function fixture(changes={}){
 const hard=!!changes.hard,ids=changes.ids||[12,13],method=hard?"stakeAll":"softStakeAll"
 const tx={hash,to:STAKING,from:wallet,input:abi.encodeFunctionData(method,[changes.type??0,ids]),nonce:"0x1",blockNumber:hex(block),blockHash,transactionIndex:"0x0",...changes.tx}
 const logs=hard?ids.map(id=>({...abi.encodeEventLog(abi.getEvent("Transfer"),[wallet,STAKING,id]),address:collection,transactionHash:hash,blockHash,blockNumber:hex(block)})):[]
 const receipt={transactionHash:hash,to:STAKING,from:wallet,blockNumber:hex(block),blockHash,status:"0x1",transactionIndex:"0x0",logs,...changes.receipt}
 const counts={aggregate:0,inner:0}
 const rpc=async(method,params)=>{
  if(method==="eth_chainId")return "0x89"
  if(method==="eth_blockNumber")return hex(changes.unconfirmed?block+1:block+100)
  if(method==="eth_getTransactionByHash")return tx
  if(method==="eth_getTransactionReceipt")return receipt
  if(method==="eth_getBlockByNumber"){
    const otherTx=changes.overlap?{...tx,hash:otherHash,input:abi.encodeFunctionData("claim",[0,ids[0]||12])}:changes.unrelated?{...tx,hash:otherHash,input:abi.encodeFunctionData("claim",[0,999999])}:null
    return {hash:changes.reorg?otherHash:blockHash,timestamp:hex(stamp),transactions:[tx,...(otherTx?[otherTx]:[])]}
  }
  if(method==="eth_getCode")return changes.badCode?"0x1234":code
  if(method==="eth_call"){
    counts.aggregate++
    assert.equal(params[0].to.toLowerCase(),"0xca11bde05977b3631167028862be2a173976ca11")
    const calls=multi.decodeFunctionData("aggregate3",params[0].data)[0];assert.ok(calls.length<=100);counts.inner+=calls.length
    const at=Number(params[1]),results=calls.map(call=>{
      const name=abi.getFunction(call.callData.slice(0,10)).name,args=abi.decodeFunctionData(name,call.callData)
      const id=name==="ownerOf"?String(args[0]):String(args[1])
      const result=name==="tacoContract"?(changes.wrongCollection?other:collection):
        name==="ownerOf"?(changes.wrongOwner?other:hard&&at===block?STAKING:wallet):
        name==="tokenOwnerOf"?wallet:
        at===block?(changes.wrongTimestamp?stamp-1:stamp):(changes.restake||changes.resetIds?.map(String).includes(id)?stamp-5:0)
      return changes.failedRead&&name==="ownerOf"?[false,"0x"]:[true,abi.encodeFunctionResult(name,[result])]
    })
    return multi.encodeFunctionResult("aggregate3",[results])
  }
  throw Error(method)
 }
 return {rpc,counts}
}
const verify=(f,cutoff=activation)=>verifyListing(hash,f.rpc,0,32,0,0,cutoff)
test("90-NFT batch verifies all ownership and state in four historical multicalls and one compact thumbnail",async()=>{
 const f=fixture({ids:Array.from({length:90},(_,i)=>i+1)})
 const result=await verify(f)
 assert.equal(result.status,"verified");assert.equal(result.listing.count,90);assert.equal(result.listing.representativeId,"1")
 assert.equal(f.counts.inner,362);assert.equal(f.counts.aggregate,4)
 const out=announcement(result.listing)
 assert.deepEqual(out.allowed_mentions,{parse:[]});assert.equal(out.embeds[0].title,"NFTs staked!")
 assert.ok(out.embeds[0].description.includes("90 NFTs"));assert.ok(out.embeds[0].description.includes("0x1111...1111"))
 assert.equal(out.embeds[0].thumbnail.url,"https://dapps.tacotribe.shop/api/discord-art/"+collection+"/1")
 assert.ok(!out.embeds[0].image)
})
test("one NFT uses exact ID and hard batch verifies matching transfers + recorded wallet",async()=>{
 const single=await verify(fixture({ids:[42]}));assert.equal(announcement(single.listing).embeds[0].title,"NFT staked!")
 assert.ok(announcement(single.listing).embeds[0].description.includes("#42"))
 assert.equal((await verify(fixture({hard:true}))).status,"verified")
 assert.equal((await verify(fixture({hard:true,receipt:{logs:[]}}))).status,"ignored")
})
test("default disabled and old activation block replay ignored; no history-key dependence",async()=>{
 const f=fixture()
 assert.equal((await verifyListing(hash,f.rpc,0,32,0,0)).status,"ignored")
 assert.equal((await verify(f,block+1)).status,"ignored")
 assert.equal((await verify(f)).status,"verified")
})
test("non-owner, unsupported collection, duplicate IDs, wrong timestamps, untrusted multicall code and overlap rejected",async()=>{
 for(const changes of [{wrongOwner:true},{wrongCollection:true},{type:2},{ids:[12,12]},{ids:[]},{wrongTimestamp:true},{overlap:true},{failedRead:true},{badCode:true},{receipt:{status:"0x0"}}])
  assert.equal((await verify(fixture(changes))).status,"ignored",JSON.stringify(changes))
 assert.equal((await verify(fixture({unrelated:true}))).status,"verified")
})
test("reset-only soft stakes do not announce; mixed batch counts actual valid newly staked IDs only",async()=>{
 assert.equal((await verify(fixture({restake:true}))).status,"ignored")
 const v=await verify(fixture({ids:[12,13,14],resetIds:[12,13]}))
 assert.equal(v.status,"verified");assert.equal(v.listing.count,1);assert.equal(v.listing.representativeId,"14")
})
test("claim/unstake methods cannot create stake alert, reorg and insufficient confirmations wait",async()=>{
 assert.equal((await verify(fixture({tx:{input:abi.encodeFunctionData("claim",[0,12])}}))).status,"ignored")
 for(const changes of [{unconfirmed:true},{reorg:true}])assert.equal((await verify(fixture(changes))).status,"pending")
})
test("durable per-transaction CAS dedupe, separate genuine stakes by same wallet are allowed",async()=>{
 const {listing}=await verify(fixture());const records=new Map();let version=0,sends=0
 const store={read:async path=>records.has(path)?structuredClone(records.get(path)):null,write:async(path,value,v)=>{
  if((records.get(path)?.version||null)!==v)return false
  records.set(path,{value,version:String(++version)});return true
 }}
 const send=async()=>{sends++;return {status:"sent",messageId:"123456789012345678"}}
 await Promise.all(Array.from({length:10},()=>dispatchListing(listing,store,send,100)))
 await dispatchListing(listing,store,send,200)
 await dispatchListing({...listing,hash:otherHash},store,send,200)
 assert.equal(sends,2);assert.equal(records.size,2)
})
