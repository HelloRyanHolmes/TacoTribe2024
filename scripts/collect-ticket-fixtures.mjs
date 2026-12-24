import {verifyListing,announcement,RAFFLE} from "../utils/discordAnnouncements.mjs"
import fs from "node:fs"
const cases=[["octopeeps","0x3b9408b90cee4f31646dfb9c0142d0ca14c0f4efa97eb697260024dc14b9aff4",99496086],["taco","0x31d6a9072618504ee82a2160a6c8f1f51bba151211e4fb977c1d4b2a3a53def3",99496070]]
for(const [kind,hash,block] of cases){
 const data={}
 async function rpc(method,params){
  const key=JSON.stringify([method,params]);if(key in data)return data[key]
  const response=await fetch("https://polygon.drpc.org",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(15000)})
  const r=await response.json()
  if(!response.ok||r.error||!("result"in r))throw Error(method+" unavailable "+JSON.stringify(r.error))
  // Record only the public block fields and transaction properties actually consumed.
  if(method==="eth_getBlockByNumber"&&params[1]===true){
    const b=r.result
    r.result={hash:b.hash,number:b.number,transactions:b.transactions.map(t=>({hash:t.hash,transactionIndex:t.transactionIndex,to:t.to,from:t.from,...(t.to?.toLowerCase()===RAFFLE.toLowerCase()?{input:t.input}:{})}))}
  }
  data[key]=r.result;return r.result
 }
 const res=await verifyListing(hash,rpc,0,32,0,block-1)
 if(res.status!=="verified")throw Error("Historical verification failed: "+kind+" / "+res.status)
 console.log(kind,JSON.stringify(res.listing),JSON.stringify(announcement(res.listing)))
 fs.writeFileSync("tests/fixtures/tickets-"+kind+".json",JSON.stringify({hash,block,data},null,2))
}
