import { ADMIN_ROLES, normalizeMobile, parseLoginId } from "@samaj/shared";
import { type RequestHandler, Router } from "express";
import { isValidObjectId, type Types } from "mongoose";
import { z } from "zod";
import { HttpError } from "../../http-error.ts";
import { currentAccount, requireAdmin } from "../../middleware/auth.ts";
import { Account, AuditLog, Photo, Profile, Report, Setting } from "../../models/index.ts";
import { audit, hideProfile, reportThreshold, unhideProfile } from "../moderation/service.ts";
import { createBody } from "../profiles/schema.ts";
import { createProfile, ownerView } from "../profiles/service.ts";

const PAGE_SIZE = 25;

const page = (value: unknown) => Math.max(1, Number.parseInt(String(value ?? "1"), 10) || 1);
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function profileById(id: unknown) {
  const profile = typeof id === "string" && isValidObjectId(id) ? await Profile.findById(id) : null;
  if (!profile) throw new HttpError(404, "not_found");
  return profile;
}

async function accountById(id: unknown) {
  const account = typeof id === "string" && isValidObjectId(id) ? await Account.findById(id) : null;
  if (!account) throw new HttpError(404, "not_found");
  return account;
}

// परिवार या नए एडमिन का खाता: email (Google / Email-Password लॉगिन) या मोबाइल (OTP)
const accountInput = z.strictObject({
  name: z.string().trim().min(2, "पूरा नाम लिखें").max(80),
  login: z.string().max(120),
});

function parseLogin(raw: string): { email: string } | { mobile: string } {
  const login = parseLoginId(raw);
  if (!login) throw new HttpError(400, "invalid", { login: "सही email (या मोबाइल नंबर) लिखें" });
  return login;
}

/** उसी email / मोबाइल वाला खाता, न हो तो नया */
async function findOrCreateAccount(input: { name: string; login: string }) {
  const login = parseLogin(input.login);
  return (await Account.findOne(login)) ?? (await Account.create({ name: input.name, ...login }));
}

/** कार्ड + चलाने वाले खाते, सूची के लिए */
async function summaries(profiles: InstanceType<typeof Profile>[]) {
  const accountIds = profiles.flatMap((profile) => profile.managedBy.map((m) => m.accountId));
  const [accounts, reports] = await Promise.all([
    Account.find({ _id: { $in: accountIds } }, { name: 1, mobile: 1, email: 1, status: 1 }),
    Report.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { profileId: { $in: profiles.map((p) => p._id) }, status: "open" } },
      { $group: { _id: "$profileId", count: { $sum: 1 } } },
    ]),
  ]);
  const byId = new Map(accounts.map((account) => [String(account._id), account]));
  const reportCount = new Map(reports.map((row) => [String(row._id), row.count]));
  return profiles.map((profile) => ({
    id: profile.id as string,
    memberCode: profile.memberCode,
    firstName: profile.firstName,
    gender: profile.gender,
    dob: profile.dob,
    city: profile.city,
    gotra: profile.gotra,
    status: profile.status,
    createdAt: profile.get("createdAt") as Date,
    createdByAdmin: Boolean(profile.createdByAdmin),
    moderation: profile.moderation?.kind ? profile.moderation : undefined,
    openReports: reportCount.get(profile.id) ?? 0,
    managers: profile.managedBy.map((manager) => {
      const account = byId.get(String(manager.accountId));
      return {
        accountId: String(manager.accountId),
        relation: manager.relation,
        name: account?.name,
        mobile: account?.mobile ?? undefined,
        email: account?.email ?? undefined,
        status: account?.status,
      };
    }),
  }));
}

