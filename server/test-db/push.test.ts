// Push सूचना: device token जोड़ना/हटाना, रिक्वेस्ट और चैट पर push, पुराना token अपने-आप हटना
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { DeviceToken } from "../src/models/index.ts";
import type { PushMessage } from "../src/modules/push/sender.ts";
import { fullProfile, photoForm, useTestServer } from "./helpers.ts";

const sent: { tokens: string[]; message: PushMessage }[] = [];
const GONE_TOKEN = "gone-token-xxxxxxxxxxxxxxxxxxxxxxxx";

const { call } = useTestServer("push", {
  push: {
    async send(tokens, message) {
      sent.push({ tokens, message });
      return { invalid: tokens.filter((token) => token === GONE_TOKEN) };
    },
  },
});

async function member(mobile: string, gender: "male" | "female", firstName: string) {
  const { accountId } = (await call("POST", "/auth/dev-session", undefined, { name: `Fam ${firstName}`, mobile })).data;
  const created = await call("POST", "/profiles", accountId, {
    relation: "self", gender, firstName, dob: "1997-02-02", ...fullProfile,
  });
  const id = created.data.id as string;
  await call("POST", `/profiles/${id}/photos`, accountId, await photoForm());
  assert.equal((await call("POST", `/profiles/${id}/submit`, accountId, { consent: true })).status, 200);
  return { accountId, id };
}

/** push पीछे से जाती है; थोड़ा रुककर देखो */
async function lastPush() {
  for (let i = 0; i < 50 && !sent.length; i++) await sleep(20);
  return sent.shift();
}

test("रिक्वेस्ट और चैट पर फ़ोन/browser पर push", async () => {
  assert.deepEqual((await call("GET", "/push/config")).data, { enabled: true });
  const boy = await member("93000 00001", "male", "Mohan");
  const girl = await member("93000 00002", "female", "Radha");

  const girlToken = "girl-phone-token-xxxxxxxxxxxxxxxxxxxx";
  assert.equal((await call("POST", "/devices", girl.accountId, { token: girlToken, platform: "android" })).status, 204);
  // वही token दोबारा: एक ही बार रहता है
  await call("POST", "/devices", girl.accountId, { token: girlToken, platform: "android" });
  assert.equal(await DeviceToken.countDocuments({ token: girlToken }), 1);
  assert.equal((await call("POST", "/devices", girl.accountId, { token: "x", platform: "android" })).status, 400);
  assert.equal((await call("POST", "/devices", undefined, { token: girlToken, platform: "web" })).status, 401);

  // रिक्वेस्ट आई → लड़की के फ़ोन पर
  const request = await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl.id });
  const first = await lastPush();
  assert.deepEqual(first?.tokens, [girlToken]);
  assert.match(first!.message.body, /Mohan .* ने रिक्वेस्ट भेजी है/);
  assert.deepEqual(first!.message.link, { screen: "requests" });

  // स्वीकार → लड़के के पास कोई device नहीं, push नहीं जाती
  await call("POST", `/requests/${request.data.id}/accept`, girl.accountId);
  await sleep(100);
  assert.equal(sent.length, 0);

  // संदेश → लड़की के फ़ोन पर, chat खुले
  const long = "नमस्ते ".repeat(30);
  await call("POST", `/chats/${request.data.id}/messages`, boy.accountId, { as: boy.id, text: long });
  const chat = await lastPush();
  assert.equal(chat?.message.title.includes("Mohan"), true);
  assert.equal(chat!.message.body.length <= 81, true);
  assert.deepEqual(chat!.message.link, { screen: "chat", id: request.data.id });
  assert.equal(chat!.message.tag, `chat-${request.data.id}`);

  // बंद हो चुका token अपने-आप हटता है
  await call("POST", "/devices", girl.accountId, { token: GONE_TOKEN, platform: "web" });
  await call("POST", `/chats/${request.data.id}/messages`, boy.accountId, { as: boy.id, text: "फिर से" });
  assert.equal((await lastPush())?.tokens.length, 2);
  for (let i = 0; i < 50 && (await DeviceToken.exists({ token: GONE_TOKEN })); i++) await sleep(20);
  assert.equal(await DeviceToken.exists({ token: GONE_TOKEN }), null);

  // बाहर निकलने पर token हटता है; किसी और का token नहीं हटा सकते
  await call("DELETE", "/devices", boy.accountId, { token: girlToken });
  assert.equal(await DeviceToken.countDocuments({ token: girlToken }), 1);
  await call("DELETE", "/devices", girl.accountId, { token: girlToken });
  assert.equal(await DeviceToken.countDocuments({ token: girlToken }), 0);
});
