import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { Account } from "../src/models/index.ts";
import { createFirebaseVerifier } from "../src/modules/auth/firebase.ts";
import { useTestServer } from "./helpers.ts";

// असली Google keys की जगह अपनी नक़ली keys: token हम ख़ुद बनाते हैं
const PROJECT = "samaj-test-1234";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "RS256" };
const firebase = createFirebaseVerifier(PROJECT, createLocalJWKSet({ keys: [jwk] }));

const { call } = useTestServer("firebase", { loginMethods: ["firebase"], firebase });

function idToken(claims: Record<string, unknown>, { project = PROJECT, key = privateKey } = {}) {
  return new SignJWT({ firebase: { sign_in_provider: "password" }, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(`https://securetoken.google.com/${project}`)
    .setAudience(project)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key);
}

const post = (url: string, body: unknown) => call("POST", url, undefined, body);

test("Google / Email-Password (Firebase) से लॉगिन", async () => {
  // OTP बंद, Firebase चालू
  const config = await call("GET", "/auth/config");
  assert.deepEqual(config.data.methods, ["firebase"]);
  assert.equal((await post("/auth/otp/send", { mobile: "9811122334" })).status, 404);

  // नक़ली या दूसरे project का token नहीं चलता
  const other = await generateKeyPair("RS256");
  const forged = await idToken({ sub: "u1", email: "a@x.in", email_verified: true }, { key: other.privateKey });
  assert.equal((await post("/auth/firebase", { idToken: forged })).data.error, "firebase_invalid");
  const wrongProject = await idToken({ sub: "u1", email: "a@x.in", email_verified: true }, { project: "someone-else" });
  assert.equal((await post("/auth/firebase", { idToken: wrongProject })).data.error, "firebase_invalid");

  // email पक्का न हो तो अंदर नहीं
  const unverified = await idToken({ sub: "u1", email: "Pita@X.in", email_verified: false });
  assert.equal((await post("/auth/firebase", { idToken: unverified })).data.error, "email_not_verified");

  // नया व्यक्ति: नाम माँगता है, फिर खाता बनता है
  const token = await idToken({ sub: "u1", email: "Pita@X.in", email_verified: true });
  assert.equal((await post("/auth/firebase", { idToken: token })).data.error, "name_required");
  const ok = await post("/auth/firebase", { idToken: token, name: "Test Pita" });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.account.email, "pita@x.in");
  const me = await call("GET", "/me", undefined, undefined, { authorization: `Bearer ${ok.data.token}` });
  assert.equal(me.data.account.name, "Test Pita");

  // दोबारा आने पर वही खाता, नाम नहीं माँगता
  const again = await post("/auth/firebase", { idToken: token });
  assert.equal(again.data.account.accountId, ok.data.account.accountId);

  // Google वाले का नाम token से ही
  const google = await idToken({ sub: "g1", email: "g@gmail.com", email_verified: true, name: "Test Google" });
  assert.equal((await post("/auth/firebase", { idToken: google })).data.account.name, "Test Google");
});

test("एडमिन ने email से परिवार का खाता बनाया हो तो लॉगिन पर वही खाता", async () => {
  const admin = await Account.create({ name: "Test Admin", email: "admin@x.in", role: "admin" });
  const created = await call("POST", "/admin/profiles", String(admin._id), {
    relation: "father",
    firstName: "Kanha",
    gender: "male",
    dob: "1998-05-10",
    account: { name: "Test Parivar", login: "Parivar@Gmail.com" },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const token = await idToken({ sub: "fam1", email: "parivar@gmail.com", email_verified: true, name: "Kuch Aur" });
  const login = await post("/auth/firebase", { idToken: token });
  assert.equal(login.status, 200);
  assert.equal(login.data.account.name, "Test Parivar");
  const me = await call("GET", "/me", undefined, undefined, { authorization: `Bearer ${login.data.token}` });
  assert.equal(me.data.profiles[0]?.firstName, "Kanha");

  // उसी email पर दूसरी प्रोफ़ाइल नहीं
  const second = await call("POST", "/admin/profiles", String(admin._id), {
    relation: "father",
    firstName: "Dusra",
    gender: "male",
    dob: "1998-05-10",
    account: { name: "Test Parivar", login: "parivar@gmail.com" },
  });
  assert.equal(second.data.error, "too_many_profiles");
});

test("test खाते: सिर्फ़ test domain वाले email से", async () => {
  await Account.create({ name: "Test Rohan", email: "rohan@test.samaj16kheda.example" });
  const list = await call("GET", "/auth/dev-accounts");
  assert.ok(list.data.items.some((item: { email: string }) => item.email === "rohan@test.samaj16kheda.example"));
  assert.ok(!list.data.items.some((item: { email: string }) => item.email === "pita@x.in"));
  assert.equal((await post("/auth/dev-login", { email: "pita@x.in" })).status, 403);
  const ok = await post("/auth/dev-login", { email: "rohan@test.samaj16kheda.example" });
  assert.equal(ok.status, 200);
  assert.ok(ok.data.token);
});
