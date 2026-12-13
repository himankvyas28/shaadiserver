/** OTP का SMS भेजने वाला। कंपनी बदलनी हो तो सिर्फ़ यहाँ। */
export type SmsSender = (mobile: string, code: string) => Promise<void>;

export type SmsProvider = "console" | "msg91" | "fast2sms";

export interface SmsConfig {
  provider: SmsProvider;
  msg91AuthKey?: string;
  msg91TemplateId?: string;
  fast2smsApiKey?: string;
}

/** सिर्फ़ अपने कंप्यूटर पर: OTP server की खिड़की में छपता है, SMS नहीं जाता */
export const consoleSender: SmsSender = async (mobile, code) => {
  console.log(`[test OTP] ${mobile}: ${code}`);
};

async function post(url: string, init: RequestInit): Promise<void> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) {
    // जवाब में मोबाइल या OTP हो सकता है; log में सिर्फ़ status
    throw new Error(`SMS सेवा ने मना किया: HTTP ${response.status}`);
  }
}

/** MSG91 Flow API: DLT पर मंज़ूर template में ##otp## होना चाहिए */
function msg91(authKey: string, templateId: string): SmsSender {
  return (mobile, code) =>
    post("https://control.msg91.com/api/v5/flow", {
      method: "POST",
      headers: { authkey: authKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        template_id: templateId,
        short_url: "0",
        recipients: [{ mobiles: mobile.replace(/^\+/, ""), otp: code }],
      }),
    });
}

/** Fast2SMS का OTP route (सिर्फ़ भारत के नंबर) */
function fast2sms(apiKey: string): SmsSender {
  return async (mobile, code) => {
    if (!mobile.startsWith("+91")) throw new Error("Fast2SMS सिर्फ़ भारत के नंबर पर भेजता है");
    await post("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: { authorization: apiKey, "content-type": "application/json" },
      body: JSON.stringify({ route: "otp", variables_values: code, numbers: mobile.slice(3) }),
    });
  };
}

export function createSmsSender(config: SmsConfig): SmsSender {
  if (config.provider === "msg91") return msg91(config.msg91AuthKey!, config.msg91TemplateId!);
  if (config.provider === "fast2sms") return fast2sms(config.fast2smsApiKey!);
  return consoleSender;
}
