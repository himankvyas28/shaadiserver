import { ALL_FIELDS, MAX_PROFILES_PER_ACCOUNT } from "@samaj/shared";
import { isValidObjectId, type Types } from "mongoose";
import { HttpError } from "../../http-error.ts";
import { type CurrentAccount, isAdmin } from "../../middleware/auth.ts";
import { AuditLog, Counter, Photo, Profile, ProfilePrivate } from "../../models/index.ts";
import type { ProfileInput } from "./schema.ts";

const CARD_KEYS = [
  "gender", "firstName", "dob", "heightCm", "maritalStatus", "nativePlace", "gotra",
  "motherGotra", "rashi", "nakshatra", "manglik", "education", "occupation", "city", "about",
  "preferences",
] as const;

/** ये profile_private में जाते हैं */
const PRIVATE_KEYS = [
  "surname", "birthTime", "birthPlace", "address", "whatsapp", "email", "family", "income",
  "company",
] as const;

type ProfileDoc = InstanceType<typeof Profile>;
type PrivateDoc = InstanceType<typeof ProfilePrivate>;

export type ProfileDocument = ProfileDoc;

/**
 * प्रोफ़ाइल चलाने वाले खाते को, या एडमिन को (परिवार की ओर से भरने के लिए)।
 * एडमिन किसी और की प्रोफ़ाइल खोले तो purpose के नाम से audit log बनता है।
 */
export async function findOwned(
  profileId: unknown,
  account: CurrentAccount,
  purpose: string | null,
): Promise<ProfileDoc> {
  const profile =
    typeof profileId === "string" && isValidObjectId(profileId)
      ? await Profile.findById(profileId)
      : null;
  const manages = profile?.managedBy.some((manager) => manager.accountId.equals(account._id));
  if (!profile || (!manages && !isAdmin(account))) throw new HttpError(404, "not_found");
  if (!manages && purpose) {
    await AuditLog.create({
      actorAccountId: account._id,
      action: `profile.${purpose}`,
      targetType: "profile",
      targetId: profile._id,
    });
  }
  return profile;
}

export async function findPrivate(profileId: Types.ObjectId): Promise<PrivateDoc> {
  return (await ProfilePrivate.findOne({ profileId })) ?? new ProfilePrivate({ profileId });
}

/** खाली string → field हटाओ */
function assign(doc: ProfileDoc | PrivateDoc, path: string, value: unknown): void {
  doc.set(path, value === "" ? undefined : value);
}

export function applyInput(profile: ProfileDoc, secret: PrivateDoc, input: ProfileInput): void {
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || key === "relation") continue;
    const target = (PRIVATE_KEYS as readonly string[]).includes(key) ? secret : profile;
    if (key === "contactMobile") {
      secret.set("phones", value ? [value] : []);
    } else if (key === "family" || key === "preferences") {
      for (const [child, childValue] of Object.entries(value as object)) {
        assign(target, `${key}.${child}`, childValue);
      }
    } else {
      assign(target, key, value);
    }
  }
}

export function formData(profile: ProfileDoc, secret: PrivateDoc): Record<string, unknown> {
  const card = profile.toObject() as Record<string, unknown>;
  const hidden = secret.toObject() as Record<string, unknown> & { phones?: string[] };
  return {
    ...Object.fromEntries(CARD_KEYS.map((key) => [key, card[key]])),
    ...Object.fromEntries(PRIVATE_KEYS.map((key) => [key, hidden[key]])),
    contactMobile: hidden.phones?.[0],
  };
}

export function missingRequired(profile: ProfileDoc, secret: PrivateDoc): Record<string, string> {
  const data = formData(profile, secret);
  const missing: Record<string, string> = {};
  for (const field of ALL_FIELDS.filter((item) => item.required)) {
    const [head, tail] = field.key.split(".") as [string, string?];
    const value = tail ? (data[head] as Record<string, unknown> | undefined)?.[tail] : data[head];
    if (value === undefined || value === null || value === "") {
      missing[field.key] = `${field.label}: ये भरना ज़रूरी है`;
    }
  }
  return missing;
}

/** पूरी जानकारी। सिर्फ़ प्रोफ़ाइल चलाने वाले खाते को भेजें। */
export async function ownerView(profile: ProfileDoc, accountId: Types.ObjectId) {
  const [secret, photos] = await Promise.all([
    findPrivate(profile._id),
    Photo.find({ profileId: profile._id, status: "visible" }).sort({ order: 1 }),
  ]);
  return {
    id: profile.id as string,
    memberCode: profile.memberCode,
    firstName: profile.firstName,
    gender: profile.gender,
    status: profile.status,
    relation: profile.managedBy.find((manager) => manager.accountId.equals(accountId))?.relation,
    hasKundli: Boolean(secret.kundliKey),
    photos: photos.map((photo) => ({ id: photo.id as string, isPrimary: photo.isPrimary })),
    data: formData(profile, secret),
  };
}

async function nextMemberCode(): Promise<string> {
  const counter = await Counter.findOneAndUpdate(
    { _id: "memberCode" },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return `16K-${String(counter!.seq).padStart(5, "0")}`;
}

export async function createProfile(
  input: ProfileInput & { relation: string },
  accountId: Types.ObjectId,
  createdByAdmin?: Types.ObjectId,
): Promise<ProfileDoc> {
  const count = await Profile.countDocuments({ "managedBy.accountId": accountId });
  if (count >= MAX_PROFILES_PER_ACCOUNT) throw new HttpError(409, "too_many_profiles");

  const profile = new Profile({
    memberCode: "pending",
    managedBy: [{ accountId, relation: input.relation }],
    createdByAdmin,
  });
  const secret = new ProfilePrivate({ profileId: profile._id });
  applyInput(profile, secret, input);
  // पहले जाँच, फिर नंबर, ताकि गलत फ़ॉर्म से सदस्य संख्या न जले
  await profile.validate();
  await secret.validate();
  profile.memberCode = await nextMemberCode();
  await profile.save();
  await secret.save();
  return profile;
}
