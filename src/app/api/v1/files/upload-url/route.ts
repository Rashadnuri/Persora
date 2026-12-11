import { readJson, route } from "@/server/http/handler";
import { created } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import { createUploadUrl } from "@/server/services/storage";
import { uploadUrlBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/files/upload-url — validates bucket, MIME type and size, generates an unguessable
 * object name, checks write access in the database, then returns a one-time signed upload URL.
 */
export const POST = route(async ({ req, db, requestId }) => {
  const body = await readJson(req, uploadUrlBody);
  return created(await createUploadUrl(db, body), requestId);
}, { rateLimit: RATE_LIMITS.fileUrl });
