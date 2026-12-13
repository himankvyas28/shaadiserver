import { ageInYears } from "@samaj/shared";
import type { Types } from "mongoose";
import { Photo, ProfilePrivate } from "../../models/index.ts";
import { formData } from "../profiles/service.ts";
import type { ProfileDoc, RequestState, Tier } from "./access.ts";

/** कार्ड (स्तर 1): सबको दिखने वाली जानकारी। पता, मोबाइल, उपनाम, परिवार यहाँ कभी नहीं। */
export function cardView(profile: ProfileDoc, primaryPhotoId?: string) {
  return {
    id: profile.id as string,
    memberCode: profile.memberCode,
    firstName: profile.firstName,
    gender: profile.gender,
    age: ageInYears(profile.dob),
    heightCm: profile.heightCm,
    maritalStatus: profile.maritalStatus,
    manglik: profile.manglik,
    education: profile.education,
    occupation: profile.occupation,
    city: profile.city,
    nativePlace: profile.nativePlace,
    gotra: profile.gotra,
    primaryPhotoId,
  };
}

/** कई प्रोफ़ाइलों की मुख्य फ़ोटो एक साथ */
export async function primaryPhotos(ids: Types.ObjectId[]): Promise<Map<string, string>> {
  const photos = await Photo.find({ profileId: { $in: ids }, status: "visible", isPrimary: true });
  return new Map(photos.map((photo) => [String(photo.profileId), photo.id as string]));
}

export async function cards(profiles: ProfileDoc[]) {
  const photos = await primaryPhotos(profiles.map((profile) => profile._id));
  return profiles.map((profile) => cardView(profile, photos.get(profile.id)));
}

/** स्तर के हिसाब से पूरी तस्वीर; स्तर 2 पर ही निजी जानकारी और बाक़ी फ़ोटो */
export async function memberView(
  profile: ProfileDoc,
  tier: Tier,
  extra: { state: RequestState; requestId?: string; shortlisted: boolean },
) {
  const photos = await Photo.find({ profileId: profile._id, status: "visible" }).sort({
    isPrimary: -1,
    order: 1,
  });
  const primary = photos.find((photo) => photo.isPrimary);
  const base = {
    ...cardView(profile, primary?.id),
    tier,
    ...extra,
    rashi: profile.rashi,
    nakshatra: profile.nakshatra,
    about: profile.about,
    photoIds: tier === 2 ? photos.map((photo) => photo.id as string) : primary ? [primary.id as string] : [],
  };
  if (tier < 2) return base;
  const secret = (await ProfilePrivate.findOne({ profileId: profile._id })) ?? new ProfilePrivate({ profileId: profile._id });
  return { ...base, hasKundli: Boolean(secret.kundliKey), data: formData(profile, secret) };
}
