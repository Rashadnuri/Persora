import "server-only";
import { z } from "zod";
import { AppError } from "./http/errors";

/**
 * Server configuration. Every value comes from the environment (never from code); nothing here is
 * ever sent to the browser. When a required value is missing the API answers 503
 * BACKEND_NOT_CONFIGURED instead of pretending to work.
 */
const schema = z.object({
  /** Postgres URL for the `presora_app` login role (no BYPASSRLS). Never the service-role/superuser URL. */
  DATABASE_URL: z.string().url(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  /** e.g. https://<project>.supabase.co */
  SUPABASE_URL: z.string().url(),
  /** Publishable (anon) key: used only for Supabase Auth calls on behalf of the user. */
  SUPABASE_ANON_KEY: z.string().min(20),
  /** Legacy HS256 JWT secret. If absent, tokens are verified against the project's JWKS. */
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
  /**
   * Service-role key, used ONLY to mint short-lived signed Storage URLs after the database has
   * authorised the caller (public.can_access_object). Optional: file endpoints answer 503 without it.
   */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  /** Canonical origin used in auth e-mail links, e.g. https://presora.az */
  APP_URL: z.string().url(),
  /** Number of trusted reverse proxies in front of the app (for client IP extraction). */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Log names only — never values.
    console.error("[env] backend not configured:", parsed.error.issues.map((i) => i.path.join(".")).join(", "));
    throw new AppError("BACKEND_NOT_CONFIGURED", "The backend is not configured on this deployment.");
  }
  cached = parsed.data;
  return cached;
}

/**
 * True when every required server variable is present. Used to switch the public marketplace to its
 * clearly labelled static demo data while no database is connected; never logs or exposes values.
 */
export function isBackendConfigured(): boolean {
  return schema.safeParse(process.env).success;
}

/** Test hook: forget the cached configuration. */
export function resetEnvCache() {
  cached = null;
}
