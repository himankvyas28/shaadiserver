import { GENDERS, MANGLIK_OPTIONS, MARITAL_STATUSES, RELATIONS } from "@samaj/shared";
import { z } from "zod";

/** मोबाइल जितने (10+) अंक, किसी भी लिपि के, या email। "2020-2024" जैसे साल चलेंगे। */
export const hasContact = (value: string) =>
  /(\p{Nd}[\s().-]*){10,}/u.test(value) || /\S+@\S+\.\S+/.test(value);

const text = (max: number) => z.string().trim().max(max);
/** कार्ड पर दिखने वाले हिस्से में संपर्क नहीं, वरना रिक्वेस्ट का कोई मतलब नहीं रहता */
const publicText = (max: number) =>
  text(max).refine((value) => !hasContact(value), "यहाँ मोबाइल नंबर या email न लिखें");

/** "" का मतलब: मान हटा दो */
const orEmpty = <T extends z.ZodType>(schema: T) => z.union([z.literal(""), schema]);

const height = z.number().int().min(90).max(250);
const age = z.number().int().min(18).max(99);
const mobile = z.string().regex(/^\+[1-9]\d{7,14}$/, "सही मोबाइल नंबर लिखें");

const fields = z.strictObject({
  gender: z.enum(GENDERS),
  firstName: publicText(80).min(1),
  surname: text(80),
  dob: z.iso.date(),
  heightCm: orEmpty(height),
  maritalStatus: orEmpty(z.enum(MARITAL_STATUSES)),
  nativePlace: publicText(80),
  gotra: publicText(80),
  motherGotra: publicText(80),
  rashi: publicText(40),
  nakshatra: publicText(40),
  manglik: orEmpty(z.enum(MANGLIK_OPTIONS)),
  birthTime: orEmpty(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "समय ऐसे लिखें: 14:30")),
  birthPlace: text(80),
  education: publicText(80),
  occupation: publicText(80),
  city: publicText(80),
  company: text(80),
  income: text(40),
  about: publicText(1000),
  address: text(500),
  contactMobile: orEmpty(mobile),
  whatsapp: orEmpty(mobile),
  email: orEmpty(z.email().max(80)),
  family: z
    .strictObject({
      fatherName: text(80),
      fatherOccupation: text(80),
      motherName: text(80),
      motherOccupation: text(80),
      siblings: text(500),
      maternalFamily: text(500),
    })
    .partial(),
  preferences: z
    .strictObject({
      minAge: orEmpty(age),
      maxAge: orEmpty(age),
      minHeightCm: orEmpty(height),
      education: publicText(80),
      city: publicText(80),
    })
    .partial(),
});

export const updateBody = fields.partial();

export const createBody = updateBody.extend({
  relation: z.enum(RELATIONS),
  gender: fields.shape.gender,
  firstName: fields.shape.firstName,
  dob: fields.shape.dob,
});

export type ProfileInput = z.infer<typeof updateBody>;

export const submitBody = z.strictObject({
  consent: z.literal(true, { error: "सहमति ज़रूरी है" }),
});
