/**
 * Test configuration. Values are LOCAL TEST placeholders — no real project, key or credential.
 * SUPABASE_URL points at a closed local port: anything that would reach Supabase Auth/Storage
 * fails (and must fail visibly), so no test can pass on a fabricated upstream response.
 */
process.env.SUPABASE_URL = "http://127.0.0.1:59999";
process.env.SUPABASE_ANON_KEY = "test-anon-key-local-placeholder";
process.env.SUPABASE_JWT_SECRET = "test-jwt-secret-local-only-0123456789abcdef";
process.env.APP_URL = "http://localhost:3000";
process.env.TRUSTED_PROXY_HOPS = "1";
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://presora_app:local-test-only@127.0.0.1:5432/presora_test";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
