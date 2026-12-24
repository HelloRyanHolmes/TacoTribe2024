import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import sharp from "sharp"
import { completePNG, prepareDiscordMedia } from "../utils/discordMedia.mjs"
import { fallbackArt } from "../utils/discordFallbackArt.mjs"
import { announcement, sendDiscord, dispatchListing, verifyListing } from "../utils/discordAnnouncements.mjs"

const address="0x47fae0155f418f7355b1ca8e46589811c272a7a8"
const recipient="0x"+"33".repeat(20),hash="0x"+"11".repeat(32)
const claim={kind:"claim",collection:address,id:"3013",count:1,recipient,amount:"1000000000000000000",hash,name:"Taco Tribe",contract:"0x"+"22".repeat(20),blockHash:"0x"+"55".repeat(32)}
const png=await sharp({create:{width:4,height:4,channels:4,background:"#01ff00"}}).png().toBuffer()
const headers={"content-type":"image/png","content-length":String(png.length)}
const fakeWebhook="https://discord.com/api/webhooks/123456789012345678/mock_only"
const mockResponse=()=>new Response(png,{headers})
const payload=announcement(claim)

test("single claim fetches only the exact NFT and attaches its real bytes, retaining compact fields",async()=>{
 const called=[]
 const media=await prepareDiscordMedia({...claim,candidateIds:["1480","111"]},payload,1000,async (url,options)=>{
   called.push(url);assert.equal(options.redirect,"error");assert.equal(options.headers.Accept,"image/png");return mockResponse()
 })
 assert.deepEqual(called,["https://dapps.tacotribe.shop/api/discord-art/"+address+"/3013"])
 assert.equal(media.payload.embeds[0].thumbnail.url,"attachment://nft.png")
 assert.equal(media.payload.embeds[0].image,undefined)
 assert.deepEqual(media.payload.embeds[0].fields,payload.embeds[0].fields)
 assert.equal(media.payload.embeds[0].description,payload.embeds[0].description)
 assert.deepEqual(media.attachment.bytes,png)
 assert(completePNG(media.attachment.bytes))
})
test("batch reads at most three verified candidates in parallel and uses first actual available NFT",async()=>{
 const listing={...claim,id:undefined,representativeId:"3013",candidateIds:["3013","1480","111","222"],count:20}
 const called=[]
 const media=await prepareDiscordMedia(listing,announcement(listing),1000,async (url,options)=>{
   called.push(url.split("/").at(-1))
   if(url.endsWith("/1480"))return mockResponse()
   return new Promise((_,reject)=>options.signal.addEventListener("abort",()=>reject(Error("cancelled"))))
 })
 assert.deepEqual(called,["3013","1480","111"])
 assert.equal(media.payload.embeds[0].thumbnail.url,"attachment://nft.png")
 assert.match(media.payload.embeds[0].description,/NFT #1480 pictured/)
 assert.match(media.payload.embeds[0].description,/Stake your Tacos/)
 assert.deepEqual(media.attachment.bytes,png)
})
test("deadline, malformed/truncated/oversized artwork use distinctly labeled reserved collection PNG",async()=>{
 const bad=[
   ()=>new Promise(()=>{}),
   ()=>new Response(png.subarray(0,8),{headers:{"content-type":"image/png"}}),
   ()=>new Response("<html>no</html>",{headers:{"content-type":"image/png"}}),
   ()=>new Response(png,{headers:{"content-type":"image/png","content-length":"3000000"}}),
   ()=>new Response(png.subarray(0,-12),{headers:{"content-type":"image/png"}}),
   ()=>new Response(null,{status:502}),
 ]
 for(const fetcher of bad){
   const start=Date.now(),media=await prepareDiscordMedia(claim,payload,20,fetcher)
   assert.ok(Date.now()-start<500)
   assert.equal(media.payload.embeds[0].thumbnail.url,"attachment://collection.png")
   assert.match(media.payload.embeds[0].description,/NFT image unavailable.*collection artwork/)
   assert.deepEqual(media.payload.embeds[0].fields,payload.embeds[0].fields)
   assert.deepEqual(media.attachment.bytes,Buffer.from(fallbackArt[address],"base64"))
   assert(completePNG(media.attachment.bytes))
 }
})
test("all eight official collection portraits are decodable small distinct PNGs",async()=>{
 assert.equal(Object.keys(fallbackArt).length,8)
 const distinct=new Set()
 for(const base64 of Object.values(fallbackArt)){
   const bytes=Buffer.from(base64,"base64")
   assert(completePNG(bytes))
   const meta=await sharp(bytes).metadata()
   assert.equal(meta.format,"png");assert.ok(meta.width<=256&&meta.height<=256)
   distinct.add(base64)
 }
 assert.equal(distinct.size,8)
})
test("unknown marketplace artwork failure preserves text and does not fake a collection",async()=>{
 const listing={kind:"purchase",collection:"0x"+"44".repeat(20),id:"1",cost:"1000000000000000000",market:true,recipient,hash,name:"Third-party prize"}
 const original=announcement(listing)
 const media=await prepareDiscordMedia(listing,original,0,()=>assert.fail("deadline exhausted"))
 assert.equal(media.attachment,null);assert.equal(media.payload.embeds[0].image,undefined)
 assert.match(media.payload.embeds[0].description,/NFT image unavailable/)
 assert.deepEqual(media.payload.embeds[0].fields,original.embeds[0].fields)
})
test("full-size Store posts keep image layout while tickets keep thumbnail layout",async()=>{
 for(const kind of ["purchase","tickets"]){
   const listing={kind,collection:address,id:"5309",count:"2",remaining:"3",cost:"1000000000000000000",market:true,recipient,hash,name:"Taco Tribe"}
   const original=announcement(listing),media=await prepareDiscordMedia(listing,original,1000,async()=>mockResponse())
   assert.equal(media.payload.embeds[0][kind==="purchase"?"image":"thumbnail"].url,"attachment://nft.png")
   assert.deepEqual(media.payload.embeds[0].fields,original.embeds[0].fields)
 }
})
test("mock Discord receives proper multipart, bounded PNG, wait=true and original payload",async()=>{
 const media=await prepareDiscordMedia(claim,payload,1000,async()=>mockResponse())
 const r=await sendDiscord(fakeWebhook,media.payload,async(url,options)=>{
   assert.equal(url.searchParams.get("wait"),"true");assert.equal(options.redirect,"error")
   assert(options.body instanceof FormData);assert.equal(options.headers,undefined)
   const data=JSON.parse(options.body.get("payload_json"))
   assert.equal(data.embeds[0].thumbnail.url,"attachment://nft.png")
   assert.equal(data.attachments[0].filename,"nft.png")
   const file=options.body.get("files[0]")
   assert.equal(file.name,"nft.png");assert.equal(file.type,"image/png")
   assert.deepEqual(Buffer.from(await file.arrayBuffer()),png)
   return {ok:true,status:200,json:async()=>({id:"123456789012345678"})}
 },media.attachment)
 assert.deepEqual(r,{status:"sent",messageId:"123456789012345678"})
})
test("ambiguous multipart delivery is quarantined without another send",async()=>{
 let record=null,seq=0,sends=0
 const store={read:async()=>record?structuredClone(record):null,write:async(path,value,version)=>{
   if((record?.version||null)!==version)return false
   record={value:structuredClone(value),version:String(++seq)};return true
 }}
 const send=async p=>{
   const media=await prepareDiscordMedia(claim,p,0,()=>assert.fail())
   return sendDiscord(fakeWebhook,media.payload,async()=>{sends++;throw Error("network unknown")},media.attachment)
 }
 assert.equal((await dispatchListing(claim,store,send,100)).status,"quarantined")
 assert.equal((await dispatchListing(claim,store,send,200)).status,"quarantined");assert.equal(sends,1)
})
test("verified historical batch candidates come only from canonical claim calldata",async()=>{
 const {hash,block,data}=JSON.parse(await readFile(new URL("./fixtures/claim-all.json",import.meta.url),"utf8"))
 const result=await verifyListing(hash,async(m,p)=>structuredClone(data[JSON.stringify([m,p])]),0,32,block-1)
 assert.equal(result.status,"verified")
 assert.equal(result.listing.candidateIds.length,3)
 assert.equal(result.listing.candidateIds[0],result.listing.representativeId)
 assert.equal(new Set(result.listing.candidateIds).size,3)
})
