import { REQUEST_STATUSES } from "@samaj/shared";
import { model, Schema } from "mongoose";

const profileRef = { type: Schema.Types.ObjectId, ref: "Profile", required: true } as const;

const accessRequestSchema = new Schema(
  {
    fromProfileId: profileRef,
    toProfileId: profileRef,
    status: { type: String, enum: REQUEST_STATUSES, required: true, default: "pending" },
    respondedAt: Date,
    /** आख़िरी बार कब भेजी; रोज़ की सीमा इसी से */
    sentAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

accessRequestSchema.pre("validate", function () {
  if (this.fromProfileId && this.toProfileId && this.fromProfileId.equals(this.toProfileId)) {
    this.invalidate("toProfileId", "अपनी ही प्रोफ़ाइल को रिक्वेस्ट नहीं भेज सकते");
  }
});

accessRequestSchema.index({ fromProfileId: 1, toProfileId: 1 }, { unique: true });
accessRequestSchema.index({ toProfileId: 1, status: 1 });

export const AccessRequest = model("AccessRequest", accessRequestSchema, "access_requests");

/** चैट का संदेश। चैट सिर्फ़ स्वीकार हुई रिक्वेस्ट (requestId) पर होती है। */
const messageSchema = new Schema(
  {
    requestId: { type: Schema.Types.ObjectId, ref: "AccessRequest", required: true },
    fromProfileId: profileRef,
    toProfileId: profileRef,
    /** किस खाते ने लिखा (प्रोफ़ाइल परिवार का कोई भी सदस्य चला सकता है) */
    senderAccountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
    readAt: Date,
    reportedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
messageSchema.index({ requestId: 1, createdAt: -1 });
messageSchema.index({ toProfileId: 1, readAt: 1 });
messageSchema.index({ senderAccountId: 1, createdAt: -1 });

export const Message = model("Message", messageSchema, "messages");

const blockSchema = new Schema(
  { blockerProfileId: profileRef, blockedProfileId: profileRef },
  { timestamps: true },
);
blockSchema.index({ blockerProfileId: 1, blockedProfileId: 1 }, { unique: true });

export const Block = model("Block", blockSchema, "blocks");

const shortlistSchema = new Schema(
  { profileId: profileRef, savedProfileId: profileRef },
  { timestamps: true },
);
shortlistSchema.index({ profileId: 1, savedProfileId: 1 }, { unique: true });

export const Shortlist = model("Shortlist", shortlistSchema, "shortlists");
