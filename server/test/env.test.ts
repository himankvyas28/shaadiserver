import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEnv } from "../src/config/env.ts";

test("MONGO_URI के बिना server चालू नहीं होता", () => {
  assert.throws(() => loadEnv({}), /MONGO_URI/);
});

test("ग़लत मान error message में नहीं छपता", () => {
  assert.throws(
    () => loadEnv({ MONGO_URI: "secret-value" }),
    (error: Error) => !error.message.includes("secret-value"),
  );
});

test("production में dev login चालू नहीं हो सकता", () => {
  const MONGO_URI = "mongodb://localhost";
  assert.throws(() => loadEnv({ MONGO_URI, NODE_ENV: "production", AUTH_MODE: "dev" }), /AUTH_MODE/);
  assert.equal(loadEnv({ MONGO_URI }).AUTH_MODE, "none");
});

test("default मान", () => {
  const env = loadEnv({ MONGO_URI: "mongodb://localhost" });
  assert.equal(env.PORT, 4000);
  assert.equal(env.MONGO_DB, "samaj16kheda");
  assert.equal(env.CORS_ORIGINS.length, 2);
});

test("production में: OTP चालू हो तो असली SMS सेवा, Firebase चालू हो तो Project ID", () => {
  const MONGO_URI = "mongodb://localhost";
  const prod = { MONGO_URI, NODE_ENV: "production", CLOUDINARY_URL: "cloudinary://1:s@cloud" };
  // default: सिर्फ़ Firebase लॉगिन
  assert.deepEqual(loadEnv({ MONGO_URI }).LOGIN_METHODS, ["firebase"]);
  assert.equal(loadEnv({ MONGO_URI, FIREBASE_PROJECT_ID: "" }).FIREBASE_PROJECT_ID, undefined);
  assert.throws(() => loadEnv(prod), /FIREBASE_PROJECT_ID/);
  assert.equal(loadEnv({ ...prod, FIREBASE_PROJECT_ID: "samaj-1234" }).FIREBASE_PROJECT_ID, "samaj-1234");
  assert.throws(() => loadEnv({ MONGO_URI, LOGIN_METHODS: "email" }), /LOGIN_METHODS/);

  const otp = { ...prod, LOGIN_METHODS: "otp" };
  assert.throws(() => loadEnv(otp), /SMS_PROVIDER/);
  assert.throws(() => loadEnv({ MONGO_URI, SMS_PROVIDER: "msg91" }), /MSG91_AUTH_KEY/);
  assert.throws(() => loadEnv({ MONGO_URI, SMS_PROVIDER: "fast2sms" }), /FAST2SMS_API_KEY/);
  const env = loadEnv({ ...otp, SMS_PROVIDER: "fast2sms", FAST2SMS_API_KEY: "k" });
  assert.equal(env.SMS_PROVIDER, "fast2sms");
});
