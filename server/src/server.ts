import { createApp, DEFAULT_UPLOAD_DIR } from "./app.ts";
import { connectDb, disconnectDb, isDbConnected } from "./config/db.ts";
import { loadEnv } from "./config/env.ts";
import { prepareDatabase } from "./models/prepare.ts";
import { createFirebaseVerifier } from "./modules/auth/firebase.ts";
import { createSmsSender } from "./modules/auth/sms.ts";
import { storageFromEnv } from "./modules/photos/cloudinary.ts";
import { createFcmSender, readServiceAccount } from "./modules/push/sender.ts";

const env = loadEnv();

const storage = storageFromEnv(env, DEFAULT_UPLOAD_DIR);
const serviceAccount = readServiceAccount({
  file: env.FIREBASE_SERVICE_ACCOUNT_FILE,
  json: env.FIREBASE_SERVICE_ACCOUNT_JSON,
});

await connectDb(env.MONGO_URI, env.MONGO_DB);
await prepareDatabase();
console.log(`MongoDB जुड़ गया: database "${env.MONGO_DB}"`);

const app = createApp({
  corsOrigins: env.CORS_ORIGINS,
  isDbReady: isDbConnected,
  authMode: env.AUTH_MODE,
  storage,
  push: serviceAccount ? createFcmSender(serviceAccount) : undefined,
  sms: createSmsSender({
    provider: env.SMS_PROVIDER,
    msg91AuthKey: env.MSG91_AUTH_KEY,
    msg91TemplateId: env.MSG91_TEMPLATE_ID,
    fast2smsApiKey: env.FAST2SMS_API_KEY,
  }),
  trustProxy: env.TRUST_PROXY,
  loginMethods: env.LOGIN_METHODS,
  firebase: env.FIREBASE_PROJECT_ID ? createFirebaseVerifier(env.FIREBASE_PROJECT_ID) : undefined,
});
const server = app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`API चालू: http://localhost:${env.PORT}/api/v1/health`);
  if (env.AUTH_MODE === "dev") {
    console.warn("ध्यान दें: AUTH_MODE=dev चालू है। सिर्फ़ test data डालें।");
  }
  if (env.LOGIN_METHODS.includes("firebase") && !env.FIREBASE_PROJECT_ID) {
    console.warn("ध्यान दें: FIREBASE_PROJECT_ID नहीं डला, इसलिए Google / Email लॉगिन बंद है (docs/FIREBASE.md देखें)।");
  }
  console.log(env.CLOUDINARY_URL ? `फ़ोटो: Cloudinary (folder "${env.CLOUDINARY_FOLDER}")` : "फ़ोटो: इसी कंप्यूटर के uploads folder में (Cloudinary नहीं जुड़ा)");
  if (!serviceAccount) {
    console.warn("ध्यान दें: push सूचना बंद है; FIREBASE_SERVICE_ACCOUNT_FILE नहीं डला (docs/FIREBASE.md देखें)।");
  }
  if (env.LOGIN_METHODS.includes("otp") && env.SMS_PROVIDER === "console") {
    console.warn("ध्यान दें: SMS नहीं जाएगा; OTP इसी खिड़की और लॉगिन स्क्रीन पर दिखेगा (test mode)।");
  }
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => disconnectDb().finally(() => process.exit(0)));
  });
}
