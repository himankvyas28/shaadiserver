import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_LENGTH = 6;
export const OTP_VALID_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_AFTER_MS = 30_000;
export const OTP_PER_HOUR = 5;
export const OTP_PER_DAY = 10;
export const SESSION_DAYS = 90;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export const newOtp = () => String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");

/** mobile साथ मिलाते हैं ताकि एक नंबर का hash दूसरे पर न चले */
export const hashOtp = (mobile: string, code: string) => sha256(`${mobile}:${code}`);

export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

export const newSessionToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => sha256(token);
