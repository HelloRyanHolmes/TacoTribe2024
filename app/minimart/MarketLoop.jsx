import { useEffect, useState } from "react"

export default function MarketLoop() {
  const [active, setActive] = useState(false)
  useEffect(() => {
    const media = window.matchMedia("(min-width: 640px) and (prefers-reduced-motion: no-preference)")
    const update = () => setActive(media.matches && !document.hidden)
    update()
    media.addEventListener("change", update)
    document.addEventListener("visibilitychange", update)
    return () => {
      media.removeEventListener("change", update)
      document.removeEventListener("visibilitychange", update)
    }
  }, [])

  return active && <video aria-hidden="true" muted playsInline loop autoPlay
    className="portal-background-video pointer-events-none fixed inset-0 z-0 h-full w-full object-cover"
    poster="/fast/v1/market.webp" src="/fast/v1/market.mp4" />
}
