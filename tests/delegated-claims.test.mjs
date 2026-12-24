import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { ethers } from "ethers"
import { verifyListing, announcement, dispatchListing, STAKING, GUAC } from "../utils/discordAnnouncements.mjs"
import { DELEGATION_MANAGER, DELEGATED_IMPLEMENTATION, DELEGATION_DESIGNATION, delegatedFallbackIdentity, delegationTraceParams } from "../utils/delegatedClaims.mjs"

const abi=new ethers.utils.Interface(["function claim(uint256,uint256)","function claimAll(uint256,uint256[])","function mint(address,uint256)"])
const rewardTopic=ethers.utils.id("Transfer(address,address,uint256)")
const hash="0x"+"99".repeat(32),blockHash="0x"+"11".repeat(32),block=99623850
const wallet="0x"+"22".repeat(20),sponsor="0x"+"33".repeat(20),other="0x"+"44".repeat(20)
const tag=n=>ethers.utils.hexValue(n),pad=n=>ethers.utils.hexZeroPad(n,32)
const publicCode=JSON.parse(await readFile(new URL("./fixtures/delegated-manager-code.json",import.meta.url),"utf8"))
function frame(from,to,input,calls=[],logs=[]){return {type:"CALL",from,to,input,value:"0x0",calls,logs}}
function fixture(ids=[14,20,5309],outerSender=wallet){
  const data=ids.length===1?abi.encodeFunctionData("claim",[0,ids[0]]):abi.encodeFunctionData("claimAll",[0,ids])
  // Synthetic manager wrapper and trace, not a recorded historical Taco tx.
  // Shape is based on the separately observed real Pearls type-4 trace and Taco direct mint trace.
  const input="0xcef6d209"+"01".repeat(64),meta={from:outerSender,to:DELEGATION_MANAGER,blockHash,blockNumber:tag(block)}
  const tx={...meta,hash,input,type:"0x4",chainId:"0x89",value:"0x0",authorizationList:[{chainId:"0x89",address:DELEGATED_IMPLEMENTATION}]}
  const logs=ids.map((id,i)=>({address:GUAC,topics:[rewardTopic,pad(ethers.constants.AddressZero),pad(wallet)],
    data:pad(ethers.utils.parseEther(String(i+1)).toHexString()),transactionHash:hash,blockHash,
    blockNumber:tag(block),logIndex:tag(i)}))
  const receipt={...meta,transactionHash:hash,type:"0x4",status:"0x1",logs}
  const mints=logs.map(log=>frame(STAKING,GUAC,abi.encodeFunctionData("mint",[wallet,log.data]),[],
    [{address:log.address,topics:structuredClone(log.topics),data:log.data,position:"0x0"}]))
  const claim=frame(wallet,STAKING,data,mints)
  const executor=frame(DELEGATION_MANAGER,wallet,"0xd691c964"+"aa".repeat(32),[claim])
  const sibling={...frame(DELEGATION_MANAGER,other,"0x1626ba7e"),type:"STATICCALL"}
  const trace=frame(outerSender,DELEGATION_MANAGER,input,[sibling,executor])
  return {tx,receipt,trace,canonical:{hash:blockHash,number:tag(block)},head:block+40,
    code:{[DELEGATION_MANAGER]:publicCode.manager,[DELEGATED_IMPLEMENTATION]:publicCode.implementation,[wallet]:DELEGATION_DESIGNATION}}
}
function verifier(f,opts={}){
  let traces=0,blocks=0
  async function rpc(method,params){
    if(method==="eth_chainId")return opts.chain||"0x89"
    if(method==="eth_getTransactionByHash")return f.tx
    if(method==="eth_getTransactionReceipt")return f.receipt
    if(method==="eth_blockNumber")return tag(f.head)
    if(method==="eth_getCode")return opts.code?opts.code(params,f):f.code[params[0]]
    if(method==="eth_getBlockByNumber"){blocks++;return blocks===2&&opts.reorg?{...f.canonical,hash:"0x"+"66".repeat(32)}:f.canonical}
    if(method==="debug_traceTransaction"){
      assert.deepEqual(params,delegationTraceParams(hash))
      traces++
      if(opts.unsupported)throw Error("unsupported")
      return f.trace
    }
    throw Error("unexpected RPC "+method)
  }
  return {read:()=>verifyListing(hash,rpc,0,32,opts.cutoff??block-1,0,0,opts.traceReader),
    traces:()=>traces,blocks:()=>blocks}
}
function claim(f){return f.trace.calls[1].calls[0]}
function mint(f){return claim(f).calls[0]}

