import type { Types } from "mongoose";
import { OtpChallenge, Session } from "../../models/auth.ts";
import {
  AccessRequest,
  Account,
  Block,
  Message,
  DeviceToken,
  Notification,
  Photo,
  Profile,
  ProfilePrivate,
  Report,
  Shortlist,
} from "../../models/index.ts";
import type { Storage } from "../photos/storage.ts";

/**
 * खाते हमेशा के लिए मिटाना (DPDP: मिटाने का हक़)। जो प्रोफ़ाइल सिर्फ़ इन्हीं खातों की हैं,
 * वो फ़ोटो, कुंडली, रिक्वेस्ट और चैट समेत मिटती हैं। एडमिन का हिसाब (audit) रहता है।
 */
export async function deleteAccounts(accountIds: Types.ObjectId[], storage: Storage) {
  const accounts = await Account.find({ _id: { $in: accountIds } });
  const mobiles = accounts.map((account) => account.mobile).filter((mobile): mobile is string => Boolean(mobile));
  const profiles = await Profile.find({ "managedBy.accountId": { $in: accountIds } });
  const own = profiles.filter((profile) =>
    profile.managedBy.every((manager) => accountIds.some((id) => id.equals(manager.accountId))),
  );
  // किसी और खाते के साथ साझा प्रोफ़ाइल: सिर्फ़ इस खाते का नाम हटता है
  for (const profile of profiles.filter((item) => !own.includes(item))) {
    await Profile.updateOne(
      { _id: profile._id },
      { $pull: { managedBy: { accountId: { $in: accountIds } } } },
    );
  }

  const ids = own.map((profile) => profile._id);
  const photos = await Photo.find({ profileId: { $in: ids } });
  const privates = await ProfilePrivate.find({ profileId: { $in: ids } });
  for (const item of photos) await storage.remove(item.storageKey);
  for (const item of privates) if (item.kundliKey) await storage.remove(item.kundliKey);

  const either = (a: string, b: string) => ({ $or: [{ [a]: { $in: ids } }, { [b]: { $in: ids } }] });
  await Photo.deleteMany({ profileId: { $in: ids } });
  await ProfilePrivate.deleteMany({ profileId: { $in: ids } });
  await AccessRequest.deleteMany(either("fromProfileId", "toProfileId"));
  await Message.deleteMany(either("fromProfileId", "toProfileId"));
  await Block.deleteMany(either("blockerProfileId", "blockedProfileId"));
  await Shortlist.deleteMany(either("profileId", "savedProfileId"));
  await Report.deleteMany({ $or: [{ profileId: { $in: ids } }, { reporterAccountId: { $in: accountIds } }] });
  await Notification.deleteMany({ accountId: { $in: accountIds } });
  await Session.deleteMany({ accountId: { $in: accountIds } });
  await DeviceToken.deleteMany({ accountId: { $in: accountIds } });
  await OtpChallenge.deleteMany({ mobile: { $in: mobiles } });
  await Profile.deleteMany({ _id: { $in: ids } });
  await Account.deleteMany({ _id: { $in: accountIds } });
  return { accounts: accounts.length, profiles: ids.length, photos: photos.length };
}
