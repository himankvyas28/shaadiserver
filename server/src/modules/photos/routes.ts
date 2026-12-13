import { MAX_PHOTOS } from "@samaj/shared";
import { type RequestHandler, type Response, Router } from "express";
import { isValidObjectId } from "mongoose";
import multer from "multer";
import { HttpError } from "../../http-error.ts";
import { type CurrentAccount, currentAccount, isAdmin } from "../../middleware/auth.ts";
import { Photo } from "../../models/index.ts";
import { findOwned, findPrivate } from "../profiles/service.ts";
import { findProfile, manages, type ProfileDoc, resolveAccess, viewerProfile } from "../matches/access.ts";
import { toSafeJpeg, watermark } from "./image.ts";

/** देखने वाले का सदस्य नंबर और तारीख़ */
const watermarkLabel = (viewer: ProfileDoc) =>
  `${viewer.memberCode} · ${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`;
import { newImageKey, type Storage } from "./storage.ts";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
}).single("photo");

async function readUpload(file: Express.Multer.File | undefined): Promise<Buffer> {
  if (!file) throw new HttpError(400, "invalid", { photo: "फ़ोटो चुनें" });
  return toSafeJpeg(file.buffer);
}

function sendImage(res: Response, data: Buffer): void {
  res.set("cache-control", "private, no-store").type("image/jpeg").send(data);
}

/** अभी सिर्फ़ प्रोफ़ाइल चलाने वाले और एडमिन को; दूसरों के लिए स्तर वाली जाँच चरण 4 में आएगी */
async function findOwnedPhoto(photoId: unknown, account: CurrentAccount, purpose: string | null) {
  const photo =
    typeof photoId === "string" && isValidObjectId(photoId)
      ? await Photo.findOne({ _id: photoId, status: "visible" })
      : null;
  if (!photo) throw new HttpError(404, "not_found");
  const profile = await findOwned(String(photo.profileId), account, purpose);
  return { photo, profile };
}

export function photoRoutes(auth: RequestHandler, storage: Storage): Router {
  const router = Router();

  router.post("/profiles/:id/photos", auth, upload, async (req, res) => {
    const profile = await findOwned(req.params.id, currentAccount(res), "photo_add");
    const existing = await Photo.find({ profileId: profile._id, status: "visible" });
    if (existing.length >= MAX_PHOTOS) throw new HttpError(409, "too_many_photos");

    const data = await readUpload(req.file);
    const storageKey = newImageKey(`photos/${profile.id}`);
    await storage.put(storageKey, data);
    const photo = await Photo.create({
      profileId: profile._id,
      storageKey,
      isPrimary: !existing.some((item) => item.isPrimary),
      order: Math.max(0, ...existing.map((item) => item.order)) + 1,
    });
    res.status(201).json({ id: photo.id, isPrimary: photo.isPrimary });
  });

  router.post("/photos/:id/primary", auth, async (req, res) => {
    const { photo } = await findOwnedPhoto(req.params.id, currentAccount(res), "photo_primary");
    // पहले पुरानी हटाओ: एक प्रोफ़ाइल में एक ही मुख्य फ़ोटो का unique index है
    await Photo.updateMany({ profileId: photo.profileId, isPrimary: true }, { isPrimary: false });
    await Photo.updateOne({ _id: photo._id }, { isPrimary: true });
    res.status(204).end();
  });

  router.delete("/photos/:id", auth, async (req, res) => {
    const account = currentAccount(res);
    const { photo, profile } = await findOwnedPhoto(req.params.id, account, "photo_delete");
    const others = { profileId: photo.profileId, status: "visible", _id: { $ne: photo._id } } as const;
    // ग़लत फ़ोटो एडमिन आख़िरी होने पर भी हटा सकता है
    if (!isAdmin(account) && profile.status === "active" && !(await Photo.exists(others))) {
      throw new HttpError(409, "last_photo");
    }
    await photo.deleteOne();
    await storage.remove(photo.storageKey);
    if (photo.isPrimary) {
      await Photo.findOneAndUpdate(others, { isPrimary: true }, { sort: { order: 1 } });
    }
    res.status(204).end();
  });

  router.get("/media/photos/:id", auth, async (req, res) => {
    const account = currentAccount(res);
    const id = req.params.id;
    const photo = isValidObjectId(id) ? await Photo.findOne({ _id: id, status: "visible" }) : null;
    if (!photo) throw new HttpError(404, "not_found");
    const target = await findProfile(String(photo.profileId));
    if (manages(target, account._id) || isAdmin(account)) {
      return sendImage(res, await storage.get(photo.storageKey));
    }

    // दूसरे सदस्य: मुख्य फ़ोटो कार्ड पर, बाक़ी पूरी प्रोफ़ाइल खुलने पर
    const viewer = await viewerProfile(account, req.query.as);
    const { tier } = await resolveAccess(viewer, target);
    if (tier === 0 || (tier === 1 && !photo.isPrimary)) throw new HttpError(404, "not_found");
    const blur = tier === 1 && req.get("x-client") === "web";
    sendImage(res, await watermark(await storage.get(photo.storageKey), watermarkLabel(viewer), blur));
  });

  router.get("/view/:id/kundli", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    const target = await findProfile(req.params.id);
    const { tier } = await resolveAccess(viewer, target);
    const { kundliKey } = await findPrivate(target._id);
    if (tier < 2 || !kundliKey) throw new HttpError(404, "not_found");
    sendImage(res, await watermark(await storage.get(kundliKey), watermarkLabel(viewer)));
  });

  router.post("/profiles/:id/kundli", auth, upload, async (req, res) => {
    const profile = await findOwned(req.params.id, currentAccount(res), "kundli_add");
    const data = await readUpload(req.file);
    const secret = await findPrivate(profile._id);
    const previous = secret.kundliKey;
    const key = newImageKey(`kundli/${profile.id}`);
    await storage.put(key, data);
    secret.kundliKey = key;
    await secret.save();
    if (previous) await storage.remove(previous);
    res.status(204).end();
  });

  router.get("/profiles/:id/kundli", auth, async (req, res) => {
    const profile = await findOwned(req.params.id, currentAccount(res), "kundli_view");
    const { kundliKey } = await findPrivate(profile._id);
    if (!kundliKey) throw new HttpError(404, "not_found");
    sendImage(res, await storage.get(kundliKey));
  });

  router.delete("/profiles/:id/kundli", auth, async (req, res) => {
    const profile = await findOwned(req.params.id, currentAccount(res), "kundli_delete");
    const secret = await findPrivate(profile._id);
    if (secret.kundliKey) {
      await storage.remove(secret.kundliKey);
      secret.kundliKey = undefined;
      await secret.save();
    }
    res.status(204).end();
  });

  return router;
}
