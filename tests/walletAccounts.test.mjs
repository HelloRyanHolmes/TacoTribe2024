import test from "node:test"
import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { createConfig, getAccount, watchAccount } from "@wagmi/core"
import { readAccounts, reconcile, switchError, supportsPicker } from "../utils/walletAccounts.mjs"
import { activeSigner, isWalletSelection } from "../utils/activeSigner.js"

const main = "0x"+"11".repeat(20)
const owner = "0x"+"22".repeat(20)

test("MetaMask prompts only on request and re-reads authorized accounts",async()=>{
  const calls=[]
  const wallet={isMetaMask:true,request:async call=>{
    calls.push(call)
    if (call.method==="eth_accounts") return [main,owner,owner]
    assert.deepEqual(call,{method:"wallet_requestPermissions",params:[{eth_accounts:{}}]})
  }}
  assert.deepEqual(await readAccounts(wallet),[main,owner])
  assert.equal(calls.length,1)
  assert.deepEqual(await readAccounts(wallet,true),[main,owner])
  assert.deepEqual(calls.map(c=>c.method),["eth_accounts","wallet_requestPermissions","eth_accounts"])
  assert(!supportsPicker({...wallet,session:{}}))
  await assert.rejects(readAccounts({...wallet,isWalletConnect:true},true), /Reconnect/)
  assert.match(switchError({code:4001}),/cancelled/)
  assert.match(switchError({code:-32002}),/pending/)
})

test("wagmi, signer, owner session and mobile resume follow wallet selection", async()=>{
  const config=createConfig({publicClient:{chain:{id:137}}})
  const connector=new EventEmitter()
  let accounts=[main,owner]
  connector.id="test"
  connector.getProvider=async()=>({request:async({method})=>{
    if (method==="eth_accounts")return accounts
    if (method==="eth_chainId")return "0x89"
    throw Error("Unexpected wallet request: "+method)
  }})
  config.setState(s=>({...s,connector,status:"connected",data:{account:main,chain:{id:137}}}))
  const events=[]
  const stop=watchAccount(state=>events.push(state.address))
  const picked=reconcile(config,connector,main,accounts,null,owner)
  assert.equal(getAccount().address,owner)
  assert.equal(events.at(-1),owner)
  assert.equal(await (await activeSigner(owner)).getAddress(),owner)
  await assert.rejects(activeSigner(main),/Reconnect/)
  reconcile(config,connector,owner,accounts,picked)
  assert.equal(getAccount().address,owner)
  assert.equal(reconcile(config,{},owner,[main]),null)
  assert.equal(reconcile(config,connector,main,[main]),null)
  assert.throws(()=>reconcile(config,connector,owner,[main],picked,owner),/no longer shared/)
  accounts=[main]
  await assert.rejects(activeSigner(owner),/Polygon/)
  reconcile(config,connector,owner,accounts,picked)
  assert.equal(getAccount().address,main)
  accounts=[owner,main]
  reconcile(config,connector,main,accounts)
  assert.equal(getAccount().address,owner)
  connector.emit("change",{account:main})
  assert.equal(getAccount().address,main)
  reconcile(config,connector,main,[])
  assert(!getAccount().isConnected)
  stop()
})

test("unchanged authorized-list event retains only explicit secondary choice, real changes release it",async()=>{
 const config=createConfig({publicClient:{chain:{id:137}}})
 const connector=new EventEmitter(),newConnector=new EventEmitter()
 connector.id="test";newConnector.id="other"
 const third="0x"+"33".repeat(20)
 let requests=[]
 connector.getProvider=async()=>({request:async ({method})=>{
  requests.push(method)
  if(method==="eth_chainId")return "0x89"
  if(method==="eth_accounts")return [main,owner,third]
  throw Error("Unexpected wallet action "+method)
 }})
 config.setState(s=>({...s,connector,status:"connected",data:{account:main,chain:{id:137}}}))
 let choice=reconcile(config,connector,main,[main,owner,third],null,owner)
 assert.equal(choice.explicit,true)
 assert.equal(getAccount().address,owner)
 assert.equal(await (await activeSigner(owner,connector)).getAddress(),owner)
 // An unchanged MetaMask account-list event may still make wagmi echo main.
 connector.emit("change",{account:main})
 assert.equal(getAccount().address,main)
 choice=reconcile(config,connector,main,[main,owner,third],choice)
 assert.equal(getAccount().address,owner);assert.equal(choice.explicit,true)
 assert.equal(await (await activeSigner(owner,connector)).getAddress(),owner)
 // A real wallet primary change to third must supersede the old explicit pick.
 choice=reconcile(config,connector,owner,[third,main,owner],choice)
 assert.equal(getAccount().address,third);assert.equal(choice.explicit,false)
 assert(!isWalletSelection(owner,connector))
 // Explicitly choose secondary again, then remove it from authorized accounts.
 choice=reconcile(config,connector,third,[third,main,owner],choice,owner)
 choice=reconcile(config,connector,owner,[third,main],choice)
 assert.equal(getAccount().address,third);assert.equal(choice.explicit,false)
 // A different connector with the same list cannot inherit old explicit choice.
 config.setState(s=>({...s,connector:newConnector,status:"connected",data:{account:main,chain:{id:137}}}))
 const changed=reconcile(config,newConnector,main,[main,owner],{explicit:true,address:owner,primary:main,connector})
 assert.equal(changed.address,main);assert.equal(changed.explicit,false)
 assert(requests.every(m=>m==="eth_accounts"||m==="eth_chainId"))
})

test("activeSigner rejects genuine connector or account changes during async provider lookup",async()=>{
 const config=createConfig({publicClient:{chain:{id:137}}})
 const old=new EventEmitter(),other=new EventEmitter()
 old.id="old";other.id="other"
 const wallet={request:async({method})=>{
  if(method==="eth_chainId")return "0x89"
  if(method==="eth_accounts")return [main,owner]
  throw Error("Unexpected wallet action "+method)
 }}
 let release
 old.getProvider=()=>new Promise(resolve=>{release=resolve})
 config.setState(s=>({...s,connector:old,status:"connected",data:{account:owner,chain:{id:137}}}))
 let pending=activeSigner(owner,old)
 assert(release)
 // Same address but different connector is still a real selection change.
 config.setState(s=>({...s,connector:other,status:"connected",data:{account:owner,chain:{id:137}}}))
 release(wallet)
 await assert.rejects(pending,/selection changed/)
 await assert.rejects(activeSigner(owner,old),/Reconnect/)
 config.setState(s=>({...s,connector:old,status:"connected",data:{account:owner,chain:{id:137}}}))
 pending=activeSigner(owner,old)
 assert(release)
 config.setState(s=>({...s,data:{...s.data,account:main}}))
 release(wallet)
 await assert.rejects(pending,/selection changed/)
 assert.equal(getAccount().address,main)
})
