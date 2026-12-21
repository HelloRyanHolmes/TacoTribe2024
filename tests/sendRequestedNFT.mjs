import assert from "node:assert/strict"
import {ethers} from "ethers"
import {sendRequestedNFT} from "../utils/sendRequestedNFT.mjs"
import {contributorAddress as account} from "../utils/proposals.mjs"

// Offline ethers signer. Decode and check the exact call passed to the wallet.
const owner="0x"+"22".repeat(20),collection="0x"+"33".repeat(20)
const id="12345678901234567890"
const row={requested:true,expires:Date.now()+60000,id:"proposal",item:{collection,id}}
const abi=new ethers.utils.Interface(["function safeTransferFrom(address,address,uint256)"])
const data=abi.encodeFunctionData("safeTransferFrom",[account,owner,id])
let calls=[],holder=account,simulate=true
const signer={
  _isSigner:true,getAddress:async()=>account,
  async call(tx){
    if(tx.data.startsWith("0x6352211e"))return ethers.utils.defaultAbiCoder.encode(["address"],[holder])
    assert.equal(tx.data,data)
    if(!simulate)throw Error("simulation rejected")
    return "0x"
  },
  async sendTransaction(tx){
    assert.equal(tx.data,data)
    assert.equal(tx.to,collection)
    assert.equal(tx.value,undefined)
    calls.push(tx)
    return {hash:"mock",wait:async()=>({status:1})}
  }
}
const options={row,owner,account,isCurrent:()=>true,activeSigner:async()=>signer,
  check:async key=>{assert.equal(key,row.id);return {state:"requested",owner}}}
for(const change of [{requested:false},{closed:true},{expires:0}]){
  await assert.rejects(sendRequestedNFT({...options,row:{...row,...change}}))
}
for(const change of [{account:owner},{isCurrent:()=>false},{activeSigner:async()=>{throw Error("wrong chain")}},
  {check:async()=>({state:"received"})},{check:async()=>({state:"requested",owner:collection})},
  {check:async()=>{throw Error("archived")}}]){
  await assert.rejects(sendRequestedNFT({...options,...change}))
}
holder=owner
await assert.rejects(sendRequestedNFT(options),/Ownership changed/)
holder=account
simulate=false
await assert.rejects(sendRequestedNFT(options),/simulation rejected/)
simulate=true
let connected=true
await assert.rejects(sendRequestedNFT({...options,isCurrent:()=>connected,check:async key=>{
  connected=false
  return options.check(key)
}}))
assert.equal(calls.length,0)
await sendRequestedNFT(options)
assert.equal(calls.length,1)
console.log("Offline transfer, destination, custody, simulation, expiry and session checks passed")
