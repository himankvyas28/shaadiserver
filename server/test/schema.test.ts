import assert from "node:assert/strict";
import { test } from "node:test";
import { hasContact, updateBody } from "../src/modules/profiles/schema.ts";

test("कार्ड वाले हिस्से में मोबाइल या email नहीं छिपा सकते", () => {
  for (const text of ["98765 43210", "call ९८७६५-४३२१०", "+91 (98765) 43210", "a@b.in"]) {
    assert.equal(hasContact(text), true, text);
  }
});

test("साल और आम बातें रुकती नहीं", () => {
  for (const text of ["B.Tech 2020-2024", "MBA (2022)", "5 फ़ुट 6 इंच", "Indore, MP"]) {
    assert.equal(hasContact(text), false, text);
  }
});

test("अनजान field अस्वीकार", () => {
  assert.equal(updateBody.safeParse({ status: "active" }).success, false);
  assert.equal(updateBody.safeParse({ memberCode: "16K-1" }).success, false);
});
