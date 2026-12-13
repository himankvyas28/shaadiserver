// हाथ से लिखा server का पता → पूरा API पता (सिर्फ़ test APK में काम आता है)

/** "10.0.0.5", "10.0.0.5:4000", "https://api.x.in" → ".../api/v1"; ग़लत हो तो null */
export function toApiUrl(input: string): string | null {
  const text = input.trim().replace(/\/+$/, "").replace(/\/api\/v1$/, "");
  const match = /^(https?:\/\/)?([a-z0-9.-]+)(:\d{2,5})?$/i.exec(text);
  if (!match) return null;
  const [, scheme, host, port] = match;
  // अंकों वाले पते का हर हिस्सा 0-255, और चारों हिस्से हों
  if (/^[\d.]+$/.test(host!) && !/^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/.test(host!)) return null;
  if (!host!.includes(".") && host !== "localhost") return null;
  // scheme न लिखा हो तो अपने network का पता माना जाता है: http और port 4000
  return `${scheme ?? "http://"}${host}${port ?? (scheme ? "" : ":4000")}/api/v1`;
}
