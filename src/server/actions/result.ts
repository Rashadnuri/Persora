import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { headers } from "next/headers";
import { toAppError } from "../http/errors";
import { clientIp, enforceRateLimit, type RateLimitRule } from "../http/rate-limit";
import { getEnv } from "../env";

export type ActionState = { ok: boolean; message: string; fields?: Record<string, string>; at?: number } | null;

/** User-facing (Azerbaijani) text for the stable BH_* rules and API codes. */
const RULE_TEXT: Record<string, string> = {
  BH_NOT_FOUND: "Qeyd tapılmadı və ya ona baxmaq icazəniz yoxdur.",
  BH_FORBIDDEN: "Bu əməliyyat üçün icazəniz yoxdur.",
  BH_UNAUTHENTICATED: "Davam etmək üçün hesabınıza daxil olun.",
  BH_EMAIL_NOT_VERIFIED: "Əvvəlcə e-poçt ünvanınızı təsdiqləyin.",
  BH_MFA_REQUIRED: "Bu əməliyyat iki mərhələli təsdiq tələb edir.",
  BH_VALIDATION: "Daxil edilən məlumatları yoxlayın.",
  BH_RANGE_INVALID: "Tarix aralığı yanlışdır.",
  BH_SLUG_TAKEN: "Bu ünvan artıq istifadə olunur.",
  BH_CONSENT_REQUIRED: "Əlaqə məlumatlarınızın bağça ilə paylaşılmasına razılıq verin.",
  BH_INQUIRY_CLOSED: "Bu müraciət artıq bağlanıb.",
  BH_NOT_AN_APPLICATION: "Yalnız qeydiyyat müraciəti qəbul edilə bilər.",
  BH_CLASSROOM_FULL: "Qrupda boş yer yoxdur.",
  BH_ENROLLMENT_OVERLAP: "Uşağın bu tarixlərdə başqa aktiv qeydiyyatı var.",
  BH_FEE_PLAN_INVALID: "Ödəniş planı yanlışdır.",
  BH_REVIEW_NOT_VERIFIED: "Rəy yalnız bu bağçada qeydiyyatı olan ailələr tərəfindən yazıla bilər.",
  BH_VERIFICATION_PENDING: "Yoxlama sorğunuz artıq baxılır.",
  BH_REASON_REQUIRED: "Səbəb göstərin.",
  BH_STATUS_INVALID: "Bu status keçidi mümkün deyil.",
  BH_SELF_ROLE_CHANGE: "Öz rolunuzu dəyişə bilməzsiniz.",
  BH_LAST_OWNER: "Təşkilatın ən azı bir sahibi qalmalıdır.",
  BH_GUARDIAN_ALREADY_LINKED: "Bu valideyn artıq uşağa bağlıdır.",
  BH_CHILD_NOT_IN_CLASSROOM: "Uşaq həmin tarixdə bu qrupda qeydiyyatda deyil.",
  BH_DATE_IN_FUTURE: "Gələcək tarix üçün qeyd aparmaq olmaz.",
  BH_INVOICE_ALREADY_ISSUED: "Hesab artıq təqdim edilib.",
  BH_INVOICE_IMMUTABLE: "Təqdim edilmiş hesab dəyişdirilə bilməz.",
  BH_INVOICE_HAS_PAYMENTS: "Ödənişi olan hesab ləğv edilə bilməz.",
  BH_INVOICE_NOT_ISSUED: "Hesab hələ təqdim edilməyib.",
  BH_INVOICE_VOID_FINAL: "Ləğv edilmiş hesab bərpa olunmur.",
  BH_AMOUNT_MUST_BE_POSITIVE: "Məbləğ müsbət olmalıdır.",
  BH_DISCOUNT_MUST_BE_NEGATIVE: "Endirim sətri mənfi olmalıdır.",
  BH_ALLOCATION_EXCEEDS_BALANCE: "Bölgü hesabın qalığını aşır.",
  BH_ALLOCATION_EXCEEDS_PAYMENT: "Bölgü ödəniş məbləğini aşır.",
  BH_CURRENCY_MISMATCH: "Valyuta uyğun gəlmir.",
  BH_PAYMENT_METHOD_INVALID: "Ödəniş üsulu yanlışdır.",
  BH_PAYMENT_NOT_PENDING: "Ödəniş artıq emal olunub.",
  BH_PAYMENT_TRANSITION_INVALID: "Bu ödəniş statusu dəyişdirilə bilməz.",
  BH_TOO_MANY_PENDING_ORGANIZATIONS: "Yoxlamada olan təşkilatlarınızın sayı limitə çatıb.",
  BH_INVITATION_INVALID: "Dəvət etibarsızdır.",
  BH_INVITATION_EXPIRED: "Dəvətin müddəti bitib.",
  BH_INVITATION_NOT_PENDING: "Dəvət artıq istifadə olunub və ya ləğv edilib.",
  BH_INVITATION_ADDRESS_MISMATCH: "Dəvət başqa e-poçt ünvanına göndərilib.",
};

