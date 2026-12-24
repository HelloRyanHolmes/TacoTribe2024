import { fallbackArt } from './discordFallbackArt.mjs'
const ORIGIN='https://dapps.tacotribe.shop'
const LIMIT=2*1024*1024

// Warm only the pinned same-site Discord PNG route. Fetch and consume its body
// so CDN caching is real, never forward credentials, follow redirects, or wait
// past the optional budget. Warmup failure is not a notification failure.
export async function warmDiscordArt(payload,budgetMs=1500,fetcher=fetch){
  if(!(budgetMs>0))return false
  const raw=payload?.embeds?.[0]?.thumbnail?.url||payload?.embeds?.[0]?.image?.url
  if(typeof raw!=='string')return false
  let u
  try{u=new URL(raw)}catch{return false}
  if(u.origin!==ORIGIN||u.username||u.password||u.search||u.hash||
    !/^\/api\/discord-art\/0x[a-f0-9]{40}\/(0|[1-9]\d{0,77})$/i.test(u.pathname))return false
  const controller=new AbortController()
  let timer,reader
  try{
    return await Promise.race([
      new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(false)},Math.min(1500,budgetMs))}),
      (async()=>{
        try{
          const response=await fetcher(u.href,{method:'GET',headers:{Accept:'image/png'},redirect:'error',signal:controller.signal,cache:'no-store'})
          if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='image/png'||
            Number(response.headers.get('content-length'))>LIMIT||!response.body)return false
          reader=response.body.getReader()
          let size=0,signature=new Uint8Array(0)
          while(true){
            const {done,value}=await reader.read()
            if(done)break
            size+=value.length
            if(size>LIMIT){void reader.cancel().catch(()=>{});return false}
            if(signature.length<8){
              const prefix=value.subarray(0,8-signature.length)
              signature=new Uint8Array([...signature,...prefix])
            }
          }
          return size>=8&&Array.from(signature).join(',')==='137,80,78,71,13,10,26,10'
        }catch{return false}
      })()
    ])
  } finally{clearTimeout(timer);controller.abort();if(reader)void reader.cancel().catch(()=>{})}
}


const signature=Buffer.from([137,80,78,71,13,10,26,10])
const endMarker=Buffer.from([0,0,0,0,73,69,78,68,174,66,96,130])
const validId=id=>typeof id==="string"&&/^(0|[1-9]\d{0,77})$/.test(id)
const validCollection=id=>typeof id==="string"&&/^0x[a-f0-9]{40}$/i.test(id)
export function completePNG(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<45||bytes.length>LIMIT||
    !bytes.subarray(0,8).equals(signature)||!bytes.subarray(-12).equals(endMarker)||
    bytes.readUInt32BE(8)!==13||bytes.toString("ascii",12,16)!=="IHDR")return false
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  if(!width||!height||width>512||height>512)return false
  let offset=8,idat=false
  while(offset+12<=bytes.length){
    const len=bytes.readUInt32BE(offset),type=bytes.toString("ascii",offset+4,offset+8)
    const next=offset+12+len
    if(next>bytes.length)return false
    if(type==="IDAT"&&len>0)idat=true
    if(type==="IEND")return len===0&&next===bytes.length&&idat
    offset=next
  }
  return false
}
async function fetchPNG(collection,id,signal,fetcher){
  const url=ORIGIN+"/api/discord-art/"+collection.toLowerCase()+"/"+id
  const response=await fetcher(url,{method:"GET",headers:{Accept:"image/png"},redirect:"error",signal,cache:"no-store"})
  if(!response.ok||response.headers.get("content-type")?.split(";")[0]!=="image/png"||
    Number(response.headers.get("content-length"))>LIMIT||!response.body)throw Error("Artwork unavailable")
  const reader=response.body.getReader(),chunks=[]
  let size=0
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>LIMIT)throw Error("Artwork exceeds byte limit")
      chunks.push(Buffer.from(value))
    }
    const bytes=Buffer.concat(chunks)
    if(!completePNG(bytes))throw Error("Incomplete or invalid PNG")
    return {bytes,id}
  }finally{void reader.cancel().catch(()=>{})}
}

// A batch can use any of the first three proven NFT IDs; a single or a prize
// alert may ONLY use its own exact ID. Race those reads on one shared deadline,
// so a slow gateway cannot delay the Discord post or multiply the time budget.
export async function prepareDiscordMedia(listing,payload,budgetMs=12000,fetcher=fetch){
  const original=payload?.embeds?.[0]
  const layout=original?.thumbnail?"thumbnail":original?.image?"image":null
  if(!layout)return {payload,attachment:null}
  const collection=typeof listing.collection==="string"?listing.collection.toLowerCase():""
  const ids=validCollection(collection)?[...new Set(
    (["claim","stake"].includes(listing.kind)&&listing.count>1
      ? [listing.representativeId,...(Array.isArray(listing.candidateIds)?listing.candidateIds.slice(0,3):[])]
      : [listing.id??listing.representativeId]).filter(validId))].slice(0,3):[]
  let media=null
  if(ids.length&&budgetMs>0){
    const controller=new AbortController()
    let timer
    try{
      media=await Promise.race([
        Promise.any(ids.map(id=>fetchPNG(collection,id,controller.signal,fetcher))).catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),Math.min(12000,budgetMs))})
      ])
    }finally{clearTimeout(timer);controller.abort()}
  }
  let fallback=false
  if(!media&&Object.hasOwn(fallbackArt,collection)){
    const bytes=Buffer.from(fallbackArt[collection],"base64")
    if(completePNG(bytes)){media={bytes};fallback=true}
  }
  const embed={...original}
  delete embed[layout]
  if(fallback||!media){
    const label=fallback?"NFT image unavailable — collection artwork":"NFT image unavailable"
    embed.description=[original.description,label].filter(Boolean).join("\n")
  }
  if(!media)return {payload:{...payload,embeds:[embed,...payload.embeds.slice(1)]},attachment:null}
  const filename=fallback?"collection.png":"nft.png"
  embed[layout]={url:"attachment://"+filename}
  if(!fallback&&["claim","stake"].includes(listing.kind)&&listing.count>1){
    embed.description=[original.description,"NFT #"+media.id+" pictured"].filter(Boolean).join("\n")
  }
  return {
    payload:{...payload,embeds:[embed,...payload.embeds.slice(1)],attachments:[{id:0,filename,
      description:fallback?"NFT image unavailable — collection artwork":"Verified NFT artwork #"+media.id}]},
    attachment:{filename,bytes:media.bytes}
  }
}
