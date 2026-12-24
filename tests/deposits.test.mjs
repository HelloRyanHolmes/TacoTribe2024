import test from "node:test"
import assert from "node:assert/strict"
import {ethers} from "ethers"
import {readFile} from "node:fs/promises"
import {contributorAddress} from "../utils/proposals.mjs"
import {accessText,inboxTargets} from "../utils/inbox.mjs"
const contributor=ethers.Wallet.createRandom(),owner=ethers.Wallet.createRandom(),other=ethers.Wallet.createRandom()
const data=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64")
const abs=f=>JSON.stringify(new URL("../utils/"+f,import.meta.url).href)
const proposalSrc=(await readFile(new URL("../utils/proposals.mjs",import.meta.url),"utf8"))
 .replace(contributorAddress,contributor.address.toLowerCase()).replace('"ethers"',JSON.stringify(import.meta.resolve("ethers"))).replace('"./listingActions.mjs"',abs("listingActions.mjs"))
const source=(await readFile(new URL("../utils/depositWorkflow.mjs",import.meta.url),"utf8"))
 .replace('"ethers"',JSON.stringify(import.meta.resolve("ethers"))).replace('"./listingActions.mjs"',abs("listingActions.mjs"))
 .replace('"./proposals.mjs"',JSON.stringify(data(proposalSrc))).replace('"./inbox.mjs"',abs("inbox.mjs"))
