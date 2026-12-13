// रजिस्ट्रेशन फ़ॉर्म की एक ही परिभाषा; वेबसाइट, ऐप और server तीनों यहीं से चलते हैं।
import { type Gender, isOldEnough, underAgeMessage } from "./constants.ts";
import {
  GENDER_OPTIONS,
  HEIGHT_OPTIONS,
  INCOME_OPTIONS,
  MANGLIK_LABELLED,
  MARITAL_OPTIONS,
  NAKSHATRA_OPTIONS,
  type Option,
  RASHI_OPTIONS,
} from "./options.ts";

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "date"
  | "time"
  | "phone"
  | "email"
  | "select";

export interface Field {
  /** nested मान के लिए dot, जैसे "family.fatherName" */
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** रिक्वेस्ट स्वीकार होने पर ही दूसरों को दिखेगा */
  private?: boolean;
  options?: Option[];
  hint?: string;
  suggest?: "gotra";
}

export type StepId =
  | "candidate"
  | "community"
  | "kundli"
  | "career"
  | "family"
  | "contact"
  | "photos"
  | "preferences"
  | "consent";

export interface Step {
  id: StepId;
  title: string;
  fields: Field[];
}

export const STEPS: Step[] = [
  {
    id: "candidate",
    title: "उम्मीदवार",
    fields: [
      { key: "gender", label: "लड़का या लड़की", type: "select", options: GENDER_OPTIONS, required: true },
      { key: "firstName", label: "पहला नाम", type: "text", required: true },
      { key: "surname", label: "उपनाम", type: "text", required: true, private: true },
      { key: "dob", label: "जन्म तारीख़", type: "date", required: true, hint: "📅 दबाकर calendar से चुनें" },
      { key: "heightCm", label: "ऊँचाई", type: "select", options: HEIGHT_OPTIONS, required: true },
      { key: "maritalStatus", label: "वैवाहिक स्थिति", type: "select", options: MARITAL_OPTIONS, required: true },
    ],
  },
  {
    id: "community",
    title: "समाज पहचान",
    fields: [
      { key: "nativePlace", label: "मूल गाँव", type: "text", required: true },
      { key: "gotra", label: "गोत्र", type: "text", required: true, suggest: "gotra" },
      { key: "motherGotra", label: "माता का गोत्र", type: "text" },
    ],
  },
  {
    id: "kundli",
    title: "पत्रिका",
    fields: [
      { key: "rashi", label: "राशि", type: "select", options: RASHI_OPTIONS },
      { key: "nakshatra", label: "नक्षत्र", type: "select", options: NAKSHATRA_OPTIONS },
      { key: "manglik", label: "मांगलिक", type: "select", options: MANGLIK_LABELLED },
      { key: "birthTime", label: "जन्म समय", type: "time", private: true, hint: "🕒 दबाकर घड़ी से चुनें" },
      { key: "birthPlace", label: "जन्म स्थान", type: "text", private: true },
    ],
  },
  {
    id: "career",
    title: "पढ़ाई और काम",
    fields: [
      { key: "education", label: "शिक्षा", type: "text", required: true },
      { key: "occupation", label: "नौकरी / व्यापार और पद", type: "text", required: true },
      { key: "city", label: "अभी किस शहर में", type: "text", required: true },
      { key: "company", label: "कंपनी / फ़र्म", type: "text", private: true },
      { key: "income", label: "सालाना आय", type: "select", options: INCOME_OPTIONS, private: true },
      { key: "about", label: "अपने बारे में", type: "textarea", hint: "यहाँ मोबाइल नंबर या email न लिखें" },
    ],
  },
  {
    id: "family",
    title: "परिवार",
    fields: [
      { key: "family.fatherName", label: "पिता का नाम", type: "text", required: true, private: true },
      { key: "family.fatherOccupation", label: "पिता का काम", type: "text", private: true },
      { key: "family.motherName", label: "माता का नाम", type: "text", private: true },
      { key: "family.motherOccupation", label: "माता का काम", type: "text", private: true },
      { key: "family.siblings", label: "भाई-बहन", type: "textarea", private: true, hint: "कितने, विवाहित या अविवाहित" },
      { key: "family.maternalFamily", label: "ननिहाल (मामा का नाम और गाँव)", type: "textarea", private: true },
    ],
  },
  {
    id: "contact",
    title: "पता और संपर्क",
    fields: [
      { key: "address", label: "पूरा पता", type: "textarea", required: true, private: true },
      { key: "contactMobile", label: "संपर्क मोबाइल", type: "phone", required: true, private: true },
      { key: "whatsapp", label: "WhatsApp नंबर", type: "phone", private: true },
      { key: "email", label: "Email", type: "email", private: true },
    ],
  },
  { id: "photos", title: "फ़ोटो", fields: [] },
  {
    id: "preferences",
    title: "कैसा रिश्ता चाहिए",
    fields: [
      { key: "preferences.minAge", label: "कम से कम उम्र", type: "number" },
      { key: "preferences.maxAge", label: "ज़्यादा से ज़्यादा उम्र", type: "number" },
      { key: "preferences.minHeightCm", label: "कम से कम ऊँचाई", type: "select", options: HEIGHT_OPTIONS },
      { key: "preferences.education", label: "शिक्षा", type: "text" },
      { key: "preferences.city", label: "शहर", type: "text" },
    ],
  },
  { id: "consent", title: "सहमति", fields: [] },
];