test("delegated single and batch verify exact effective wallet, count, amount, candidate art and pinned contract",async()=>{
 for(const [ids,sender] of [[[5309],wallet],[[14,20,5309],sponsor]]){
   const f=fixture(ids,sender),v=verifier(f),r=await v.read()
   assert.equal(r.status,"verified");assert.equal(v.traces(),1);assert.equal(v.blocks(),2)
   assert.equal(r.listing.recipient,wallet);assert.equal(r.listing.contract,STAKING.toLowerCase())
   assert.equal(r.listing.count,ids.length);assert.equal(r.listing.amount,ethers.utils.parseEther(String(ids.length*(ids.length+1)/2)).toString())
   assert.equal(r.listing.id,ids.length===1?String(ids[0]):undefined)
   if(ids.length>1)assert.deepEqual(r.listing.candidateIds,ids.map(String))
   const embed=announcement(r.listing).embeds[0]
   assert.match(embed.description,/Wallet 0x2222\.\.\.2222/)
   assert(embed.thumbnail.url.endsWith("/"+ids[0]))
 }
})
test("unsupported envelopes, old cutoffs and insufficient confirmations never request a trace",async()=>{
 const cases=[
   [f=>{f.tx.type="0x2"},"ignored",{}],
   [f=>{f.tx.input="0x12345678"},"ignored",{}],
   [f=>{f.tx.authorizationList=[]},"ignored",{}],
   [f=>{f.tx.to=other;f.receipt.to=other},"ignored",{}],
   [f=>{f.tx.value="0x1"},"ignored",{}],
   [f=>{f.receipt.status="0x0"},"ignored",{}],
   [f=>{f.receipt.logs=[]},"ignored",{}],
   [f=>{f.receipt.logs[0].topics[2]=pad(other)},"ignored",{}],
   [f=>{f.receipt.logs[0].topics[1]=pad(other)},"ignored",{}],
   [f=>{f.receipt.logs[0].removed=true},"ignored",{}],
   [f=>{f.receipt.logs[0].logIndex=f.receipt.logs[1].logIndex},"ignored",{}],
   [f=>{f.head=block+2},"pending",{}],
   [f=>{},"ignored",{cutoff:block+1}],
   [f=>{f.canonical.hash="0x"+"55".repeat(32)},"pending",{}],
 ]
 for(const [mutate,status,opts] of cases){const f=fixture();mutate(f);const v=verifier(f,opts)
   assert.equal((await v.read()).status,status);assert.equal(v.traces(),0)
 }
})
test("trace unavailable or reorg stays pending; missing/malformed or conflicting proof is not announced",async()=>{
 assert.equal((await verifier(fixture(),{unsupported:true}).read()).status,"pending")
 assert.equal((await verifier(fixture(),{reorg:true}).read()).status,"pending")
 const bad=[
   f=>{f.trace=null},
   f=>{f.trace.to=other},
   f=>{f.trace.from=other},
   f=>{f.trace.error="reverted"},
   f=>{f.trace.input="0xcef6d20900"},
   f=>{f.trace.calls[1].type="DELEGATECALL"},
   f=>{f.trace.calls[1].error="execution reverted"},
   f=>{f.trace.calls[1].input="0x12121212"},
   f=>{f.trace.calls[1].calls=[]}, // outer selector alone is never claim identity
   f=>{claim(f).type="DELEGATECALL"},
   f=>{claim(f).error="execution reverted"},
   f=>{claim(f).from=other},
   f=>{claim(f).to=other},
   f=>{claim(f).value="0x01"},
   f=>{claim(f).input+= "00"},
   f=>{claim(f).input=abi.encodeFunctionData("claimAll",[0,[14,14,5309]])},
   f=>{claim(f).input=abi.encodeFunctionData("claimAll",[2,[14,20,5309]])}, // unknown collection
   f=>{claim(f).input=abi.encodeFunctionData("claimAll",[0,[14,20]])}, // amount/count mismatch
   f=>{f.trace.calls.push(structuredClone(claim(f)))}, // ambiguous second claim
   f=>{f.trace.calls.push({...structuredClone(claim(f)),error:"reverted"})}, // reverted sibling still ambiguous
   f=>{mint(f).from=other},
   f=>{mint(f).type="DELEGATECALL"},
   f=>{mint(f).error="reverted"},
   f=>{mint(f).input=abi.encodeFunctionData("mint",[other,f.receipt.logs[0].data])},
   f=>{mint(f).input=abi.encodeFunctionData("mint",[wallet,0])},
   f=>{mint(f).logs=[]}, // trace withLog unavailable
   f=>{mint(f).logs[0].data=pad("0x01")},
   f=>{mint(f).logs[0].topics[2]=pad(other)},
   f=>{claim(f).calls.pop()}, // missing trace mint
   f=>{f.receipt.logs.pop()}, // missing primary receipt mint
   f=>{f.receipt.logs[0].data=pad("0x01")},
   f=>{f.trace.calls[0].logs=[structuredClone(mint(f).logs[0])]}, // unrelated external mint
   f=>{f.trace.calls[0].calls={}}, // malformed tree
 ]
 for(const [index,mutate] of bad.entries()){
   const f=fixture();mutate(f);const out=await verifier(f).read()
   assert.equal(out.status,index===0?"pending":"ignored","bad case "+index)
 }
})
test("secondary fallback requires same chain, tx, receipt and canonical block identity",()=>{
 const f=fixture(),base={tx:f.tx,receipt:f.receipt,secondaryChain:"0x89",secondaryTx:structuredClone(f.tx),
   secondaryReceipt:structuredClone(f.receipt),secondaryBlock:structuredClone(f.canonical)}
 assert.equal(delegatedFallbackIdentity(base),true)
 for(const mutate of [
   x=>{x.secondaryChain="0x1"},x=>{x.secondaryTx.hash="0x"+"55".repeat(32)},x=>{x.secondaryTx.from=other},
   x=>{x.secondaryTx.to=other},x=>{x.secondaryTx.input+="00"},x=>{x.secondaryTx.type="0x2"},
   x=>{x.secondaryTx.blockNumber=tag(block+1)},x=>{x.secondaryReceipt.status="0x0"},
   x=>{x.secondaryReceipt.transactionHash="0x"+"55".repeat(32)},x=>{x.secondaryReceipt.blockHash="0x"+"55".repeat(32)},
   x=>{x.secondaryBlock.hash="0x"+"55".repeat(32)},x=>{x.secondaryBlock.number=tag(block+1)},
 ]){
  const copy=structuredClone(base);mutate(copy);assert.equal(delegatedFallbackIdentity(copy),false)
 }
})
test("actual route trace reader tries one configured trace, then bounded independent public reads only on failure",async()=>{
 const source=await readFile(new URL("../app/api/announcements/route.js",import.meta.url),"utf8")
 const body=source.slice(source.indexOf("async function readDelegatedTrace("),source.indexOf("export async function POST("))
 const {delegatedEnvelope}=await import("../utils/delegatedClaims.mjs")
 const f=fixture(),calls=[]
 const deps=["delegatedEnvelope","delegationTraceParams","delegatedFallbackIdentity","process","rpcAt"]
 const traceReader=new Function(...deps,body+"\nreturn readDelegatedTrace")(delegatedEnvelope,delegationTraceParams,delegatedFallbackIdentity,{env:{ANNOUNCEMENT_POLYGON_RPC:"https://primary.example"}},async(url,method,params,timeout)=>{
   calls.push({url,method,timeout});assert(timeout<=6000&&timeout>0)
   if(url==="https://primary.example")throw Error("trace method unsupported")
   assert.equal(url,"https://polygon.drpc.org")
   if(method==="eth_chainId")return "0x89"
   if(method==="eth_getTransactionByHash")return f.tx
   if(method==="eth_getTransactionReceipt")return f.receipt
   if(method==="eth_getBlockByNumber")return f.canonical
   if(method==="debug_traceTransaction")return f.trace
   throw Error("Unexpected read")
 })
 const r=await verifier(f,{traceReader:(h,p)=>traceReader(h,p,Date.now())}).read()
 assert.equal(r.status,"verified")
 assert.equal(calls.filter(c=>c.url==="https://primary.example").length,1)
 assert.equal(calls.filter(c=>c.url==="https://polygon.drpc.org"&&c.method==="debug_traceTransaction").length,1)
 assert.equal(calls.length,6)
 f.canonical.hash="0x"+"55".repeat(32)
 await assert.rejects(()=>traceReader(hash,{tx:f.tx,receipt:f.receipt},Date.now()),/identity unavailable/)
})
test("delegated claim uses existing per-transaction dedupe and never reposts",async()=>{
 const r=await verifier(fixture()).read();assert.equal(r.status,"verified")
 let record=null,version=0,sends=0
 const store={read:async()=>record?structuredClone(record):null,write:async(path,value,expected)=>{
   if((record?.version||null)!==expected)return false
   record={value:structuredClone(value),version:String(++version)};return true
 }}
 const send=async p=>{sends++;assert.equal(p.embeds[0].title,"GUAC claimed!");return{status:"sent",messageId:"123456789012345678"}}
 assert.equal((await dispatchListing(r.listing,store,send,100)).status,"sent")
 assert.equal((await dispatchListing(r.listing,store,send,200)).status,"sent")
 assert.equal(sends,1)
})

