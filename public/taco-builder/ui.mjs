import {sets} from './data.mjs'
import {change,initial,roll,paintOrder} from './rules.mjs'
const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas')
let c=0,layer='Body',state={Body:3,Mouth:6,Items:20,Backgrounds:1},revision=0
const url=(k,n)=>'/taco-builder/v1/'+c+'-'+k+'-'+n+'.webp'
const label=(k,n)=>sets[c].layers[k].labels[n] || k+' #'+n
const fields=()=>Object.keys(sets[c].layers)
function button(text,action,pressed){
  const b=document.createElement('button')
  b.textContent=text
  b.onclick=action
  b.setAttribute('aria-pressed',pressed)
  return b
}
async function paint(){
  const token=++revision
  $('save').disabled=true
  $('status').textContent='Loading…'
  const layers=paintOrder(c,state)
  try{
    const images=await Promise.all(layers.map(async k=>{
      const image=new Image()
      image.src=url(k,state[k])
      await image.decode()
      return image
    }))
    if(token!==revision)return
    const ctx=canvas.getContext('2d')
    ctx.clearRect(0,0,1024,1024)
    for(const img of images)ctx.drawImage(img,0,0,1024,1024)
    $('save').disabled=false
    $('status').textContent=''
  }catch{
    if(token===revision)$('status').replaceChildren(button('Couldn’t load artwork. Retry',paint,false))
  }
}
function refresh(){
  for(const b of $('categories').children){
    b.classList.toggle('active',!!state[b.dataset.key])
    b.setAttribute('aria-pressed',b.dataset.key===layer)
  }
  $('layer').textContent=layer
  $('current').textContent=state[layer]?label(layer,state[layer]):'None'
  for(const b of $('options').children)b.setAttribute('aria-pressed',+b.dataset.id===(state[layer]||0))
}
function options(){
  const list=$('options')
  const ids=sets[c].layers[layer].ids
  list.replaceChildren(...(layer==='Body'?ids:[0,...ids]).map(n=>{
    const b=button(n?'':'None',()=>{
      state=change(c,state,layer,n)
      refresh()
      paint()
    },false)
    b.dataset.id=n
    if(n){
      b.title=label(layer,n)
      const img=new Image()
      img.alt=b.title
      img.loading='lazy'
      img.decoding='async'
      img.src=url(layer,n)
      const tag=document.createElement('small')
      tag.textContent=n
      b.append(img,tag)
    }
    return b
  }))
  list.scrollTop=0
  refresh()
}
function setup(){
  $('categories').replaceChildren(...fields().map(k=>{
    const b=button(k.replace(/([a-z])([A-Z])/g,'$1 $2'),()=>{layer=k;options()},false)
    b.dataset.key=k
    return b
  }))
  options()
  paint()
}
sets.forEach(({name},i)=>$('collection').add(new Option(name,i)))
$('collection').onchange=e=>{
  c=+e.target.value
  layer='Body'
  state=initial(c)
  setup()
}
$('roll').onclick=()=>{state=roll(c);refresh();paint()}
$('reset').onclick=()=>{state=initial(c);refresh();paint()}
$('theme').onclick=()=>$('theme').setAttribute('aria-pressed',document.body.classList.toggle('dark'))
const more=document.querySelector('nav details')
document.addEventListener('click',e=>{if(!more.contains(e.target))more.open=false})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && more.open){
    more.open=false
    more.querySelector('summary').focus()
  }
})
$('save').onclick=()=>{
  const out=document.createElement('canvas')
  out.width=out.height=+$('size').value
  const ctx=out.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(canvas,0,0,out.width,out.height)
  const a=$('download')
  a.download=sets[c].name+'.png'
  out.toBlob(blob=>{
    if(!blob){$('status').textContent='PNG export failed';return}
    a.href=URL.createObjectURL(blob)
    $('result').src=a.href
    $('export').showModal()
    $('export').onclose=()=>{
      URL.revokeObjectURL(a.href)
      $('result').removeAttribute('src')
    }
  })
}
setup()
