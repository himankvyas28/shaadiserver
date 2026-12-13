import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

/** Firebase से लॉगिन हुए व्यक्ति की जाँची हुई जानकारी */
export interface FirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  /** "google.com" या "password" */
  provider: string;
}

export type FirebaseVerifier = (idToken: string) => Promise<FirebaseUser>;

// Google की सार्वजनिक keys: इनसे Firebase के token की असलियत जाँचते हैं (कोई गुप्त key नहीं चाहिए)
const GOOGLE_KEYS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

export class InvalidFirebaseToken extends Error {}

/**
 * Firebase ID token जाँचता है: Google का sign, हमारा project, समय सीमा।
 * keys बाहर से दी जा सकती हैं (tests में अपनी नक़ली keys)।
 */
export function createFirebaseVerifier(projectId: string, keys?: JWTVerifyGetKey): FirebaseVerifier {
  const getKey = keys ?? createRemoteJWKSet(new URL(GOOGLE_KEYS_URL));
  return async (idToken) => {
    let payload;
    try {
      ({ payload } = await jwtVerify(idToken, getKey, {
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
        algorithms: ["RS256"],
        clockTolerance: 30,
      }));
    } catch {
      throw new InvalidFirebaseToken("token सही नहीं");
    }
    const firebase = payload.firebase as { sign_in_provider?: string } | undefined;
    if (!payload.sub || typeof payload.email !== "string") throw new InvalidFirebaseToken("email नहीं");
    return {
      uid: payload.sub,
      email: payload.email.trim().toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === "string" ? payload.name : undefined,
      provider: firebase?.sign_in_provider ?? "unknown",
    };
  };
}