function type2(f){
 f.tx.type="0x2";delete f.tx.authorizationList;f.receipt.type="0x2"
 return f
}
test("persisted type-2 EIP-7702 account is accepted only with exact runtime and block-specific sender designation",async()=>{
 const f=type2(fixture()),queries=[]
 const r=await verifier(f,{code:(params,proof)=>{queries.push(params);return proof.code[params[0]]}}).read()
 assert.equal(r.status,"verified");assert.equal(r.listing.recipient,wallet);assert.equal(r.listing.count,3)
 assert.deepEqual(queries.filter(p=>p[0]===wallet).map(p=>p[1]),[tag(block),tag(block-1)])
 for(const [mutation,expected] of [
   [f=>{f.tx.authorizationList=[{chainId:"0x89",address:DELEGATED_IMPLEMENTATION}]},"ignored"],
   [f=>{f.receipt.type="0x4"},"ignored"],
   [f=>{f.tx.chainId="0x1"},"ignored"],
   [f=>{f.code[wallet]="0x"},"ignored"],
   [f=>{f.code[wallet]="0xef0100"+other.slice(2)},"ignored"],
   [f=>{f.code[DELEGATION_MANAGER]="0x1234"},"ignored"],
   [f=>{f.code[DELEGATED_IMPLEMENTATION]="0x1234"},"ignored"],
 ]){
   const f=type2(fixture());mutation(f);assert.equal((await verifier(f).read()).status,expected)
 }
 const noPrior=type2(fixture())
 assert.equal((await verifier(noPrior,{code:(params,proof)=>params[0]===wallet&&params[1]===tag(block-1)?"0x":proof.code[params[0]]}).read()).status,"ignored")
 assert.equal((await verifier(type2(fixture([1,2],sponsor))).read()).status,"ignored")
 assert.equal((await verifier(type2(fixture()),{code:()=>{throw Error("historical code unavailable")}}).read()).status,"pending")
})
test("TYPE 4 requires exact Polygon authorization and receipt designation, no unknown implementation/runtime",async()=>{
 for(const mutate of [
  f=>{f.tx.authorizationList[0].chainId="0x1"},
  f=>{f.tx.authorizationList[0].address=other},
  f=>{f.tx.authorizationList.push(f.tx.authorizationList[0])},
  f=>{f.receipt.type="0x2"},
  f=>{f.code[wallet]="0x"},
  f=>{f.code[DELEGATION_MANAGER]="0x00"},
  f=>{f.code[DELEGATED_IMPLEMENTATION]="0x00"},
 ]){const f=fixture();mutate(f);assert.equal((await verifier(f).read()).status,"ignored")}
})