const {signDeposit,verifyIntent,depositRequest,verifyDepositProof}=await import(data(source))
const nft="0x"+"44".repeat(20),item={collection:nft,id:"42",price:"100.0"}
const hash="0x"+"12".repeat(32),pubHash="0x"+"56".repeat(32),returnHash="0x"+"78".repeat(32),blockHash="0x"+"ab".repeat(32)
const auth=async(wallet,isContributor=false)=>{const expires=Date.now()+3600000;return {expires,signature:await wallet.signMessage(accessText(wallet.address,expires,isContributor))}}
const ca=await auth(contributor,true),oa=await auth(owner),bad=await auth(other)
const makeIntent=scope=>signDeposit(contributor,{scope,owner:owner.address,item:scope==="raffle"?{...item,total:"500",limit:"20"}:item})
function memory(){
 let data=[],version,holder=contributor.address,listed=false,legacy=false,proof="pending",ownerAddress=owner.address
 let conflict=false
 return {
  set holder(v){holder=v},set isListed(v){listed=v},set legacy(v){legacy=v},set proofResult(v){proof=v},set owner(v){ownerAddress=v},set conflict(v){conflict=v},
  get entries(){return structuredClone(data)},
  contractOwner:async()=>ownerAddress,nftOwner:async()=>holder,listed:async()=>listed,
  legacyPending:async()=>legacy,head:async()=>100,proof:async()=>proof,
  read:async()=>({entries:structuredClone(data),version}),
  write:async(_,entries,v)=>{if(conflict){conflict=false;return false}if(v!==version)return false;data=structuredClone(entries);version=String(Number(version||0)+1);return true}
 }
}
const call=(store,action,fields={})=>depositRequest({action,...fields},store)
test("intent signature binds terms, owner, scope, nonce and identity",async()=>{
 const a=await makeIntent("minimart")
 assert.equal(verifyIntent(a).item.price,item.price)
 for(const edits of [{owner:other.address},{scope:"raffle"},{nonce:hash},{item:{...item,id:"43"}},{item:{...item,price:"99.0"}}])
   assert.throws(()=>verifyIntent({...a,...edits}))
 await assert.rejects(signDeposit(other,{scope:"minimart",owner:owner.address,item}))
})
test("one global ledger blocks duplicate scopes, existing active/legacy rows and unauthorized opens",async()=>{
 const store=memory(),intent=await makeIntent("minimart")
 store.isListed=true;await assert.rejects(call(store,"open",{intent}),{status:409});store.isListed=false
 store.legacy=true;await assert.rejects(call(store,"open",{intent}),{status:409});store.legacy=false
 store.owner=other.address;await assert.rejects(call(store,"open",{intent}),{status:409});store.owner=owner.address
 store.conflict=true
 const row=(await call(store,"open",{intent})).row
 assert.equal(row.minBlock,101);assert.equal(store.entries.length,1)
 assert.equal((await call(store,"open",{intent})).row.id,row.id)
 assert.equal(row.signature,undefined)
 await assert.rejects(call(store,"manual",{scope:"minimart",collection:nft,tokenId:"42",auth:oa}),{status:409})
 assert.equal((await call(store,"manual",{scope:"minimart",collection:nft,tokenId:"43",auth:oa})).allowed,true)
 await assert.rejects(call(store,"manual",{scope:"minimart",collection:nft,tokenId:"43",auth:bad}),{status:401})
 await assert.rejects(call(store,"open",{intent:await makeIntent("raffle")}),{status:409})
 assert.equal((await call(store,"list",{account:other.address,auth:bad})).rows.length,0)
 await assert.rejects(call(store,"list",{account:owner.address,auth:bad}),{status:401})
})
test("deposit intent, pending hash, no duplicate sends, receipt, rejection and explicit return",async()=>{
 const store=memory(),intent=await makeIntent("raffle"),row=(await call(store,"open",{intent})).row,id=row.id
 const dep={id,kind:"deposit",intent}
 await assert.rejects(call(store,"prepare",{id,kind:"deposit",auth:bad}),{status:401})
 const prep=(await call(store,"prepare",dep)).row
 assert.ok(prep.attempt.token)
 await assert.rejects(call(store,"prepare",dep),{status:409})
 await call(store,"note",{...dep,token:prep.attempt.token,hash})
 assert.equal((await call(store,"proof",{...dep,hash})).row.attempt.hash,hash)
 await assert.rejects(call(store,"cancel",{...dep,noTransaction:true}),{status:409})
 await assert.rejects(call(store,"reject",{id,auth:oa}),{status:409})
 store.holder=owner.address;store.proofResult="confirmed"
 assert.equal((await call(store,"proof",{id,kind:"deposit",auth:oa,hash})).row.state,"deposited")
 assert.equal((await call(store,"proof",{...dep,hash})).row.depositTx,hash)
 await assert.rejects(call(store,"reject",{id,auth:bad}),{status:401})
 store.isListed=true;await assert.rejects(call(store,"reject",{id,auth:oa}),{status:409});store.isListed=false
 assert.equal((await call(store,"reject",{id,auth:oa})).row.state,"rejected")
 // new contract owner cannot return NFT out of original recipient wallet.
 store.owner=other.address
 await assert.rejects(call(store,"prepare",{id,kind:"return",auth:bad}),{status:401})
 const ret=(await call(store,"prepare",{id,kind:"return",auth:oa})).row
 await call(store,"note",{id,kind:"return",auth:oa,hash:returnHash,token:ret.attempt.token})
 store.holder=contributor.address
 assert.equal((await call(store,"proof",{id,kind:"return",auth:oa,hash:returnHash})).row.state,"returned")
 assert.equal((await call(store,"list",{account:contributor.address,auth:ca})).rows[0].state,"returned")
})
test("publish signed terms only; invalid receipts fail, failed receipts reset, confirmed publication closes",async()=>{
 const store=memory(),intent=await makeIntent("minimart"),id=(await call(store,"open",{intent})).row.id
 store.proofResult="confirmed";store.holder=owner.address
 await call(store,"proof",{id,kind:"deposit",intent,hash})
 const pub={id,kind:"publish",auth:oa}
 store.owner=other.address;await assert.rejects(call(store,"prepare",pub),{status:409});store.owner=owner.address
 await call(store,"prepare",pub)
 store.proofResult="invalid";await assert.rejects(call(store,"proof",{...pub,hash:pubHash}),{status:403})
 store.proofResult="failed";assert.equal((await call(store,"proof",{...pub,hash:pubHash})).row.attempt,null)
 await call(store,"prepare",pub);store.proofResult="confirmed"
 assert.equal((await call(store,"proof",{...pub,hash:pubHash})).row.state,"published")
 await assert.rejects(call(store,"reject",{id,auth:oa}),{status:409})
})
test("unsent cancellable; expired records remain and can reconcile confirmed historical transfer",async()=>{
 const store=memory(),intent=await makeIntent("minimart"),id=(await call(store,"open",{intent})).row.id
 await call(store,"prepare",{id,kind:"deposit",intent})
 await assert.rejects(call(store,"abandon",{id,auth:ca,noTransaction:true}),{status:409})
 await call(store,"cancel",{id,kind:"deposit",intent,noTransaction:true})
 assert.equal((await call(store,"abandon",{id,auth:ca,noTransaction:true})).row.state,"cancelled")
 store.holder=owner.address;store.proofResult="confirmed"
 assert.equal((await call(store,"proof",{id,kind:"deposit",intent,hash})).row.state,"deposited")
})
const iface=new ethers.utils.Interface([
 "function safeTransferFrom(address,address,uint256)",
 "function setMinimartItem(address,uint256,uint256)",
 "function setRaffleItem(uint256,address,uint256,string,uint256,uint256,uint256)",
 "function fetchData() view returns(tuple(address,uint256,address,uint256)[])",
 "function fetchActiveRaffles() view returns(tuple(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,string,tuple(address,uint256)[])[])",
 "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)"
])
function rpcFixture(row,kind,changes={}){
 const market=row.scope==="minimart",listing=kind==="publish",from=kind==="deposit"?contributor.address:owner.address,to=kind==="deposit"?owner.address:contributor.address
 const dest=listing?inboxTargets[row.scope]:nft
 const params=listing?(market?[nft,42,ethers.utils.parseEther("100")]:[0,nft,20,"https://opensea.io/item/polygon/"+nft+"/42",42,500,ethers.utils.parseEther("100")]):[from,to,42]
 const method=listing?(market?"setMinimartItem":"setRaffleItem"):"safeTransferFrom"
 const ev=iface.encodeEventLog(iface.getEvent("Transfer"),[from,to,42])
 const tx={hash,from,to:dest,blockNumber:"0x78",blockHash,input:iface.encodeFunctionData(method,params),...changes.tx}
 const receipt={transactionHash:hash,from,to:dest,blockNumber:"0x78",blockHash,transactionIndex:"0x1",status:"0x1",logs:listing?[]:[{address:nft,...ev}],...changes.receipt}
 const oldDeposit={transactionHash:row.depositTx,blockNumber:"0x70",blockHash,transactionIndex:"0x0",status:"0x1"}
 return async(method,params)=>{
   if(method==="eth_chainId")return "0x89"
   if(method==="eth_getTransactionByHash")return changes.noTx?null:tx
   if(method==="eth_getTransactionReceipt")return params[0]===row.depositTx?oldDeposit:receipt
   if(method==="eth_blockNumber")return changes.head||"0x90"
   if(method==="eth_getBlockByNumber")return {hash:changes.canonical||blockHash}
   if(method==="eth_call"){
     const method=iface.getFunction(params[0].data.slice(0,10)).name
     const marketCall=method==="fetchData"
     const terms=marketCall?[nft,42,owner.address,ethers.utils.parseEther("100")]:[nft,42,0,0,500,0,20,ethers.utils.parseEther("100"),"",[]]
     return iface.encodeFunctionResult(method,[params[1]==="0x78"&&(changes.duplicate||marketCall===market)?[terms]:[]])
   }
   throw Error(method)
 }
}
test("actual verifier exact ERC721 transfer, wrong sender/recipient/token/event, unconfirmed and failed",async()=>{
 const row={...await makeIntent("minimart"),minBlock:101,depositTx:returnHash}
 assert.equal(await verifyDepositProof(rpcFixture(row,"deposit"),row,"deposit",hash),"confirmed")
 assert.equal(await verifyDepositProof(rpcFixture(row,"return"),row,"return",hash),"confirmed")
 for(const changes of [{tx:{from:other.address}},{receipt:{logs:[]}},{tx:{input:iface.encodeFunctionData("safeTransferFrom",[contributor.address,other.address,42])}},{canonical:returnHash}]){
  assert.equal(await verifyDepositProof(rpcFixture(row,"deposit",changes),row,"deposit",hash),"invalid")
 }
 assert.equal(await verifyDepositProof(rpcFixture(row,"deposit",{head:"0x79"}),row,"deposit",hash),"pending")
 assert.equal(await verifyDepositProof(rpcFixture(row,"deposit",{noTx:true}),row,"deposit",hash),"unknown")
 assert.equal(await verifyDepositProof(rpcFixture(row,"deposit",{receipt:{status:"0x0"}}),row,"deposit",hash),"failed")
})
test("actual publication proof exact signed terms for both contracts, blocks a duplicate in other scope",async()=>{
 for(const scope of ["minimart","raffle"]){
  const row={...await makeIntent(scope),minBlock:101,depositTx:returnHash}
  assert.equal(await verifyDepositProof(rpcFixture(row,"publish"),row,"publish",hash),"confirmed")
  assert.equal(await verifyDepositProof(rpcFixture(row,"publish",{duplicate:true}),row,"publish",hash),"invalid")
  assert.equal(await verifyDepositProof(rpcFixture(row,"publish"),{...row,item:{...row.item,price:"101.0"}},"publish",hash),"invalid")
 }
})


