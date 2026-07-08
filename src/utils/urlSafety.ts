/**
 * Helpers for handling private TorBox download URLs without leaking secrets into logs,
 * debug output, or copy summaries.
 */

const SECRET_PARAMS = ["token", "apikey", "api_key", "sig", "signature", "password"];

const secretParamPattern = new RegExp(`([?&](?:${SECRET_PARAMS.join("|").replace("api_key", "api_?key")})=)[^&#]+`, "gi");

/** Redact secret query params from a URL for safe logging, leaving host/path/other params intact. */
export const sanitizeStreamUrl = (url: string): string => url.replace(secretParamPattern, "$1[redacted]");

/** Log-safe host of a URL, or "unknown-host" if it cannot be parsed. */
export const safeHost = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return "unknown-host";
  }
};

export type TokenClassification = "raw-api-key" | "api-key-like" | "cdn-signature-like" | "no-token" | "unknown";

const CREDENTIAL_PARAMS = ["token", "api_key", "apikey", "key", "auth", "access_token", "password"];

/** Pull out any credential-looking query values from a URL, without exposing them elsewhere. */
const extractCredentialValues = (url: string): string[] => {
  const values: string[] = [];
  try {
    const parsed = new URL(url);
    for (const name of CREDENTIAL_PARAMS) {
      const value = parsed.searchParams.get(name);
      if (value) values.push(value);
    }
  } catch {
    for (const name of CREDENTIAL_PARAMS) {
      const match = new RegExp(`[?&]${name}=([^&#]+)`, "i").exec(url);
      if (match?.[1]) values.push(decodeURIComponent(match[1]));
    }
  }
  return values;
};

// Same character class + similar length to the real key, and no signature/JWT punctuation.
const looksLikeApiKeyShape = (token: string, apiKey: string): boolean =>
  /^[A-Za-z0-9]+$/.test(apiKey) && /^[A-Za-z0-9]+$/.test(token) && token.length >= 20 && Math.abs(token.length - apiKey.length) <= 4;

// CDN signatures typically carry punctuation (JWT dots, dashed/underscored segments) or are long hex blobs.
const looksLikeSignature = (token: string): boolean => /[._-]/.test(token) || /^[A-Fa-f0-9]{32,}$/.test(token) || token.length > 80;

/**
 * Classify the credential in a TorBox download URL WITHOUT exposing it:
 * - "raw-api-key": a credential value equals the account API key, or the key appears in the URL (leak).
 * - "api-key-like": a credential strongly matches the API key's shape (length + character class).
 * - "cdn-signature-like": an opaque per-link signature that is not the API key (direct is acceptable).
 * - "no-token": no recognizable credential param.
 * - "unknown": a credential is present but does not match any known pattern.
 */
export const classifyTorBoxToken = (url: string, apiKey?: string): TokenClassification => {
  const key = (apiKey ?? "").trim();
  // A raw key anywhere in the URL (path or query) is a leak, regardless of param names.
  if (key.length >= 12 && url.includes(key)) return "raw-api-key";
  const values = extractCredentialValues(url);
  if (values.length === 0) return "no-token";
  if (key.length >= 8 && values.some((value) => value === key)) return "raw-api-key";
  if (key.length >= 8 && values.some((value) => value !== key && looksLikeApiKeyShape(value, key))) return "api-key-like";
  if (values.some((value) => looksLikeSignature(value))) return "cdn-signature-like";
  return "unknown";
};

/** Whether a classification requires routing through the BoxShelf proxy to avoid a credential leak. */
export const requiresProxy = (classification: TokenClassification): boolean =>
  classification === "raw-api-key" || classification === "api-key-like";
