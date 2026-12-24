import test from "node:test"
import assert from "node:assert/strict"
import {readFile} from "node:fs/promises"
const read=path=>readFile(new URL(".."+path,import.meta.url),"utf8")

test("Pearls-style hover opt-in only on staked Taco artwork; shared image consumers unchanged",async()=>{
 const [soft,not,art,market]=await Promise.all([
  read("/components/UI/Buttons/StakingButtons/SoftStake.jsx"),read("/components/UI/Buttons/StakingButtons/NotStaked.jsx"),
  read("/components/UI/Buttons/StakingButtons/TokenArt.jsx"),read("/components/UI/CollectionArt.jsx")])
 assert.match(soft,/<TokenArt[^>]+popOnHover\s*\/>/)
 assert.doesNotMatch(not,/popOnHover/)
 assert.doesNotMatch(market,/popOnHover/)
 assert.match(art,/popOnHover\s*=\s*false/)
 assert.match(art,/popOnHover\?"stake-art-pop":"hover:opacity-90"/)
 assert.match(art,/target="_blank" rel="noopener noreferrer"/)
})
test("transform only on fine-hover desktop, no border dimension changes and reduced-motion disables transform",async()=>{
 const css=await read("/app/globals.css")
 assert.match(css,/@media\s*\(min-width: 768px\) and \(hover: hover\) and \(pointer: fine\)\s*\{[\s\S]*?\.stake-art-pop:hover\s*\{[\s\S]*?transform: scale\(1\.1\)/)
 assert.match(css,/transition: transform 300ms ease-in-out, box-shadow 300ms ease-in-out/)
 assert.match(css,/\.stake-art-pop:hover\s*\{\s*z-index: 50;\s*transform: scale\(1\.1\);\s*box-shadow:/)
 assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.stake-art-pop, \.stake-art-pop:hover\s*\{\s*transform: none;\s*transition: none;/)
})
