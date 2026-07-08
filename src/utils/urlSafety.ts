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

/**
 * Classify the auth token in a TorBox download URL WITHOUT exposing it:
 * - "raw-api-key": the URL embeds the account API key verbatim (a real leak → prefer proxy mode).
 * - "cdn-signature": an opaque per-link token that is not the API key (direct mode is acceptable).
 * - "none": no recognizable token param.
 */
export const classifyTorBoxToken = (url: string, apiKey?: string): "raw-api-key" | "cdn-signature" | "none" => {
  let token: string | null = null;
  try {
    token = new URL(url).searchParams.get("token");
  } catch {
    token = /[?&]token=([^&]+)/.exec(url)?.[1] ?? null;
  }
  if (!token) return "none";
  if (apiKey && apiKey.length > 0 && (token === apiKey || token.includes(apiKey) || url.includes(apiKey))) return "raw-api-key";
  return "cdn-signature";
};
