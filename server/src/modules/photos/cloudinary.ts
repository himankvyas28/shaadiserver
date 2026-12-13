import { v2 as cloudinary } from "cloudinary";
import { createLocalStorage, type Storage } from "./storage.ts";

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  /** सारी फ़ोटो इसी folder में, ताकि Cloudinary के दूसरे काम से न मिलें */
  folder: string;
}

/** cloudinary://<api_key>:<api_secret>@<cloud_name> */
export function parseCloudinaryUrl(url: string, folder: string): CloudinaryConfig {
  const match = /^cloudinary:\/\/([^:@/]+):([^@/]+)@([a-z0-9_-]+)\/?$/i.exec(url.trim());
  if (!match) throw new Error("CLOUDINARY_URL का रूप cloudinary://API_KEY:API_SECRET@CLOUD_NAME होना चाहिए");
  return { apiKey: match[1]!, apiSecret: match[2]!, cloudName: match[3]!, folder };
}

/** "photos/<profile>/<uuid>.jpg" → "samaj16kheda/photos/<profile>/<uuid>" */
export const toPublicId = (folder: string, key: string) =>
  `${folder}/${key.replace(/\.jpg$/, "")}`;

/**
 * फ़ोटो Cloudinary में "authenticated" रूप में रहती हैं: बिना signature वाले link से कोई नहीं खोल सकता।
 * सदस्य को फ़ोटो सीधे Cloudinary से नहीं मिलती; server लाकर उस पर watermark लगाकर देता है,
 * इसलिए signed link कभी browser या ऐप तक नहीं पहुँचता।
 */
export function createCloudinaryStorage(config: CloudinaryConfig): Storage {
  const auth = { cloud_name: config.cloudName, api_key: config.apiKey, api_secret: config.apiSecret };
  const base = { ...auth, type: "authenticated", resource_type: "image" } as const;
  return {
    async put(key, data) {
      await cloudinary.uploader.upload(`data:image/jpeg;base64,${data.toString("base64")}`, {
        ...base,
        public_id: toPublicId(config.folder, key),
        overwrite: true,
        invalidate: true,
      });
    },
    async get(key) {
      const url = cloudinary.url(toPublicId(config.folder, key), {
        ...base,
        format: "jpg",
        sign_url: true,
        secure: true,
      });
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`Cloudinary से फ़ोटो नहीं मिली (${response.status})`);
      return Buffer.from(await response.arrayBuffer());
    },
    async remove(key) {
      await cloudinary.uploader.destroy(toPublicId(config.folder, key), { ...base, invalidate: true });
    },
  };
}

/** .env के हिसाब से: CLOUDINARY_URL हो तो Cloudinary, नहीं तो इसी कंप्यूटर का folder (server और scripts दोनों में यही) */
export function storageFromEnv(
  env: { CLOUDINARY_URL?: string; CLOUDINARY_FOLDER: string; UPLOAD_DIR?: string },
  defaultDir: string,
): Storage {
  return env.CLOUDINARY_URL
    ? createCloudinaryStorage(parseCloudinaryUrl(env.CLOUDINARY_URL, env.CLOUDINARY_FOLDER))
    : createLocalStorage(env.UPLOAD_DIR ?? defaultDir);
}
