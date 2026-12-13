import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { currentAccount } from "../../middleware/auth.ts";
import { DeviceToken } from "../../models/index.ts";
import { MAX_DEVICES, pushEnabled } from "./service.ts";

const tokenBody = z.strictObject({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(["web", "android", "ios"]),
});

export function pushRoutes(auth: RequestHandler): Router {
  const router = Router();

  /** push चालू है या नहीं, ताकि ऐप बेवजह अनुमति न माँगे */
  router.get("/push/config", (_req, res) => {
    res.json({ enabled: pushEnabled() });
  });

  /** इस device पर सूचनाएँ: token इस खाते से जुड़ता है (पहले किसी और खाते का था तो उससे हटता है) */
  router.post("/devices", auth, async (req, res) => {
    const account = currentAccount(res);
    const input = tokenBody.parse(req.body);
    await DeviceToken.updateOne(
      { token: input.token },
      { $set: { accountId: account._id, platform: input.platform } },
      { upsert: true },
    );
    const extra = await DeviceToken.find({ accountId: account._id }, { _id: 1 })
      .sort({ updatedAt: -1 })
      .skip(MAX_DEVICES);
    if (extra.length) await DeviceToken.deleteMany({ _id: { $in: extra.map((item) => item._id) } });
    res.status(204).end();
  });

  /** बाहर निकलते समय: इस device पर इस खाते की सूचनाएँ बंद */
  router.delete("/devices", auth, async (req, res) => {
    const input = tokenBody.pick({ token: true }).parse(req.body ?? {});
    await DeviceToken.deleteOne({ token: input.token, accountId: currentAccount(res)._id });
    res.status(204).end();
  });

  return router;
}
