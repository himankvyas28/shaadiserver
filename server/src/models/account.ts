import { ACCOUNT_STATUSES, ROLES } from "@samaj/shared";
import { model, Schema } from "mongoose";

/** जो login करता है: सदस्य खुद, पिता, माता आदि */
const accountSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // E.164, जैसे +919876543210 (विदेश वाले सदस्य भी)। Email से आने वालों का नहीं होता।
    mobile: { type: String, match: /^\+[1-9]\d{7,14}$/ },
    // छोटे अक्षरों में। Google / Email-Password लॉगिन और एडमिन के बनाए परिवार खाते
    email: { type: String, lowercase: true, trim: true, maxlength: 120 },
    // Firebase का uid: पहली बार Firebase से लॉगिन होने पर जुड़ता है
    firebaseUid: { type: String },
    role: { type: String, enum: ROLES, required: true, default: "member" },
    status: { type: String, enum: ACCOUNT_STATUSES, required: true, default: "active" },
    pushTokens: { type: [String], default: [] },
    // recordedBy: परिवार की ओर से एडमिन ने सहमति दर्ज की
    consent: {
      version: String,
      acceptedAt: Date,
      recordedBy: { type: Schema.Types.ObjectId, ref: "Account" },
    },
  },
  { timestamps: true },
);

// mobile / email / uid में से जो हो, वो किसी और खाते का न हो
accountSchema.index({ mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $type: "string" } } });
accountSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
accountSchema.index(
  { firebaseUid: 1 },
  { unique: true, partialFilterExpression: { firebaseUid: { $type: "string" } } },
);
accountSchema.pre("validate", function () {
  if (!this.mobile && !this.email) this.invalidate("email", "email या मोबाइल में से एक चाहिए");
});

export const Account = model("Account", accountSchema, "accounts");
