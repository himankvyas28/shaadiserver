import { Account } from "./account.ts";
import { OtpChallenge, Session } from "./auth.ts";
import { AccessRequest, Block, Message, Shortlist } from "./interaction.ts";
import { AuditLog, Report } from "./moderation.ts";
import { Photo, Profile, ProfilePrivate } from "./profile.ts";
import { Announcement, Counter, DeviceToken, Notification, Setting } from "./system.ts";

export {
  AccessRequest,
  Account,
  Announcement,
  AuditLog,
  Block,
  Counter,
  DeviceToken,
  Message,
  Notification,
  Photo,
  Profile,
  ProfilePrivate,
  Report,
  Setting,
  Shortlist,
};

export const ALL_MODELS = [
  Account,
  Profile,
  ProfilePrivate,
  Photo,
  AccessRequest,
  Block,
  Shortlist,
  Message,
  Report,
  AuditLog,
  Notification,
  Announcement,
  Setting,
  Counter,
  OtpChallenge,
  Session,
  DeviceToken,
];
