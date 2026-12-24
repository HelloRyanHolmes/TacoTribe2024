import { prepareDiscordMedia } from "../../../utils/discordMedia.mjs"
import { delegationTraceParams, delegatedFallbackIdentity, delegatedEnvelope } from "../../../utils/delegatedClaims.mjs"
import { get, put, BlobPreconditionFailedError } from "@vercel/blob"
import { ORIGIN, isHash, verifyListing, dispatchListing, sendDiscord, makeHintGuard } from "../../../utils/discordAnnouncements.mjs"

export const dynamic="force-dynamic"
export const runtime="nodejs"
export const maxDuration=30
const reply=(status,code=200)=>Response.json({status},{status:code,headers:{"Cache-Control":"private, no-store"}})
const guard=makeHintGuard()
const store={
  async read(path){
    const blob=await get(path,{access:"private",useCache:false})
    if (!blob) return null
    return {value:await new Response(blob.stream).json(),version:blob.blob.etag}
  },
  async write(path,value,version){
    try{
      await put(path,JSON.stringify(value),{access:"private",contentType:"application/json",addRandomSuffix:false,
        allowOverwrite:!!version,ifMatch:version||undefined,cacheControlMaxAge:60})
      return true
    }catch(error){
      if (error instanceof BlobPreconditionFailedError||/already exists/i.test(error.message)) return false
      throw error
    }
  }
}

const MAX_TRACE_BYTES=4*1024*1024
async function rpcAt(url,method,params,timeout=4000){
  const response=await fetch(url,{method:"POST",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),
    signal:AbortSignal.timeout(timeout)})
  if(!response.ok)throw Error("RPC unavailable")
  let result
  if(method==="debug_traceTransaction"){
    if(Number(response.headers.get("content-length"))>MAX_TRACE_BYTES||!response.body)throw Error("Trace oversized")
    const reader=response.body.getReader(),chunks=[]
    let size=0
    try{
      while(true){
        const {done,value}=await reader.read()
        if(done)break
        size+=value.length
        if(size>MAX_TRACE_BYTES)throw Error("Trace oversized")
        chunks.push(Buffer.from(value))
      }
      result=JSON.parse(Buffer.concat(chunks).toString("utf8"))
    }finally{void reader.cancel().catch(()=>{})}
  }else result=await response.json()
  if (result.error||!("result" in result)) throw Error("RPC unavailable")
  return result.result
}
const rpc=(method,params)=>rpcAt(process.env.ANNOUNCEMENT_POLYGON_RPC,method,params)

// Only the narrow verified delegated-claim path can call this. Where the
// configured RPC does not offer debug traces, use one bounded public Polygon
// trace read; independently verify the fallback's chain and canonical outer
// transaction identity, then verify inner trace logs against PRIMARY receipt.
async function readDelegatedTrace(hash,{tx,receipt},started){
  if(!delegatedEnvelope(tx))throw Error("Unsupported delegated envelope")
  try{
    const timeout=Math.min(4000,14000-(Date.now()-started))
    if(timeout<=0)throw Error("Trace deadline")
    const trace=await rpcAt(process.env.ANNOUNCEMENT_POLYGON_RPC,"debug_traceTransaction",delegationTraceParams(hash),timeout)
    if(trace)return trace
  }catch{/* configured trace endpoint may be unsupported */}
  const timeout=Math.min(6000,16000-(Date.now()-started))
  if(timeout<=0)throw Error("Trace fallback deadline")
  const url="https://polygon.drpc.org",read=(method,params)=>rpcAt(url,method,params,timeout)
  const [secondaryChain,secondaryTx,secondaryReceipt,secondaryBlock,trace]=await Promise.all([
    read("eth_chainId",[]),read("eth_getTransactionByHash",[hash]),read("eth_getTransactionReceipt",[hash]),
    read("eth_getBlockByNumber",[receipt.blockNumber,false]),read("debug_traceTransaction",delegationTraceParams(hash))
  ])
  if(!delegatedFallbackIdentity({tx,receipt,secondaryChain,secondaryTx,secondaryReceipt,secondaryBlock})||!trace)
    throw Error("Delegated trace identity unavailable")
  return trace
}
export async function POST(request){
  const started=Date.now()
  const storeWebhook=process.env.DISCORD_GUAC_STORE_WEBHOOK
  const claimsWebhook=process.env.DISCORD_GUAC_CLAIMS_WEBHOOK
  const cutoff=value=>/^[1-9][0-9]{0,14}$/.test(value||"")?Number(value):0
  const marketActivation=storeWebhook?cutoff(process.env.ANNOUNCEMENT_START_BLOCK):0
  const claimsActivation=claimsWebhook?cutoff(process.env.ANNOUNCEMENT_CLAIMS_START_BLOCK):0
  const ticketActivation=storeWebhook?cutoff(process.env.ANNOUNCEMENT_TICKETS_START_BLOCK):0
  const stakeActivation=claimsWebhook?cutoff(process.env.ANNOUNCEMENT_STAKES_START_BLOCK):0
  if (!process.env.ANNOUNCEMENT_POLYGON_RPC || (!marketActivation&&!claimsActivation&&!ticketActivation&&!stakeActivation)) return reply("disabled")
  // Same-origin browser defense, not authentication: any submitted hash is independently
  // verified on chain. Limit volume with production WAF; no client authority or secret.
  if (request.headers.get("origin")!==ORIGIN || (request.headers.get("sec-fetch-site") && request.headers.get("sec-fetch-site")!=="same-origin")) return reply("ignored",403)
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply("ignored",415)
  let hash
  try{
    if (Number(request.headers.get("content-length"))>256) return reply("ignored",413)
    const reader=request.body.getReader()
    let chunks=[],size=0
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>256){await reader.cancel();return reply("ignored",413)}
      chunks.push(value)
    }
    const body=JSON.parse(Buffer.concat(chunks).toString("utf8"))
    if (Object.keys(body).length!==1||!isHash(body.hash)) return reply("ignored",400)
    hash=body.hash
  }catch{return reply("ignored",400)}
  try{
    const status=await guard(hash,async()=>{
      const result=await verifyListing(hash,rpc,marketActivation,32,claimsActivation,ticketActivation,stakeActivation,
        (txHash,proof)=>readDelegatedTrace(txHash,proof,started))
      if (result.status!=="verified") return result.status
      const webhook=["claim","stake"].includes(result.listing.kind)?claimsWebhook:storeWebhook
      const dispatch=await dispatchListing(result.listing,store,async payload=>{
        // Keep at least ten seconds of the function budget free for posting
        // and recording the result. Never turn a slow image into a failed alert.
        const media=await prepareDiscordMedia(result.listing,payload,Math.min(12000,Math.max(0,20000-(Date.now()-started))))
        return sendDiscord(webhook,media.payload,fetch,media.attachment)
      })
      return dispatch.status
    })
    return reply(status,status==="pending"?202:200)
  }catch{return reply("pending",503)}
}
