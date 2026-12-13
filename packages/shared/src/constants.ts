export const GENDERS = ["male", "female"] as const;
export type Gender = (typeof GENDERS)[number];

/** शादी की कानूनी न्यूनतम उम्र */
export const MIN_AGE: Record<Gender, number> = { male: 21, female: 18 };

export const RELATIONS = ["self", "father", "mother", "brother", "sister", "other"] as const;
export type Relation = (typeof RELATIONS)[number];
export const ROLES = ["member", "admin", "super_admin"] as const;
export const ACCOUNT_STATUSES = ["active", "blocked"] as const;
export const MARITAL_STATUSES = ["never_married", "divorced", "widowed"] as const;
export const MANGLIK_OPTIONS = ["yes", "no", "partial", "unknown"] as const;
/** closed = रिश्ता तय हो गया; hidden = एडमिन ने छिपाया या सदस्य ने */
export const PROFILE_STATUSES = ["draft", "active", "hidden", "closed"] as const;
export type ProfileStatus = (typeof PROFILE_STATUSES)[number];
export const PHOTO_STATUSES = ["visible", "removed"] as const;
export const REQUEST_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "revoked",
  "expired",
] as const;
export const REPORT_REASONS = ["not_community", "fake", "asked_money", "abuse", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  not_community: "समाज का नहीं है",
  fake: "फ़र्ज़ी फ़ोटो या जानकारी",
  asked_money: "पैसे माँगे",
  abuse: "बदतमीज़ी",
  other: "अन्य",
};
export const HIDE_KINDS = ["admin", "account_blocked"] as const;
export const ADMIN_ROLES = ["admin", "super_admin"] as const;
export const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;

/** इतने अलग सदस्यों की Report पर एडमिन से "छिपाएँ?" पूछा जाएगा */
export const DEFAULT_REPORT_THRESHOLD = 3;

/** रिक्वेस्ट की सीमाएँ: एक प्रोफ़ाइल से */
export const REQUESTS_PER_DAY = 5;
export const MAX_PENDING_REQUESTS = 20;
/** मना होने के बाद उसी को दोबारा रिक्वेस्ट इतने दिन बाद */
export const REREQUEST_AFTER_DAYS = 90;
/** जवाब न आए तो रिक्वेस्ट इतने दिन में ख़त्म */
export const REQUEST_EXPIRY_DAYS = 30;

export const MAX_PHOTOS = 5;
/** एक खाता (मोबाइल नंबर) = एक प्रोफ़ाइल। दूसरी प्रोफ़ाइल दूसरे नंबर से। */
export const MAX_PROFILES_PER_ACCOUNT = 1;
/** चैट: एक संदेश में अक्षर, और कितनी जल्दी-जल्दी */
export const MESSAGE_MAX_LENGTH = 1000;
export const MESSAGES_PER_MINUTE = 20;
export const MESSAGES_PER_DAY = 300;
export const CONSENT_VERSION = "2026-12";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** भारत की तारीख़ के हिसाब से पूरे साल। dob को UTC आधी रात पर रखा जाता है। */
export function ageInYears(dob: Date, now: Date = new Date()): number {
  const today = new Date(now.getTime() + IST_OFFSET_MS);
  const beforeBirthday =
    today.getUTCMonth() < dob.getUTCMonth() ||
    (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() < dob.getUTCDate());
  return today.getUTCFullYear() - dob.getUTCFullYear() - (beforeBirthday ? 1 : 0);
}

export function isOldEnough(gender: Gender, dob: Date, now: Date = new Date()): boolean {
  return ageInYears(dob, now) >= MIN_AGE[gender];
}

export function underAgeMessage(gender: Gender): string {
  return `${gender === "male" ? "लड़के" : "लड़की"} की उम्र कम से कम ${MIN_AGE[gender]} साल होनी चाहिए`;
}

/** लॉगिन के तरीक़े: firebase = Google और Email-Password (मुफ़्त), otp = मोबाइल OTP (SMS का पैसा) */
export const LOGIN_METHODS = ["firebase", "otp"] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];
