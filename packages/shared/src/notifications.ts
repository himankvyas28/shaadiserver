// सूचनाओं के शब्द: ऐप, वेबसाइट और फ़ोन पर आने वाली push सूचना, तीनों एक ही जगह से।

type Data = Record<string, unknown>;

export const NOTIFICATION_TEXT: Record<string, (data: Data) => string> = {
  request_received: (data) => `${data.firstName} (${data.memberCode}) ने रिक्वेस्ट भेजी है।`,
  request_accepted: (data) =>
    `${data.firstName} (${data.memberCode}) ने आपकी रिक्वेस्ट स्वीकार की। अब पूरी जानकारी देख सकते हैं और चैट कर सकते हैं।`,
  profile_hidden: (data) => `आपकी प्रोफ़ाइल ${data.memberCode} एडमिन ने छिपा दी है।`,
  hidden_profile_warning: (data) =>
    `सावधान: ${data.firstName} (${data.memberCode}) को एडमिन ने शिकायतों के बाद हटाया है। कोई पैसे या निजी बात माँगे तो न दें।`,
  report: (data) => `प्रोफ़ाइल ${data.memberCode} पर नई Report (कुल ${data.openReports})।`,
  report_threshold: (data) =>
    `⚠ प्रोफ़ाइल ${data.memberCode} पर ${data.openReports} Report हो गईं। एडमिन पैनल में फ़ैसला करें।`,
};

export const notificationText = (type: string, data: Data = {}): string =>
  NOTIFICATION_TEXT[type]?.(data) ?? "नई सूचना";

/** push सूचना दबाने पर कौन-सी स्क्रीन खुले */
export type PushScreen = "home" | "requests" | "chat" | "profile" | "notifications" | "admin_reports";

export interface PushLink {
  screen: PushScreen;
  id?: string;
}

export function notificationLink(type: string, data: Data = {}): PushLink {
  switch (type) {
    case "request_received":
      return { screen: "requests" };
    case "request_accepted":
      return typeof data.profileId === "string" ? { screen: "profile", id: data.profileId } : { screen: "requests" };
    case "report":
    case "report_threshold":
      return { screen: "admin_reports" };
    default:
      return { screen: "notifications" };
  }
}

/** push के साथ आया link → वेबसाइट का पता (ऐप में chat का पता /chat/:id है) */
export function pushPath(link: Partial<PushLink>): string {
  switch (link.screen) {
    case "requests":
      return "/requests";
    case "chat":
      return link.id ? `/chats/${link.id}` : "/chats";
    case "profile":
      return link.id ? `/p/${link.id}` : "/";
    case "notifications":
      return "/notifications";
    case "admin_reports":
      return "/admin/reports";
    default:
      return "/";
  }
}

/** संदेश की push में दिखने वाला हिस्सा */
export const PUSH_PREVIEW_LENGTH = 80;
