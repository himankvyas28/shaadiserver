// असली MongoDB वाले tests के साझा औज़ार: हर file अपनी अस्थायी database बनाती और हटाती है।
import { mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before } from "node:test";
import mongoose from "mongoose";
import sharp from "sharp";
import { type AppOptions, createApp } from "../src/app.ts";
import { connectDb, disconnectDb } from "../src/config/db.ts";
import { loadEnv } from "../src/config/env.ts";
import { prepareDatabase } from "../src/models/prepare.ts";
import { createLocalStorage } from "../src/modules/photos/storage.ts";

export function useTestServer(prefix: string, options: Partial<AppOptions> = {}) {
  const env = loadEnv();
  const dbName = `test_${prefix}_${Date.now()}`;
  const state = { base: "" };
  let uploadDir = "";
  let close = () => {};
  // test में SMS नहीं जाता; भेजे गए OTP यहाँ रखते हैं
  const otps = new Map<string, string>();

  before(async () => {
    await connectDb(env.MONGO_URI, dbName);
    await prepareDatabase();
    uploadDir = await mkdtemp(path.join(tmpdir(), "samaj-test-"));
    const app = createApp({
      corsOrigins: [],
      isDbReady: () => true,
      authMode: "dev",
      storage: createLocalStorage(uploadDir),
      sms: async (mobile, code) => {
        otps.set(mobile, code);
      },
      ...options,
    });
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    state.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    close = () => server.close();
  });

  after(async () => {
    close();
    // सिर्फ़ इसी बार बनी अस्थायी database
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await disconnectDb();
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  async function call(
    method: string,
    url: string,
    accountId?: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ) {
    const isForm = body instanceof FormData;
    const response = await fetch(`${state.base}${url}`, {
      method,
      headers: {
        ...(accountId ? { "x-dev-account": accountId } : {}),
        ...(body && !isForm ? { "content-type": "application/json" } : {}),
        ...extraHeaders,
      },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
    const type = response.headers.get("content-type") ?? "";
    const data: any = type.includes("json")
      ? await response.json()
      : Buffer.from(await response.arrayBuffer());
    return { status: response.status, data, headers: response.headers };
  }

  const sentOtp = (mobile: string) => {
    const code = otps.get(mobile);
    if (!code) throw new Error(`${mobile} पर OTP नहीं गया`);
    return code;
  };

  return { call, sentOtp };
}

export async function photoForm(bytes?: Buffer): Promise<FormData> {
  const data =
    bytes ??
    (await sharp({ create: { width: 600, height: 800, channels: 3, background: "#c96a0b" } })
      .jpeg()
      .toBuffer());
  const form = new FormData();
  form.append("photo", new Blob([new Uint8Array(data)], { type: "image/jpeg" }), "p.jpg");
  return form;
}

export const fullProfile = {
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
};
