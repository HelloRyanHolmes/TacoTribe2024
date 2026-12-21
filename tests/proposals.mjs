import assert from "node:assert/strict"
import {ethers} from "ethers"
import {readFile} from "node:fs/promises"
import {contributorAddress,verifyProposal} from "../utils/proposals.mjs"

// Exercise the same module using a disposable offline test identity only.
const testSigner=ethers.Wallet.createRandom()
const src=await readFile(new URL("../utils/proposals.mjs",import.meta.url),"utf8")
const code=src.replace(contributorAddress,testSigner.address.toLowerCase())
  .replace('"ethers"',JSON.stringify(import.meta.resolve("ethers")))
  .replace('"./listingActions.mjs"',JSON.stringify(new URL("../utils/listingActions.mjs",import.meta.url).href))
const mod=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"))
const item={collection:"0x"+"11".repeat(20),id:"12345678901234567890",price:"123.5"}
const owner="0x"+"22".repeat(20),target="0x"+"33".repeat(20)
for(const market of [true,false]){
 const ctx={item:market?item:{...item,total:"350",limit:"6"},market,owner,target}
 const link=await mod.createProposal(testSigner,ctx)
 assert.deepEqual(mod.verifyProposal(link,ctx).item,ctx.item)
 assert.throws(()=>verifyProposal(link,ctx))
 assert.throws(()=>mod.verifyProposal(link,{...ctx,owner:target}))
 assert.throws(()=>mod.verifyProposal(link,{...ctx,target:owner}))
 assert.throws(()=>mod.verifyProposal(link,{...ctx,market:!market}))
 for(const edit of [{id:"8"},{price:"77"},{expires:1},{collection:target},...market?[]:[{total:"700"},{limit:"20"}]]){
   const changed={...JSON.parse(decodeURIComponent(link.slice(10))),...edit}
   assert.throws(()=>mod.verifyProposal("#proposal="+encodeURIComponent(JSON.stringify(changed)),ctx))
 }
}
console.log("Offline proposal signing, signer restriction, amount, scope, expiry and tamper checks passed")

const moduleUrl=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64")
const inboxSource=(await readFile(new URL("../utils/inbox.mjs",import.meta.url),"utf8"))
  .replace('"ethers"',JSON.stringify(import.meta.resolve("ethers")))
  .replace('"./listingActions.mjs"',JSON.stringify(new URL("../utils/listingActions.mjs",import.meta.url).href))
  .replace('"./proposals.mjs"',JSON.stringify(moduleUrl(code)))
const {inboxRequest,inboxTargets,accessText,proposalId,requestText,validRequest}=await import(moduleUrl(inboxSource))
const admin=ethers.Wallet.createRandom()
const expires=Date.now()+3600000
const auth={expires,signature:await admin.signMessage(accessText(admin.address,expires))}
const files=new Map()
let conflict=true
const store={
  contractOwner:async()=>admin.address,
  nftOwner:async()=>testSigner.address,
  read:async path=>files.get(path)||{entries:[]},
  write:async(path,entries,version)=>{
    if(conflict){conflict=false;return false}
    assert.equal(version,files.get(path)?.version)
    files.set(path,{entries,version:(version||0)+1})
    return true
  }
}
for(const scope of ["minimart","raffle"]){
  const ctx={market:scope==="minimart",owner:admin.address,target:inboxTargets[scope],
    item:scope==="minimart"?item:{...item,total:"350",limit:"6"}}
  const hash=await mod.createProposal(testSigner,ctx)
  const call=(action,fields={},overrides={})=>inboxRequest({scope,action,...fields},{...store,...overrides})
  assert.deepEqual(await call("status"),{pending:false})
  await assert.rejects(call("submit",{hash},{nftOwner:()=>admin.address}),{status:403})
  await assert.rejects(call("submit",{hash:hash.replace("123.5","222")}),{status:403})
  assert.deepEqual(await call("submit",{hash}),{sent:true})
  assert.deepEqual(await call("submit",{hash}),{sent:true})
  assert.deepEqual(await call("status"),{pending:true})
  assert.deepEqual(await call("status",{scope:ctx.market?"raffle":"minimart"}),{pending:false})
  await assert.rejects(call("submit",{hash:await mod.createProposal(testSigner,{...ctx,item:{...ctx.item,price:"11.0"}})}),{status:409})
  await assert.rejects(call("list"),{status:401})
  await assert.rejects(call("list",{auth},{contractOwner:()=>testSigner.address}),{status:401})
  await assert.rejects(call("list",{auth:{...auth,expires:1}}),{status:401})
  await assert.rejects(call("status",{scope:"pearls"}),{status:400})
  assert.deepEqual(await call("list",{auth},{nftOwner:()=>admin.address}),{hashes:[hash],states:[{signature:undefined,closed:undefined,tx:undefined}]})
  const id=proposalId(mod.verifyProposal(hash,ctx),ctx)
  const mine={expires,signature:await testSigner.signMessage(accessText(testSigner.address,expires,true))}
  await assert.rejects(call("mine",{auth}),{status:401})
  await assert.rejects(call("list",{auth:mine}),{status:401})
  assert.deepEqual((await call("mine",{auth:mine})).hashes,[hash])
  await assert.rejects(call("check",{auth:mine,id}),{status:403})
  const proposal=mod.verifyProposal(hash,ctx)
  const signature=await admin.signMessage(requestText(proposal,ctx))
  assert.ok(validRequest(signature,proposal,ctx))
  assert.ok(!validRequest(signature,proposal,{...ctx,market:!ctx.market}))
  await assert.rejects(call("request",{auth:mine,id,signature}),{status:401})
  await assert.rejects(call("request",{auth,id,signature:auth.signature}),{status:403})
  await assert.rejects(call("request",{auth,id,signature},{nftOwner:()=>admin.address}),{status:409})
  assert.deepEqual(await call("request",{auth,id,signature}),{requested:true})
  assert.equal((await call("mine",{auth:mine})).states[0].signature,signature)
  assert.deepEqual(await call("check",{auth:mine,id}),{state:"requested",owner:admin.address.toLowerCase()})
  assert.deepEqual(await call("check",{auth:mine,id},{nftOwner:()=>admin.address}),{state:"received"})
  assert.deepEqual(await call("check",{auth:mine,id},{nftOwner:()=>target}),{state:"other"})
  await assert.rejects(call("archive",{id}),{status:401})
  const tx=ctx.market?"0x"+"ab".repeat(32):undefined
  assert.deepEqual(await call("archive",{auth,id,tx}),{closed:true})
  const closed=(await call("mine",{auth:mine})).states[0]
  assert.equal(closed.closed,true)
  assert.equal(closed.tx,tx)
  await assert.rejects(call("check",{auth:mine,id}),{status:409})
  assert.deepEqual(await call("list",{auth}),{hashes:[],states:[]})
  await assert.rejects(call("submit",{hash}),{status:409})
}
console.log("Both inboxes passed access, ownership, scope, conflict, duplicate and archive tests")
