import "dotenv/config";
import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optionalUrl = (value: unknown) => {
  const normalized = emptyToUndefined(value);
  if (typeof normalized !== "string") return normalized;
  try {
    return new URL(normalized).toString().replace(/\/$/, "");
  } catch {
    return undefined;
  }
};

const envSchema = z.object({
  TORBOX_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  TMDB_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(7000),
  BASE_URL: z.preprocess(optionalUrl, z.string().url().optional()),
  CACHE_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  NODE_ENV: z.string().default("development"),
  REFRESH_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  ADMIN_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  STREAM_PROXY_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  USE_FIXTURES: z
    .string()
    .optional()
    .transform((value) => value !== "false")
});

export const env = envSchema.parse(process.env);

export const baseUrl = env.BASE_URL ?? `http://localhost:${env.PORT}`;
