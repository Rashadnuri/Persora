/**
 * Application errors and the mapping from PostgreSQL errors (raised by RLS, constraints and the
 * BH_* convention used in SQL functions) to stable API error codes.
 */
export const ERROR_STATUS = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  EMAIL_NOT_VERIFIED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  BUSINESS_RULE: 422,
  INTERNAL: 500,
  BACKEND_NOT_CONFIGURED: 503,
  UPSTREAM_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;

  constructor(code: ErrorCode, message: string, details?: unknown, headers?: Record<string, string>) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.details = details;
    this.headers = headers;
  }
}

/** Shape of errors thrown by the `postgres` driver. */
interface PgErrorLike {
  code?: string;
  message?: string;
  detail?: string;
  constraint_name?: string;
}

function isPgError(e: unknown): e is PgErrorLike {
  return typeof e === "object" && e !== null && "code" in e && typeof (e as PgErrorLike).code === "string"
    && /^[0-9A-Z]{5}$/.test((e as PgErrorLike).code!);
}

/** BH_* messages raised by SQL functions => API code. Anything else with P0001 is a business rule. */
const BH_CODES: Record<string, ErrorCode> = {
  BH_NOT_FOUND: "NOT_FOUND",
  BH_FORBIDDEN: "FORBIDDEN",
  BH_VALIDATION: "VALIDATION_FAILED",
  BH_RANGE_INVALID: "VALIDATION_FAILED",
  BH_SLUG_TAKEN: "CONFLICT",
  BH_ENROLLMENT_OVERLAP: "CONFLICT",
  BH_EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
  BH_ORGANIZATION_NOT_VERIFIED: "FORBIDDEN",
  BH_MFA_REQUIRED: "FORBIDDEN",
  BH_UNAUTHENTICATED: "UNAUTHENTICATED",
  BH_DELETE_FORBIDDEN: "FORBIDDEN",
  BH_SELF_ROLE_CHANGE: "FORBIDDEN",
  BH_CLASSROOM_FULL: "CONFLICT",
  BH_GUARDIAN_ALREADY_LINKED: "CONFLICT",
  BH_INVOICE_ALREADY_ISSUED: "CONFLICT",
  BH_REASON_REQUIRED: "VALIDATION_FAILED",
  BH_AMOUNT_MUST_BE_POSITIVE: "VALIDATION_FAILED",
  BH_DATE_IN_FUTURE: "VALIDATION_FAILED",
  BH_STATUS_INVALID: "VALIDATION_FAILED",
  BH_CHILD_NOT_IN_CLASSROOM: "VALIDATION_FAILED",
  BH_CONSENT_REQUIRED: "VALIDATION_FAILED",
  BH_NOT_AN_APPLICATION: "VALIDATION_FAILED",
  BH_INQUIRY_CLOSED: "CONFLICT",
  BH_VERIFICATION_PENDING: "CONFLICT",
  BH_REVIEW_NOT_VERIFIED: "FORBIDDEN",
};

/**
 * Converts any thrown value into an AppError. Raw database messages are only passed through for
 * deliberate, user-facing business-rule exceptions (P0001) — never for internal errors.
 */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (isPgError(e)) {
    const msg = e.message ?? "";
    const bh = /^BH_[A-Z_]+/.exec(msg)?.[0];
    if (bh) {
      const code = BH_CODES[bh] ?? (e.code === "42501" ? "FORBIDDEN" : "BUSINESS_RULE");
      // `rule` is the stable machine-readable reason clients can switch on (e.g. BH_ALLOCATION_EXCEEDS_BALANCE)
      return new AppError(code, humanize(bh), e.detail ? { rule: bh, reason: e.detail } : { rule: bh });
    }
    switch (e.code) {
      case "42501": // insufficient_privilege: RLS or explicit refusal
        return new AppError("FORBIDDEN", "You do not have permission to perform this action.");
      case "23505":
        return new AppError("CONFLICT", "A record with the same unique values already exists.",
          e.constraint_name ? { constraint: e.constraint_name } : undefined);
      case "23503":
        return new AppError("VALIDATION_FAILED", "A referenced record does not exist or is not accessible.");
      case "23514":
      case "22P02":
      case "22007":
      case "22008":
      case "22003":
        return new AppError("VALIDATION_FAILED", "The request contains invalid values.");
      case "23P01":
        return new AppError("CONFLICT", "This overlaps with an existing record.");
      case "40001":
      case "40P01":
        return new AppError("CONFLICT", "The record was changed concurrently. Retry the request.");
      case "P0001":
        // deliberate, user-facing exceptions raised by our own SQL functions
        return new AppError("BUSINESS_RULE", msg.slice(0, 300));
      case "08000": case "08003": case "08006": case "57P01": case "53300":
        return new AppError("UPSTREAM_UNAVAILABLE", "The database is temporarily unavailable.");
    }
  }
  return new AppError("INTERNAL", "An unexpected error occurred.");
}

function humanize(bh: string): string {
  switch (bh) {
    case "BH_NOT_FOUND": return "The requested record was not found.";
    case "BH_FORBIDDEN": return "You do not have permission to perform this action.";
    case "BH_SLUG_TAKEN": return "This address is already taken.";
    case "BH_ENROLLMENT_OVERLAP": return "The child already has an overlapping enrollment.";
    case "BH_EMAIL_NOT_VERIFIED": return "Verify your e-mail address first.";
    case "BH_MFA_REQUIRED": return "This action requires two-factor authentication.";
    case "BH_LAST_OWNER": return "The organization must keep at least one owner.";
    case "BH_ALLOCATION_EXCEEDS_BALANCE": return "The allocation exceeds the invoice balance.";
    case "BH_ALLOCATION_EXCEEDS_PAYMENT": return "The allocation exceeds the unallocated payment amount.";
    default: return bh.replace(/^BH_/, "").toLowerCase().replace(/_/g, " ");
  }
}
