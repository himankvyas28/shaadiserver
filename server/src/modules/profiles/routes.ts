import { CONSENT_VERSION } from "@samaj/shared";
import { type RequestHandler, Router } from "express";
import { HttpError } from "../../http-error.ts";
import { currentAccount } from "../../middleware/auth.ts";
import { AccessRequest, Account, Photo, Profile } from "../../models/index.ts";
import { createBody, submitBody, updateBody } from "./schema.ts";
import {
  applyInput,
  createProfile,
  findOwned,
  findPrivate,
  missingRequired,
  ownerView,
} from "./service.ts";

export function profileRoutes(auth: RequestHandler): Router {
  const router = Router();

  router.get("/me", auth, async (_req, res) => {
    const account = currentAccount(res);
    const profiles = await Profile.find({ "managedBy.accountId": account._id }).sort({ createdAt: 1 });
    res.json({
      account: {
        accountId: String(account._id),
        name: account.name,
        mobile: account.mobile ?? undefined,
        email: account.email ?? undefined,
        role: account.role,
      },
      profiles: profiles.map((profile) => ({
        id: profile.id,
        memberCode: profile.memberCode,
        firstName: profile.firstName,
        gender: profile.gender,
        status: profile.status,
      })),
    });
  });

  // भरे हुए गोत्र, ताकि अगला सदस्य वही spelling चुने
  router.get("/gotras", auth, async (_req, res) => {
    const gotras = (await Profile.distinct("gotra", { status: "active" })).filter(Boolean);
    res.json({ gotras: gotras.sort().slice(0, 200) });
  });

  router.post("/profiles", auth, async (req, res) => {
    const account = currentAccount(res);
    const profile = await createProfile(createBody.parse(req.body), account._id);
    res.status(201).json(await ownerView(profile, account._id));
  });

  router.get("/profiles/:id", auth, async (req, res) => {
    const account = currentAccount(res);
    const profile = await findOwned(req.params.id, account, "view");
    res.json(await ownerView(profile, account._id));
  });

  router.patch("/profiles/:id", auth, async (req, res) => {
    const account = currentAccount(res);
    const profile = await findOwned(req.params.id, account, "edit");
    const secret = await findPrivate(profile._id);
    const input = updateBody.parse(req.body);
    const submitted = profile.status !== "draft";

    if (submitted && input.gender && input.gender !== profile.gender) {
      throw new HttpError(400, "invalid", { gender: "submit के बाद ये नहीं बदल सकते" });
    }
    applyInput(profile, secret, input);
    if (submitted) {
      const missing = missingRequired(profile, secret);
      if (Object.keys(missing).length) throw new HttpError(400, "incomplete", missing);
    }
    await profile.validate();
    await secret.validate();
    await profile.save();
    await secret.save();
    res.json(await ownerView(profile, account._id));
  });

  router.post("/profiles/:id/submit", auth, async (req, res) => {
    const account = currentAccount(res);
    const profile = await findOwned(req.params.id, account, "submit");
    submitBody.parse(req.body);
    // एडमिन की छिपाई या "रिश्ता तय" प्रोफ़ाइल submit से वापस चालू नहीं होती
    if (profile.status !== "draft" && profile.status !== "active") {
      throw new HttpError(409, "wrong_status");
    }

    const missing = missingRequired(profile, await findPrivate(profile._id));
    if (!(await Photo.exists({ profileId: profile._id, status: "visible" }))) {
      missing.photos = "कम से कम एक फ़ोटो डालें";
    }
    if (Object.keys(missing).length) throw new HttpError(400, "incomplete", missing);

    profile.status = "active";
    await profile.save();

    // सहमति परिवार की है; एडमिन ने भरी हो तो उसका नाम साथ में
    const managerIds = profile.managedBy.map((manager) => manager.accountId);
    const self = managerIds.some((id) => id.equals(account._id));
    await Account.updateMany(
      { _id: self ? account._id : { $in: managerIds } },
      {
        consent: {
          version: CONSENT_VERSION,
          acceptedAt: new Date(),
          recordedBy: self ? undefined : account._id,
        },
      },
    );
    res.json(await ownerView(profile, account._id));
  });

  /** रिश्ता तय: प्रोफ़ाइल खोज से हटती है, बाक़ी रिक्वेस्ट बंद */
  router.post("/profiles/:id/close", auth, async (req, res) => {
    const account = currentAccount(res);
    const profile = await findOwned(req.params.id, account, "close");
    if (profile.status !== "active") throw new HttpError(409, "wrong_status");
    profile.status = "closed";
    await profile.save({ validateBeforeSave: false });
    await AccessRequest.updateMany(
      { $or: [{ fromProfileId: profile._id }, { toProfileId: profile._id }], status: "pending" },
      { status: "withdrawn", respondedAt: new Date() },
    );
    res.json(await ownerView(profile, account._id));
  });

  router.post("/profiles/:id/reopen", auth, async (req, res) => {
    const account = currentAccount(res);
    const profile = await findOwned(req.params.id, account, "reopen");
    if (profile.status !== "closed") throw new HttpError(409, "wrong_status");
    profile.status = "active";
    await profile.save({ validateBeforeSave: false });
    res.json(await ownerView(profile, account._id));
  });

  return router;
}
