/**
 * ऐप और वेबसाइट का एक ही रंग-सेट।
 * गहरा गुलाबी-कुमकुम (अपनापन, शादी, भरोसा) + गेंदे जैसा सुनहरा (शुभ, उत्सव)
 * + हल्की हाथी-दाँत जैसी पृष्ठभूमि (आँखों को आराम)।
 * वेबसाइट के CSS variables (packages/web-ui/src/styles.css) इन्हीं से मिलने चाहिए;
 * shared का test ये जाँचता है।
 */
export const THEME = {
  /** मुख्य रंग: बटन, शीर्षक, चुना हुआ tab */
  primary: "#A8204E",
  /** मुख्य रंग का गहरा रूप: ऊपर की पट्टी, gradient का दूसरा सिरा */
  primaryDark: "#6E1235",
  /** हल्का गुलाबी: चुनी हुई चीज़ की पृष्ठभूमि */
  blush: "#FCEAF0",
  /** गेंदे जैसा सुनहरा: ध्यान खींचने वाली चीज़ें, नई रिक्वेस्ट */
  accent: "#E8940C",
  /** हल्का सुनहरा: सूचना-पट्टी */
  accentSoft: "#FFF3D9",
  /** पूरी स्क्रीन की पृष्ठभूमि */
  bg: "#FFF8F4",
  surface: "#FFFFFF",
  ink: "#2B1C23",
  muted: "#786670",
  line: "#F0DDE4",
  success: "#1E8358",
  successSoft: "#E2F4EA",
  error: "#C62828",
  errorSoft: "#FDECEC",
} as const;

export type ThemeColor = keyof typeof THEME;
