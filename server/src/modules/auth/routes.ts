import { type LoginMethod, normalizeMobile } from "@samaj/shared";
import { type Request, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { HttpError } from "../../http-error.ts";
import { bearerToken } from "../../middleware/auth.ts";
import { Account } from "../../models/index.ts";
import { OtpChallenge, Session } from "../../models/auth.ts";
import { type FirebaseVerifier, InvalidFirebaseToken } from "./firebase.ts";
import { consoleSender, type SmsSender } from "./sms.ts";
import {
  hashOtp,
  hashToken,
  newOtp,
  newSessionToken,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_PER_DAY,
  OTP_PER_HOUR,
  OTP_RESEND_AFTER_MS,
  OTP_VALID_MS,
  SESSION_DAYS,
  sameHash,
} from "./tokens.ts";

const mobileField = z.string().max(20);

function parseMobile(input: string): string {
  const mobile = normalizeMobile(input);
  if (!mobile) throw new HttpError(400, "invalid", { mobile: "सही मोबाइल नंबर लिखें" });
  return mobile;
}

const clientOf = (value: string | undefined) => (value === "web" ? "web" : "app");

// कई लोग एक ही IP (मोबाइल कंपनी) से आते हैं, इसलिए सीमा ढीली; असली सीमा हर नंबर पर है
const ipLimit = (limit: number) =>
  rateLimit({ windowMs: 15 * 60_000, limit, standardHeaders: "draft-8", legacyHeaders: false });

type AccountDoc = InstanceType<typeof Account>;

export const accountJson = (account: AccountDoc) => ({
  accountId: account.id as string,
  name: account.name,
  mobile: account.mobile ?? undefined,
  email: account.email ?? undefined,
  role: account.role,
});

/** खाते के लिए नया session token (90 दिन, चलते रहने पर आगे बढ़ता है) */
async function startSession(account: AccountDoc, req: Request) {
  if (account.status === "blocked") throw new HttpError(403, "blocked");
  const token = newSessionToken();
  await Session.create({
    tokenHash: hashToken(token),
    accountId: account._id,
    client: clientOf(req.get("x-client")),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
  });
  return { token, account: accountJson(account) };
}

export interface AuthRouteOptions {
  sms?: SmsSender;
  /** कौन-से तरीक़े चालू हैं; बाक़ी के रास्ते बनते ही नहीं */
  methods?: LoginMethod[];
  /** Firebase token जाँचने वाला; न हो तो Firebase लॉगिन बंद (FIREBASE_PROJECT_ID नहीं डला) */
  firebase?: FirebaseVerifier;
  /** AUTH_MODE=dev: लॉगिन स्क्रीन पर test खातों से सीधे अंदर */
  devLogin?: boolean;
}

/** लॉगिन: Google / Email-Password (Firebase) और मोबाइल OTP। नया व्यक्ति हो तो उसी समय खाता बनता है। */
export function authRoutes({
  sms = consoleSender,
  methods = ["otp"],
  firebase,
  devLogin = false,
}: AuthRouteOptions = {}): Router {
  const router = Router();
  const showCodeInResponse = sms === consoleSender;
  const enabled = methods.filter((method) => method !== "firebase" || firebase);

  // लॉगिन स्क्रीन इसी से तय करती है कि कौन-से बटन दिखें
  router.get("/auth/config", (_req, res) => {
    res.json({ methods: enabled, firebaseMissing: methods.includes("firebase") && !firebase, devLogin });
  });

  if (firebase) {
    router.post("/auth/firebase", ipLimit(60), async (req, res) => {
      const input = z
        .strictObject({
          idToken: z.string().min(20).max(4096),
          name: z.string().trim().min(2, "पूरा नाम लिखें").max(80).optional(),
        })
        .parse(req.body);
      let user;
      try {
        user = await firebase(input.idToken);
      } catch (error) {
        if (error instanceof InvalidFirebaseToken) throw new HttpError(401, "firebase_invalid");
        throw error;
      }
      // Email-Password वालों को पहले email का link दबाना होगा; Google वाले हमेशा जाँचे हुए
      if (!user.emailVerified) throw new HttpError(403, "email_not_verified");

      // पहले uid से, फिर email से (एडमिन ने परिवार का खाता email से पहले ही बनाया हो)
      let account =
        (await Account.findOne({ firebaseUid: user.uid })) ?? (await Account.findOne({ email: user.email }));
      if (!account) {
        const name = input.name ?? user.name;
        if (!name || name.trim().length < 2) {
          throw new HttpError(400, "name_required", { name: "अपना पूरा नाम लिखें" });
        }
        try {
          account = await Account.create({ name: name.trim().slice(0, 80), email: user.email, firebaseUid: user.uid });
        } catch (error) {
          // दो रिक्वेस्ट एक साथ: दूसरी वाली पहले बने खाते को ले ले
          if ((error as { code?: number }).code !== 11000) throw error;
          account = await Account.findOne({ email: user.email });
          if (!account) throw error;
        }
      }
      if (account.firebaseUid !== user.uid || account.email !== user.email) {
        account.firebaseUid = user.uid;
        account.email = user.email;
        await account.save();
      }
      res.json(await startSession(account, req));
    });
  }

  if (!enabled.includes("otp")) {
    router.post("/auth/logout", logout);
    return router;
  }

  router.post("/auth/otp/send", ipLimit(40), async (req, res) => {
    const input = z.strictObject({ mobile: mobileField }).parse(req.body);
    const mobile = parseMobile(input.mobile);
    const now = Date.now();

    const recent = await OtpChallenge.find({ mobile, createdAt: { $gt: new Date(now - 86_400_000) } })
      .sort({ createdAt: -1 })
      .select("createdAt")
      .lean();
    const last = recent[0]?.createdAt.getTime();
    if (last && now - last < OTP_RESEND_AFTER_MS) {
      throw new HttpError(429, "otp_too_soon");
    }
    const lastHour = recent.filter((item) => now - item.createdAt.getTime() < 3_600_000).length;
    if (lastHour >= OTP_PER_HOUR || recent.length >= OTP_PER_DAY) throw new HttpError(429, "otp_limit");

    // पुराने OTP बेकार: हमेशा सबसे नया ही चलेगा
    await OtpChallenge.updateMany({ mobile, usedAt: null }, { $set: { usedAt: new Date(now) } });
    const code = newOtp();
    await OtpChallenge.create({
      mobile,
      codeHash: hashOtp(mobile, code),
      createdAt: new Date(now),
      expiresAt: new Date(now + OTP_VALID_MS),
      deleteAt: new Date(now + 86_400_000),
      ip: req.ip,
    });

    try {
      await sms(mobile, code);
    } catch (error) {
      console.error("OTP SMS नहीं गया:", error instanceof Error ? error.message : error);
      throw new HttpError(502, "sms_failed");
    }

    // खाता है या नहीं, ये यहाँ नहीं बताते
    res.json({
      sent: true,
      resendAfterSeconds: OTP_RESEND_AFTER_MS / 1000,
      ...(showCodeInResponse ? { devCode: code } : {}),
    });
  });

  router.post("/auth/otp/verify", ipLimit(60), async (req, res) => {
    const input = z
      .strictObject({
        mobile: mobileField,
        code: z.string().trim().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), `${OTP_LENGTH} अंक का OTP लिखें`),
        name: z.string().trim().min(2, "पूरा नाम लिखें").max(80).optional(),
      })
      .parse(req.body);
    const mobile = parseMobile(input.mobile);

    const challenge = await OtpChallenge.findOne({
      mobile,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
    if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) throw new HttpError(400, "otp_expired");

    if (!sameHash(challenge.codeHash, hashOtp(mobile, input.code))) {
      challenge.attempts += 1;
      if (challenge.attempts >= OTP_MAX_ATTEMPTS) challenge.usedAt = new Date();
      await challenge.save();
      throw new HttpError(400, "otp_wrong", { code: "OTP ग़लत है" });
    }

    let account = await Account.findOne({ mobile });
    // नया नंबर: OTP सही है, पर नाम चाहिए; OTP अभी ख़र्च नहीं करते ताकि नाम के साथ दोबारा भेजें
    if (!account && !input.name) throw new HttpError(400, "name_required", { name: "अपना पूरा नाम लिखें" });

    // एक ही OTP दो बार न चले (दो रिक्वेस्ट एक साथ आएँ तब भी)
    const claimed = await OtpChallenge.updateOne(
      { _id: challenge._id, usedAt: null },
      { $set: { usedAt: new Date() } },
    );
    if (claimed.modifiedCount !== 1) throw new HttpError(400, "otp_expired");

    account ??= await Account.create({ name: input.name, mobile });
    res.json(await startSession(account, req));
  });

  router.post("/auth/logout", logout);
  return router;
}

