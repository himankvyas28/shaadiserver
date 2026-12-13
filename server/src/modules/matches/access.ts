// कौन किसकी कितनी जानकारी देख सकता है: यही एक जगह तय होता है।
//   0 = कुछ नहीं · 1 = कार्ड (मुख्य फ़ोटो, नाम, उम्र, पढ़ाई…) · 2 = पूरी प्रोफ़ाइल
import { isValidObjectId, type Types } from "mongoose";
import { HttpError } from "../../http-error.ts";
import type { CurrentAccount } from "../../middleware/auth.ts";
import { AccessRequest, Block, Profile } from "../../models/index.ts";

export type ProfileDoc = InstanceType<typeof Profile>;
export type RequestDoc = InstanceType<typeof AccessRequest>;
export type Tier = 0 | 1 | 2;

export const manages = (profile: ProfileDoc, accountId: Types.ObjectId) =>
  profile.managedBy.some((manager) => manager.accountId.equals(accountId));

/** "किसकी ओर से देख रहे हैं": सदस्य की अपनी चालू प्रोफ़ाइल */
export async function viewerProfile(account: CurrentAccount, as: unknown): Promise<ProfileDoc> {
  const profile =
    typeof as === "string" && isValidObjectId(as) ? await Profile.findById(as) : null;
  if (!profile || !manages(profile, account._id)) {
    throw new HttpError(400, "invalid", { as: "अपनी प्रोफ़ाइल चुनें" });
  }
  if (profile.status !== "active") throw new HttpError(403, "no_active_profile");
  return profile;
}

export async function findProfile(id: unknown): Promise<ProfileDoc> {
  const profile = typeof id === "string" && isValidObjectId(id) ? await Profile.findById(id) : null;
  if (!profile) throw new HttpError(404, "not_found");
  return profile;
}

/** दोनों में से किसी ने भी block किया हो */
export async function blockedIds(profileId: Types.ObjectId): Promise<Types.ObjectId[]> {
  const blocks = await Block.find({
    $or: [{ blockerProfileId: profileId }, { blockedProfileId: profileId }],
  });
  return blocks.map((block) =>
    block.blockerProfileId.equals(profileId) ? block.blockedProfileId : block.blockerProfileId,
  );
}

/** जवाब न आई रिक्वेस्ट समय पूरा होने पर ख़त्म */
export async function expireOld(): Promise<void> {
  await AccessRequest.updateMany(
    { status: "pending", expiresAt: { $lt: new Date() } },
    { status: "expired" },
  );
}

/** दोनों प्रोफ़ाइलों के बीच की रिक्वेस्ट (दोनों दिशा) */
export async function requestsBetween(a: Types.ObjectId, b: Types.ObjectId) {
  const list = await AccessRequest.find({
    $or: [
      { fromProfileId: a, toProfileId: b },
      { fromProfileId: b, toProfileId: a },
    ],
  });
  const now = Date.now();
  const live = (request: RequestDoc) =>
    request.status !== "pending" || request.expiresAt.getTime() > now;
  return {
    sent: list.find((request) => request.fromProfileId.equals(a) && live(request)),
    received: list.find((request) => request.fromProfileId.equals(b) && live(request)),
  };
}

export type RequestState =
  | "none"
  | "sent"
  | "received"
  | "connected"
  | "declined_by_them"
  | "declined_by_me";

export function requestState(pair: Awaited<ReturnType<typeof requestsBetween>>): RequestState {
  const { sent, received } = pair;
  if (sent?.status === "accepted" || received?.status === "accepted") return "connected";
  if (received?.status === "pending") return "received";
  if (sent?.status === "pending") return "sent";
  if (sent?.status === "declined") return "declined_by_them";
  if (received?.status === "declined") return "declined_by_me";
  return "none";
}

/**
 * viewer (सदस्य की अपनी चालू प्रोफ़ाइल) target को कितना देख सकता है।
 * रिक्वेस्ट भेजने वाले की पूरी प्रोफ़ाइल पाने वाले को दिखती है, ताकि वो सोचकर हाँ/ना कर सके।
 */
export async function resolveAccess(viewer: ProfileDoc, target: ProfileDoc) {
  const pair = await requestsBetween(viewer._id, target._id);
  const state = requestState(pair);
  let tier: Tier = 1;
  if (target.status !== "active" || target.gender === viewer.gender) tier = 0;
  else if ((await blockedIds(viewer._id)).some((id) => id.equals(target._id))) tier = 0;
  else if (state === "connected" || state === "received") tier = 2;
  return { tier, state, pair };
}
