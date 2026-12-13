import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEnv } from "../src/config/env.ts";
import { parseCloudinaryUrl, toPublicId } from "../src/modules/photos/cloudinary.ts";
import { readServiceAccount } from "../src/modules/push/sender.ts";

const base = { MONGO_URI: "mongodb://localhost/x" };

test("CLOUDINARY_URL पढ़ना और फ़ोटो का नाम", () => {
  assert.deepEqual(parseCloudinaryUrl("cloudinary://123456:abcSECRET@my-cloud", "samaj16kheda"), {
    apiKey: "123456",
    apiSecret: "abcSECRET",
    cloudName: "my-cloud",
    folder: "samaj16kheda",
  });
  assert.throws(() => parseCloudinaryUrl("https://my-cloud", "x"));
  assert.equal(toPublicId("samaj16kheda", "photos/abc/1-2.jpg"), "samaj16kheda/photos/abc/1-2");
});

test("Cloudinary की .env जाँच; गुप्त मान error में नहीं", () => {
  assert.equal(loadEnv({ ...base, CLOUDINARY_URL: "" }).CLOUDINARY_URL, undefined);
  assert.equal(loadEnv(base).CLOUDINARY_FOLDER, "samaj16kheda");
  try {
    loadEnv({ ...base, CLOUDINARY_URL: "cloudinary://key-only-TOPSECRET" });
    assert.fail("चलना नहीं चाहिए था");
  } catch (error) {
    assert.match(String(error), /CLOUDINARY_URL/);
    assert.doesNotMatch(String(error), /TOPSECRET/);
  }
  assert.throws(
    () => loadEnv({ ...base, NODE_ENV: "production", FIREBASE_PROJECT_ID: "samaj16kheda", CORS_ORIGINS: "https://a.in" }),
    /CLOUDINARY_URL/,
  );
});

test("Firebase service account: JSON, base64, अधूरी file", () => {
  const json = JSON.stringify({ project_id: "p1", client_email: "a@p1.iam.gserviceaccount.com", private_key: "KEY" });
  const expected = { projectId: "p1", clientEmail: "a@p1.iam.gserviceaccount.com", privateKey: "KEY" };
  assert.deepEqual(readServiceAccount({ json }), expected);
  assert.deepEqual(readServiceAccount({ json: Buffer.from(json).toString("base64") }), expected);
  assert.equal(readServiceAccount({}), undefined);
  assert.throws(() => readServiceAccount({ json: '{"project_id":"p1"}' }), /अधूरी/);
});
