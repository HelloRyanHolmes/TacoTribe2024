import { get, put, BlobPreconditionFailedError } from "@vercel/blob"
import { ethers } from "ethers"
import { polygonReads } from "../../../utils/polygonReads"
import { inboxRequest } from "../../../utils/inbox.mjs"

export const dynamic="force-dynamic"
export const runtime="nodejs"
export const maxDuration=30

const store={
  contractOwner:target=>new ethers.Contract(target,["function owner() view returns (address)"],polygonReads()).owner(),
  nftOwner:item=>new ethers.Contract(item.collection,["function ownerOf(uint256) view returns (address)"],polygonReads()).ownerOf(item.id),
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
  try{
    return reply(await inboxRequest(body,store))
  }catch(error){
    if([400,401,403,409].includes(error.status))return reply({error:error.message},error.status)
    return reply({error:"Inbox unavailable. Please retry."},503)
  }
}
