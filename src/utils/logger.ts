const redact = (value: string): string =>
  value
    .replace(/(token=)[^&\s]+/gi, "$1[redacted]")
    .replace(/(api[_-]?key["']?\s*[:=]\s*["']?)[^"',\s]+/gi, "$1[redacted]");

export const logger = {
  info(message: string, meta?: unknown) {
    console.log(message, meta ? redact(JSON.stringify(meta)) : "");
  },
  warn(message: string, meta?: unknown) {
    console.warn(message, meta ? redact(JSON.stringify(meta)) : "");
  },
  error(message: string, error?: unknown) {
    const text = error instanceof Error ? error.message : JSON.stringify(error);
    console.error(message, text ? redact(text) : "");
  }
};
