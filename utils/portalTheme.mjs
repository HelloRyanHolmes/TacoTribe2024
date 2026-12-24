// Only the three connected community utilities opt into the appearance preference.
export const PORTAL_THEME_KEY = "tacotribe.portalTheme.v1"
const routes = new Set(["/stake", "/raffle", "/minimart"])
export function isThemedPortal(pathname) {
  return typeof pathname === "string" && routes.has(pathname.replace(/\/$/, ""))
}
export function validatedTheme(value) {
  return value === "dark" ? "dark" : "light"
}
