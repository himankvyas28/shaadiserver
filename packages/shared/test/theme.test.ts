import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { THEME } from "../src/theme.ts";

// वेबसाइट और ऐप के रंग एक जैसे रहें
// backend और ऐप वाली repository में web-ui नहीं होता, वहाँ ये जाँच छूट जाती है
const cssFile = new URL("../../web-ui/src/styles.css", import.meta.url);

test("वेबसाइट के CSS रंग shared THEME से मिलते हैं", { skip: !existsSync(cssFile) }, () => {
  const css = readFileSync(cssFile, "utf8");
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
