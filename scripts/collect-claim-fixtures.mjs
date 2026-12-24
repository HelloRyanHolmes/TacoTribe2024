import {verifyListing,announcement} from "../utils/discordAnnouncements.mjs"
import fs from "node:fs"
const cases=[["single","0xfefcd21daee35330453ff54593bfd00f52ba2951359329a4c81597c19318bd52",99578022],["all","0xcf9dc28a017f922030ef08d9786b332d3c17dea58653013cb60e897af0896a53",86277145]]
for(const [kind,hash,block] of cases){
 const data={}
 async function rpc(method,params){
  const key=JSON.stringify([method,params])
  if(key in data)return data[key]
  const response=await fetch("https://polygon.drpc.org",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(15000)})
  const r=await response.json()
  if(!response.ok||r.error||!("result"in r))throw Error(method+" unavailable")
  data[key]=r.result; return r.result
 }
 const res=await verifyListing(hash,rpc,0,32,block-1)
 if(res.status!=="verified")throw Error("Historical verification failed: "+kind+" / "+res.status)
 console.log(kind,JSON.stringify(announcement(res.listing)))
 fs.writeFileSync("tests/fixtures/claim-"+kind+".json",JSON.stringify({hash,block,data},null,2))
}
