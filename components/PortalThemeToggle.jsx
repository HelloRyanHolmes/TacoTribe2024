"use client"

import { useSyncExternalStore } from "react"
import { usePathname } from "next/navigation"
import { isThemedPortal, PORTAL_THEME_KEY, validatedTheme } from "../utils/portalTheme.mjs"

const eventName = "tacotribe:portal-theme"
let fallback = "light"
function readTheme() {
  try { return validatedTheme(window.localStorage.getItem(PORTAL_THEME_KEY) ?? fallback) }
  catch { return fallback }
}
function setTheme(next) {
  fallback = validatedTheme(next)
  try { window.localStorage.setItem(PORTAL_THEME_KEY, fallback) } catch {}
  window.dispatchEvent(new Event(eventName))
}
function subscribe(callback) {
  window.addEventListener(eventName, callback)
  window.addEventListener("storage", callback)
  return () => {
    window.removeEventListener(eventName, callback)
    window.removeEventListener("storage", callback)
  }
}
const serverTheme = () => "light"

export function usePortalTheme() {
  const pathname = usePathname()
  const preference = useSyncExternalStore(subscribe, readTheme, serverTheme)
  const enabled = isThemedPortal(pathname)
  return { enabled, dark: enabled && preference === "dark", setTheme }
}

export default function PortalThemeToggle() {
  const { enabled, dark, setTheme } = usePortalTheme()
  if (!enabled) return null
  return <button
    type="button"
    className="portal-theme-toggle"
    data-theme={dark ? "dark" : "light"}
    aria-label="Dark mode"
    aria-pressed={dark}
    title={dark ? "Switch to light mode" : "Switch to dark mode"}
    onClick={() => setTheme(dark ? "light" : "dark")}
  >
    {dark ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
    </svg> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.9 13.35A8.9 8.9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/>
    </svg>}
    <span className="portal-theme-label">{dark ? "Light" : "Dark"}</span>
  </button>
}
