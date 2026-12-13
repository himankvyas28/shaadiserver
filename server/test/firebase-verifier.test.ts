import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createFirebaseVerifier, InvalidFirebaseToken } from "../src/modules/auth/firebase.ts";

const PROJECT = "samaj-test-1234";

test("Firebase token: सिर्फ़ हमारे project का, Google की key से sign हुआ, समय के अंदर", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const verify = createFirebaseVerifier(PROJECT, createLocalJWKSet({ keys: [jwk] }));
  const make = (opts: { project?: string; key?: CryptoKey; exp?: string; claims?: Record<string, unknown> } = {}) =>
    new SignJWT({ email: "Pita@X.in", email_verified: true, firebase: { sign_in_provider: "google.com" }, ...opts.claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setSubject("uid-1")
      .setIssuer(`https://securetoken.google.com/${opts.project ?? PROJECT}`)
      .setAudience(opts.project ?? PROJECT)
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? "10m")
      .sign(opts.key ?? privateKey);

  const user = await verify(await make());
  assert.deepEqual(user, { uid: "uid-1", email: "pita@x.in", emailVerified: true, name: undefined, provider: "google.com" });

  const other = await generateKeyPair("RS256");
  await assert.rejects(verify(await make({ key: other.privateKey })), InvalidFirebaseToken);
  await assert.rejects(verify(await make({ project: "someone-else" })), InvalidFirebaseToken);
  await assert.rejects(verify(await make({ exp: "-5m" })), InvalidFirebaseToken);
  await assert.rejects(verify(await make({ claims: { email: undefined } })), InvalidFirebaseToken);
  await assert.rejects(verify("not-a-token"), InvalidFirebaseToken);
});
