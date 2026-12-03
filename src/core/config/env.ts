import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalNonEmptyString = z.preprocess(emptyToUndefined, z.string().min(1).optional());

const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: optionalUrl,
  DATABASE_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (val) => val.startsWith("postgres://") || val.startsWith("postgresql://"),
        "DATABASE_URL must start with postgres:// or postgresql://"
      )
      .optional()
  ),
  AUTH_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().min(16, "AUTH_SECRET must be at least 16 characters").optional()
  ),
  AUTH_GITHUB_ID: optionalNonEmptyString,
  AUTH_GITHUB_SECRET: optionalNonEmptyString,
  AUTH_GOOGLE_ID: optionalNonEmptyString,
  AUTH_GOOGLE_SECRET: optionalNonEmptyString,
  TWELVEDATA_KEY: optionalNonEmptyString,
  VERCEL_REGION: optionalNonEmptyString,
  VERCEL_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "preview", "production"]).optional()
  ),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