export function adminRoutes(auth: RequestHandler): Router {
  const router = Router();
  const admin: [RequestHandler, RequestHandler] = [auth, requireAdmin()];
  const superAdmin: [RequestHandler, RequestHandler] = [auth, requireAdmin(true)];

  router.get("/admin/stats", ...admin, async (_req, res) => {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const threshold = await reportThreshold();
    const [byStatus, activeByGender, accounts, newThisWeek, openByProfile] = await Promise.all([
      Profile.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Profile.aggregate([{ $match: { status: "active" } }, { $group: { _id: "$gender", count: { $sum: 1 } } }]),
      Account.countDocuments(),
      Profile.countDocuments({ createdAt: { $gte: weekAgo } }),
      Report.aggregate([
        { $match: { status: "open" } },
        { $group: { _id: "$profileId", count: { $sum: 1 } } },
      ]),
    ]);
    const toMap = (rows: { _id: string; count: number }[]) =>
      Object.fromEntries(rows.map((row) => [row._id, row.count]));
    res.json({
      accounts,
      newThisWeek,
      profilesByStatus: toMap(byStatus),
      activeByGender: toMap(activeByGender),
      reportedProfiles: openByProfile.length,
      overThreshold: openByProfile.filter((row) => row.count >= threshold).length,
      reportThreshold: threshold,
    });
  });

  // जिन प्रोफ़ाइलों पर खुली Report हैं; सबसे ज़्यादा वाली पहले
  router.get("/admin/reports", ...admin, async (_req, res) => {
    const threshold = await reportThreshold();
    const groups = await Report.aggregate<{
      _id: Types.ObjectId;
      count: number;
      latestAt: Date;
      items: {
        reason: string;
        note?: string;
        messageText?: string;
        createdAt: Date;
        reporterAccountId: Types.ObjectId;
      }[];
    }>([
      { $match: { status: "open" } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$profileId",
          count: { $sum: 1 },
          latestAt: { $max: "$createdAt" },
          items: {
            $push: {
              reason: "$reason",
              note: "$note",
              messageText: "$messageText",
              createdAt: "$createdAt",
              reporterAccountId: "$reporterAccountId",
            },
          },
        },
      },
      { $sort: { count: -1, latestAt: -1 } },
      { $limit: 100 },
    ]);
    const profiles = await Profile.find({ _id: { $in: groups.map((group) => group._id) } });
    const cards = new Map((await summaries(profiles)).map((card) => [card.id, card]));
    const reporters = await Account.find(
      { _id: { $in: groups.flatMap((group) => group.items.map((item) => item.reporterAccountId)) } },
      { name: 1 },
    );
    const reporterName = new Map(reporters.map((account) => [String(account._id), account.name]));

    res.json({
      threshold,
      items: groups
        .filter((group) => cards.has(String(group._id)))
        .map((group) => ({
          profile: cards.get(String(group._id)),
          count: group.count,
          overThreshold: group.count >= threshold,
          reports: group.items.map(({ reporterAccountId, ...item }) => ({
            ...item,
            reporter: reporterName.get(String(reporterAccountId)),
          })),
        })),
    });
  });

  const hideBody = z.strictObject({ reason: z.string().trim().min(3, "कारण लिखें").max(300) });

  router.post("/admin/profiles/:id/hide", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const { reason } = hideBody.parse(req.body);
    const profile = await profileById(req.params.id);
    if (profile.status !== "active") throw new HttpError(409, "wrong_status");

    const warned = await hideProfile(profile, actor._id, "admin", reason);
    const actioned = await Report.updateMany(
      { profileId: profile._id, status: "open" },
      { status: "actioned" },
    );
    await audit(actor._id, "profile.hide", "profile", profile._id, {
      reason,
      reports: actioned.modifiedCount,
      warnedFamilies: warned,
    });
    res.json({ warnedFamilies: warned });
  });

  router.post("/admin/profiles/:id/unhide", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const profile = await profileById(req.params.id);
    if (profile.status !== "hidden") throw new HttpError(409, "wrong_status");
    const blocked = await Account.exists({
      _id: { $in: profile.managedBy.map((m) => m.accountId) },
      status: "blocked",
    });
    if (blocked) throw new HttpError(409, "account_blocked");
    await unhideProfile(profile);
    await audit(actor._id, "profile.unhide", "profile", profile._id);
    res.status(204).end();
  });

  router.post("/admin/profiles/:id/dismiss-reports", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const profile = await profileById(req.params.id);
    const result = await Report.updateMany(
      { profileId: profile._id, status: "open" },
      { status: "dismissed" },
    );
    await audit(actor._id, "reports.dismiss", "profile", profile._id, { count: result.modifiedCount });
    res.status(204).end();
  });

  const listQuery = z.object({
    q: z.string().trim().max(80).optional(),
    status: z.enum(["draft", "active", "hidden", "closed"]).optional(),
    gender: z.enum(["male", "female"]).optional(),
    page: z.string().optional(),
  });

  router.get("/admin/profiles", ...admin, async (req, res) => {
    const query = listQuery.parse(req.query);
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.gender) filter.gender = query.gender;
    if (query.q) {
      const pattern = new RegExp(escapeRegex(query.q), "i");
      const mobile = normalizeMobile(query.q);
      const accounts = await Account.find(
        { $or: [{ name: pattern }, { email: pattern }, ...(mobile ? [{ mobile }] : [])] },
        { _id: 1 },
      ).limit(200);
      filter.$or = [
        { memberCode: pattern },
        { firstName: pattern },
        { "managedBy.accountId": { $in: accounts.map((account) => account._id) } },
      ];
    }
    const current = page(query.page);
    const [profiles, total] = await Promise.all([
      Profile.find(filter)
        .sort({ createdAt: -1 })
        .skip((current - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE),
      Profile.countDocuments(filter),
    ]);
    res.json({ items: await summaries(profiles), total, page: current, pageSize: PAGE_SIZE });
  });

  router.get("/admin/profiles/:id", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const profile = await profileById(req.params.id);
    const [card] = await summaries([profile]);
    const reports = await Report.find({ profileId: profile._id }).sort({ createdAt: -1 }).limit(100);
    const reporters = await Account.find(
      { _id: { $in: reports.map((report) => report.reporterAccountId) } },
      { name: 1 },
    );
    const reporterName = new Map(reporters.map((account) => [String(account._id), account.name]));
    const createdBy = profile.createdByAdmin
      ? await Account.findById(profile.createdByAdmin, { name: 1 })
      : null;
    // निजी जानकारी देखी गई, इसलिए हिसाब
    await audit(actor._id, "profile.view", "profile", profile._id);

    res.json({
      ...card,
      detail: await ownerView(profile, actor._id),
      createdByAdminName: createdBy?.name,
      reports: reports.map((report) => ({
        reason: report.reason,
        note: report.note,
        messageText: report.messageText,
        status: report.status,
        createdAt: report.get("createdAt"),
        reporter: reporterName.get(String(report.reporterAccountId)),
      })),
    });
  });

  /** जो परिवार खुद न भर सके: प्रोफ़ाइल उनके खाते की बनती है, एडमिन की नहीं */
  const onBehalfBody = createBody.extend({ account: accountInput });

  router.post("/admin/profiles", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const { account: family, ...input } = onBehalfBody.parse(req.body);
    const account = await findOrCreateAccount(family);
    if (account.status === "blocked") throw new HttpError(409, "account_blocked");

    const profile = await createProfile(input, account._id, actor._id);
    await audit(actor._id, "profile.create_on_behalf", "profile", profile._id, {
      accountId: String(account._id),
    });
    res.status(201).json(await ownerView(profile, actor._id));
  });

  router.delete("/admin/photos/:id", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const id = req.params.id;
    const photo = isValidObjectId(id) ? await Photo.findOne({ _id: id, status: "visible" }) : null;
    if (!photo) throw new HttpError(404, "not_found");
    // फ़ाइल रखी जाती है ताकि शिकायत में सबूत रहे; सिर्फ़ दिखना बंद
    photo.status = "removed";
    const wasPrimary = photo.isPrimary;
    photo.isPrimary = false;
    await photo.save();
    if (wasPrimary) {
      await Photo.findOneAndUpdate(
        { profileId: photo.profileId, status: "visible" },
        { isPrimary: true },
        { sort: { order: 1 } },
      );
    }
    await audit(actor._id, "photo.remove", "profile", photo.profileId, { photoId: id });
    res.status(204).end();
  });

  router.post("/admin/accounts/:id/block", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const account = await accountById(req.params.id);
    if (account._id.equals(actor._id)) throw new HttpError(409, "self");
    if (account.role !== "member") throw new HttpError(409, "is_admin");
    account.status = "blocked";
    await account.save();
    const profiles = await Profile.find({ "managedBy.accountId": account._id, status: "active" });
    let warned = 0;
    for (const profile of profiles) {
      warned += await hideProfile(profile, actor._id, "account_blocked");
    }
    await audit(actor._id, "account.block", "account", account._id, {
      hiddenProfiles: profiles.length,
      warnedFamilies: warned,
    });
    res.json({ hiddenProfiles: profiles.length, warnedFamilies: warned });
  });

  router.post("/admin/accounts/:id/unblock", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const account = await accountById(req.params.id);
    account.status = "active";
    await account.save();
    const profiles = await Profile.find({
      "managedBy.accountId": account._id,
      status: "hidden",
      "moderation.kind": "account_blocked",
    });
    for (const profile of profiles) await unhideProfile(profile);
    await audit(actor._id, "account.unblock", "account", account._id, {
      restoredProfiles: profiles.length,
    });
    res.json({ restoredProfiles: profiles.length });
  });

  // गोत्र और माता का गोत्र दोनों गिने जाते हैं, ताकि spelling एक की जा सके
  router.get("/admin/gotras", ...admin, async (_req, res) => {
    const rows = await Profile.aggregate<{ _id: string; count: number }>([
      { $project: { names: ["$gotra", "$motherGotra"] } },
      { $unwind: "$names" },
      { $match: { names: { $nin: [null, ""] } } },
      { $group: { _id: "$names", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    res.json({ items: rows.map((row) => ({ name: row._id, count: row.count })) });
  });

  const renameBody = z.strictObject({
    from: z.string().trim().min(1).max(80),
    to: z.string().trim().min(1, "नया नाम लिखें").max(80),
  });

  router.post("/admin/gotras/rename", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const { from, to } = renameBody.parse(req.body);
    const [gotra, mother] = await Promise.all([
      Profile.updateMany({ gotra: from }, { gotra: to }),
      Profile.updateMany({ motherGotra: from }, { motherGotra: to }),
    ]);
    const changed = gotra.modifiedCount + mother.modifiedCount;
    await audit(actor._id, "gotra.rename", "setting", actor._id, { from, to, changed });
    res.json({ changed });
  });

  router.get("/admin/settings", ...admin, async (_req, res) => {
    res.json({ reportThreshold: await reportThreshold() });
  });

  const settingsBody = z.strictObject({ reportThreshold: z.number().int().min(2).max(20) });

  router.patch("/admin/settings", ...admin, async (req, res) => {
    const actor = currentAccount(res);
    const input = settingsBody.parse(req.body);
    const before = await reportThreshold();
    await Setting.updateOne(
      { key: "reportThreshold" },
      { value: input.reportThreshold },
      { upsert: true },
    );
    await audit(actor._id, "settings.update", "setting", actor._id, {
      reportThreshold: { from: before, to: input.reportThreshold },
    });
    res.json({ reportThreshold: input.reportThreshold });
  });

  router.get("/admin/admins", ...admin, async (_req, res) => {
    const admins = await Account.find({ role: { $in: ADMIN_ROLES } }).sort({ createdAt: 1 });
    res.json({
      items: admins.map((account) => ({
        accountId: account.id,
        name: account.name,
        mobile: account.mobile ?? undefined,
        email: account.email ?? undefined,
        role: account.role,
        status: account.status,
      })),
    });
  });

  const adminBody = accountInput.extend({ role: z.enum(ADMIN_ROLES) });

  router.post("/admin/admins", ...superAdmin, async (req, res) => {
    const actor = currentAccount(res);
    const input = adminBody.parse(req.body);
    const account = await findOrCreateAccount(input);
    if (account.status === "blocked") throw new HttpError(409, "account_blocked");
    account.role = input.role;
    await account.save();
    await audit(actor._id, "admin.grant", "account", account._id, { role: input.role });
    res.status(201).json({ accountId: account.id });
  });

  router.delete("/admin/admins/:id", ...superAdmin, async (req, res) => {
    const actor = currentAccount(res);
    const account = await accountById(req.params.id);
    if (account._id.equals(actor._id)) throw new HttpError(409, "self");
    account.role = "member";
    await account.save();
    await audit(actor._id, "admin.revoke", "account", account._id);
    res.status(204).end();
  });

  router.get("/admin/audit", ...admin, async (req, res) => {
    const current = page(req.query.page);
    const [logs, total] = await Promise.all([
      AuditLog.find()
        .sort({ createdAt: -1 })
        .skip((current - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE),
      AuditLog.countDocuments(),
    ]);
    const actors = await Account.find({ _id: { $in: logs.map((log) => log.actorAccountId) } }, { name: 1 });
    const actorName = new Map(actors.map((account) => [String(account._id), account.name]));
    const profileIds = logs.filter((log) => log.targetType === "profile").map((log) => log.targetId);
    const codes = await Profile.find({ _id: { $in: profileIds } }, { memberCode: 1 });
    const memberCode = new Map(codes.map((profile) => [String(profile._id), profile.memberCode]));
    res.json({
      total,
      page: current,
      pageSize: PAGE_SIZE,
      items: logs.map((log) => ({
        id: log.id,
        at: log.createdAt,
        actor: actorName.get(String(log.actorAccountId)),
        action: log.action,
        targetType: log.targetType,
        targetId: String(log.targetId),
        target: memberCode.get(String(log.targetId)),
        meta: log.meta,
      })),
    });
  });

  return router;
}
