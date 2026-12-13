import { model, Schema } from "mongoose";

/**
 * मोबाइल पर भेजा OTP। code सीधे नहीं रखते, सिर्फ़ उसका hash।
 * expiresAt (5 मिनट) तक ही चलता है; record 24 घंटे रहता है ताकि रोज़ की सीमा गिनी जा सके।
 */
const otpSchema = new Schema({
  mobile: { type: String, required: true },
  codeHash: { type: String, required: true },
  createdAt: { type: Date, required: true, default: () => new Date() },
  expiresAt: { type: Date, required: true },
  attempts: { type: Number, required: true, default: 0 },
  usedAt: Date,
  ip: String,
  deleteAt: { type: Date, required: true },
});
otpSchema.index({ mobile: 1, createdAt: -1 });
otpSchema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

export const OtpChallenge = model("OtpChallenge", otpSchema, "otp_challenges");

/** लॉगिन के बाद का session। token सिर्फ़ फ़ोन / browser के पास; यहाँ उसका hash। */
const sessionSchema = new Schema({
  tokenHash: { type: String, required: true, unique: true },
  accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true, index: true },
  client: { type: String, enum: ["web", "app"], required: true },
  createdAt: { type: Date, required: true, default: () => new Date() },
  lastSeenAt: { type: Date, required: true, default: () => new Date() },
  expiresAt: { type: Date, required: true },
});
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = model("Session", sessionSchema, "sessions");
