import { MESSAGE_MAX_LENGTH, MESSAGES_PER_DAY, MESSAGES_PER_MINUTE, PUSH_PREVIEW_LENGTH, REPORT_REASONS } from "@samaj/shared";
import { type RequestHandler, Router } from "express";
import { isValidObjectId, type Types } from "mongoose";
import { z } from "zod";
import { HttpError } from "../../http-error.ts";
import { type CurrentAccount, currentAccount } from "../../middleware/auth.ts";
import { AccessRequest, Message, Profile } from "../../models/index.ts";
import { blockedIds, type ProfileDoc, type RequestDoc, viewerProfile } from "../matches/access.ts";
import { cards } from "../matches/views.ts";
import { pushToAccounts } from "../push/service.ts";
import { fileReport } from "../moderation/service.ts";

const PAGE_SIZE = 50;
const objectId = z.string().refine(isValidObjectId, "ग़लत id");

type MessageDoc = InstanceType<typeof Message>;

const otherSide = (request: RequestDoc, viewerId: Types.ObjectId) =>
  request.fromProfileId.equals(viewerId) ? request.toProfileId : request.fromProfileId;

/**
 * चैट के नियम: रिक्वेस्ट स्वीकार (accepted) हो, देखने वाला उसका हिस्सा हो, दोनों प्रोफ़ाइल चालू हों,
 * और किसी ने block न किया हो। जुड़ाव ख़त्म, block या एडमिन के छिपाने पर चैट अपने-आप बंद।
 */
async function openChat(account: CurrentAccount, requestId: unknown, as: unknown) {
  const viewer = await viewerProfile(account, as);
  const request = typeof requestId === "string" && isValidObjectId(requestId)
    ? await AccessRequest.findById(requestId)
    : null;
  if (!request || !(request.fromProfileId.equals(viewer._id) || request.toProfileId.equals(viewer._id))) {
    throw new HttpError(404, "not_found");
  }
  const other = await Profile.findById(otherSide(request, viewer._id));
  const blocked = (await blockedIds(viewer._id)).some((blockedId) => blockedId.equals(other?._id));
  if (request.status !== "accepted" || !other || other.status !== "active" || blocked) {
    throw new HttpError(403, "not_connected");
  }
  return { viewer, request, other };
}

function messageView(message: MessageDoc, viewer: ProfileDoc) {
  return {
    id: message.id as string,
    text: message.text,
    mine: message.fromProfileId.equals(viewer._id),
    createdAt: message.get("createdAt") as Date,
    read: Boolean(message.readAt),
  };
}

