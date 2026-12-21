import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {roll,change,initial,paintOrder} from '../public/taco-builder/rules.mjs'
import {sets,itemBodies,costumes} from '../public/taco-builder/data.mjs'
const expected={1:4,2:1,9:4,12:2,20:3,50:2,60:4,160:6,168:7,259:7,388:6,397:8}
const twoArms=[1,5,9,10,14]
for(const Hands of sets[0].layers.Hands.ids){
  for(const Body of sets[0].layers.Body.ids){
    const s=change(0,{Body,Items:60,Wrist:1},'Hands',Hands)
    assert.equal(s.Hands,Hands)
    assert.equal(s.Body,twoArms.filter(n=>n<=Body).at(-1))
    assert(!s.Items&&!s.Wrist)
  }
}
const totals={}
for(let i=1;i<=421;i++){
  const body=itemBodies[i]||1
  totals[body]=(totals[body]||0)+1
  if(expected[i])assert.equal(body,expected[i])
  for(let n=1;n<=17;n++){
    const s=change(0,{Body:n,Hands:2,Wrist:1,Tops:6},'Items',i)
    assert.equal(s.Items,i)
    assert(!s.Hands&&!s.Wrist&&!s.Tops)
    if(body===1)assert([1,5,9,10,14].includes(s.Body))
    else if(body<=4&&n>=10)assert.equal(s.Body,(n>=14?13:9)+body)
    else assert.equal(s.Body,body)
  }
}
assert.deepEqual(totals,{1:212,2:9,3:70,4:25,6:10,7:70,8:25})
for(const [c,{layers,name}] of sets.entries()){
  const rendered=new Set()
  for(const [k,v] of Object.entries(layers))for(const n of v.ids){
    assert(existsSync('public/taco-builder/v1/'+c+'-'+k+'-'+n+'.webp'))
    const s=change(c,initial(c),k,n)
    assert.equal(s[k],n)
  }
  for(let run=0;run<10000;run++){
    const s=roll(c)
    assert(s.Body)
    for(const [k,n] of Object.entries(s))if(n)assert(layers[k].ids.includes(n))
    if(c===0){
      const bakedIn=[133,398].includes(s.Items)||[120,185].includes(s.Tops)
      assert.equal(Boolean(s.Mouth),!bakedIn,JSON.stringify(s))
      const order=paintOrder(c,s)
      if(!bakedIn)assert.equal(order[order.indexOf('Body')+1],'Mouth')
      if(s.Items){
        assert(!s.Hands&&!s.Wrist&&!s.Tops)
        const b=itemBodies[s.Items]||1
        assert.equal(s.Body>=14?s.Body-13:s.Body>=10?s.Body-9:[5,9].includes(s.Body)?1:s.Body,b)
        rendered.add(s.Items)
      }
      if(s.Hands)assert(twoArms.includes(s.Body)&&!s.Wrist&&!s.Items&&!s.Tops)
      if(costumes.includes(s.Tops))assert(!s.Head&&!s.Feet&&!s.Pants&&!s.Items)
    }
    if(c===1){assert(!s.Items||!s.Outfit);if(s.Body%2)assert(s.Mouth&&s.Eyewear);else assert(!s.Mouth)}
    if(c>=4)assert(s.Mouth)
    if(c===2)assert(!s.Hand||!s.Items)
    if(c===3){
      const sc=[4,5,6,8].includes(s.Body)
      assert.equal(s.RightHand>24,sc)
      if(s.LeftHand)assert.equal(s.LeftHand>2,sc)
      if(s.Head)assert.equal(s.Head<=2,sc)
    }
    if(c===4)assert(s.Front&&s.Saying)
  }
  console.log(name, '10000 rolls passed',c===0?rendered.size+' distinct props':'')
}