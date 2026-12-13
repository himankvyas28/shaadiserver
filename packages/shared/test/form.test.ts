import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALL_FIELDS,
  maskDate,
  maskTime,
  normalizeMobile,
  parseDateInput,
  STEPS,
  toPayload,
  toValues,
  validateFields,
} from "../src/index.ts";

test("मोबाइल नंबर एक रूप में आता है", () => {
  for (const input of ["98765 43210", "098765-43210", "919876543210", "+919876543210"]) {
    assert.equal(normalizeMobile(input), "+919876543210");
  }
  assert.equal(normalizeMobile("12345"), null);
});

test("तारीख़ और समय", () => {
  assert.equal(maskDate("05082000"), "05-08-2000");
  assert.equal(maskTime("1430"), "14:30");
  assert.equal(parseDateInput("05-08-2000"), "2000-08-05");
  assert.equal(parseDateInput("31-02-2000"), null);
});

test("कम उम्र का लड़का फ़ॉर्म में ही रुक जाता है", () => {
  const fields = STEPS[0]!.fields.filter((field) => field.key === "dob");
  const errors = validateFields(fields, { gender: "male", dob: "01-01-2020" });
  assert.match(errors.dob ?? "", /21/);
});

test("फ़ॉर्म → API → फ़ॉर्म", () => {
  const values = {
    dob: "05-08-2000",
    heightCm: "170",
    contactMobile: "9876543210",
    "family.fatherName": " राम ",
    "preferences.minAge": "22",
  };
  const fields = ALL_FIELDS.filter((field) => field.key in values);
  const payload = toPayload(fields, values);
  assert.deepEqual(payload, {
    dob: "2000-08-05",
    heightCm: 170,
    contactMobile: "+919876543210",
    family: { fatherName: "राम" },
    preferences: { minAge: 22 },
  });
  const back = toValues({ ...payload, dob: "2000-08-05T00:00:00.000Z" });
  assert.equal(back.dob, "05-08-2000");
  assert.equal(back["family.fatherName"], "राम");
});
