import assert from "node:assert/strict";
import { test } from "node:test";
import { Types } from "mongoose";
import { AccessRequest, Account, Profile } from "../src/models/index.ts";

/** आज से इतने साल पहले की तारीख़ */
function yearsAgo(years: number): Date {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function profile(gender: "male" | "female", age: number) {
  return new Profile({
    memberCode: "16K-00001",
    managedBy: [{ accountId: new Types.ObjectId(), relation: "self" }],
    gender,
    firstName: "Test",
    dob: yearsAgo(age),
  });
}

test("20 साल का लड़का रजिस्टर नहीं हो सकता", async () => {
  await assert.rejects(profile("male", 20).validate(), /dob/);
});

test("19 साल की लड़की और 22 साल का लड़का ठीक हैं", async () => {
  await profile("female", 19).validate();
  await profile("male", 22).validate();
});

test("बिना किसी खाते के प्रोफ़ाइल नहीं बनती", async () => {
  const orphan = profile("male", 25);
  orphan.set("managedBy", []);
  await assert.rejects(orphan.validate(), /managedBy/);
});

test("अपनी ही प्रोफ़ाइल को रिक्वेस्ट नहीं", async () => {
  const id = new Types.ObjectId();
  const request = new AccessRequest({ fromProfileId: id, toProfileId: id, expiresAt: new Date() });
  await assert.rejects(request.validate(), /toProfileId/);
});

test("ग़लत मोबाइल नंबर अस्वीकार", async () => {
  await assert.rejects(new Account({ name: "Test", mobile: "12345" }).validate(), /mobile/);
});
