import test from "node:test"
import assert from "node:assert/strict"
import { isThemedPortal, validatedTheme, PORTAL_THEME_KEY } from "../utils/portalTheme.mjs"

test("appearance preference applies only to supported utility routes", () => {
  for (const path of ["/stake", "/raffle", "/minimart", "/stake/"]) assert.equal(isThemedPortal(path), true)
  for (const path of ["/", "/pixelTaco", "/pixelDood", "/doodled", "/sauce", "/stake/extra", null]) assert.equal(isThemedPortal(path), false)
})
test("only the known dark preference switches theme; malformed storage falls back to light", () => {
  assert.equal(validatedTheme("dark"), "dark")
  for (const value of ["light", null, undefined, "Dark", "", 0, { theme: "dark" }]) assert.equal(validatedTheme(value), "light")
  assert.equal(PORTAL_THEME_KEY, "tacotribe.portalTheme.v1")
})
