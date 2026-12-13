import {
  MARITAL_STATUSES,
  MANGLIK_OPTIONS,
  MAX_PENDING_REQUESTS,
  REQUEST_EXPIRY_DAYS,
  REQUESTS_PER_DAY,
  REREQUEST_AFTER_DAYS,
} from "@samaj/shared";
import { type RequestHandler, Router } from "express";
import { isValidObjectId, type Types } from "mongoose";
import { z } from "zod";
import { HttpError } from "../../http-error.ts";
import { currentAccount } from "../../middleware/auth.ts";
import { AccessRequest, Block, Notification, Profile, Shortlist } from "../../models/index.ts";
import {
  blockedIds,
  expireOld,
  findProfile,
  manages,
  type ProfileDoc,
  resolveAccess,
  viewerProfile,
} from "./access.ts";
import { cards, memberView } from "./views.ts";
import { pushNotification } from "../push/service.ts";

const DAY = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 20;
const id = z.string().refine(isValidObjectId, "ग़लत id");

async function notifyManagers(profile: ProfileDoc, type: string, data: Record<string, unknown>) {
  const accountIds = profile.managedBy.map((manager) => manager.accountId);
  await Notification.insertMany(accountIds.map((accountId) => ({ accountId, type, data })));
  void pushNotification(accountIds, type, data);
}

/** साल की उम्र → जन्म तारीख़ की सीमा */
const bornBefore = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date;
};