const CODE_TEXT: Record<string, string> = {
  UNAUTHENTICATED: "Sessiyanın vaxtı bitib. Yenidən daxil olun.",
  FORBIDDEN: "Bu əməliyyat üçün icazəniz yoxdur.",
  NOT_FOUND: "Qeyd tapılmadı.",
  CONFLICT: "Bu məlumat artıq mövcuddur və ya başqa qeydlə üst-üstə düşür.",
  VALIDATION_FAILED: "Daxil edilən məlumatları yoxlayın.",
  RATE_LIMITED: "Çox sayda cəhd. Bir az sonra yenidən yoxlayın.",
  UPSTREAM_UNAVAILABLE: "Xidmət müvəqqəti əlçatan deyil. Bir az sonra yenidən yoxlayın.",
  BACKEND_NOT_CONFIGURED: "Server konfiqurasiya olunmayıb.",
};

export function messageFor(e: unknown): string {
  const err = toAppError(e);
  const rule = (err.details as { rule?: string } | undefined)?.rule;
  if (rule && RULE_TEXT[rule]) return RULE_TEXT[rule]!;
  return CODE_TEXT[err.code] ?? "Gözlənilməz xəta baş verdi. Yenidən cəhd edin.";
}

/**
 * Runs a Server Action body and turns every failure into a user-facing message. Errors are never
 * swallowed into a fake success; redirects (navigation) are re-thrown for Next.js to handle.
 */
export async function runAction(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const msg = await fn();
    return { ok: true, message: msg ?? "Yadda saxlanıldı.", at: Date.now() };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof z.ZodError) {
      const fields: Record<string, string> = {};
      for (const i of e.issues) fields[String(i.path[0] ?? "_")] ??= i.message;
      return { ok: false, message: "Formadakı xətaları düzəldin.", fields, at: Date.now() };
    }
    const err = toAppError(e);
    if (err.code === "INTERNAL") console.error("[action]", e);
    return { ok: false, message: messageFor(err), at: Date.now() };
  }
}

/** FormData helpers: empty strings become undefined so optional zod fields work. */
export function formObject(fd: FormData): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[] | undefined> = {};
  for (const key of new Set(fd.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const all = fd.getAll(key).filter((v): v is string => typeof v === "string").map((v) => v.trim());
    const vals = all.filter((v) => v !== "");
    out[key] = vals.length === 0 ? undefined : vals.length === 1 && all.length === 1 ? vals[0] : vals;
  }
  return out;
}

/** Rate limit a Server Action per client IP (and optionally per user). */
export async function limitAction(rule: RateLimitRule, userId?: string | null) {
  const ip = clientIp(await headers(), getEnv().TRUSTED_PROXY_HOPS);
  await enforceRateLimit(rule, userId ? `u:${userId}` : `ip:${ip}`);
}
