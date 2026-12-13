import { z } from "zod";

/** .env में "KEY=" (खाली) को "नहीं डला" मानो */
const emptyAsMissing = <T extends z.ZodType>(inner: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), inner.optional());

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGO_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//, "mongodb:// या mongodb+srv:// से शुरू होना चाहिए"),
    MONGO_DB: z.string().min(1).default("samaj16kheda"),
    CORS_ORIGINS: z
      .string()
      .default("http://localhost:5173,http://localhost:5174")
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    // "dev": बिना OTP नाम और मोबाइल से अंदर (सिर्फ़ अपने कंप्यूटर के tests)। असली इस्तेमाल में "none"।
    AUTH_MODE: z.enum(["none", "dev"]).default("none"),
    // लॉगिन के तरीक़े, कॉमा से: firebase (Google + Email-Password, मुफ़्त), otp (मोबाइल OTP, SMS का पैसा)
    LOGIN_METHODS: z
      .string()
      .default("firebase")
      .transform((value) => [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))])
      .pipe(z.array(z.enum(["firebase", "otp"])).min(1, "कम से कम एक तरीक़ा")),
    // Firebase console → Project settings → Project ID (गुप्त नहीं)
    // खाली छोड़ा हो तो "नहीं डला" माना जाता है
    FIREBASE_PROJECT_ID: emptyAsMissing(
      z.string().regex(/^[a-z0-9-]{4,40}$/, "Firebase का Project ID, जैसे samaj16kheda-1234"),
    ),
    // OTP का SMS: "console" में SMS नहीं जाता, OTP server की खिड़की और स्क्रीन पर दिखता है (सिर्फ़ test)
    SMS_PROVIDER: z.enum(["console", "msg91", "fast2sms"]).default("console"),
    MSG91_AUTH_KEY: z.string().min(1).optional(),
    MSG91_TEMPLATE_ID: z.string().min(1).optional(),
    FAST2SMS_API_KEY: z.string().min(1).optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    UPLOAD_DIR: z.string().min(1).optional(),
    // फ़ोटो कहाँ रखें: खाली हो तो इसी कंप्यूटर के server/uploads में (सिर्फ़ test)
    // Cloudinary → Dashboard → "API environment variable": cloudinary://API_KEY:API_SECRET@CLOUD_NAME (गुप्त)
    CLOUDINARY_URL: emptyAsMissing(
      z.string().regex(/^cloudinary:\/\/[^:@/]+:[^@/]+@[a-z0-9_-]+\/?$/i, "रूप cloudinary://API_KEY:API_SECRET@CLOUD_NAME होना चाहिए"),
    ),
    CLOUDINARY_FOLDER: z.string().regex(/^[a-z0-9_-]{1,40}$/i).default("samaj16kheda"),
    // Push सूचना (Firebase Cloud Messaging) के लिए service account की JSON file का पता (गुप्त file)
    FIREBASE_SERVICE_ACCOUNT_FILE: emptyAsMissing(z.string().min(1)),
    // या hosting पर वही JSON सीधे (या base64 में) इस variable में
    FIREBASE_SERVICE_ACCOUNT_JSON: emptyAsMissing(z.string().min(20)),
  })
  .refine((env) => !(env.NODE_ENV === "production" && !env.CLOUDINARY_URL), {
    path: ["CLOUDINARY_URL"],
    message: "production में फ़ोटो Cloudinary में रखनी हैं: CLOUDINARY_URL चाहिए",
  })
  .refine((env) => !(env.AUTH_MODE === "dev" && env.NODE_ENV === "production"), {
    path: ["AUTH_MODE"],
    message: "production में dev login चालू नहीं हो सकता",
  })
  .refine((env) => !(env.LOGIN_METHODS.includes("firebase") && env.NODE_ENV === "production" && !env.FIREBASE_PROJECT_ID), {
    path: ["FIREBASE_PROJECT_ID"],
    message: "Firebase लॉगिन के लिए FIREBASE_PROJECT_ID चाहिए",
  })
  .refine((env) => !(env.LOGIN_METHODS.includes("otp") && env.SMS_PROVIDER === "console" && env.NODE_ENV === "production"), {
    path: ["SMS_PROVIDER"],
    message: "production में असली SMS सेवा (msg91 या fast2sms) चाहिए",
  })
  .refine((env) => env.SMS_PROVIDER !== "msg91" || (env.MSG91_AUTH_KEY && env.MSG91_TEMPLATE_ID), {
    path: ["MSG91_AUTH_KEY"],
    message: "msg91 के लिए MSG91_AUTH_KEY और MSG91_TEMPLATE_ID चाहिए",
  })
  .refine((env) => env.SMS_PROVIDER !== "fast2sms" || env.FAST2SMS_API_KEY, {
    path: ["FAST2SMS_API_KEY"],
    message: "fast2sms के लिए FAST2SMS_API_KEY चाहिए",
  });

export type Env = z.infer<typeof schema>;

/** ग़लत या अधूरी .env पर server चालू ही नहीं होता। गुप्त मान error में नहीं छपते। */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`.env में गड़बड़ी:\n${problems}`);
  }
  return result.data;
}
