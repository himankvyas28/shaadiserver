import type { Request, RequestHandler, Response } from "express";
import { isValidObjectId, type Types } from "mongoose";
import { HttpError } from "../http-error.ts";
import { Account } from "../models/index.ts";
import { Session } from "../models/auth.ts";
import { hashToken, SESSION_DAYS } from "../modules/auth/tokens.ts";

export type AuthMode = "none" | "dev";

export interface CurrentAccount {
  _id: Types.ObjectId;
  name: string;
  mobile?: string | null;
  email?: string | null;
  role: "member" | "admin" | "super_admin";
}

export const isAdmin = (account: CurrentAccount) =>
  account.role === "admin" || account.role === "super_admin";

export function bearerToken(req: Request): string | undefined {
  const match = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.get("authorization") ?? "");
  return match?.[1];
}

const HOUR = 3_600_000;

async function accountFromSession(token: string) {
  const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  // चलते रहने वाले सदस्य का session आगे बढ़ता रहे; database पर घंटे में एक बार ही लिखते हैं
  if (Date.now() - session.lastSeenAt.getTime() > HOUR) {
    await Session.updateOne(
      { _id: session._id },
      { $set: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) } },
    );
  }
  return Account.findById(session.accountId);
}

/**
 * OTP लॉगिन का token (Authorization: Bearer) से खाता पहचानता है।
 * "dev" mode (सिर्फ़ अपने कंप्यूटर के tests) में x-dev-account header भी चलता है।
 */
export function requireAccount(authMode: AuthMode): RequestHandler {
  return async (req, res, next) => {
    const token = bearerToken(req);
    let account = token ? await accountFromSession(token) : null;
    if (!account && !token && authMode === "dev") {
      const id = req.get("x-dev-account");
      account = id && isValidObjectId(id) ? await Account.findById(id) : null;
    }
    if (!account) throw new HttpError(401, "unauthorized");
    if (account.status === "blocked") throw new HttpError(403, "blocked");
    res.locals.account = account;
    next();
  };
}

export const currentAccount = (res: Response) => res.locals.account as CurrentAccount;

/** requireAccount के बाद लगाएँ */
export function requireAdmin(superOnly = false): RequestHandler {
  return (_req, res, next) => {
    const account = currentAccount(res);
    const allowed = superOnly ? account.role === "super_admin" : isAdmin(account);
    if (!allowed) throw new HttpError(403, "forbidden");
    next();
  };
}
