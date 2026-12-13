import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { createApp } from "../src/app.ts";

async function start(t: TestContext, dbReady: boolean): Promise<string> {
  const app = createApp({ corsOrigins: ["http://localhost:5173"], isDbReady: () => dbReady });
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test("database जुड़ा हो तो health 200", async (t) => {
  const response = await fetch(`${await start(t, true)}/api/v1/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", database: "connected" });
  assert.equal(response.headers.get("x-powered-by"), null);
});

test("database न जुड़ा हो तो health 503", async (t) => {
  const response = await fetch(`${await start(t, false)}/api/v1/health`);
  assert.equal(response.status, 503);
});

test("अनजान पते पर 404 और खराब JSON पर 400", async (t) => {
  const base = await start(t, true);
  assert.equal((await fetch(`${base}/nothing`)).status, 404);
  const bad = await fetch(`${base}/nothing`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(bad.status, 400);
});

test("CORS सिर्फ़ तय वेबसाइट को", async (t) => {
  const url = `${await start(t, true)}/api/v1/health`;
  const allowed = await fetch(url, { headers: { origin: "http://localhost:5173" } });
  const other = await fetch(url, { headers: { origin: "https://example.com" } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.equal(other.headers.get("access-control-allow-origin"), null);
});
