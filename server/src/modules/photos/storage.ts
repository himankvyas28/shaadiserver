import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** फ़ोटो रखने की जगह: test में इसी कंप्यूटर का folder, असली में Cloudinary (cloudinary.ts) */
export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

export const newImageKey = (folder: string) => `${folder}/${randomUUID()}.jpg`;

export function createLocalStorage(root: string): Storage {
  // key हमेशा server बनाता है; फिर भी root से बाहर जाने नहीं देते
  const resolve = (key: string) => {
    const file = path.resolve(root, key);
    if (!file.startsWith(path.resolve(root) + path.sep)) throw new Error("bad storage key");
    return file;
  };
  return {
    async put(key, data) {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data);
    },
    get: (key) => readFile(resolve(key)),
    remove: (key) => rm(resolve(key), { force: true }),
  };
}
