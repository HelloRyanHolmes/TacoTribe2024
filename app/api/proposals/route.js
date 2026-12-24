import { get, put, BlobPreconditionFailedError } from "@vercel/blob"
import { ethers } from "ethers"
import { inboxRequest } from "../../../utils/inbox.mjs"

export const dynamic="force-dynamic"
export const runtime="nodejs"
export const maxDuration=30

const abi=new ethers.utils.Interface([
  "function owner() view returns (address)",
  "function ownerOf(uint256) view returns (address)"
])

// Require agreement on the wallet before granting access or accepting a draft.
async function readOwner(to,method,args){
  const data=abi.encodeFunctionData(method,args)
  async function lookup(host){
    const response=await fetch("https://"+host,{
      method:"POST",cache:"no-store",signal:AbortSignal.timeout(4000),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_call",params:[{to,data},"latest"]})
    })
    if(!response.ok)throw Error("Polygon unavailable")
    return abi.decodeFunctionResult(method,(await response.json()).result)[0]
  }
  const results=await Promise.all(["polygon-bor-rpc.publicnode.com","polygon.drpc.org"]
    .map(host=>lookup(host).catch(()=>null)))
  if(results[0] && results[0]===results[1])return results[0]
  const third=await lookup("polygon.gateway.tenderly.co")
  if(results.includes(third))return third
  throw Error("Could not verify owner")
}

const store={
  contractOwner:target=>readOwner(target,"owner",[]),
  nftOwner:item=>readOwner(item.collection,"ownerOf",[item.id]),
  async read(path){
    const blob=await get(path,{access:"private",useCache:false})
    if(!blob)return {entries:[]}
    return {entries:await new Response(blob.stream).json(),version:blob.blob.etag}
  },
  async write(path,entries,version){
    try{
      await put(path,JSON.stringify(entries),{
        access:"private",contentType:"application/json",addRandomSuffix:false,
        allowOverwrite:!!version,ifMatch:version,cacheControlMaxAge:60
      })
      return true
    }catch(error){
      if(error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message))return false
      throw error
    }
  }
}

const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}})

export async function POST(request){
  if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"JSON required."},415)
  let body
  try{
    const text=await request.text()
    if(text.length>4096)return reply({error:"Request too large."},413)
    body=JSON.parse(text)
    if(!body || typeof body!=="object")throw Error()
  }catch{return reply({error:"Invalid request."},400)}
  // Legacy records remain readable, requestable, publishable and archivable.
  // Stale clients must reload for new proposals to avoid racing the custody ledger.
  if (body.action==="submit") return reply({error:"Refresh the dApp to use the new NFT deposit workflow."},409)
  try{
    return reply(await inboxRequest(body,store))
  }catch(error){
    if([400,401,403,409].includes(error.status))return reply({error:error.message},error.status)
    return reply({error:"Inbox unavailable. Please retry."},503)
  }
}
