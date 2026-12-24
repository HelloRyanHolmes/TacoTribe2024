import {verifyListing,announcement} from "../utils/discordAnnouncements.mjs"
import fs from "node:fs"
const cases=[["draw","0x0ce3efb2eaa7f013a60e1beba721229d83775631b5acf564d8c7b99a752c1424",99440095],["purchase","0x5ce466f93f8645cf6d58d4bac95cc77d2dfdd06c9cafeb9935778ac02c353e96",62664089]]
for(const [kind,hash,block] of cases){
 let data={}
 async function rpc(method,params){
  const key=JSON.stringify([method,params])
  const url="https://polygon.drpc.org"
  if(key in data)return data[key]
  let r
  for(let i=0;i<3;i++){
   try{r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(15000)}).then(r=>r.json());if(!r.error&&"result"in r)break;console.error(kind,method,JSON.stringify(r.error));}catch(e){console.error(kind,method,e.message)}
  }
  if(!r||r.error||!("result"in r))throw Error(method+" unavailable")
  data[key]=r.result
  return r.result
 }
 try{const res=await verifyListing(hash,rpc,block-1);console.log(kind,JSON.stringify(res)); if(res.status==="verified"){console.log(JSON.stringify(announcement(res.listing)));fs.writeFileSync("tests/fixtures/announcement-"+kind+".json",JSON.stringify({hash,block,data},null,2))}}catch(e){console.error(kind,e.message)}
}
