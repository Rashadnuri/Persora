import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Tx } from "../db/client";
import { getEnv } from "../env";
import { AppError } from "../http/errors";
import { ALLOWED_UPLOAD_TYPES, BUCKET_MAX_BYTES, BUCKET_MIME, type Bucket } from "../validation/schemas";

const DOWNLOAD_TTL_SECONDS = 60;
const PUBLIC_BUCKETS: ReadonlySet<Bucket> = new Set(["listing-media"]);

/**
 * Storage signer. The service-role key is used ONLY after the database has authorised the caller
 * for this exact object (public.can_access_object runs as the caller under RLS) — it never
 * decides access itself. Private objects are only ever exposed through 60-second signed URLs.
 */
export interface StorageSigner {
  signDownload(bucket: Bucket, path: string, ttlSeconds: number): Promise<string | null>;
  signUpload(bucket: Bucket, path: string): Promise<{ signedUrl: string; token: string }>;
  publicUrl(bucket: Bucket, path: string): string;
}

let signer: StorageSigner | null = null;

function supabaseSigner(): StorageSigner {
  const env = getEnv();
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError("BACKEND_NOT_CONFIGURED", "File storage is not configured on this deployment.");
  }
  const admin: SupabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return {
    async signDownload(bucket, path, ttl) {
      const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, ttl);
      if (error) {
        if (/not.?found/i.test(error.message)) return null;
        throw new AppError("UPSTREAM_UNAVAILABLE", "File storage is temporarily unavailable.");
      }
      return data.signedUrl;
    },
    async signUpload(bucket, path) {
      const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(path);
      if (error || !data) throw new AppError("UPSTREAM_UNAVAILABLE", "File storage is temporarily unavailable.");
      return { signedUrl: data.signedUrl, token: data.token };
    },
    publicUrl(bucket, path) {
      return admin.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
  };
}

function getSigner(): StorageSigner {
  signer ??= supabaseSigner();
  return signer;
}

/** Tests replace the external Storage API with a double; authorisation still runs in Postgres. */
export function setStorageSignerForTesting(s: StorageSigner | null) {
  signer = s;
}

async function canAccess(tx: Tx, bucket: Bucket, path: string, action: "read" | "write") {
  const [row] = await tx<{ ok: boolean }[]>`select public.can_access_object(${bucket}, ${path}, ${action}) as ok`;
  return row?.ok === true;
}

export async function createDownloadUrl(db: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>, bucket: Bucket, path: string) {
  const allowed = await db((tx) => canAccess(tx, bucket, path, "read"));
  // Unauthorised and non-existent look identical: no existence oracle for guessed paths.
  if (!allowed) throw new AppError("NOT_FOUND", "File not found.");
  const s = getSigner();
  if (PUBLIC_BUCKETS.has(bucket)) return { url: s.publicUrl(bucket, path), expiresInSeconds: null };
  const url = await s.signDownload(bucket, path, DOWNLOAD_TTL_SECONDS);
  if (!url) throw new AppError("NOT_FOUND", "File not found.");
  return { url, expiresInSeconds: DOWNLOAD_TTL_SECONDS };
}

export async function createUploadUrl(db: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>, input: {
  bucket: Bucket; folder: string; contentType: string; byteSize: number;
}) {
  if (!BUCKET_MIME[input.bucket].includes(input.contentType)) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", `This file type is not accepted in ${input.bucket}.`);
  }
  if (input.byteSize > BUCKET_MAX_BYTES[input.bucket]) {
    throw new AppError("PAYLOAD_TOO_LARGE", "The file is too large.");
  }
  // The server chooses the file name: a random uuid keeps private paths unguessable.
  const path = `${input.folder}/${crypto.randomUUID()}.${ALLOWED_UPLOAD_TYPES[input.contentType]}`;
  const allowed = await db((tx) => canAccess(tx, input.bucket, path, "write"));
  if (!allowed) throw new AppError("FORBIDDEN", "You cannot upload to this location.");
  const { signedUrl, token } = await getSigner().signUpload(input.bucket, path);
  return { bucket: input.bucket, path, signedUrl, token, contentType: input.contentType };
}
