import { notificationLink, notificationText } from "@samaj/shared";
import type { Types } from "mongoose";
import { Account, DeviceToken } from "../../models/index.ts";
import type { PushMessage, PushSender } from "./sender.ts";

export const APP_TITLE = "16 खेड़ा रिश्ते";
/** एक खाते के ज़्यादा से ज़्यादा इतने device */
export const MAX_DEVICES = 10;

let sender: PushSender | undefined;

/** server चालू होते समय; न दिया तो push बंद (सूचनाएँ ऐप के अंदर फिर भी दिखती हैं) */
export function setPushSender(value: PushSender | undefined): void {
  sender = value;
}

export const pushEnabled = () => Boolean(sender);

async function deliver(accountIds: Types.ObjectId[], message: PushMessage): Promise<void> {
  if (!sender || !accountIds.length) return;
  const active = await Account.find({ _id: { $in: accountIds }, status: "active" }, { _id: 1 });
  const ids = active.map((item) => item._id as Types.ObjectId);
  const devices = await DeviceToken.find({ accountId: { $in: ids } }, { token: 1 });
  if (!devices.length) return;
  const { invalid } = await sender.send(devices.map((item) => item.token), message);
  if (invalid.length) await DeviceToken.deleteMany({ token: { $in: invalid } });
}

/**
 * फ़ोन या browser पर सूचना। काम रोकती नहीं: push न जा पाए तो भी रिक्वेस्ट या संदेश जा चुका होता है।
 */
export function pushToAccounts(accountIds: Types.ObjectId[], message: PushMessage): Promise<void> {
  return deliver(accountIds, message).catch((error: unknown) => {
    console.error("push नहीं जा सकी:", error instanceof Error ? error.message : error);
  });
}

/** ऐप के अंदर वाली सूचना जैसी ही push */
export function pushNotification(accountIds: Types.ObjectId[], type: string, data: Record<string, unknown>) {
  return pushToAccounts(accountIds, {
    title: APP_TITLE,
    body: notificationText(type, data),
    link: notificationLink(type, data),
  });
}
