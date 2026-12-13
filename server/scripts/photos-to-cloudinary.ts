// इस कंप्यूटर के uploads folder की सारी फ़ोटो Cloudinary में (नाम वही रहते हैं, database नहीं बदलता)।
// चलाएँ: npm run photos-to-cloudinary -w server   (पहले server/.env में CLOUDINARY_URL डालें)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_UPLOAD_DIR } from "../src/app.ts";
import { loadEnv } from "../src/config/env.ts";
import { createCloudinaryStorage, parseCloudinaryUrl } from "../src/modules/photos/cloudinary.ts";

const env = loadEnv();
if (!env.CLOUDINARY_URL) {
  console.error("server/.env में CLOUDINARY_URL नहीं डला।");
  process.exit(1);
}
const storage = createCloudinaryStorage(parseCloudinaryUrl(env.CLOUDINARY_URL, env.CLOUDINARY_FOLDER));
const root = env.UPLOAD_DIR ?? DEFAULT_UPLOAD_DIR;

const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((item) => item.isFile() && item.name.endsWith(".jpg"))
  .map((item) => path.join(item.parentPath, item.name));

let done = 0;
for (const file of files) {
  const key = path.relative(root, file).split(path.sep).join("/");
  await storage.put(key, await readFile(file));
  // वापस पढ़कर जाँचो कि सच में पहुँची
  await storage.get(key);
  done += 1;
  console.log(`${done}/${files.length} ${key}`);
}
console.log(`पूरा: ${done} फ़ोटो Cloudinary में। uploads folder अभी नहीं मिटाया; सब ठीक दिखे तो बाद में हटा सकते हैं।`);