// token न हो या पुराना हो, तब भी 204: बाहर निकलना कभी fail न हो
async function logout(req: Request, res: import("express").Response) {
  const token = bearerToken(req);
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
  res.status(204).end();
}

/** test खाते: TEST_ACCOUNTS.md वाले, जिनका email इस पर ख़त्म होता है */
export const TEST_EMAIL_DOMAIN = "@test.samaj16kheda.example";

/** सिर्फ़ AUTH_MODE=dev (अपने कंप्यूटर के tests) में लगता है: बिना OTP नाम और मोबाइल से */
export function devAuthRoutes(): Router {
  const router = Router();
  const body = z.strictObject({
    name: z.string().trim().min(2, "पूरा नाम लिखें").max(80),
    mobile: mobileField,
  });

  router.post("/auth/dev-session", async (req, res) => {
    const input = body.parse(req.body);
    const mobile = parseMobile(input.mobile);
    const account =
      (await Account.findOne({ mobile })) ?? (await Account.create({ name: input.name, mobile }));
    if (account.status === "blocked") throw new HttpError(403, "blocked");
    res.json({ accountId: account.id, name: account.name, mobile: account.mobile });
  });

  // लॉगिन स्क्रीन के "test खाते" बटन: सिर्फ़ test domain वाले खाते, बिना पासवर्ड
  router.get("/auth/dev-accounts", async (_req, res) => {
    const accounts = await Account.find({ email: { $regex: `${TEST_EMAIL_DOMAIN.replace(/\./g, "\\.")}$` } })
      .sort({ createdAt: 1 })
      .limit(20);
    res.json({ items: accounts.map((account) => ({ email: account.email, name: account.name, role: account.role })) });
  });

  router.post("/auth/dev-login", async (req, res) => {
    const { email } = z.strictObject({ email: z.string().max(120) }).parse(req.body);
    const clean = email.trim().toLowerCase();
    if (!clean.endsWith(TEST_EMAIL_DOMAIN)) throw new HttpError(403, "forbidden");
    const account = await Account.findOne({ email: clean });
    if (!account) throw new HttpError(404, "not_found");
    res.json(await startSession(account, req));
  });

  return router;
}
