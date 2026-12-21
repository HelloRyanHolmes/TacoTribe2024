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
