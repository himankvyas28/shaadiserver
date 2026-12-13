import { GENDERS, MANGLIK_OPTIONS, MARITAL_STATUSES, RELATIONS } from "./constants.ts";

export interface Option {
  value: string;
  label: string;
}

const toOptions = <T extends string>(values: readonly T[], labels: Record<T, string>): Option[] =>
  values.map((value) => ({ value, label: labels[value] }));

export const RELATION_OPTIONS = toOptions(RELATIONS, {
  self: "स्वयं",
  father: "पिता",
  mother: "माता",
  brother: "भाई",
  sister: "बहन",
  other: "अन्य",
});

export const GENDER_OPTIONS = toOptions(GENDERS, { male: "लड़का", female: "लड़की" });

export const MARITAL_OPTIONS = toOptions(MARITAL_STATUSES, {
  never_married: "अविवाहित",
  divorced: "तलाकशुदा",
  widowed: "विधवा / विधुर",
});

export const MANGLIK_LABELLED = toOptions(MANGLIK_OPTIONS, {
  yes: "हाँ",
  no: "नहीं",
  partial: "आंशिक",
  unknown: "पता नहीं",
});

const same = (values: string[]): Option[] => values.map((value) => ({ value, label: value }));

export const RASHI_OPTIONS = same([
  "मेष", "वृषभ", "मिथुन", "कर्क", "सिंह", "कन्या",
  "तुला", "वृश्चिक", "धनु", "मकर", "कुंभ", "मीन",
]);

export const NAKSHATRA_OPTIONS = same([
  "अश्विनी", "भरणी", "कृत्तिका", "रोहिणी", "मृगशिरा", "आर्द्रा", "पुनर्वसु", "पुष्य", "आश्लेषा",
  "मघा", "पूर्वा फाल्गुनी", "उत्तरा फाल्गुनी", "हस्त", "चित्रा", "स्वाति", "विशाखा", "अनुराधा",
  "ज्येष्ठा", "मूल", "पूर्वाषाढ़ा", "उत्तराषाढ़ा", "श्रवण", "धनिष्ठा", "शतभिषा",
  "पूर्वा भाद्रपद", "उत्तरा भाद्रपद", "रेवती",
]);

export const INCOME_OPTIONS = same([
  "आय नहीं", "3 लाख तक", "3–6 लाख", "6–10 लाख", "10–20 लाख", "20–40 लाख", "40 लाख से ज़्यादा",
]);

/** 4 फ़ुट से 7 फ़ुट तक; value सेमी में */
export const HEIGHT_OPTIONS: Option[] = Array.from({ length: 37 }, (_, index) => {
  const inches = 48 + index;
  const cm = Math.round(inches * 2.54);
  return { value: String(cm), label: `${Math.floor(inches / 12)}′ ${inches % 12}″ (${cm} सेमी)` };
});