export const ALL_FIELDS: Field[] = STEPS.flatMap((step) => step.fields);

export const CONSENT_POINTS = [
  "भरी गई जानकारी सही है।",
  "उम्मीदवार की सहमति से प्रोफ़ाइल बनाई जा रही है।",
  "फ़ोटो और कार्ड की जानकारी समाज के रजिस्टर्ड सदस्य देख सकेंगे; पता और मोबाइल रिक्वेस्ट स्वीकार होने पर ही।",
  "झूठी जानकारी या शिकायत पर प्रोफ़ाइल हटाई जा सकती है।",
];

/** फ़ॉर्म के सारे मान string; key वही जो Field.key */
export type Values = Record<string, string>;

export function normalizeMobile(input: string): string | null {
  const value = input.replace(/[\s-]/g, "");
  if (/^[6-9]\d{9}$/.test(value)) return `+91${value}`;
  if (/^0[6-9]\d{9}$/.test(value)) return `+91${value.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(value)) return `+${value}`;
  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

/** "05-08-2000" → "2000-08-05"; ऐसी तारीख़ न हो तो null */
export function parseDateInput(input: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

const digits = (input: string, max: number) => input.replace(/\D/g, "").slice(0, max);

/** टाइप करते हुए अपने-आप dash लगाता है */
export function maskDate(input: string): string {
  const value = digits(input, 8);
  return [value.slice(0, 2), value.slice(2, 4), value.slice(4)].filter(Boolean).join("-");
}

export function maskTime(input: string): string {
  const value = digits(input, 4);
  return value.length > 2 ? `${value.slice(0, 2)}:${value.slice(2)}` : value;
}

function fieldError(field: Field, raw: string, values: Values): string | null {
  const value = raw.trim();
  if (!value) return field.required ? "ये भरना ज़रूरी है" : null;
  switch (field.type) {
    case "date": {
      const iso = parseDateInput(value);
      if (!iso) return "तारीख़ दिन-महीना-साल में लिखें, जैसे 05-08-2000";
      const gender = values.gender as Gender | undefined;
      if (field.key === "dob" && gender && !isOldEnough(gender, new Date(`${iso}T00:00:00Z`))) {
        return underAgeMessage(gender);
      }
      return null;
    }
    case "time":
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : "समय ऐसे लिखें: 14:30";
    case "phone":
      return normalizeMobile(value) ? null : "सही मोबाइल नंबर लिखें";
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : "सही email लिखें";
    case "number":
      return /^\d{1,3}$/.test(value) ? null : "सिर्फ़ अंक लिखें";
    default:
      return null;
  }
}

export function validateFields(fields: Field[], values: Values): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const message = fieldError(field, values[field.key] ?? "", values);
    if (message) errors[field.key] = message;
  }
  return errors;
}

/** फ़ॉर्म के मान → API का nested body। खाली मान "" जाता है, ताकि server पर हट जाए। */
export function toPayload(fields: Field[], values: Values): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = (values[field.key] ?? "").trim();
    let value: string | number = raw;
    if (raw && field.type === "date") value = parseDateInput(raw) ?? raw;
    if (raw && field.type === "phone") value = normalizeMobile(raw) ?? raw;
    if (raw && (field.type === "number" || field.key.endsWith("eightCm"))) value = Number(raw);

    const [head, tail] = field.key.split(".") as [string, string?];
    if (tail) {
      payload[head] = { ...(payload[head] as object | undefined), [tail]: value };
    } else {
      payload[head] = value;
    }
  }
  return payload;
}

/** API का जवाब → फ़ॉर्म के मान */
export function toValues(data: Record<string, unknown>): Values {
  const values: Values = {};
  for (const field of ALL_FIELDS) {
    const [head, tail] = field.key.split(".") as [string, string?];
    const holder = data[head];
    const raw = tail ? (holder as Record<string, unknown> | undefined)?.[tail] : holder;
    if (raw === undefined || raw === null) continue;
    const text = String(raw);
    values[field.key] =
      field.type === "date" ? text.slice(0, 10).split("-").reverse().join("-") : text;
  }
  return values;
}

/** email छोटे अक्षरों में; ग़लत हो तो null */
export function normalizeEmail(input: string): string | null {
  const value = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 120 ? value : null;
}

/** एडमिन वाले फ़ॉर्म: "@" हो तो email, वरना मोबाइल */
export function parseLoginId(input: string): { email: string } | { mobile: string } | null {
  if (input.includes("@")) {
    const email = normalizeEmail(input);
    return email ? { email } : null;
  }
  const mobile = normalizeMobile(input);
  return mobile ? { mobile } : null;
}
