import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import sharp from 'sharp'
import {discordPNG,resolveDiscordPNG,discordArtSource,DISCORD_ART_SIZE,DISCORD_ART_MAX_BYTES,DISCORD_PNG_MAX_BYTES} from '../utils/discordArt.mjs'
import {warmDiscordArt} from '../utils/discordMedia.mjs'

const fixture=name=>fs.readFileSync(new URL('./fixtures/'+name,import.meta.url))
const address='0x47fae0155f418f7355b1ca8e46589811c272a7a8'
const guaco='0xadfcde93709670e2fc8501a5631842a43bf7133f'
const url='https://dapps.tacotribe.shop/api/discord-art/'+address+'/5309'
const signature=Buffer.from([137,80,78,71,13,10,26,10])
const raw=bytes=>sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true})
for(const [file,collection,id] of [['taco-5309.avif',address,'5309'],['guaco-201.avif',guaco,'201']]){
 test('real '+file+' converts to actual exact 500x500 PNG without changing pixels',async()=>{
   const input=fixture(file)
   assert.equal(crypto.createHash('sha256').update(input).digest('hex'),id==='5309'?'b48d73f9369f0cf3920c1a1f243519c38dc514cf946e2ba32614201c4fd026f6':'f1155f8adba8a40fe09da94fbb0e52a43993a323675146ab2608ad845353be7d')
   let reads=0
   const png=await resolveDiscordPNG(collection,id,async(a,i)=>{reads++;assert.equal(a,collection);assert.equal(i,id);return {bytes:input,type:'image/avif'}})
   assert.equal(reads,1)
   assert.deepEqual(png.subarray(0,8),signature)
   assert.ok(png.length<=DISCORD_PNG_MAX_BYTES)
   const original=await raw(input),converted=await raw(png)
   assert.equal(converted.info.width,500); assert.equal(converted.info.height,500)
   assert.equal(converted.info.channels,original.info.channels)
   assert.deepEqual(converted.data,original.data)
   console.log(file+' normalized '+input.length+' bytes -> '+png.length+' PNG bytes (pixels identical)')
 })
}
test('existing PNG or WebP retain aspect, transparency, and do not upscale/crop',async()=>{
 const small=Buffer.from([255,0,0,255,0,255,0,100,0,0,255,255,255,255,0,0,12,34,56,255,23,66,99,255])
 for (const format of ['png','webp']){
   const input=await sharp(small,{raw:{width:3,height:2,channels:4}}).toFormat(format,{lossless:true}).toBuffer()
   const converted=await discordPNG(input),a=await raw(input),b=await raw(converted)
   assert.deepEqual(b.data,a.data);assert.equal(b.info.width,3);assert.equal(b.info.height,2)
 }
 const large=await sharp({create:{width:1800,height:900,channels:3,background:'#123456'}}).png().toBuffer()
 const out=await sharp(await discordPNG(large)).metadata()
 assert.equal(out.width,DISCORD_ART_SIZE);assert.equal(out.height,DISCORD_ART_SIZE/2)
})
test('untrusted SVG/XML, forged header, invalid token, compressed size and excessive pixel count fail closed',async()=>{
 for(const bad of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///etc/passwd"/></svg>'),Buffer.from('<html>not art</html>'),signature,Buffer.alloc(DISCORD_ART_MAX_BYTES+1)]){
   await assert.rejects(()=>discordPNG(bad))
 }
 const bomb=await sharp({create:{width:4100,height:4100,channels:3,background:'#ffffff'}}).png().toBuffer()
 await assert.rejects(()=>discordPNG(bomb))
 await assert.rejects(()=>resolveDiscordPNG(address,'../x',()=>assert.fail('invalid token fetched')))
 await assert.rejects(()=>resolveDiscordPNG(address,'5309',async()=>{throw Error('unavailable')}))
})
test('warmup fetches only exact PNG route, without redirects; consumes bounded bytes',async()=>{
 const payload={embeds:[{thumbnail:{url}}]}
 const png=await discordPNG(fixture('taco-5309.avif'))
 let n=0
 assert.equal(await warmDiscordArt(payload,1000,async(u,options)=>{
   n++;assert.equal(u,url);assert.equal(options.redirect,'error');assert.equal(options.headers.Accept,'image/png')
   return new Response(png,{headers:{'content-type':'image/png','content-length':String(png.length)}})
 }),true)
 assert.equal(n,1)
 for(const wrong of ['https://evil.example/api/discord-art/'+address+'/5309',url+'?x=y','https://dapps.tacotribe.shop/api/nft-art/'+address+'/5309','https://user@dapps.tacotribe.shop/api/discord-art/'+address+'/5309']){
   assert.equal(await warmDiscordArt({embeds:[{image:{url:wrong}}]},1000,()=>assert.fail('unexpected fetch')),false)
 }
})
test('warmup handles timeout, unavailable, HTML and oversized body without failing alert or hanging',async()=>{
 const payload={embeds:[{image:{url}}]}
 for(const result of [
  ()=>new Response(null,{status:502}),
  ()=>new Response('<html>no</html>',{headers:{'content-type':'text/html'}}),
  ()=>new Response(signature,{headers:{'content-type':'image/png','content-length':String(DISCORD_PNG_MAX_BYTES+1)}}),
  ()=>new Response(Buffer.alloc(DISCORD_PNG_MAX_BYTES+1),{headers:{'content-type':'image/png'}}),
  ()=>new Response('fake',{headers:{'content-type':'image/png'}}),
  ()=>{throw Error('offline')}
 ])assert.equal(await warmDiscordArt(payload,1000,async()=>result()),false)
 assert.equal(await warmDiscordArt(payload,0,()=>assert.fail('deadline')),false)
 const start=Date.now()
 assert.equal(await warmDiscordArt(payload,10,()=>new Promise(()=>{})),false)
 assert.ok(Date.now()-start<500)
})

test('Discord source prefers the exact cached browser NFT, falls back only to same identity',async()=>{
 const input=fixture('taco-5309.avif')
 let fetched=0
 const first=await discordArtSource(address,'5309',{fetcher:async(u,o)=>{
   fetched++;assert.equal(u,'https://dapps.tacotribe.shop/api/nft-art/'+address+'/5309')
   assert.equal(o.redirect,'error')
   return new Response(input)
 },resolver:()=>assert.fail('cached source should win')})
 assert.equal(fetched,1);assert.deepEqual(first.bytes,input)
 for(const f of [()=>new Response(null,{status:502}),()=>new Response('<html>error</html>'),()=>{throw Error('unavailable')}]){
  const fallback=await discordArtSource(address,'5309',{fetcher:f,resolver:async(a,i)=>{
    assert.equal(a,address);assert.equal(i,'5309');return {bytes:input,type:'image/avif'}
  }})
  assert.deepEqual(fallback.bytes,input)
 }
})
