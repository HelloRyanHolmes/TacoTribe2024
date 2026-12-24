import test from "node:test"
import assert from "node:assert/strict"
import {readFile} from "node:fs/promises"
import {isWalletSelection} from "../utils/activeSigner.js"
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8")
const owner="0x"+"22".repeat(20),main="0x"+"11".repeat(20),connector={id:"metamask"},other={id:"other"}
const template=await read("components/UI/template/stakeTemplate.js")
const soft=await read("components/UI/Buttons/StakingButtons/SoftStake.jsx")
const notStaked=await read("components/UI/Buttons/StakingButtons/NotStaked.jsx")

test("active claim/stake entry points use selected connector, confirmed receipt and in-place refresh",async()=>{
 for(const [src,method] of [[soft,"claim"],[notStaked,"softStake"],[notStaked,"softStakeAll"]]){
   const start=src.indexOf("  async function stakingSetup()")
   const first=src.indexOf(method==="claim"?"  async function claim(tokenId)":"  async function softStake(tokenId)",start)
   const setup=src.slice(start,first)
   const bodyStart=src.indexOf("  async function "+method+"(")
   const bodyEnd=method==="claim"?src.indexOf("  async function claimAll()",bodyStart):
     method==="softStake"?src.indexOf("  // async function hardStake(tokenId)",bodyStart):
     src.indexOf("  // async function hardStakeAll()",bodyStart)
   const handler=src.slice(bodyStart,bodyEnd)
   assert(!/window\.location\.reload|router\.refresh|router\.push/.test(handler))
   const signatures=[],announcements=[],refresh=[],contractCalls=[]
   const contract={ [method]:async(...args)=>{contractCalls.push(args);return{hash:"hash",wait:async()=>({status:1,transactionHash:"confirmed"})}} }
   const scope=["activeSigner","address","connector","ethers","add","stakingabi","Swal","error","setLoader","tacoType","displayNFT","queueAnnouncement","onRefresh","claimingAll","console"]
   const compiled=new Function(...scope,setup+"\n"+handler+"\nreturn "+method)
   const click=compiled(async(a,c)=>{signatures.push([a,c]);return "selected-signer"},owner,connector,{Contract:function(a,b,signer){
      assert.equal(signer,"selected-signer");return contract}},null,[],{fire:()=>{}},null,()=>{},0,[{tokenId:1},{tokenId:2}],h=>announcements.push(h),()=>refresh.push(owner),{current:false},{log:()=>{}})
   await click(1)
   assert.deepEqual(signatures,[[owner,connector]]);assert.deepEqual(announcements,["confirmed"]);assert.deepEqual(refresh,[owner])
   assert.deepEqual(contractCalls,method==="softStakeAll"?[[0,[1,2]]]:[[0,1]])
 }
 const all=soft.slice(soft.indexOf("  async function claimAll()"),soft.indexOf("  // async function hardStake(tokenId)"))
 assert.match(all,/activeSigner\(address,\s*connector\)/)
 assert.match(all,/if \(refresh\) onRefresh\(\)/)
 assert.doesNotMatch(all,/window\.location\.reload|router\.refresh|router\.push/)
})
test("in-place post-receipt holdings refresh runs only on exact current selected account, connector and collection",()=>{
 const block=template.slice(template.indexOf("  const isCurrentSelection"),template.indexOf("  const current = holdings"))
 let selected={address:owner,connector,isConnected:true}
 const scope={current:{address:owner,connector,tacoType:0}}
 let resets=0,retry=0,guac=0
 const refresh=new Function("isWalletSelection","address","connector","scope","tacoType","setHoldings","setRetry","refreshGuac",block+"\nreturn refreshHoldings")(
  (a,c)=>isWalletSelection(a,c,selected),owner,connector,scope,0,()=>resets++,update=>{retry=update(retry)},()=>guac++)
 refresh();assert.deepEqual([resets,retry,guac],[1,1,1])
 selected={address:main,connector,isConnected:true};refresh()
 selected={address:owner,connector:other,isConnected:true};refresh()
 selected={address:owner,connector,isConnected:true};scope.current.tacoType=1;refresh()
 assert.deepEqual([resets,retry,guac],[1,1,1])
})
test("late public holdings response cannot overwrite real new account or connector; effect cleanup also cancels",async()=>{
 const block=template.slice(template.indexOf("  useEffect(() => {"),template.indexOf("  const [nftType"))
 async function scenario({switchTo,cleanup=false}={}){
  let account={address:owner,connector,isConnected:true},effect,resolve
  const writes=[]
  const run=new Function("useEffect","address","connector","tacoType","retry","ethers","contractAdds","sauceInfoabi","abinew","polygonReads","readHoldings","isCurrentSelection","setHoldings",block)
  run(fn=>effect=fn,owner,connector,0,0,{Contract:function(){return {}}},{consolidation:"contract"},[],[],()=>({}),
    async(c,t,a)=>{assert.equal(a,owner);return new Promise(r=>resolve=r)},()=>isWalletSelection(owner,connector,account),x=>writes.push(x))
  const cancel=effect()
  if(cleanup)cancel()
  if(switchTo)account=switchTo
  resolve([{tokenId:7}]);await new Promise(r=>setImmediate(r))
  return writes
 }
 assert.deepEqual(await scenario(),[{address:owner,connector,type:0,items:[{tokenId:7}]}])
 for(const opts of [{switchTo:{address:main,connector,isConnected:true}},
   {switchTo:{address:owner,connector:other,isConnected:true}},
   {switchTo:{address:owner,connector,isConnected:false}},{cleanup:true}])
  assert.deepEqual(await scenario(opts),[])
})

