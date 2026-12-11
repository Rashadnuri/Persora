import { readQuery, route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import { createDownloadUrl } from "@/server/services/storage";
import { downloadUrlQuery } from "@/server/validation/schemas";

/** GET /api/v1/files/download-url?bucket&path — 60-second signed URL after a database access check. */
export const GET = route(async ({ req, db }) => {
  const q = readQuery(req, downloadUrlQuery);
  return ok(await createDownloadUrl(db, q.bucket, q.path));
}, { rateLimit: RATE_LIMITS.fileUrl });
