import {sets,itemBodies,costumes} from './data.mjs'
const pick = a => a[Math.floor(Math.random()*a.length)]
const chance = p => Math.random()<p
const outfits = new Set(costumes)
// Costumes and masks which already draw arms over the shell.
const covered = new Set([6,7,8,9,10,11,25,27,28,46,47,81,82,85,86,87,88,89,90,91,120,121,142,146,147,148,157,158,159,160,161,162,163,164,165,166,167,185,190,191,192,193,195,197,198,199,200,201,202,203,204,205,206,214,215,216,217,218,219,220,221,222,223,224,225,226,227,228,232,233,240,241,242])
const suits = [6,7,8,10,11,17,25,27,28,36,45,46,47,48,54,55,56,57,58,79,80,81,82,84,85,86,87,88,89,90,91,120,123,124,125,126,127,128,129,142,144,149,158,162,163,164,167,168,179,185,190,192,193,195,205,206,214,215,216,217,218,219,220,221,226,227,228,232,233,292]
const plainEyes = [6,14,16,17,18,19,46]
const sour = n => [4,5,6,8].includes(n)
const shells = [1,5,9,10,14]
const family = n => shells.filter(x=>x<=n).at(-1)
const pose = n => n-family(n)
export function bodyFor(item, body=1){
  const required = itemBodies[item]
  if (!required) return family(body)
  if (required<=4 && family(body)>=10) return family(body)+required-1
  return required
}
const groups = Array.from({length:8},(_,i)=>sets[0].layers.Items.ids.filter(n=>(itemBodies[n]||1)===i+1))
export function initial(c){
  return [{Body:1},{Body:2},{Body:1},{Body:1},{Body:2,Eyes:1,Mouth:1},{Body:2,Eyes:1,Mouth:1}][c]
}
export function change(c,prev,key,value){
  const s={...prev,[key]:value}
  if(!value) delete s[key]
  const drop=(...keys)=>keys.forEach(k=>delete s[k])
  if(c===0){
    if(value){
      if(key==='Body'){
        drop('Hands','Wrist','Items')
        if(outfits.has(s.Tops))drop('Tops')
        if(s.Head===99)drop('Head')
        if([14,33,34,35].includes(s.Face))drop('Face')
        if(pose(value))s.Items=pick(groups[family(value)>=10?pose(value):value-1])
      }
      if(key==='Tops' && outfits.has(value))return {Backgrounds:s.Backgrounds,Body:covered.has(value)?4:1,Tops:value}
      if(key!=='Backgrounds' && key!=='Body' && outfits.has(s.Tops))drop('Tops')
      if(key==='Head' && value===99)return {Backgrounds:s.Backgrounds,Body:4,Head:99}
      if(key==='Items' && value===160)return {Backgrounds:s.Backgrounds,Body:6,Items:160}
      if(key!=='Backgrounds'){
        if(s.Head===99)drop('Head')
        if(s.Items===160)drop('Items')
        if(key!=='Face' && [14,33,34,35].includes(s.Face))drop('Face')
      }
      if(key==='Face'){
        drop('Mouth')
        if([14,33,34,35].includes(value))drop('Head','Eyes','Hands','Wrist','Items','Tops')
      }
      if(key==='Mouth')drop('Face')
      if(key==='Hands'||key==='Items'||key==='Wrist'){
        for(const k of ['Hands','Items','Wrist'])if(k!==key)drop(k)
        if(key!=='Wrist')drop('Tops')
        if(key==='Items')drop('Face','Mouth')
      }
      if(key==='Tops')drop('Items','Hands')
    }
    if(!outfits.has(s.Tops) && s.Head!==99){
      s.Body=bodyFor(s.Items,s.Body)
      if(s.Face===14)s.Body=family(s.Body)===5?8:4
    }
  }
  if(c===1){
    if(key==='Body'||key==='Eyewear'||key==='Mouth'){
      const blank=s.Body%2===1
      if(key==='Body') drop('Eyewear','Mouth')
      if(key==='Eyewear' && plainEyes.includes(value) && !blank)s.Body--
      if(key==='Eyewear' && !plainEyes.includes(value) && blank)s.Body++
      if(s.Body%2){
        s.Eyewear ||= 16
        s.Mouth ||= 27
      }
      if(s.Eyewear===13)drop('Mouth')
    }
    if(key==='Items' && value)drop('Outfit')
    if(key==='Outfit' && value)drop('Items')
  }
  if(c===3 && value){
    const cream=key==='Body'?sour(value):key==='Head'?value<=2:key==='LeftHand'?value>2:key==='RightHand'?value>24:sour(s.Body)
    if(sour(s.Body)!==cream)s.Body=cream?8:1
    if(s.Head && (s.Head<=2)!==cream)drop('Head')
    if(s.LeftHand && (s.LeftHand>2)!==cream)drop('LeftHand')
    if(s.RightHand && (s.RightHand>24)!==cream)drop('RightHand')
  }
  if(c===4){
    if(key==='Saying' && value)s.Front ||= 1
    if(!s.Front)drop('Saying')
  }
  return s
}
// Finalize every random branch, including costumes and large props.
// All 17 Taco Tribe shells are blank. The two juggling layers, Joker
// and Princess already draw a mouth in the artwork.
export function roll(c){
  const s=randomLayers(c)
  if(c===0 && ![133,398].includes(s.Items) && ![120,185].includes(s.Tops)){
    const limited=s.Face || [144,149,195].includes(s.Tops)
    s.Mouth=limited ? 4 : pick(sets[0].layers.Mouth.ids)
  }
  return s
}

