import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { THEME } from "../src/theme.ts";

// वेबसाइट और ऐप के रंग एक जैसे रहें
test("वेबसाइट के CSS रंग shared THEME से मिलते हैं", () => {
  const css = readFileSync(new URL("../../web-ui/src/styles.css", import.meta.url), "utf8");
  const vars: Record<string, keyof typeof THEME> = {
    "--maroon": "primary",
    "--primary-dark": "primaryDark",
    "--blush": "blush",
    "--saffron": "accent",
    "--accent": "accent",
    "--accent-soft": "accentSoft",
    "--cream": "bg",
    "--ink": "ink",
    "--muted": "muted",
    "--line": "line",
    "--success": "success",
    "--error": "error",
  };
  for (const [name, key] of Object.entries(vars)) {
    const match = css.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`));
    assert.equal(match?.[1]?.toUpperCase(), THEME[key].toUpperCase(), name);
  }
});
