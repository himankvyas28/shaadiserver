import {
  GENDERS,
  HIDE_KINDS,
  isOldEnough,
  MANGLIK_OPTIONS,
  MARITAL_STATUSES,
  PHOTO_STATUSES,
  PROFILE_STATUSES,
  RELATIONS,
} from "@samaj/shared";
import { model, Schema } from "mongoose";

const shortText = { type: String, trim: true, maxlength: 80 } as const;
const longText = { type: String, trim: true, maxlength: 500 } as const;

const managerSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    relation: { type: String, enum: RELATIONS, required: true },
  },
  { _id: false },
);

/**
 * स्तर 1 (कार्ड) वाली जानकारी। निजी जानकारी यहाँ कभी न जोड़ें,
 * वो ProfilePrivate में रहती है।
 */
const profileSchema = new Schema(
  {
    memberCode: { type: String, required: true, unique: true },
    managedBy: {
      type: [managerSchema],
      validate: [(list: unknown[]) => list.length > 0, "कम से कम एक खाता ज़रूरी है"],
    },
    gender: { type: String, enum: GENDERS, required: true },
    firstName: { ...shortText, required: true },
    dob: { type: Date, required: true },
    heightCm: { type: Number, min: 90, max: 250 },
    maritalStatus: { type: String, enum: MARITAL_STATUSES, default: "never_married" },
    nativePlace: shortText,
    gotra: shortText,
    motherGotra: shortText,
    rashi: shortText,
    nakshatra: shortText,
    manglik: { type: String, enum: MANGLIK_OPTIONS, default: "unknown" },
    education: shortText,
    occupation: shortText,
    city: shortText,
    about: { type: String, trim: true, maxlength: 1000 },
    preferences: {
      minAge: Number,
      maxAge: Number,
      minHeightCm: Number,
      education: shortText,
      city: shortText,
    },
    status: { type: String, enum: PROFILE_STATUSES, required: true, default: "draft" },
    /** जो परिवार खुद न भर सके, उसकी ओर से एडमिन ने बनाई */
    createdByAdmin: { type: Schema.Types.ObjectId, ref: "Account" },
    /** hidden होने का कारण; "account_blocked" वाली खाता खुलने पर अपने-आप लौटती है */
    moderation: {
      kind: { type: String, enum: HIDE_KINDS },
      by: { type: Schema.Types.ObjectId, ref: "Account" },
      at: Date,
      reason: { type: String, trim: true, maxlength: 300 },
    },
  },
  { timestamps: true },
);

// ध्यान: ये जाँच save()/validate() पर चलती है, updateOne() पर नहीं।
profileSchema.pre("validate", function () {
  if (this.gender && this.dob && !isOldEnough(this.gender, this.dob)) {
    this.invalidate("dob", "शादी की न्यूनतम उम्र पूरी नहीं है");
  }
});

profileSchema.index({ gender: 1, status: 1, dob: 1 });
profileSchema.index({ "managedBy.accountId": 1 });

export const Profile = model("Profile", profileSchema, "profiles");

/** स्तर 2 की जानकारी: रिक्वेस्ट स्वीकार होने पर ही बाहर जाती है */
const profilePrivateSchema = new Schema(
  {
    profileId: { type: Schema.Types.ObjectId, ref: "Profile", required: true, unique: true },
    surname: shortText,
    birthTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    birthPlace: shortText,
    address: longText,
    phones: { type: [String], default: [] },
    whatsapp: shortText,
    email: shortText,
    family: {
      fatherName: shortText,
      fatherOccupation: shortText,
      motherName: shortText,
      motherOccupation: shortText,
      siblings: longText,
      maternalFamily: longText,
    },
    income: shortText,
    company: shortText,
    kundliKey: String,
  },
  { timestamps: true },
);

export const ProfilePrivate = model("ProfilePrivate", profilePrivateSchema, "profile_private");

const photoSchema = new Schema(
  {
    profileId: { type: Schema.Types.ObjectId, ref: "Profile", required: true },
    storageKey: { type: String, required: true, unique: true },
    isPrimary: { type: Boolean, required: true, default: false },
    order: { type: Number, required: true, default: 0 },
    status: { type: String, enum: PHOTO_STATUSES, required: true, default: "visible" },
  },
  { timestamps: true },
);

photoSchema.index({ profileId: 1, order: 1 });
// एक प्रोफ़ाइल में एक ही मुख्य फ़ोटो
photoSchema.index({ profileId: 1 }, { unique: true, partialFilterExpression: { isPrimary: true } });

export const Photo = model("Photo", photoSchema, "photos");
