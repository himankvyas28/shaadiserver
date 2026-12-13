// Report → एडमिन की चेतावनी → एडमिन की हाँ पर ही छिपना; और एडमिन के बाक़ी काम।
import assert from "node:assert/strict";
import { test } from "node:test";
import { AccessRequest, Account, Profile } from "../src/models/index.ts";
import { fullProfile, photoForm, useTestServer } from "./helpers.ts";

const { call } = useTestServer("mod");

async function session(name: string, mobile: string): Promise<string> {
  return (await call("POST", "/auth/dev-session", undefined, { name, mobile })).data.accountId;
}

/** पूरी भरी, चालू प्रोफ़ाइल */
async function activeProfile(accountId: string, gender: "male" | "female", firstName: string) {
  const created = await call("POST", "/profiles", accountId, {
    relation: "self",
    gender,
    firstName,
    dob: "1996-01-01",
    ...fullProfile,
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id as string;
  assert.equal((await call("POST", `/profiles/${id}/photos`, accountId, await photoForm())).status, 201);
  assert.equal((await call("POST", `/profiles/${id}/submit`, accountId, { consent: true })).status, 200);
  return id;
}

test("Report और एडमिन का फ़ैसला", async () => {
  const adminId = await session("Admin", "90000 00001");
  await Account.updateOne({ _id: adminId }, { role: "super_admin" });

  const suspectAccount = await session("Suspect", "90000 00010");
  const suspect = await activeProfile(suspectAccount, "male", "Suspect");

  // सदस्य एडमिन वाले काम नहीं कर सकता
  assert.equal((await call("GET", "/admin/stats", suspectAccount)).status, 403);
  assert.equal((await call("POST", `/admin/profiles/${suspect}/hide`, suspectAccount, { reason: "xxx" })).status, 403);

  // बिना चालू प्रोफ़ाइल वाला Report नहीं कर सकता
  const drifter = await session("Drifter", "90000 00099");
  const noProfile = await call("POST", "/reports", drifter, { profileId: suspect, reason: "fake" });
  assert.equal(noProfile.data.error, "no_active_profile");

  // अपनी प्रोफ़ाइल की Report नहीं
  assert.equal((await call("POST", "/reports", suspectAccount, { profileId: suspect, reason: "fake" })).status, 400);

  // 3 अलग सदस्य Report करते हैं
  const reporters: string[] = [];
  for (let index = 1; index <= 3; index++) {
    const reporter = await session(`Reporter ${index}`, `90000 0010${index}`);
    await activeProfile(reporter, "female", `R${index}`);
    reporters.push(reporter);
    const sent = await call("POST", "/reports", reporter, {
      profileId: suspect,
      reason: "not_community",
      note: `note ${index}`,
    });
    assert.equal(sent.status, 201);
  }
  // वही सदस्य दोबारा गिना नहीं जाता
  assert.equal((await call("POST", "/reports", reporters[0], { profileId: suspect, reason: "fake" })).status, 409);

  // एडमिन की हाँ से पहले प्रोफ़ाइल चालू ही रहती है
  assert.equal((await Profile.findById(suspect))!.status, "active");

  const notes = (await call("GET", "/notifications", adminId)).data.items;
  assert.deepEqual(
    notes.map((item: { type: string }) => item.type),
    ["report_threshold", "report", "report"],
  );

  const queue = (await call("GET", "/admin/reports", adminId)).data;
  assert.equal(queue.threshold, 3);
  assert.equal(queue.items[0].profile.id, suspect);
  assert.equal(queue.items[0].count, 3);
  assert.equal(queue.items[0].overThreshold, true);
  assert.equal(queue.items[0].reports[0].reporter, "Reporter 3");

  const stats = (await call("GET", "/admin/stats", adminId)).data;
  assert.equal(stats.overThreshold, 1);
  assert.equal(stats.activeByGender.female, 3);

  // जिसे suspect ने देखा था, उसे छिपने पर चेतावनी जाए
  const victimProfile = (await Profile.findOne({ firstName: "R1" }))!;
  await AccessRequest.create({
    fromProfileId: suspect,
    toProfileId: victimProfile._id,
    status: "accepted",
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  assert.equal((await call("POST", `/admin/profiles/${suspect}/hide`, adminId, {})).status, 400);
  const hidden = await call("POST", `/admin/profiles/${suspect}/hide`, adminId, { reason: "समाज का नहीं" });
  assert.equal(hidden.status, 200);
  assert.equal(hidden.data.warnedFamilies, 1);

  const after = (await Profile.findById(suspect))!;
  assert.equal(after.status, "hidden");
  assert.equal(after.moderation?.kind, "admin");
  assert.equal((await AccessRequest.findOne({ fromProfileId: suspect }))!.status, "revoked");
  const warning = (await call("GET", "/notifications", reporters[0])).data.items[0];
  assert.equal(warning.type, "hidden_profile_warning");
  assert.equal((await call("GET", "/admin/reports", adminId)).data.items.length, 0);

  // छिपी प्रोफ़ाइल सदस्य submit करके वापस चालू नहीं कर सकता
  assert.equal(
    (await call("POST", `/profiles/${suspect}/submit`, suspectAccount, { consent: true })).status,
    409,
  );
  assert.equal((await call("POST", `/admin/profiles/${suspect}/unhide`, adminId)).status, 204);
  assert.equal((await Profile.findById(suspect))!.status, "active");

  // खाता बंद: प्रोफ़ाइल छिपती है, खाता खुलने पर लौटती है
  assert.equal((await call("POST", `/admin/accounts/${adminId}/block`, adminId)).data.error, "self");
  const blocked = await call("POST", `/admin/accounts/${suspectAccount}/block`, adminId);
  assert.equal(blocked.data.hiddenProfiles, 1);
  assert.equal((await call("GET", "/me", suspectAccount)).status, 403);
  assert.equal((await call("POST", `/admin/profiles/${suspect}/unhide`, adminId)).data.error, "account_blocked");
  assert.equal((await call("POST", `/admin/accounts/${suspectAccount}/unblock`, adminId)).data.restoredProfiles, 1);
  assert.equal((await Profile.findById(suspect))!.status, "active");

  // Report ख़ारिज
  await call("POST", "/reports", reporters[1], { profileId: suspect, reason: "other" });
  assert.equal((await call("POST", `/admin/profiles/${suspect}/dismiss-reports`, adminId)).status, 204);
  assert.equal((await call("GET", "/admin/reports", adminId)).data.items.length, 0);

  // सीमा बदलना
  assert.equal((await call("PATCH", "/admin/settings", adminId, { reportThreshold: 1 })).status, 400);
  assert.equal((await call("PATCH", "/admin/settings", adminId, { reportThreshold: 4 })).data.reportThreshold, 4);

  const log = (await call("GET", "/admin/audit", adminId)).data.items.map((item: { action: string }) => item.action);
  for (const action of ["profile.hide", "profile.unhide", "account.block", "account.unblock", "reports.dismiss", "settings.update"]) {
    assert.ok(log.includes(action), action);
  }
});

test("परिवार की ओर से एडमिन प्रोफ़ाइल बनाता है", async () => {
  const adminId = await session("Admin2", "90000 00002");
  await Account.updateOne({ _id: adminId }, { role: "admin" });

  const created = await call("POST", "/admin/profiles", adminId, {
    account: { name: "Gaon Papa", login: "90000 00200" },
    relation: "father",
    gender: "female",
    firstName: "Beti",
    dob: "2001-05-05",
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id as string;

  // प्रोफ़ाइल परिवार के खाते की है
  const family = (await Account.findOne({ mobile: "+919000000200" }))!;
  const profile = (await Profile.findById(id))!;
  assert.ok(profile.managedBy[0]!.accountId.equals(family._id));
  assert.ok(profile.createdByAdmin);

  // एडमिन बाक़ी भरकर submit कर सकता है; सहमति परिवार के खाते पर दर्ज
  assert.equal((await call("PATCH", `/profiles/${id}`, adminId, fullProfile)).status, 200);
  assert.equal((await call("POST", `/profiles/${id}/photos`, adminId, await photoForm())).status, 201);
  assert.equal((await call("POST", `/profiles/${id}/submit`, adminId, { consent: true })).status, 200);
  const consent = (await Account.findById(family._id))!.consent;
  assert.ok(consent?.acceptedAt);
  assert.ok(consent?.recordedBy?.equals(adminId));

  // परिवार अपने मोबाइल से खुद देख सकता है
  const familySession = await session("Gaon Papa", "9000000200");
  assert.equal(familySession, String(family._id));
  assert.equal((await call("GET", "/me", familySession)).data.profiles[0].id, id);

  // कोई आम सदस्य दूसरे की प्रोफ़ाइल नहीं खोल सकता, एडमिन खोल सकता है
  const stranger = await session("Stranger", "90000 00300");
  assert.equal((await call("GET", `/profiles/${id}`, stranger)).status, 404);
  const detail = await call("GET", `/admin/profiles/${id}`, adminId);
  assert.equal(detail.data.createdByAdminName, "Admin2");
  assert.equal(detail.data.detail.data.contactMobile, "+919999900002");

  // खोज
  const found = await call("GET", "/admin/profiles?q=Gaon%20Papa", adminId);
  assert.equal(found.data.items[0].id, id);
  assert.equal((await call("GET", "/admin/profiles?q=16K", adminId)).data.total >= 1, true);

  // गोत्र की spelling एक करना
  assert.equal((await call("POST", "/admin/gotras/rename", adminId, { from: "Gotra", to: "गोत्र" })).data.changed >= 1, true);
  const gotras = (await call("GET", "/admin/gotras", adminId)).data.items.map((item: { name: string }) => item.name);
  assert.ok(gotras.includes("गोत्र") && !gotras.includes("Gotra"));

  // फ़ोटो हटाना (आख़िरी हो तब भी)
  const photoId = detail.data.detail.photos[0].id;
  assert.equal((await call("DELETE", `/admin/photos/${photoId}`, adminId)).status, 204);
  assert.equal((await call("GET", `/profiles/${id}`, familySession)).data.photos.length, 0);

  // सिर्फ़ सुपर एडमिन दूसरे एडमिन बनाता है
  assert.equal((await call("POST", "/admin/admins", adminId, { name: "X", login: "9000000400", role: "admin" })).status, 403);
  const actions = (await call("GET", "/admin/audit", adminId)).data.items.map((item: { action: string }) => item.action);
  for (const action of ["profile.create_on_behalf", "profile.edit", "profile.photo_add", "profile.submit", "profile.view", "photo.remove", "gotra.rename"]) {
    assert.ok(actions.includes(action), action);
  }
});
