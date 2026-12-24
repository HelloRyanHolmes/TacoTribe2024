import {get,put,BlobPreconditionFailedError} from "@vercel/blob"
import {ethers} from "ethers"
import {depositRequest,activeListing,verifyDepositProof} from "../../../utils/depositWorkflow.mjs"
import {inboxTargets} from "../../../utils/inbox.mjs"
export const dynamic="force-dynamic"
export const runtime="nodejs"
export const maxDuration=30
const iface=new ethers.utils.Interface(["function owner() view returns(address)","function ownerOf(uint256) view returns(address)"])
async function rpcAt(url,method,params){
  const r=await fetch(url,{method:"POST",cache:"no-store",signal:AbortSignal.timeout(5000),redirect:"error",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})})
  if(!r.ok)throw Error("Polygon unavailable")
  const j=await r.json()
  if(j.error||!("result" in j))throw Error("Polygon unavailable")
  return j.result
}
const endpoints=["https://polygon.drpc.org","https://polygon.gateway.tenderly.co"]
const rpc=(method,params)=>rpcAt(endpoints[0],method,params)
async function ownerRead(to,method,args=[]){
  const data=iface.encodeFunctionData(method,args)
  const values=await Promise.all(endpoints.map(url=>rpcAt(url,"eth_call",[{to,data},"latest"])))
  if(values[0]!==values[1])throw Error("Polygon ownership disagreement")
  return iface.decodeFunctionResult(method,values[0])[0]
}
const store={
  contractOwner:target=>ownerRead(target,"owner"),
  nftOwner:item=>ownerRead(item.collection,"ownerOf",[item.id]),
  listed:async item=>{
    const results=await Promise.all(endpoints.map(url=>activeListing((m,p)=>rpcAt(url,m,p),item)))
    if(results[0]!==results[1])throw Error("Polygon listing disagreement")
    return results[0]
  },
  head:async()=>ethers.BigNumber.from(await rpc("eth_blockNumber",[])).toNumber(),
  proof:async(row,kind,hash)=>{
    const results=await Promise.all(endpoints.map(url=>verifyDepositProof((m,p)=>rpcAt(url,m,p),row,kind,hash)))
    if(results[0]!==results[1])return "pending"
    return results[0]
  },
  async read(path){
    const b=await get(path,{access:"private",useCache:false})
    if(!b)return {entries:[]}
    return {entries:await new Response(b.stream).json(),version:b.blob.etag}
  },
  async write(path,entries,version){
    try{await put(path,JSON.stringify(entries),{access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:!!version,
      ifMatch:version||undefined,cacheControlMaxAge:60});return true}
    catch(e){if(e instanceof BlobPreconditionFailedError||/already exists/i.test(e.message))return false;throw e}
  },
  async legacyPending(item){
    const scopes=Object.keys(inboxTargets)
    const results=await Promise.all(scopes.map(async scope=>{
      const owner=(await store.contractOwner(inboxTargets[scope])).toLowerCase()
      const {entries}=await store.read("inbox/"+scope+"-"+owner+".json")
      return entries.some(r=>!r.closed&&r.expires>Date.now()&&r.nft===item.collection.toLowerCase()+"-"+item.id)
    }))
    return results.some(Boolean)
  }
}
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}})
export async function POST(request){
  if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"JSON required."},415)
  if(request.headers.get("origin")!=="https://dapps.tacotribe.shop")return reply({error:"Wrong origin."},403)
  try{
    // bounded reader; no externally supplied URLs or RPC methods
    const reader=request.body.getReader()
    let chunks=[],size=0
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>6000){await reader.cancel();return reply({error:"Request too large."},413)}chunks.push(value)}
    let body
    try{body=JSON.parse(Buffer.concat(chunks).toString("utf8"))}catch{return reply({error:"Invalid JSON."},400)}
    return reply(await depositRequest(body,store))
  }catch(e){return [400,401,403,409].includes(e.status)?reply({error:e.message},e.status):reply({error:"Deposit service unavailable. Do not submit another transaction. Reconcile wallet activity."},503)}
}
