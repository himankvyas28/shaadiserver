// खोज, स्तर (कार्ड/पूरी), रिक्वेस्ट, सीमाएँ, block, shortlist, watermark
import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { AccessRequest } from "../src/models/index.ts";
import { fullProfile, photoForm, useTestServer } from "./helpers.ts";

const { call } = useTestServer("match");

async function member(mobile: string, gender: "male" | "female", firstName: string, extra: object = {}) {
  const { accountId } = (await call("POST", "/auth/dev-session", undefined, { name: `Fam ${firstName}`, mobile })).data;
  const created = await call("POST", "/profiles", accountId, {
    relation: "self", gender, firstName, dob: "1997-02-02", ...fullProfile, ...extra,
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id as string;
  const first = await call("POST", `/profiles/${id}/photos`, accountId, await photoForm());
  const second = await call("POST", `/profiles/${id}/photos`, accountId, await photoForm());
  assert.equal((await call("POST", `/profiles/${id}/submit`, accountId, { consent: true })).status, 200);
  return { accountId, id, primaryPhoto: first.data.id as string, otherPhoto: second.data.id as string };
}

test("खोज से रिक्वेस्ट तक", async () => {
  const boy = await member("91000 00001", "male", "Ladka", { city: "Indore" });
  const girl = await member("91000 00002", "female", "Ladki", { city: "Ujjain" });
  const girl2 = await member("91000 00003", "female", "Dusri", { city: "Indore" });
  const boy2 = await member("91000 00004", "male", "Dusra");

  // बिना "as" या दूसरे की प्रोफ़ाइल से नहीं
  assert.equal((await call("GET", "/browse", boy.accountId)).status, 400);
  assert.equal((await call("GET", `/browse?as=${girl.id}`, boy.accountId)).status, 400);

  // लड़के को सिर्फ़ लड़कियाँ, और कार्ड में निजी कुछ नहीं
  const list = (await call("GET", `/browse?as=${boy.id}`, boy.accountId)).data;
  assert.deepEqual(list.items.map((card: { firstName: string }) => card.firstName).sort(), ["Dusri", "Ladki"]);
  const card = list.items.find((item: { id: string }) => item.id === girl.id);
  for (const secret of ["address", "contactMobile", "surname", "family", "data", "dob"]) {
    assert.equal(secret in card, false, secret);
  }
  assert.equal(card.age >= 28, true);
  assert.equal((await call("GET", `/browse?as=${boy.id}&city=ujj`, boy.accountId)).data.total, 1);
  assert.equal((await call("GET", `/browse?as=${boy.id}&minAge=40`, boy.accountId)).data.total, 0);

  // स्तर 1: कार्ड; मुख्य फ़ोटो watermark के साथ, दूसरी फ़ोटो बंद
  const view1 = (await call("GET", `/view/${girl.id}?as=${boy.id}`, boy.accountId)).data;
  assert.equal(view1.tier, 1);
  assert.equal(view1.data, undefined);
  assert.equal(view1.photoIds.length, 1);
  // test के सब लोग एक ही गोत्र के हैं: चेतावनी आनी चाहिए
  assert.equal(view1.sameGotra, true);
  assert.equal((await call("GET", `/view/${boy2.id}?as=${boy.id}`, boy.accountId)).status, 404);
  assert.equal((await call("GET", `/media/photos/${girl.otherPhoto}?as=${boy.id}`, boy.accountId)).status, 404);
  const own = await call("GET", `/media/photos/${girl.primaryPhoto}`, girl.accountId);
  const marked = await call("GET", `/media/photos/${girl.primaryPhoto}?as=${boy.id}`, boy.accountId);
  assert.equal(marked.status, 200);
  assert.notDeepEqual(marked.data, own.data);
  assert.equal((await sharp(marked.data).metadata()).format, "jpeg");

  // रिक्वेस्ट: पाने वाले को भेजने वाले की पूरी प्रोफ़ाइल, भेजने वाले को अभी नहीं
  const sent = await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl.id });
  assert.equal(sent.status, 201);
  assert.equal((await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl.id })).data.error, "duplicate");
  assert.equal((await call("GET", `/view/${girl.id}?as=${boy.id}`, boy.accountId)).data.tier, 1);
  const girlSees = (await call("GET", `/view/${boy.id}?as=${girl.id}`, girl.accountId)).data;
  assert.equal(girlSees.tier, 2);
  assert.equal(girlSees.state, "received");
  assert.equal(girlSees.data.contactMobile, "+919999900002");
  assert.equal(girlSees.photoIds.length, 2);

  const girlNotes = (await call("GET", "/notifications", girl.accountId)).data.items;
  assert.equal(girlNotes[0].type, "request_received");
  const inbox = (await call("GET", `/requests?as=${girl.id}`, girl.accountId)).data;
  assert.equal(inbox.received.length, 1);

  // भेजने वाला खुद हाँ नहीं कर सकता
  assert.equal((await call("POST", `/requests/${sent.data.id}/accept`, boy.accountId)).status, 404);
  assert.equal((await call("POST", `/requests/${sent.data.id}/accept`, girl.accountId)).status, 204);
  const boySees = (await call("GET", `/view/${girl.id}?as=${boy.id}`, boy.accountId)).data;
  assert.equal(boySees.tier, 2);
  assert.equal(boySees.state, "connected");
  assert.equal((await call("GET", `/media/photos/${girl.otherPhoto}?as=${boy.id}`, boy.accountId)).status, 200);
  assert.equal((await call("GET", "/notifications", boy.accountId)).data.items[0].type, "request_accepted");

  // जुड़ाव तोड़ना
  assert.equal((await call("POST", `/requests/${sent.data.id}/revoke`, girl.accountId)).status, 204);
  assert.equal((await call("GET", `/view/${girl.id}?as=${boy.id}`, boy.accountId)).data.tier, 1);

  // मना → 90 दिन तक दोबारा नहीं
  const toGirl2 = await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl2.id });
  assert.equal((await call("POST", `/requests/${toGirl2.data.id}/decline`, girl2.accountId)).status, 204);
  assert.equal((await call("POST", "/requests", boy.accountId, { as: boy.id, to: girl2.id })).data.error, "declined_recently");
  // उधर से पहले आई रिक्वेस्ट पर भेजना = हाँ
  await call("POST", "/requests", girl2.accountId, { as: girl2.id, to: boy2.id });
  assert.equal((await call("POST", "/requests", boy2.accountId, { as: boy2.id, to: girl2.id })).data.status, "accepted");

  // block: खोज से ग़ायब, देख भी नहीं सकते (दोनों तरफ़)
  assert.equal((await call("POST", "/blocks", girl.accountId, { as: girl.id, profileId: boy.id })).status, 204);
  assert.equal((await call("GET", `/view/${girl.id}?as=${boy.id}`, boy.accountId)).status, 404);
  const afterBlock = (await call("GET", `/browse?as=${boy.id}`, boy.accountId)).data.items.map((c: { id: string }) => c.id);
  assert.equal(afterBlock.includes(girl.id), false);
  assert.equal((await call("DELETE", `/blocks/${boy.id}?as=${girl.id}`, girl.accountId)).status, 204);

  // shortlist
  assert.equal((await call("POST", "/shortlist", boy.accountId, { as: boy.id, profileId: girl2.id })).status, 204);
  assert.equal((await call("GET", `/shortlist?as=${boy.id}`, boy.accountId)).data.items[0].id, girl2.id);

  // रिश्ता तय: खोज से हटती है
  assert.equal((await call("POST", `/profiles/${girl2.id}/close`, girl2.accountId)).status, 200);
  assert.equal((await call("GET", `/browse?as=${boy.id}`, boy.accountId)).data.items.some((c: { id: string }) => c.id === girl2.id), false);
  assert.equal((await call("POST", `/profiles/${girl2.id}/reopen`, girl2.accountId)).status, 200);

  // रोज़ की सीमा: 5
  await AccessRequest.deleteMany({ fromProfileId: boy.id });
  const girls = [];
  for (let index = 0; index < 6; index++) girls.push(await member(`91000 001${index}0`, "female", `G${index}`));
  for (let index = 0; index < 5; index++) {
    assert.equal((await call("POST", "/requests", boy.accountId, { as: boy.id, to: girls[index]!.id })).status, 201);
  }
  assert.equal((await call("POST", "/requests", boy.accountId, { as: boy.id, to: girls[5]!.id })).data.error, "daily_request_limit");
});
