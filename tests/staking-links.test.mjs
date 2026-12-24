import test from "node:test"
import assert from "node:assert/strict"
import {stakingCollectionUrl,stakingItemUrl} from "../utils/stakingLinks.mjs"
const expected={
0:["tacotribenfts","0x47fae0155f418f7355b1ca8e46589811c272a7a8"],
1:["doodledtacos","0x0c0c19675311323ebb19c44318ce00d53ff65982"],
3:["pixeltacotribe","0x577efe0525c83d2bf2f8e9efb1e41ba3fcb84c86"],
4:["pixeldoodledtacos","0x81c5a21e50f5d1e8ce0008e744285392e07ed982"],
5:["babytacos","0xe0620c9f85a8e13f50cda8d8306209b25d027d51"],
6:["guacotribe","0xadfcde93709670e2fc8501a5631842a43bf7133f"],
7:["guacvssourcream","0x4c4b675bfc5e9c5afd3af683366e627cb527626c"],
8:["tacosauce","0x257963e33fda191c648704f19c9d23aefe706855"]
}
for (const [type,[slug,contract]] of Object.entries(expected))test("collection and token link for type "+type,()=>{
  assert.equal(stakingCollectionUrl(type),"https://opensea.io/collection/"+slug)
  assert.equal(stakingItemUrl(type,6615),"https://opensea.io/item/polygon/"+contract+"/6615")
})
test("unknown collection and invalid token IDs produce no link",()=>{
  assert.equal(stakingCollectionUrl(2),undefined)
  assert.equal(stakingItemUrl(7,"1?x"),undefined)
})

test("DApp Home and Learn More navigation use the migrated NFT hostname",async()=>{
  const {readFileSync}=await import("node:fs")
  for(const path of ["../components/Navbar.jsx","../components/UI/template/stakeTemplate.js","../public/build-a-taco.html"]){
    const content=readFileSync(new URL(path,import.meta.url),"utf8")
    assert.ok(!content.includes("www.nft.tacotribe.shop"))
    assert.ok(content.includes("https://nft.tacotribe.shop"))
  }
  const stake=readFileSync(new URL("../components/UI/template/stakeTemplate.js",import.meta.url),"utf8")
  assert.ok(stake.includes("https://nft.tacotribe.shop/perks/#section2"))
})