export function paintOrder(c,state){
  const keys=Object.keys(sets[c].layers).filter(k=>state[k])
  if(c===0 && state.Mouth){
    // Draw on the shell, under visors, hands and any foreground props.
    keys.splice(keys.indexOf('Mouth'),1)
    keys.splice(keys.indexOf('Body')+1,0,'Mouth')
  }
  if(c===1)keys.sort((a,b)=>Number(a==='Items')-Number(b==='Items'))
  return keys
}

function randomLayers(c){
  const layers=sets[c].layers
  let s={Body:pick(layers.Body.ids)}
  const add=(k,p=1,ids=layers[k].ids)=>{if(chance(p))s[k]=pick(ids)}
  add(c===0||c===5?'Backgrounds':'Background')
  if(c===0){
    s.Body=pick([1,1,5,5,9,10,14])
    const r=Math.random()
    if(r<.12)return change(c,s,'Tops',pick(suits))
    if(r<.74){
      const item=pick(pick([groups[0],groups[0],...groups.slice(1)]))
      s=change(c,s,'Items',item)
      if(item===160)return s
      // Keep the face and costume area free for oversized props.
      if(!itemBodies[item] && item<36)add('Head',.42,layers.Head.ids.filter(n=>n!==99))
      add('Feet',.38)
      return s
    }
    // Gloves overlay both existing arms. Keep the full shell chosen above.
    if(r<.82)add('Hands')
    else {
      add('Tops',.65,layers.Tops.ids.filter(n=>!outfits.has(n)))
      if(!s.Tops)add('Wrist',.45)
    }
    add('Feet',.55)
    add('Pants',.35)
    add('Head',.7,layers.Head.ids.filter(n=>n!==99))
    if(chance(.24))add('Face',1,[1,2,3,4,5,6,9,10,11,12,13])
    add('Eyes',.38,layers.Eyes.ids.filter(n=>n<19||n>24))
  }else if(c===1){
    if(s.Body%2){add('Eyewear',1,plainEyes);add('Mouth',1,layers.Mouth.ids.filter(n=>n>=4))}
    else add('Eyewear',.5,[1,2,3,4,5,7,8,9,10,11,12,15,20,22,23,24,25,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45])
    if(chance(.65))add('Headwear')
    else add('Earwear',.6)
    if(chance(.55))add('Items',1,layers.Items.ids.filter(n=>n!==44))
    else add('Outfit',1,layers.Outfit.ids.filter(n=>n!==51))
  }else if(c===2){
    add('Seat',.55);add('Head',.6);add('Eyes',.45);add('Mouth',.7)
    if(chance(.65))add('Items')
    else add('Hand')
    add('Feet',.45)
  }else if(c===3){
    const sc=sour(s.Body)
    add('Head',.55,sc?[1,2]:[3,4])
    add('LeftHand',.65,sc?[3,5]:[1,2])
    add('RightHand',1,layers.RightHand.ids.filter(n=>(n>24)===sc))
  }else if(c===4){
    add('Eyes');add('Mouth');add('Head',.66);add('EyeWear',.34)
    add('Front');add('Saying')
  }else{
    add('Eyes');add('Mouth');add('Hats',.7);add('SidePiece',.5);add('Wrist',.55)
  }
  return s
}