const browseQuery = z.object({
  as: id,
  minAge: z.coerce.number().int().min(18).max(80).optional(),
  maxAge: z.coerce.number().int().min(18).max(80).optional(),
  city: z.string().trim().max(60).optional(),
  gotra: z.string().trim().max(60).optional(),
  manglik: z.enum(MANGLIK_OPTIONS).optional(),
  maritalStatus: z.enum(MARITAL_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(500).optional(),
});

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function matchRoutes(auth: RequestHandler): Router {
  const router = Router();

  router.get("/browse", auth, async (req, res) => {
    const query = browseQuery.parse(req.query);
    const viewer = await viewerProfile(currentAccount(res), query.as);
    const exclude = [viewer._id, ...(await blockedIds(viewer._id))];
    const filter: Record<string, unknown> = {
      status: "active",
      gender: viewer.gender === "male" ? "female" : "male",
      _id: { $nin: exclude },
      // एक ही परिवार (खाता) की दूसरी प्रोफ़ाइलें नहीं
      "managedBy.accountId": { $nin: viewer.managedBy.map((manager) => manager.accountId) },
    };
    const dob: Record<string, Date> = {};
    if (query.minAge) dob.$lte = bornBefore(query.minAge);
    if (query.maxAge) dob.$gt = bornBefore(query.maxAge + 1);
    if (Object.keys(dob).length) filter.dob = dob;
    if (query.city) filter.city = new RegExp(escapeRegex(query.city), "i");
    if (query.gotra) filter.gotra = new RegExp(`^${escapeRegex(query.gotra)}$`, "i");
    if (query.manglik) filter.manglik = query.manglik;
    if (query.maritalStatus) filter.maritalStatus = query.maritalStatus;

    const page = query.page ?? 1;
    const [profiles, total, saved, requests] = await Promise.all([
      Profile.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE),
      Profile.countDocuments(filter),
      Shortlist.find({ profileId: viewer._id }, { savedProfileId: 1 }),
      AccessRequest.find({
        $or: [{ fromProfileId: viewer._id }, { toProfileId: viewer._id }],
        status: { $in: ["pending", "accepted"] },
        expiresAt: { $gt: new Date() },
      }),
    ]);
    const savedIds = new Set(saved.map((item) => String(item.savedProfileId)));
    const stateOf = (profileId: string) => {
      const related = requests.filter(
        (request) => String(request.fromProfileId) === profileId || String(request.toProfileId) === profileId,
      );
      if (related.some((request) => request.status === "accepted")) return "connected";
      if (related.some((request) => String(request.fromProfileId) === profileId)) return "received";
      if (related.length) return "sent";
      return "none";
    };
    res.json({
      total,
      page,
      pageSize: PAGE_SIZE,
      items: (await cards(profiles)).map((card) => ({
        ...card,
        shortlisted: savedIds.has(card.id),
        state: stateOf(card.id),
      })),
    });
  });

  router.get("/view/:id", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    const target = await findProfile(req.params.id);
    const { tier, state, pair } = await resolveAccess(viewer, target);
    if (tier === 0) throw new HttpError(404, "not_found");
    const shortlisted = Boolean(await Shortlist.exists({ profileId: viewer._id, savedProfileId: target._id }));
    const request = state === "received" || state === "declined_by_me" ? pair.received : pair.sent ?? pair.received;
    // समान गोत्र: प्रोफ़ाइल दिखती है, पर परिवार को साफ़ चेतावनी
    const same = (a?: string | null, b?: string | null) =>
      Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
    const sameGotra = same(viewer.gotra, target.gotra);
    res.json({ ...(await memberView(target, tier, { state, requestId: request?.id, shortlisted })), sameGotra });
  });

  const sendBody = z.strictObject({ as: id, to: id });

  router.post("/requests", auth, async (req, res) => {
    const input = sendBody.parse(req.body);
    const viewer = await viewerProfile(currentAccount(res), input.as);
    const target = await findProfile(input.to);
    const { tier, state, pair } = await resolveAccess(viewer, target);
    if (tier === 0) throw new HttpError(404, "not_found");
    if (state === "connected") throw new HttpError(409, "already_connected");
    if (state === "sent") throw new HttpError(409, "duplicate");

    // उधर से पहले ही रिक्वेस्ट आई हो तो भेजना = हाँ करना
    if (state === "received" && pair.received) {
      pair.received.status = "accepted";
      pair.received.respondedAt = new Date();
      pair.received.expiresAt = new Date(Date.now() + 3650 * DAY);
      await pair.received.save();
      await notifyManagers(target, "request_accepted", { profileId: viewer.id, memberCode: viewer.memberCode, firstName: viewer.firstName });
      return res.status(201).json({ status: "accepted" });
    }

    const previous = pair.sent ?? (await AccessRequest.findOne({ fromProfileId: viewer._id, toProfileId: target._id }));
    if (previous?.status === "declined" && previous.respondedAt) {
      const waitUntil = previous.respondedAt.getTime() + REREQUEST_AFTER_DAYS * DAY;
      if (waitUntil > Date.now()) throw new HttpError(409, "declined_recently");
    }

    await expireOld();
    const [today, pending] = await Promise.all([
      AccessRequest.countDocuments({ fromProfileId: viewer._id, sentAt: { $gt: new Date(Date.now() - DAY) } }),
      AccessRequest.countDocuments({ fromProfileId: viewer._id, status: "pending" }),
    ]);
    if (today >= REQUESTS_PER_DAY) throw new HttpError(429, "daily_request_limit");
    if (pending >= MAX_PENDING_REQUESTS) throw new HttpError(429, "pending_request_limit");

    const fields = {
      status: "pending" as const,
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + REQUEST_EXPIRY_DAYS * DAY),
    };
    const request = previous
      ? await AccessRequest.findByIdAndUpdate(
          previous._id,
          { ...fields, $unset: { respondedAt: 1 } },
          { returnDocument: "after" },
        )
      : await AccessRequest.create({ fromProfileId: viewer._id, toProfileId: target._id, ...fields });
    await notifyManagers(target, "request_received", {
      profileId: viewer.id,
      memberCode: viewer.memberCode,
      firstName: viewer.firstName,
      toProfileId: target.id,
    });
    res.status(201).json({ status: "pending", id: request!.id });
  });

  /** रिक्वेस्ट के जवाब: पाने वाला हाँ/ना, भेजने वाला वापस ले, कोई भी जुड़ाव तोड़े */
  async function requestFor(requestId: unknown, accountId: Types.ObjectId) {
    const request =
      typeof requestId === "string" && isValidObjectId(requestId) ? await AccessRequest.findById(requestId) : null;
    if (!request) throw new HttpError(404, "not_found");
    const [from, to] = await Promise.all([findProfile(String(request.fromProfileId)), findProfile(String(request.toProfileId))]);
    return { request, from, to, isSender: manages(from, accountId), isRecipient: manages(to, accountId) };
  }

  router.post("/requests/:id/accept", auth, async (req, res) => {
    const { request, from, to, isRecipient } = await requestFor(req.params.id, currentAccount(res)._id);
    if (!isRecipient) throw new HttpError(404, "not_found");
    if (request.status !== "pending" || request.expiresAt < new Date()) throw new HttpError(409, "wrong_status");
    if (to.status !== "active" || from.status !== "active") throw new HttpError(409, "wrong_status");
    request.status = "accepted";
    request.respondedAt = new Date();
    request.expiresAt = new Date(Date.now() + 3650 * DAY);
    await request.save();
    await notifyManagers(from, "request_accepted", { profileId: to.id, memberCode: to.memberCode, firstName: to.firstName });
    res.status(204).end();
  });

  router.post("/requests/:id/decline", auth, async (req, res) => {
    const { request, isRecipient } = await requestFor(req.params.id, currentAccount(res)._id);
    if (!isRecipient) throw new HttpError(404, "not_found");
    if (request.status !== "pending") throw new HttpError(409, "wrong_status");
    // मना करने की सूचना नहीं जाती; भेजने वाले को बस "मना" दिखता है
    request.status = "declined";
    request.respondedAt = new Date();
    await request.save();
    res.status(204).end();
  });

  router.post("/requests/:id/withdraw", auth, async (req, res) => {
    const { request, isSender } = await requestFor(req.params.id, currentAccount(res)._id);
    if (!isSender) throw new HttpError(404, "not_found");
    if (request.status !== "pending") throw new HttpError(409, "wrong_status");
    request.status = "withdrawn";
    request.respondedAt = new Date();
    await request.save();
    res.status(204).end();
  });

  router.post("/requests/:id/revoke", auth, async (req, res) => {
    const { request, isSender, isRecipient } = await requestFor(req.params.id, currentAccount(res)._id);
    if (!isSender && !isRecipient) throw new HttpError(404, "not_found");
    if (request.status !== "accepted") throw new HttpError(409, "wrong_status");
    request.status = "revoked";
    request.respondedAt = new Date();
    await request.save();
    res.status(204).end();
  });

  router.get("/requests", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    await expireOld();
    const list = await AccessRequest.find({
      $or: [{ fromProfileId: viewer._id }, { toProfileId: viewer._id }],
      status: { $in: ["pending", "accepted", "declined"] },
    }).sort({ updatedAt: -1 });
    const otherIds = list.map((request) =>
      request.fromProfileId.equals(viewer._id) ? request.toProfileId : request.fromProfileId,
    );
    const blocked = new Set((await blockedIds(viewer._id)).map(String));
    const others = await Profile.find({ _id: { $in: otherIds }, status: "active" });
    const byId = new Map((await cards(others)).map((card) => [card.id, card]));

    const entries = list
      .map((request) => {
        const sent = request.fromProfileId.equals(viewer._id);
        const otherId = String(sent ? request.toProfileId : request.fromProfileId);
        const profile = byId.get(otherId);
        if (!profile || blocked.has(otherId)) return null;
        return {
          id: request.id as string,
          direction: sent ? ("sent" as const) : ("received" as const),
          status: request.status,
          at: request.sentAt,
          profile,
        };
      })
      .filter((entry) => entry !== null);
    res.json({
      received: entries.filter((entry) => entry.direction === "received" && entry.status === "pending"),
      sent: entries.filter((entry) => entry.direction === "sent" && entry.status !== "accepted"),
      connected: entries.filter((entry) => entry.status === "accepted"),
    });
  });

  const pairBody = z.strictObject({ as: id, profileId: id });

  router.post("/blocks", auth, async (req, res) => {
    const input = pairBody.parse(req.body);
    const viewer = await viewerProfile(currentAccount(res), input.as);
    const target = await findProfile(input.profileId);
    if (target._id.equals(viewer._id)) throw new HttpError(400, "invalid");
    await Block.updateOne(
      { blockerProfileId: viewer._id, blockedProfileId: target._id },
      {},
      { upsert: true },
    );
    // block होते ही आपस का सब access बंद
    await AccessRequest.updateMany(
      {
        $or: [
          { fromProfileId: viewer._id, toProfileId: target._id },
          { fromProfileId: target._id, toProfileId: viewer._id },
        ],
        status: { $in: ["pending", "accepted"] },
      },
      { status: "revoked", respondedAt: new Date() },
    );
    await Shortlist.deleteMany({ profileId: viewer._id, savedProfileId: target._id });
    res.status(204).end();
  });

  router.get("/blocks", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    const blocks = await Block.find({ blockerProfileId: viewer._id }).sort({ createdAt: -1 });
    const profiles = await Profile.find({ _id: { $in: blocks.map((block) => block.blockedProfileId) } });
    res.json({
      items: profiles.map((profile) => ({ id: profile.id, memberCode: profile.memberCode, firstName: profile.firstName })),
    });
  });

  router.delete("/blocks/:profileId", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    await Block.deleteOne({ blockerProfileId: viewer._id, blockedProfileId: req.params.profileId });
    res.status(204).end();
  });

  router.post("/shortlist", auth, async (req, res) => {
    const input = pairBody.parse(req.body);
    const viewer = await viewerProfile(currentAccount(res), input.as);
    const target = await findProfile(input.profileId);
    const { tier } = await resolveAccess(viewer, target);
    if (tier === 0) throw new HttpError(404, "not_found");
    await Shortlist.updateOne({ profileId: viewer._id, savedProfileId: target._id }, {}, { upsert: true });
    res.status(204).end();
  });

  router.delete("/shortlist/:profileId", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    await Shortlist.deleteOne({ profileId: viewer._id, savedProfileId: req.params.profileId });
    res.status(204).end();
  });

  router.get("/shortlist", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    const saved = await Shortlist.find({ profileId: viewer._id }).sort({ createdAt: -1 });
    const blocked = (await blockedIds(viewer._id)).map(String);
    const profiles = await Profile.find({
      _id: { $in: saved.map((item) => item.savedProfileId), $nin: blocked },
      status: "active",
    });
    res.json({ items: await cards(profiles) });
  });

  return router;
}
