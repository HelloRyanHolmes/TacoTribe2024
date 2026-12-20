"use client"
import { useState } from "react"

import artwork from "../../../../utils/tokenArtwork"

export default function TokenArt({ type, tokenId, name, className, original, discovery, fallback }) {
  const [attempt, setAttempt] = useState(0)
  const sources = artwork[type] || []
  const style = className || 'w-60 aspect-square mx-auto rounded-2xl border-2 border-black'
  const mirrors = sources.map((_, i) => '/token-art/' + type + '/' + i + '/' + tokenId + '.png')
  const urls = [original, mirrors[0], discovery, ...mirrors.slice(1), fallback].filter(Boolean)
  if (!urls[attempt]) {
    return <button type="button" className={style + ' block text-black bg-amber-100'}
      onClick={() => setAttempt(0)}>Retry image for {name}</button>
  }
  return <img key={attempt} src={urls[attempt]} alt={name} width="240" height="240"
    loading="lazy" decoding="async" referrerPolicy="no-referrer"
    className={className || style + ' object-contain bg-amber-100'}
    onError={() => setAttempt(attempt + 1)} />
}
