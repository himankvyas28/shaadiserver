import assert from "node:assert/strict";
import { test } from "node:test";
import { ageInYears, isOldEnough } from "../src/index.ts";

const dob = new Date("2005-03-10T00:00:00Z");

test("जन्मदिन से एक दिन पहले उम्र नहीं बढ़ती", () => {
  assert.equal(ageInYears(dob, new Date("2026-03-09T12:00:00Z")), 20);
  assert.equal(ageInYears(dob, new Date("2026-03-10T12:00:00Z")), 21);
});

test("जन्मदिन भारत के समय से गिना जाता है", () => {
  // 9 मार्च 18:30 UTC = 10 मार्च 00:00 IST
  assert.equal(ageInYears(dob, new Date("2026-03-09T18:30:00Z")), 21);
  assert.equal(ageInYears(dob, new Date("2026-03-09T18:29:00Z")), 20);
});

test("लड़के की न्यूनतम उम्र 21, लड़की की 18", () => {
  const now = new Date("2026-03-09T00:00:00Z");
  assert.equal(isOldEnough("male", dob, now), false);
  assert.equal(isOldEnough("female", dob, now), true);
});
