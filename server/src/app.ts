import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { type AuthMode, requireAccount } from "./middleware/auth.ts";
import { errorHandler, notFound } from "./middleware/errors.ts";
import { adminRoutes } from "./modules/admin/routes.ts";
import { authRoutes, devAuthRoutes } from "./modules/auth/routes.ts";
import type { LoginMethod } from "@samaj/shared";
import type { FirebaseVerifier } from "./modules/auth/firebase.ts";
import type { SmsSender } from "./modules/auth/sms.ts";
import { accountRoutes } from "./modules/accounts/routes.ts";
import { pushRoutes } from "./modules/push/routes.ts";
import { setPushSender } from "./modules/push/service.ts";
import type { PushSender } from "./modules/push/sender.ts";
import { chatRoutes } from "./modules/chat/routes.ts";
import { matchRoutes } from "./modules/matches/routes.ts";
import { memberModerationRoutes } from "./modules/moderation/member-routes.ts";
import { photoRoutes } from "./modules/photos/routes.ts";
import { createLocalStorage, type Storage } from "./modules/photos/storage.ts";
import { profileRoutes } from "./modules/profiles/routes.ts";

export const DEFAULT_UPLOAD_DIR = fileURLToPath(new URL("../uploads", import.meta.url));

export interface AppOptions {
  corsOrigins: string[];
  isDbReady: () => boolean;
  authMode?: AuthMode;
  storage?: Storage;
  /** OTP का SMS; न दें तो OTP server की खिड़की में छपता है */
  sms?: SmsSender;
  /** चालू लॉगिन तरीक़े (default: सिर्फ़ otp, पुराने tests के लिए) */
  loginMethods?: LoginMethod[];
  firebase?: FirebaseVerifier;
  /** फ़ोन/browser पर push सूचना; न दें तो push बंद */
  push?: PushSender;
  /** server किसी proxy (Render, Nginx) के पीछे हो तो कितने hop; असली IP के लिए */
  trustProxy?: number;
}

export function createApp({
  corsOrigins,
  isDbReady,
  authMode = "none",
  storage = createLocalStorage(DEFAULT_UPLOAD_DIR),
  sms,
  loginMethods = ["otp"],
  firebase,
  push,
  trustProxy = 0,
}: AppOptions) {
  setPushSender(push);
  const app = express();
  if (trustProxy) app.set("trust proxy", trustProxy);

  app.use(helmet());
  app.use(cors({ origin: corsOrigins }));
  // भारत में कई मोबाइल users एक ही IP से आते हैं, इसलिए सीमा खुली रखी है
  app.use(
    rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: "draft-8", legacyHeaders: false }),
  );
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/v1/health", (_req, res) => {
    const ready = isDbReady();
    res.status(ready ? 200 : 503).json({
      status: ready ? "ok" : "unavailable",
      database: ready ? "connected" : "disconnected",
    });
  });

  const auth = requireAccount(authMode);
  app.use("/api/v1", authRoutes({ sms, methods: loginMethods, firebase, devLogin: authMode === "dev" }));
  if (authMode === "dev") app.use("/api/v1", devAuthRoutes());
  app.use("/api/v1", profileRoutes(auth));
  app.use("/api/v1", photoRoutes(auth, storage));
  app.use("/api/v1", matchRoutes(auth));
  app.use("/api/v1", chatRoutes(auth));
  app.use("/api/v1", accountRoutes(auth, storage));
  app.use("/api/v1", pushRoutes(auth));
  app.use("/api/v1", memberModerationRoutes(auth));
  app.use("/api/v1", adminRoutes(auth));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
