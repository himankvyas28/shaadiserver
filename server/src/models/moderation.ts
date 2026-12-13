import { REPORT_REASONS, REPORT_STATUSES } from "@samaj/shared";
import { model, Schema } from "mongoose";

const reportSchema = new Schema(
  {
    reporterAccountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    profileId: { type: Schema.Types.ObjectId, ref: "Profile", required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: REPORT_STATUSES, required: true, default: "open" },
    // चैट के किसी संदेश की Report हो तो वो संदेश (एडमिन देख सके)
    messageId: { type: Schema.Types.ObjectId, ref: "Message" },
    messageText: { type: String, maxlength: 1000 },
  },
  { timestamps: true },
);

// एक सदस्य की एक प्रोफ़ाइल पर एक ही Report गिनी जाती है
reportSchema.index({ reporterAccountId: 1, profileId: 1 }, { unique: true });
reportSchema.index({ profileId: 1, status: 1 });

export const Report = model("Report", reportSchema, "reports");

const auditLogSchema = new Schema(
  {
    actorAccountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    meta: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ targetId: 1, createdAt: -1 });

export const AuditLog = model("AuditLog", auditLogSchema, "audit_logs");