test("a genuine wallet change during Claim All stops before the next batch, keeps confirmed hint and resumable checkpoint",async()=>{
 const {ethers}=await import("ethers")
 const {claimInBatches,MAX_CLAIM_BATCH,claimTokenIds,claimPlanKey,readClaimPlan,saveClaimPlan}=await import("../utils/claimBatches.mjs")
 const body=soft.slice(soft.indexOf("  async function claimAll()"),soft.indexOf("  // async function hardStake(tokenId)"))
 const ids=Array.from({length:333},(_,i)=>i+1)
 const displayNFT=ids.map(tokenId=>({tokenId,unclaimedAmount:1}))
 let account={address:owner,connector,isConnected:true},refreshes=0
 const calls=[],hashes=[],dialogs=[],storage=new Map(),signatureChecks=[]
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}
 const contract={
  estimateGas:{claimAll:async()=>ethers.BigNumber.from(200000)},
  claimAll:async(type,batch)=>{
   calls.push([...batch])
   return {hash:"0x"+"55".repeat(32),wait:async()=>{
    // This is a genuine user account switch after an accepted request, not
    // a synthetic refresh response. Do not interrupt its existing receipt.
    account={address:main,connector:other,isConnected:true}
    return {status:1,transactionHash:"0x"+"55".repeat(32)}
   }}
  }
 }
 const getSigner=async(a,c)=>{
   signatureChecks.push([a,c])
   if(!isWalletSelection(a,c,account))throw Error("Wallet selection changed")
   return "selected-signer"
 }
 const names=["address","connector","tacoType","displayNFT","claimingAll","window","Swal","setLoader","onRefresh",
  "claimInBatches","MAX_CLAIM_BATCH","claimTokenIds","claimPlanKey","readClaimPlan","saveClaimPlan","polygonReads",
  "queueAnnouncement","ethers","activeSigner","isWalletSelection","add","stakingabi","console"]
 const click=new Function(...names,body+"\nreturn claimAll")(owner,connector,0,displayNFT,{current:false},{localStorage},
  {fire:async m=>{dialogs.push(m);return {isConfirmed:true}}},()=>{},()=>{
   if(isWalletSelection(owner,connector,account))refreshes++
  },claimInBatches,MAX_CLAIM_BATCH,claimTokenIds,claimPlanKey,readClaimPlan,saveClaimPlan,()=>assert.fail("no pending tx read requested"),
  h=>hashes.push(h),{Contract:function(a,b,signer){assert.equal(signer,"selected-signer");return contract}},getSigner,(a,c)=>isWalletSelection(a,c,account),null,[],{log:()=>{}})
 await click()
 assert.deepEqual(calls,[ids.slice(0,100)])
 assert.deepEqual(hashes,["0x"+"55".repeat(32)])
 assert.deepEqual(readClaimPlan(localStorage,claimPlanKey(owner,0)),{remaining:ids.slice(100),pending:null})
 assert.equal(readClaimPlan(localStorage,claimPlanKey(main,0)),null)
 assert(signatureChecks.every(([a,c])=>a===owner&&c===connector))
 assert.equal(account.address,main);assert.equal(account.connector,other);assert.equal(refreshes,0)
 assert.match(dialogs.at(-1).text,/100 NFTs confirmed; 233 remain/)
 assert.match(dialogs.at(-1).text,/Return to the original wallet/)
})
