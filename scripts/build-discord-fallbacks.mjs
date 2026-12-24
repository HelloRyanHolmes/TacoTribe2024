import sharp from "sharp"
import { writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

// Use the exact official collection portraits already shown on the stake page.
// Bake bounded PNG bytes into a module so Vercel traces cannot omit the files.
const sources = {
 "0x47fae0155f418f7355b1ca8e46589811c272a7a8": "public/fast/v1/staking/0.webp",
 "0x0c0c19675311323ebb19c44318ce00d53ff65982": "public/fast/v1/staking/1.webp",
 "0x577efe0525c83d2bf2f8e9efb1e41ba3fcb84c86": "public/fast/v1/staking/3.webp",
 "0x81c5a21e50f5d1e8ce0008e744285392e07ed982": "public/fast/v1/staking/4.webp",
 "0xe0620c9f85a8e13f50cda8d8306209b25d027d51": "public/fast/v1/staking/5.webp",
 "0xadfcde93709670e2fc8501a5631842a43bf7133f": "public/fast/v1/staking/6.webp",
 "0x4c4b675bfc5e9c5afd3af683366e627cb527626c": "public/fast/v1/staking/7.webp",
 "0x257963e33fda191c648704f19c9d23aefe706855": "assets/sauceStake.png"
}
const entries = await Promise.all(Object.entries(sources).map(async ([address, source]) => {
  const png = await sharp(fileURLToPath(new URL("../"+source,import.meta.url)))
    .resize({width:256,height:256,fit:"inside",withoutEnlargement:true}).png({compressionLevel:9}).toBuffer()
  return [address, png.toString("base64")]
}))
await writeFile(new URL("../utils/discordFallbackArt.mjs", import.meta.url),
  "// Generated from existing official staking portraits by scripts/build-discord-fallbacks.mjs.\nexport const fallbackArt = Object.freeze("+JSON.stringify(Object.fromEntries(entries),null,2)+")\n")
