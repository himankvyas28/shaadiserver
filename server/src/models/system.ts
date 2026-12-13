import { model, Schema } from "mongoose";

const notificationSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    type: { type: String, required: true },
    data: Schema.Types.Mixed,
    readAt: Date,
  },
  { timestamps: true },
);
notificationSchema.index({ accountId: 1, createdAt: -1 });

export const Notification = model("Notification", notificationSchema, "notifications");

const announcementSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    body: { type: String, required: true, trim: true, maxlength: 4000 },
    publishedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: "Account", required: true },
  },
  { timestamps: true },
);
announcementSchema.index({ publishedAt: -1 });

export const Announcement = model("Announcement", announcementSchema, "announcements");

/** एडमिन पैनल से बदलने वाली सेटिंग, जैसे reportThreshold */
const settingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export const Setting = model("Setting", settingSchema, "settings");

/** क्रम वाले नंबर, जैसे सदस्य संख्या */
const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

export const Counter = model("Counter", counterSchema, "counters");

/** फ़ोन या browser का push पता (Firebase Cloud Messaging token)। एक खाते के कई device हो सकते हैं। */
const deviceTokenSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    token: { type: String, required: true, maxlength: 4096 },
    platform: { type: String, enum: ["web", "android", "ios"], required: true },
  },
  { timestamps: true },
);
deviceTokenSchema.index({ token: 1 }, { unique: true });
deviceTokenSchema.index({ accountId: 1, updatedAt: -1 });

export const DeviceToken = model("DeviceToken", deviceTokenSchema, "device_tokens");
