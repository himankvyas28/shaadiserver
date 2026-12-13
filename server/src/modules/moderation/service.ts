import { ADMIN_ROLES, DEFAULT_REPORT_THRESHOLD } from "@samaj/shared";
import type { ReportReason } from "@samaj/shared";
import type { Types } from "mongoose";
import { HttpError } from "../../http-error.ts";
import { pushNotification } from "../push/service.ts";
import {
  AccessRequest,
  Account,
  AuditLog,
  Notification,
  Profile,
  Report,
  Setting,
} from "../../models/index.ts";

export async function reportThreshold(): Promise<number> {
  const setting = await Setting.findOne({ key: "reportThreshold" });
  return typeof setting?.value === "number" ? setting.value : DEFAULT_REPORT_THRESHOLD;
}

export async function audit(
  actor: Types.ObjectId,
  action: string,
  targetType: string,
  targetId: Types.ObjectId,
  meta?: Record<string, unknown>,
): Promise<void> {
  await AuditLog.create({ actorAccountId: actor, action, targetType, targetId, meta });
}

async function notifyAccounts(accountIds: Types.ObjectId[], type: string, data: Record<string, unknown>) {
  if (accountIds.length) {
    await Notification.insertMany(accountIds.map((accountId) => ({ accountId, type, data })));
    void pushNotification(accountIds, type, data);
  }
}

export async function notifyAdmins(type: string, data: Record<string, unknown>): Promise<void> {
  const admins = await Account.find({ role: { $in: ADMIN_ROLES }, status: "active" }, { _id: 1 });
  await notifyAccounts(admins.map((admin) => admin._id as Types.ObjectId), type, data);
}

interface ReportInput {
  reporterAccountId: Types.ObjectId;
  profile: InstanceType<typeof Profile>;
  reason: ReportReason;
  note?: string;
  /** चैट के संदेश की Report */
  message?: { id: Types.ObjectId; text: string };
}

/**
 * Report दर्ज करके एडमिन को सूचना। एक सदस्य की एक प्रोफ़ाइल पर एक ही Report गिनी जाती है;
 * चैट के संदेश की Report पुरानी Report को नए संदेश के साथ फिर खोल देती है।
 */
export async function fileReport({ reporterAccountId, profile, reason, note, message }: ReportInput) {
  const key = { reporterAccountId, profileId: profile._id };
  const fields = { reason, note, ...(message ? { messageId: message.id, messageText: message.text } : {}) };
  if (message) {
    await Report.updateOne(key, { $set: { ...fields, status: "open" } }, { upsert: true });
  } else {
    if (await Report.exists(key)) throw new HttpError(409, "already_reported");
    await Report.create({ ...key, ...fields });
  }

  const open = await Report.countDocuments({ profileId: profile._id, status: "open" });
  const threshold = await reportThreshold();
  const data = { profileId: profile.id, memberCode: profile.memberCode, openReports: open };
  await notifyAdmins(open === threshold ? "report_threshold" : "report", data);
}

/**
 * छिपी प्रोफ़ाइल के सारे रिक्वेस्ट और access बंद। जिन परिवारों ने इसे अपनी निजी जानकारी
 * दिखाई थी (accepted), उन्हें चेतावनी जाती है।
 */
async function revokeAccess(profileId: Types.ObjectId): Promise<number> {
  const involved = { $or: [{ fromProfileId: profileId }, { toProfileId: profileId }] };
  const accepted = await AccessRequest.find({ ...involved, status: "accepted" });
  const counterpartIds = accepted.map((request) =>
    request.fromProfileId.equals(profileId) ? request.toProfileId : request.fromProfileId,
  );
  await AccessRequest.updateMany(
    { ...involved, status: { $in: ["pending", "accepted"] } },
    { status: "revoked", respondedAt: new Date() },
  );

  const hidden = await Profile.findById(profileId, { memberCode: 1, firstName: 1 });
  const counterparts = await Profile.find({ _id: { $in: counterpartIds } }, { managedBy: 1 });
  const warnIds = counterparts.flatMap((profile) => profile.managedBy.map((m) => m.accountId));
  await notifyAccounts(warnIds, "hidden_profile_warning", {
    memberCode: hidden?.memberCode,
    firstName: hidden?.firstName,
  });
  return counterpartIds.length;
}

type HideKind = "admin" | "account_blocked";

export async function hideProfile(
  profile: InstanceType<typeof Profile>,
  by: Types.ObjectId,
  kind: HideKind,
  reason?: string,
): Promise<number> {
  profile.status = "hidden";
  profile.set("moderation", { kind, by, at: new Date(), reason });
  await profile.save({ validateBeforeSave: false });
  const warned = await revokeAccess(profile._id);
  await notifyAccounts(
    profile.managedBy.map((manager) => manager.accountId),
    "profile_hidden",
    { memberCode: profile.memberCode, firstName: profile.firstName },
  );
  return warned;
}

export async function unhideProfile(profile: InstanceType<typeof Profile>): Promise<void> {
  profile.status = "active";
  profile.set("moderation", undefined);
  await profile.save({ validateBeforeSave: false });
}
