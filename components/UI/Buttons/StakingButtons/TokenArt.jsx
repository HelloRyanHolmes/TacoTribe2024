"use client"
import { useState } from "react"

import artwork from "../../../../utils/tokenArtwork"

export default function TokenArt({ type, tokenId, name }) {
  const [attempt, setAttempt] = useState(0)
  const sources = artwork[type] || []
  const style = 'w-60 aspect-square mx-auto rounded-2xl border-2 border-black'
  if (!sources[attempt]) {
    return <button type="button" className={style + ' block text-black bg-amber-100'}
      onClick={() => setAttempt(0)}>Retry image for {name}</button>
  }
  return <img key={attempt} src={`/token-art/${type}/${attempt}/${tokenId}.png`} alt={name} width="240" height="240"
    loading="lazy" decoding="async" referrerPolicy="no-referrer"
    className={style + ' object-contain bg-amber-100'}
    onError={() => setAttempt(attempt + 1)} />
}
