// चैट: सिर्फ़ स्वीकार होने पर; Report, सीमा, जुड़ाव ख़त्म / block पर बंद; एक खाता = एक प्रोफ़ाइल; खाता मिटाना
import assert from "node:assert/strict";
import { test } from "node:test";
import { Message, Report } from "../src/models/index.ts";
import { fullProfile, photoForm, useTestServer } from "./helpers.ts";

const { call } = useTestServer("chat");

async function member(mobile: string, gender: "male" | "female", firstName: string) {
  const { accountId } = (await call("POST", "/auth/dev-session", undefined, { name: `Fam ${firstName}`, mobile })).data;
  const created = await call("POST", "/profiles", accountId, {
    relation: "self", gender, firstName, dob: "1997-02-02", ...fullProfile,
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id as string;
  await call("POST", `/profiles/${id}/photos`, accountId, await photoForm());
  assert.equal((await call("POST", `/profiles/${id}/submit`, accountId, { consent: true })).status, 200);
  return { accountId, id };
}

test("एक खाते से एक ही प्रोफ़ाइल", async () => {
  const boy = await member("92000 00009", "male", "Akela");
  const second = await call("POST", "/profiles", boy.accountId, {
    relation: "self", gender: "male", firstName: "Dusri", dob: "1997-02-02",
  });
  assert.equal(second.status, 409);
  assert.equal(second.data.error, "too_many_profiles");
});

test("चैट स्वीकार होने के बाद ही", async () => {
  const boy = await member("92000 00001", "male", "Raju");
  const girl = await member("92000 00002", "female", "Sita");
  const other = await member("92000 00003", "female", "Gita");
  const send = (who: { accountId: string; id: string }, requestId: string, text: string) =>
    call("POST", `/chats/${requestId}/messages`, who.accountId, { as: who.id, text });

  const sent = await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl.id });
  const requestId = sent.data.id as string;

  // अभी सिर्फ़ रिक्वेस्ट गई है: चैट बंद
  assert.equal((await send(boy, requestId, "नमस्ते")).data.error, "not_connected");
  assert.equal((await call("GET", `/chats?as=${boy.id}`, boy.accountId)).data.items.length, 0);

  await call("POST", `/requests/${requestId}/accept`, girl.accountId);

  // तीसरा कोई इस चैट में नहीं घुस सकता
  assert.equal((await send(other, requestId, "hi")).status, 404);
  assert.equal((await call("GET", `/chats/${requestId}/messages?as=${other.id}`, other.accountId)).status, 404);

  const hello = await send(boy, requestId, "  नमस्ते जी  ");
  assert.equal(hello.status, 201);
  assert.equal(hello.data.text, "नमस्ते जी");
  assert.equal(hello.data.mine, true);
  assert.equal((await send(boy, requestId, "   ")).status, 400);
  assert.equal((await send(boy, requestId, "x".repeat(1001))).status, 400);

  // लड़की की सूची: 1 नया संदेश
  const list = (await call("GET", `/chats?as=${girl.id}`, girl.accountId)).data.items;
  assert.equal(list.length, 1);
  assert.equal(list[0].profile.firstName, "Raju");
  assert.equal(list[0].unread, 1);
  assert.equal(list[0].lastMessage.text, "नमस्ते जी");
  for (const secret of ["address", "contactMobile", "data"]) assert.equal(secret in list[0].profile, false);

  // खोलते ही पढ़ा हुआ
  const opened = (await call("GET", `/chats/${requestId}/messages?as=${girl.id}`, girl.accountId)).data;
  assert.equal(opened.messages.length, 1);
  assert.equal(opened.messages[0].mine, false);
  assert.equal((await call("GET", `/chats?as=${girl.id}`, girl.accountId)).data.items[0].unread, 0);

  // ग़लत संदेश की Report: एडमिन को संदेश के साथ
  const bad = await send(boy, requestId, "पहले 5000 रुपये भेजो");
  assert.equal((await call("POST", `/chats/messages/${bad.data.id}/report`, boy.accountId, { as: boy.id, reason: "asked_money" })).status, 404);
  const reported = await call("POST", `/chats/messages/${bad.data.id}/report`, girl.accountId, {
    as: girl.id,
    reason: "asked_money",
  });
  assert.equal(reported.status, 201);
  const report = await Report.findOne({ profileId: boy.id }).lean();
  assert.equal(report?.messageText, "पहले 5000 रुपये भेजो");
  assert.equal(report?.reason, "asked_money");

  // मिनट में 20 से ज़्यादा नहीं
  await Message.deleteMany({ requestId });
  for (let i = 0; i < 20; i++) assert.equal((await send(girl, requestId, `संदेश ${i}`)).status, 201);
  assert.equal((await send(girl, requestId, "एक और")).data.error, "message_limit");

  // पुराने संदेश पन्नों में
  const page = (await call("GET", `/chats/${requestId}/messages?as=${boy.id}`, boy.accountId)).data;
  assert.equal(page.messages.at(-1).text, "संदेश 19");

  // block पर चैट बंद
  await call("POST", "/blocks", boy.accountId, { as: boy.id, profileId: girl.id });
  assert.equal((await send(girl, requestId, "?")).data.error, "not_connected");
  assert.equal((await call("GET", `/chats?as=${girl.id}`, girl.accountId)).data.items.length, 0);
});

test("सदस्य अपना खाता मिटा सकता है", async () => {
  const boy = await member("92000 00011", "male", "Mitane");
  const girl = await member("92000 00012", "female", "Rehne");
  const sent = await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl.id });
  await call("POST", `/requests/${sent.data.id}/accept`, girl.accountId);
  await call("POST", `/chats/${sent.data.id}/messages`, boy.accountId, { as: boy.id, text: "hi" });

  assert.equal((await call("DELETE", "/me", boy.accountId, {})).data.error, "confirm_needed");
  assert.equal((await call("DELETE", "/me", boy.accountId, { confirm: "DELETE" })).status, 204);
  assert.equal((await call("GET", "/me", boy.accountId)).status, 401);
  assert.equal((await call("GET", `/chats?as=${girl.id}`, girl.accountId)).data.items.length, 0);
  assert.equal(await Message.countDocuments({ requestId: sent.data.id }), 0);
  const names = (await call("GET", `/browse?as=${girl.id}`, girl.accountId)).data.items.map(
    (card: { firstName: string }) => card.firstName,
  );
  assert.equal(names.includes("Mitane"), false);
});
