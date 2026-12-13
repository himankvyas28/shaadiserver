import { REPORT_REASONS } from "@samaj/shared";
import { type RequestHandler, Router } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { HttpError } from "../../http-error.ts";
import { currentAccount } from "../../middleware/auth.ts";
import { Notification, Profile } from "../../models/index.ts";
import { fileReport } from "./service.ts";

const reportBody = z.strictObject({
  profileId: z.string().refine(isValidObjectId, "ग़लत प्रोफ़ाइल"),
  reason: z.enum(REPORT_REASONS),
  note: z.string().trim().max(500).optional(),
});

export function memberModerationRoutes(auth: RequestHandler): Router {
  const router = Router();

  /** सदस्य की Report: एडमिन को सूचना; सीमा पूरी होने पर "छिपाएँ?" वाली चेतावनी */
  router.post("/reports", auth, async (req, res) => {
    const account = currentAccount(res);
    const input = reportBody.parse(req.body);

    const profile = await Profile.findOne({ _id: input.profileId, status: "active" });
    if (!profile) throw new HttpError(404, "not_found");
    if (profile.managedBy.some((manager) => manager.accountId.equals(account._id))) {
      throw new HttpError(400, "invalid", { profileId: "अपनी प्रोफ़ाइल की Report नहीं कर सकते" });
    }
    // सिर्फ़ रजिस्टर्ड सदस्य: नया खाता बनाकर Report की बाढ़ न आए
    const isMember = await Profile.exists({ "managedBy.accountId": account._id, status: "active" });
    if (!isMember) throw new HttpError(403, "no_active_profile");

    await fileReport({ reporterAccountId: account._id, profile, reason: input.reason, note: input.note });
    res.status(201).json({ ok: true });
  });

  router.get("/notifications", auth, async (_req, res) => {
    const items = await Notification.find({ accountId: currentAccount(res)._id })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({
      items: items.map((item) => ({
        id: item.id,
        type: item.type,
        data: item.data,
        createdAt: item.createdAt,
        read: Boolean(item.readAt),
      })),
    });
  });

  router.post("/notifications/read", auth, async (_req, res) => {
    await Notification.updateMany(
      { accountId: currentAccount(res)._id, readAt: { $exists: false } },
      { readAt: new Date() },
    );
    res.status(204).end();
  });

  return router;
}
