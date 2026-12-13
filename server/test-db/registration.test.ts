// असली MongoDB पर पूरा रजिस्ट्रेशन। हर बार नई अस्थायी database बनती है और अंत में हटती है।
// चलाएँ: npm run test:db -w server
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import sharp from "sharp";
import { createApp } from "../src/app.ts";
import { connectDb, disconnectDb } from "../src/config/db.ts";
import { loadEnv } from "../src/config/env.ts";
import { prepareDatabase } from "../src/models/prepare.ts";
import { createLocalStorage } from "../src/modules/photos/storage.ts";

const env = loadEnv();
const dbName = `test_reg_${Date.now()}`;

let base = "";
let uploadDir = "";
let close: () => void;

before(async () => {
  await connectDb(env.MONGO_URI, dbName);
  await prepareDatabase();
  uploadDir = await mkdtemp(path.join(tmpdir(), "samaj-test-"));
  const app = createApp({
    corsOrigins: [],
    isDbReady: () => true,
    authMode: "dev",
    storage: createLocalStorage(uploadDir),
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  close = () => server.close();
});

after(async () => {
  close?.();
  // सिर्फ़ इसी बार बनी अस्थायी database
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await disconnectDb();
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
});

async function call(method: string, url: string, accountId?: string, body?: unknown) {
  const isForm = body instanceof FormData;
  const response = await fetch(`${base}${url}`, {
    method,
    headers: {
      ...(accountId ? { "x-dev-account": accountId } : {}),
      ...(body && !isForm ? { "content-type": "application/json" } : {}),
    },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const type = response.headers.get("content-type") ?? "";
  const data: any = type.includes("json")
    ? await response.json()
    : Buffer.from(await response.arrayBuffer());
  return { status: response.status, data, headers: response.headers };
}

function photoForm(bytes: Buffer): FormData {
  const form = new FormData();
  form.append("photo", new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }), "p.jpg");
  return form;
}

const bigPhotoWithGps = () =>
  sharp({ create: { width: 2000, height: 1500, channels: 3, background: "#cc7722" } })
    .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "23/1 0/1 0/1" } })
    .jpeg()
    .toBuffer();

test("रजिस्ट्रेशन का पूरा रास्ता", async () => {
  assert.equal((await call("GET", "/me")).status, 401);

  const session = await call("POST", "/auth/dev-session", undefined, {
    name: "Test Papa",
    mobile: "99999 00001",
  });
  assert.equal(session.status, 200);
  assert.equal(session.data.mobile, "+919999900001");
  const me = session.data.accountId as string;

  const girl = { relation: "father", gender: "female", firstName: "Test", dob: "2000-08-05" };

  const underage = await call("POST", "/profiles", me, { ...girl, gender: "male", dob: "2015-01-01" });
  assert.equal(underage.status, 400);
  assert.ok(underage.data.fields.dob);

  const leaking = await call("POST", "/profiles", me, { ...girl, about: "call ९८७६५ ४३२१०" });
  assert.equal(leaking.status, 400);
  assert.ok(leaking.data.fields.about);

  const created = await call("POST", "/profiles", me, girl);
  assert.equal(created.status, 201);
  assert.equal(created.data.memberCode, "16K-00001", "गलत फ़ॉर्म ने नंबर नहीं जलाया");
  assert.equal(created.data.status, "draft");
  assert.equal(created.data.relation, "father");
  const id = created.data.id as string;

  const early = await call("POST", `/profiles/${id}/submit`, me, { consent: true });
  assert.equal(early.status, 400);
  assert.ok(early.data.fields.gotra && early.data.fields.photos);

  const filled = await call("PATCH", `/profiles/${id}`, me, {
    surname: "Sharma",
    heightCm: 160,
    maritalStatus: "never_married",
    nativePlace: "Gaon",
    gotra: "Gotra",
    education: "B.Com",
    occupation: "Teacher",
    city: "Indore",
    address: "1, Test Road",
    contactMobile: "+919999900002",
    family: { fatherName: "Papa" },
    preferences: { minAge: 24, maxAge: 30 },
  });
  assert.equal(filled.status, 200);
  assert.equal(filled.data.data.family.fatherName, "Papa");
  assert.equal(filled.data.data.contactMobile, "+919999900002");

  const uploaded = await call("POST", `/profiles/${id}/photos`, me, photoForm(await bigPhotoWithGps()));
  assert.equal(uploaded.status, 201);
  assert.equal(uploaded.data.isPrimary, true);
  const firstPhoto = uploaded.data.id as string;

  const served = await call("GET", `/media/photos/${firstPhoto}`, me);
  assert.equal(served.headers.get("cache-control"), "private, no-store");
  const meta = await sharp(served.data).metadata();
  assert.equal(meta.width, 1080);
  assert.equal(meta.exif, undefined, "GPS वाली जानकारी हट गई");

  const junk = await call("POST", `/profiles/${id}/photos`, me, photoForm(Buffer.from("not an image")));
  assert.equal(junk.status, 400);
  assert.equal(junk.data.error, "bad_image");

  const submitted = await call("POST", `/profiles/${id}/submit`, me, { consent: true });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.data.status, "active");

  // दूसरा खाता कुछ नहीं देख सकता
  const other = await call("POST", "/auth/dev-session", undefined, {
    name: "Other",
    mobile: "99999 00003",
  });
  const stranger = other.data.accountId as string;
  assert.equal((await call("GET", `/profiles/${id}`, stranger)).status, 404);
  // बिना अपनी चालू प्रोफ़ाइल के किसी की फ़ोटो नहीं
  const strangerPhoto = await call("GET", `/media/photos/${firstPhoto}`, stranger);
  assert.equal(strangerPhoto.status, 400);
  assert.equal(strangerPhoto.data.error, "invalid");
  assert.equal((await call("PATCH", `/profiles/${id}`, stranger, { city: "X" })).status, 404);
  assert.equal((await call("DELETE", `/photos/${firstPhoto}`, stranger)).status, 404);

  // चालू प्रोफ़ाइल को अधूरा नहीं कर सकते
  assert.equal((await call("DELETE", `/photos/${firstPhoto}`, me)).data.error, "last_photo");
  assert.equal((await call("PATCH", `/profiles/${id}`, me, { gotra: "" })).status, 400);
  assert.equal((await call("PATCH", `/profiles/${id}`, me, { gender: "male" })).status, 400);

  const second = await call("POST", `/profiles/${id}/photos`, me, photoForm(await bigPhotoWithGps()));
  assert.equal(second.data.isPrimary, false);
  assert.equal((await call("POST", `/photos/${second.data.id}/primary`, me)).status, 204);
  assert.equal((await call("DELETE", `/photos/${second.data.id}`, me)).status, 204);
  const after = await call("GET", `/profiles/${id}`, me);
  assert.deepEqual(after.data.photos, [{ id: firstPhoto, isPrimary: true }]);

  assert.equal((await call("POST", `/profiles/${id}/kundli`, me, photoForm(await bigPhotoWithGps()))).status, 204);
  assert.equal((await call("GET", `/profiles/${id}/kundli`, me)).status, 200);
  assert.equal((await call("GET", `/profiles/${id}/kundli`, stranger)).status, 404);
  assert.equal((await call("DELETE", `/profiles/${id}/kundli`, me)).status, 204);

  assert.equal((await call("GET", "/me", me)).data.profiles.length, 1);
  assert.deepEqual((await call("GET", "/gotras", me)).data.gotras, ["Gotra"]);
});
