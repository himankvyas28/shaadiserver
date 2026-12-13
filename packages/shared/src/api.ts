// वेबसाइट और ऐप का साझा API client
import type { ADMIN_ROLES, ProfileStatus, Relation, ReportReason } from "./constants.ts";
import type { LoginMethod } from "./constants.ts";

export interface Account {
  accountId: string;
  name: string;
  mobile?: string;
  email?: string;
  role?: "member" | AdminRole;
}

export interface ProfileSummary {
  id: string;
  memberCode: string;
  firstName: string;
  gender: "male" | "female";
  status: ProfileStatus;
}

export interface PhotoInfo {
  id: string;
  isPrimary: boolean;
}

export interface ProfileDetail extends ProfileSummary {
  relation: Relation;
  hasKundli: boolean;
  photos: PhotoInfo[];
  /** कार्ड और निजी जानकारी मिली हुई; सिर्फ़ अपनी प्रोफ़ाइल के लिए */
  data: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;

  constructor(status: number, code: string, fields: Record<string, string> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const MESSAGES: Record<string, string> = {
  network: "Server से संपर्क नहीं हो पाया। Internet या server जाँचें।",
  unauthorized: "पहले मोबाइल नंबर से अंदर आएँ।",
  otp_wrong: "OTP ग़लत है। SMS में आया 6 अंक का नंबर दोबारा देखें।",
  otp_expired: "ये OTP अब नहीं चलेगा (समय निकल गया या कई बार ग़लत डला)। नया OTP मँगाएँ।",
  otp_too_soon: "OTP अभी भेजा है। 30 सेकंड रुककर दोबारा मँगाएँ।",
  otp_limit: "इस नंबर पर बहुत बार OTP माँगा गया। कुछ घंटे बाद कोशिश करें।",
  sms_failed: "SMS नहीं जा पाया। थोड़ी देर बाद कोशिश करें।",
  name_required: "पहली बार आए हैं: अपना पूरा नाम लिखें।",
  blocked: "ये खाता बंद कर दिया गया है।",
  invalid: "कुछ जानकारी ठीक नहीं है।",
  incomplete: "कुछ ज़रूरी जानकारी बाक़ी है।",
  not_found: "ये प्रोफ़ाइल नहीं मिली।",
  duplicate: "ये पहले से मौजूद है।",
  too_many_profiles: "एक खाते (email या मोबाइल) से एक ही प्रोफ़ाइल बनती है। दूसरी प्रोफ़ाइल के लिए दूसरे email से अंदर आएँ।",
  email_not_verified: "पहले अपना email पक्का करें: आपके email पर आया link दबाएँ, फिर दोबारा अंदर आएँ।",
  firebase_invalid: "लॉगिन पूरा नहीं हुआ। दोबारा कोशिश करें।",
  firebase_missing: "Google / Email लॉगिन अभी चालू नहीं है (Firebase की सेटिंग बाक़ी)।",
  not_connected: "चैट सिर्फ़ रिक्वेस्ट स्वीकार होने के बाद, और दोनों प्रोफ़ाइल चालू रहने तक होती है।",
  message_limit: "बहुत जल्दी-जल्दी संदेश भेजे जा रहे हैं। थोड़ा रुककर भेजें।",
  already_reported: "आप ये Report पहले ही भेज चुके हैं।",
  confirm_needed: "पक्का करने के लिए ऊपर लिखा शब्द डालें।",
  too_many_photos: "5 से ज़्यादा फ़ोटो नहीं डाल सकते।",
  last_photo: "चालू प्रोफ़ाइल में कम से कम एक फ़ोटो ज़रूरी है।",
  file_too_large: "फ़ोटो बहुत बड़ी है (10 MB तक)।",
  bad_image: "ये फ़ोटो खुल नहीं रही। JPG या PNG चुनें।",
  wrong_status: "इस प्रोफ़ाइल की अभी की हालत में ये नहीं हो सकता।",
  forbidden: "ये सिर्फ़ एडमिन कर सकते हैं।",
  no_active_profile: "Report करने के लिए आपकी अपनी चालू प्रोफ़ाइल होनी चाहिए।",
  account_blocked: "इस परिवार का खाता बंद है। पहले खाता खोलें।",
  self: "ये अपने खाते पर नहीं कर सकते।",
  already_connected: "आप पहले से जुड़े हैं।",
  declined_recently: "इन्होंने हाल में मना किया था; 90 दिन बाद ही दोबारा भेज सकते हैं।",
  daily_request_limit: "आज की 5 रिक्वेस्ट पूरी हो गईं। कल फिर भेजें।",
  pending_request_limit: "20 रिक्वेस्ट का जवाब बाक़ी है। पहले कुछ का जवाब आने दें या वापस लें।",
  is_admin: "एडमिन का खाता बंद नहीं कर सकते; पहले एडमिन से हटाएँ।",
};

export function errorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "";
  return MESSAGES[code] ?? "कुछ गड़बड़ हो गई। दोबारा कोशिश करें।";
}

export interface ApiOptions {
  /** server का पता; function दें तो हर request पर पूछा जाता है */
  baseUrl: string | (() => string);
  /** लॉगिन के बाद मिला token */
  getToken: () => string | null;
  /** "web" पर रिक्वेस्ट स्वीकार होने से पहले फ़ोटो धुंधली आती है */
  client?: "web" | "app";
}

export function createApi({ baseUrl, getToken, client = "app" }: ApiOptions) {
  const base = () => (typeof baseUrl === "function" ? baseUrl() : baseUrl);
  const authHeaders = (): Record<string, string> => {
    const token = getToken();
    return token ? { authorization: `Bearer ${token}`, "x-client": client } : { "x-client": client };
  };
  const query = (params: Record<string, string | number | undefined>) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") search.set(key, String(value));
    }
    return search.toString();
  };

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    const headers = authHeaders();
    if (body !== undefined && !isForm) headers["content-type"] = "application/json";

    let response: Response;
    try {
      response = await fetch(`${base()}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "network");
    }
    if (response.status === 204) return undefined as T;
    const json = (await response.json().catch(() => ({}))) as {
      error?: string;
      fields?: Record<string, string>;
    };
    if (!response.ok) throw new ApiError(response.status, json.error ?? "server_error", json.fields);
    return json as T;
  }

  return {
    authHeaders,
    /** as: दूसरे सदस्य की फ़ोटो किसकी ओर से देख रहे हैं */
    photoUrl: (photoId: string, as?: string) =>
      `${base()}/media/photos/${photoId}${as ? `?as=${as}` : ""}`,
    memberKundliUrl: (profileId: string, as: string) => `${base()}/view/${profileId}/kundli?as=${as}`,
    kundliUrl: (profileId: string) => `${base()}/profiles/${profileId}/kundli`,

    /** devCode सिर्फ़ test server पर आता है, जब SMS नहीं जाता */
    sendOtp: (mobile: string) =>
      request<{ sent: true; resendAfterSeconds: number; devCode?: string }>("POST", "/auth/otp/send", { mobile }),
    authConfig: () =>
      request<{ methods: LoginMethod[]; firebaseMissing: boolean; devLogin: boolean }>("GET", "/auth/config"),
    /** Firebase (Google / Email-Password) का ID token देकर हमारा token */
    firebaseLogin: (body: { idToken: string; name?: string }) =>
      request<{ token: string; account: Account }>("POST", "/auth/firebase", body),
    devAccounts: () =>
      request<{ items: { email: string; name: string; role: "member" | AdminRole }[] }>("GET", "/auth/dev-accounts"),
    devLogin: (email: string) => request<{ token: string; account: Account }>("POST", "/auth/dev-login", { email }),
    verifyOtp: (body: { mobile: string; code: string; name?: string }) =>
      request<{ token: string; account: Account }>("POST", "/auth/otp/verify", body),
    logout: () => request<void>("POST", "/auth/logout"),
    /** push सूचना चालू है या नहीं (server पर Firebase service account डला है या नहीं) */
    pushConfig: () => request<{ enabled: boolean }>("GET", "/push/config"),
    /** इस फ़ोन/browser पर सूचनाएँ */
    registerDevice: (token: string, platform: "web" | "android" | "ios") =>
      request<void>("POST", "/devices", { token, platform }),
    unregisterDevice: (token: string) => request<void>("DELETE", "/devices", { token }),
    me: () => request<{ account: Account; profiles: ProfileSummary[] }>("GET", "/me"),
    gotras: () => request<{ gotras: string[] }>("GET", "/gotras"),

    createProfile: (body: Record<string, unknown>) =>
      request<ProfileDetail>("POST", "/profiles", body),
    getProfile: (id: string) => request<ProfileDetail>("GET", `/profiles/${id}`),
    updateProfile: (id: string, body: Record<string, unknown>) =>
      request<ProfileDetail>("PATCH", `/profiles/${id}`, body),
    submitProfile: (id: string) =>
      request<ProfileDetail>("POST", `/profiles/${id}/submit`, { consent: true }),

    uploadPhoto: (id: string, form: FormData) =>
      request<PhotoInfo>("POST", `/profiles/${id}/photos`, form),
    makePrimary: (photoId: string) => request<void>("POST", `/photos/${photoId}/primary`),
    deletePhoto: (photoId: string) => request<void>("DELETE", `/photos/${photoId}`),
    uploadKundli: (id: string, form: FormData) =>
      request<void>("POST", `/profiles/${id}/kundli`, form),
    deleteKundli: (id: string) => request<void>("DELETE", `/profiles/${id}/kundli`),

    closeProfile: (id: string) => request<ProfileDetail>("POST", `/profiles/${id}/close`),
    reopenProfile: (id: string) => request<ProfileDetail>("POST", `/profiles/${id}/reopen`),

    browse: (params: BrowseFilters & { as: string; page?: number }) =>
      request<Paged<MemberCard>>("GET", `/browse?${query({ ...params })}`),
    view: (id: string, as: string) => request<MemberView>("GET", `/view/${id}?as=${as}`),
    requests: (as: string) =>
      request<{ received: RequestEntry[]; sent: RequestEntry[]; connected: RequestEntry[] }>(
        "GET",
        `/requests?as=${as}`,
      ),
    sendRequest: (as: string, to: string) =>
      request<{ status: "pending" | "accepted"; id?: string }>("POST", "/requests", { as, to }),
    respond: (requestId: string, action: "accept" | "decline" | "withdraw" | "revoke") =>
      request<void>("POST", `/requests/${requestId}/${action}`),
    block: (as: string, profileId: string) => request<void>("POST", "/blocks", { as, profileId }),
    unblock: (as: string, profileId: string) => request<void>("DELETE", `/blocks/${profileId}?as=${as}`),
    blocks: (as: string) =>
      request<{ items: { id: string; memberCode: string; firstName: string }[] }>("GET", `/blocks?as=${as}`),
    shortlist: (as: string) => request<{ items: MemberCard[] }>("GET", `/shortlist?as=${as}`),
    save: (as: string, profileId: string) => request<void>("POST", "/shortlist", { as, profileId }),
    unsave: (as: string, profileId: string) => request<void>("DELETE", `/shortlist/${profileId}?as=${as}`),

    chats: (as: string) => request<{ items: ChatItem[] }>("GET", `/chats?${query({ as })}`),
    messages: (chatId: string, as: string, before?: string) =>
      request<{ profile: MemberCard; hasMore: boolean; messages: ChatMessage[] }>(
        "GET",
        `/chats/${chatId}/messages?${query({ as, before })}`,
      ),
    sendMessage: (chatId: string, as: string, text: string) =>
      request<ChatMessage>("POST", `/chats/${chatId}/messages`, { as, text }),
    reportMessage: (messageId: string, body: { as: string; reason: ReportReason; note?: string }) =>
      request<void>("POST", `/chats/messages/${messageId}/report`, body),
    /** खाता और प्रोफ़ाइल हमेशा के लिए */
    deleteMe: () => request<void>("DELETE", "/me", { confirm: "DELETE" }),
    notifications: () => request<{ items: NotificationItem[] }>("GET", "/notifications"),
    markNotificationsRead: () => request<void>("POST", "/notifications/read"),
    report: (body: { profileId: string; reason: ReportReason; note?: string }) =>
      request<{ ok: true }>("POST", "/reports", body),

    admin: {
      stats: () => request<AdminStats>("GET", "/admin/stats"),
      reports: () => request<{ threshold: number; items: ReportGroup[] }>("GET", "/admin/reports"),
      profiles: (query: { q?: string; status?: string; gender?: string; page?: number }) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
        return request<Paged<AdminProfile>>("GET", `/admin/profiles?${params}`);
      },
      profile: (id: string) => request<AdminProfileDetail>("GET", `/admin/profiles/${id}`),
      createProfile: (body: Record<string, unknown>) =>
        request<ProfileDetail>("POST", "/admin/profiles", body),
      hide: (id: string, reason: string) =>
        request<{ warnedFamilies: number }>("POST", `/admin/profiles/${id}/hide`, { reason }),
      unhide: (id: string) => request<void>("POST", `/admin/profiles/${id}/unhide`),
      dismissReports: (id: string) => request<void>("POST", `/admin/profiles/${id}/dismiss-reports`),
      removePhoto: (photoId: string) => request<void>("DELETE", `/admin/photos/${photoId}`),
      blockAccount: (accountId: string) =>
        request<{ hiddenProfiles: number }>("POST", `/admin/accounts/${accountId}/block`),
      unblockAccount: (accountId: string) =>
        request<{ restoredProfiles: number }>("POST", `/admin/accounts/${accountId}/unblock`),
      gotras: () => request<{ items: { name: string; count: number }[] }>("GET", "/admin/gotras"),
      renameGotra: (from: string, to: string) =>
        request<{ changed: number }>("POST", "/admin/gotras/rename", { from, to }),
      settings: () => request<{ reportThreshold: number }>("GET", "/admin/settings"),
      saveSettings: (body: { reportThreshold: number }) =>
        request<{ reportThreshold: number }>("PATCH", "/admin/settings", body),
      admins: () => request<{ items: AdminAccount[] }>("GET", "/admin/admins"),
      addAdmin: (body: { name: string; login: string; role: AdminRole }) =>
        request<{ accountId: string }>("POST", "/admin/admins", body),
      removeAdmin: (accountId: string) => request<void>("DELETE", `/admin/admins/${accountId}`),
      audit: (page: number) => request<Paged<AuditItem>>("GET", `/admin/audit?page=${page}`),
    },
  };
}

export interface BrowseFilters {
  minAge?: number;
  maxAge?: number;
  city?: string;
  gotra?: string;
  manglik?: string;
  maritalStatus?: string;
}

export type RequestState =
  | "none"
  | "sent"
  | "received"
  | "connected"
  | "declined_by_them"
  | "declined_by_me";

export interface MemberCard {
  id: string;
  memberCode: string;
  firstName: string;
  gender: "male" | "female";
  age: number;
  heightCm?: number;
  maritalStatus?: string;
  manglik?: string;
  education?: string;
  occupation?: string;
  city?: string;
  nativePlace?: string;
  gotra?: string;
  primaryPhotoId?: string;
  shortlisted?: boolean;
  state?: RequestState;
}

export interface MemberView extends MemberCard {
  tier: 1 | 2;
  state: RequestState;
  requestId?: string;
  shortlisted: boolean;
  /** देखने वाले और इस प्रोफ़ाइल का गोत्र एक है */
  sameGotra?: boolean;
  rashi?: string;
  nakshatra?: string;
  about?: string;
  photoIds: string[];
  hasKundli?: boolean;
  /** सिर्फ़ tier 2 पर */
  data?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  text: string;
  mine: boolean;
  createdAt: string;
  read: boolean;
}

export interface ChatItem {
  /** स्वीकार हुई रिक्वेस्ट का id */
  id: string;
  profile: MemberCard;
  lastMessage?: ChatMessage;
  unread: number;
}

export interface RequestEntry {
  id: string;
  direction: "sent" | "received";
  status: "pending" | "accepted" | "declined";
  at: string;
  profile: MemberCard;
}

export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface NotificationItem {
  id: string;
  type: string;
  data: Record<string, unknown>;
  createdAt: string;
  read: boolean;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminStats {
  accounts: number;
  newThisWeek: number;
  profilesByStatus: Partial<Record<ProfileStatus, number>>;
  activeByGender: Partial<Record<"male" | "female", number>>;
  reportedProfiles: number;
  overThreshold: number;
  reportThreshold: number;
}

export interface AdminProfile {
  id: string;
  memberCode: string;
  firstName: string;
  gender: "male" | "female";
  dob: string;
  city?: string;
  gotra?: string;
  status: ProfileStatus;
  createdAt: string;
  createdByAdmin: boolean;
  moderation?: { kind: "admin" | "account_blocked"; at: string; reason?: string };
  openReports: number;
  managers: {
    accountId: string;
    relation: Relation;
    name?: string;
    mobile?: string;
    email?: string;
    status?: "active" | "blocked";
  }[];
}

export interface ReportEntry {
  reason: ReportReason;
  note?: string;
  /** चैट के संदेश की Report हो तो वो संदेश */
  messageText?: string;
  createdAt: string;
  reporter?: string;
  status?: string;
}

export interface ReportGroup {
  profile: AdminProfile;
  count: number;
  overThreshold: boolean;
  reports: ReportEntry[];
}

export interface AdminProfileDetail extends AdminProfile {
  detail: ProfileDetail;
  createdByAdminName?: string;
  reports: ReportEntry[];
}

export interface AdminAccount {
  accountId: string;
  name: string;
  mobile?: string;
  email?: string;
  role: AdminRole;
  status: "active" | "blocked";
}

export interface AuditItem {
  id: string;
  at: string;
  actor?: string;
  action: string;
  targetType: string;
  targetId: string;
  target?: string;
  meta?: Record<string, unknown>;
}

export type Api = ReturnType<typeof createApi>;

/** Firebase (Google / Email-Password) की ग़लतियाँ, सदस्य की भाषा में */
export function firebaseErrorMessage(code: string | undefined): string {
  if (code?.startsWith("auth/api-key-not-valid") || code === "auth/invalid-api-key") {
    return "Firebase की सेटिंग (API key) ग़लत है। .env के मान दोबारा जाँचें (docs/FIREBASE.md)।";
  }
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email या पासवर्ड ग़लत है। नया खाता बनाना हो तो \"नया खाता\" चुनें।";
    case "auth/email-already-in-use":
      return "इस email से खाता पहले से है। \"अंदर आएँ\" चुनकर पासवर्ड डालें (भूल गए हों तो \"पासवर्ड भूल गए?\")।";
    case "auth/weak-password":
      return "पासवर्ड कम से कम 8 अक्षर का रखें।";
    case "auth/invalid-email":
      return "सही email लिखें।";
    case "auth/too-many-requests":
      return "बहुत बार कोशिश हुई। थोड़ी देर बाद फिर करें।";
    case "auth/network-request-failed":
      return "इंटरनेट नहीं मिल रहा। जाँचकर दोबारा कोशिश करें।";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return "Google वाली खिड़की बंद हो गई। दोबारा दबाएँ।";
    case "auth/popup-blocked":
      return "Browser ने Google वाली खिड़की रोक दी। Pop-up की अनुमति देकर दोबारा दबाएँ।";
    case "auth/unauthorized-domain":
      return "ये वेबसाइट का पता Firebase में जोड़ा नहीं गया है (Authorized domains)।";
    case "auth/operation-not-allowed":
      return "Firebase में ये लॉगिन तरीक़ा चालू नहीं है (Sign-in method में चालू करें)।";
    default:
      return "लॉगिन नहीं हो पाया। दोबारा कोशिश करें।";
  }
}
