import { existsSync, readFileSync } from "node:fs";
import { cert, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { type PushLink, pushPath } from "@samaj/shared";

export interface PushMessage {
  title: string;
  body: string;
  link: PushLink;
  /** एक ही बातचीत की सूचनाएँ फ़ोन पर एक के ऊपर एक जमें, ढेर न लगे */
  tag?: string;
}

export interface PushSender {
  /** जिन token का अब कोई device नहीं रहा, वो लौटते हैं ताकि हटा दें */
  send(tokens: string[], message: PushMessage): Promise<{ invalid: string[] }>;
}

/** FIREBASE_SERVICE_ACCOUNT_JSON: सीधा JSON या उसका base64 */
export function readServiceAccount(options: { file?: string; json?: string }): ServiceAccount | undefined {
  let text: string | undefined;
  if (options.json) {
    const raw = options.json.trim();
    text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  } else if (options.file) {
    if (!existsSync(options.file)) {
      console.warn(`ध्यान दें: ${options.file} नहीं मिली, push सूचना बंद है।`);
      return undefined;
    }
    text = readFileSync(options.file, "utf8");
  }
  if (!text) return undefined;
  const parsed = JSON.parse(text) as { project_id?: string; client_email?: string; private_key?: string };
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error("Firebase service account की file अधूरी है (project_id, client_email, private_key चाहिए)");
  }
  return { projectId: parsed.project_id, clientEmail: parsed.client_email, privateKey: parsed.private_key };
}

const GONE = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

/** Firebase Cloud Messaging (मुफ़्त) से Android और browser पर सूचना */
export function createFcmSender(account: ServiceAccount): PushSender {
  const messaging = getMessaging(initializeApp({ credential: cert(account) }, "push"));
  return {
    async send(tokens, message) {
      const invalid: string[] = [];
      // FCM एक बार में 500 token तक लेता है
      for (let start = 0; start < tokens.length; start += 500) {
        const batch = tokens.slice(start, start + 500);
        const data = {
          title: message.title,
          body: message.body,
          screen: message.link.screen,
          id: message.link.id ?? "",
          path: pushPath(message.link),
          tag: message.tag ?? "",
        };
        const result = await messaging.sendEachForMulticast({
          tokens: batch,
          data,
          android: {
            priority: "high",
            notification: {
              title: message.title,
              body: message.body,
              channelId: "default",
              tag: message.tag,
              color: "#A8204E",
            },
          },
          // browser में service worker ख़ुद दिखाता है (data वाली सूचना)
          webpush: { headers: { Urgency: "high", TTL: String(3 * 24 * 60 * 60) } },
        });
        result.responses.forEach((item, index) => {
          if (!item.success && item.error && GONE.has(item.error.code)) invalid.push(batch[index]!);
        });
      }
      return { invalid };
    },
  };
}