test("expired signed deposit remains recoverable; unknown receipt cannot lock it",async()=>{
 const store=memory(),intent=await makeIntent("minimart"),row=(await call(store,"open",{intent})).row,id=row.id
 const oldNow=Date.now
 try{
  Date.now=()=>intent.expires+1000
  const fresh=await auth(contributor,true)
  await assert.rejects(call(store,"prepare",{id,kind:"deposit",auth:fresh}),{status:409})
  assert.equal((await call(store,"list",{account:contributor.address,auth:fresh})).rows.length,1)
  store.proofResult="unknown"
  await assert.rejects(call(store,"proof",{id,kind:"deposit",auth:fresh,hash}),{status:409})
  assert.equal(store.entries[0].attempt,undefined)
  store.proofResult="confirmed";store.holder=owner.address
  assert.equal((await call(store,"proof",{id,kind:"deposit",auth:fresh,hash})).row.state,"deposited")
 }finally{Date.now=oldNow}
})
test("simultaneous opens for the same NFT across scopes produce one durable intent",async()=>{
 const store=memory(),intents=[await makeIntent("minimart"),await makeIntent("raffle")]
 const result=await Promise.allSettled(intents.map(intent=>call(store,"open",{intent})))
 assert.equal(result.filter(r=>r.status==="fulfilled").length,1)
 assert.equal(store.entries.length,1)
})