export function chatRoutes(auth: RequestHandler): Router {
  const router = Router();

  /** सारी चैट: हर जुड़े हुए रिश्ते की आख़िरी बात और कितने नए संदेश */
  router.get("/chats", auth, async (req, res) => {
    const viewer = await viewerProfile(currentAccount(res), req.query.as);
    const blocked = await blockedIds(viewer._id);
    const requests = await AccessRequest.find({
      status: "accepted",
      $or: [{ fromProfileId: viewer._id }, { toProfileId: viewer._id }],
    });
    const otherIds = requests.map((request) => otherSide(request, viewer._id));
    const others = await Profile.find({
      _id: { $in: otherIds, $nin: blocked },
      status: "active",
    });
    const cardById = new Map((await cards(others)).map((card) => [card.id, card]));

    const items = await Promise.all(
      requests
        .filter((request) => cardById.has(String(otherSide(request, viewer._id))))
        .map(async (request) => {
          const [last, unread] = await Promise.all([
            Message.findOne({ requestId: request._id }).sort({ createdAt: -1 }),
            Message.countDocuments({ requestId: request._id, toProfileId: viewer._id, readAt: null }),
          ]);
          return {
            id: request.id as string,
            profile: cardById.get(String(otherSide(request, viewer._id)))!,
            lastMessage: last ? messageView(last, viewer) : undefined,
            unread,
            since: request.respondedAt ?? request.get("updatedAt"),
          };
        }),
    );
    const activity = (item: (typeof items)[number]) =>
      new Date(item.lastMessage?.createdAt ?? item.since ?? 0).getTime();
    items.sort((a, b) => activity(b) - activity(a));
    res.json({ items });
  });

  /** एक चैट के संदेश (पुराने से नए)। खोलते ही अपने लिए आए संदेश "पढ़ लिए"। */
  router.get("/chats/:id/messages", auth, async (req, res) => {
    const { viewer, request, other } = await openChat(currentAccount(res), req.params.id, req.query.as);
    const before = typeof req.query.before === "string" && isValidObjectId(req.query.before)
      ? await Message.findById(req.query.before)
      : null;
    const filter: Record<string, unknown> = { requestId: request._id };
    if (before) filter.createdAt = { $lt: before.get("createdAt") };
    const page = await Message.find(filter).sort({ createdAt: -1 }).limit(PAGE_SIZE + 1);
    const hasMore = page.length > PAGE_SIZE;
    const messages = page.slice(0, PAGE_SIZE).reverse();

    await Message.updateMany(
      { requestId: request._id, toProfileId: viewer._id, readAt: null },
      { $set: { readAt: new Date() } },
    );
    const [card] = await cards([other]);
    res.json({
      profile: card,
      hasMore,
      messages: messages.map((message) => messageView(message, viewer)),
    });
  });

  const sendBody = z.strictObject({
    as: objectId,
    text: z.string().trim().min(1, "कुछ लिखें").max(MESSAGE_MAX_LENGTH, `${MESSAGE_MAX_LENGTH} अक्षर तक`),
  });

  router.post("/chats/:id/messages", auth, async (req, res) => {
    const account = currentAccount(res);
    const input = sendBody.parse(req.body);
    const { viewer, request, other } = await openChat(account, req.params.id, input.as);

    // बाढ़ रोकना: खाते से मिनट में, प्रोफ़ाइल से दिन में
    const now = Date.now();
    const [lastMinute, lastDay] = await Promise.all([
      Message.countDocuments({ senderAccountId: account._id, createdAt: { $gt: new Date(now - 60_000) } }),
      Message.countDocuments({ fromProfileId: viewer._id, createdAt: { $gt: new Date(now - 86_400_000) } }),
    ]);
    if (lastMinute >= MESSAGES_PER_MINUTE || lastDay >= MESSAGES_PER_DAY) {
      throw new HttpError(429, "message_limit");
    }

    const message = await Message.create({
      requestId: request._id,
      fromProfileId: viewer._id,
      toProfileId: other._id,
      senderAccountId: account._id,
      text: input.text,
    });
    const preview = input.text.length > PUSH_PREVIEW_LENGTH
      ? `${input.text.slice(0, PUSH_PREVIEW_LENGTH)}…`
      : input.text;
    void pushToAccounts(other.managedBy.map((manager) => manager.accountId), {
      title: `💬 ${viewer.firstName} (${viewer.memberCode})`,
      body: preview,
      link: { screen: "chat", id: request.id },
      tag: `chat-${request.id}`,
    });
    res.status(201).json(messageView(message, viewer));
  });

  const reportBody = z.strictObject({
    as: objectId,
    reason: z.enum(REPORT_REASONS),
    note: z.string().trim().max(500).optional(),
  });

  /** सामने वाले का ग़लत संदेश: एडमिन को संदेश के साथ Report जाती है */
  router.post("/chats/messages/:messageId/report", auth, async (req, res) => {
    const account = currentAccount(res);
    const input = reportBody.parse(req.body);
    const viewer = await viewerProfile(account, input.as);
    const message = isValidObjectId(req.params.messageId) ? await Message.findById(req.params.messageId) : null;
    // सिर्फ़ अपने को आया संदेश; चैट बंद हो जाने के बाद भी Report हो सकती है
    if (!message || !message.toProfileId.equals(viewer._id)) throw new HttpError(404, "not_found");
    const sender = await Profile.findById(message.fromProfileId);
    if (!sender) throw new HttpError(404, "not_found");

    message.reportedAt = new Date();
    await message.save();
    await fileReport({
      reporterAccountId: account._id,
      profile: sender,
      reason: input.reason,
      note: input.note,
      message: { id: message._id, text: message.text },
    });
    res.status(201).json({ ok: true });
  });

  return router;
}
