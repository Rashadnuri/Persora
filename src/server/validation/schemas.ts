import { z } from "zod";
import { pageQuery, sortParam } from "../http/pagination";
import { currency, id, isoDate, minorAmount, optionalText, positiveMinor, reason } from "./common";

// ---------------------------------------------------------------- auth
const password = z.string().min(10, "use at least 10 characters").max(128);
const email = z.email().max(320).transform((v) => v.toLowerCase());

export const signUpBody = z.object({
  email,
  password,
  fullName: z.string().trim().min(2).max(120),
  /** Only "/"-relative paths: prevents open redirects through auth e-mails. */
  next: z.string().regex(/^\/(?!\/)[\w\-./?=&%]*$/).max(200).optional(),
});
export const signInBody = z.object({ email, password: z.string().min(1).max(128) });
export const passwordResetBody = z.object({ email });
export const passwordUpdateBody = z.object({ password });

// ---------------------------------------------------------------- organizations & access
export const createOrganizationBody = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "lowercase letters, digits and dashes"),
  displayName: z.string().trim().min(2).max(120),
  branchName: z.string().trim().min(2).max(120),
  cityId: z.number().int().positive().optional(),
  districtId: z.number().int().positive().optional(),
});

export const orgRole = z.enum(["owner", "admin", "branch_manager", "admissions", "accountant", "teacher", "assistant"]);

export const createInvitationBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("staff"),
    email: email.optional(),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/).optional(),
    role: orgRole,
    branchId: id.optional(),
    teacherId: id.optional(),
  }),
  z.object({
    kind: z.literal("guardian"),
    email: email.optional(),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/).optional(),
    guardianId: id,
  }),
]).refine((b) => b.email || b.phone, { message: "an e-mail or phone number is required", path: ["email"] });

export const acceptInvitationBody = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/, "invalid invitation token") });

export const assignRoleBody = z.object({ role: orgRole, branchId: id.optional() });

// ---------------------------------------------------------------- children
export const childStatus = z.enum(["applicant", "active", "graduated", "withdrawn"]);

export const listChildrenQuery = z.object({
  ...pageQuery,
  status: childStatus.optional(),
  branchId: id.optional(),
  classroomId: id.optional(),
  sort: sortParam(["last_name", "first_name", "birth_date", "created_at"] as const, "last_name"),
});

export const createChildBody = z.object({
  branchId: id,
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  patronymic: optionalText(80),
  birthDate: isoDate,
  gender: z.enum(["female", "male"]).optional(),
  status: childStatus.default("applicant"),
});

export const updateChildBody = createChildBody.omit({ branchId: true }).partial()
  .refine((b) => Object.keys(b).length > 0, { message: "nothing to update" });

export const enrollChildBody = z.object({ classroomId: id, feePlanId: id.optional(), startsOn: isoDate });

// ---------------------------------------------------------------- attendance
export const attendanceStatus = z.enum(["present", "absent", "late", "excused", "sick"]);
export const attendanceQuery = z.object({ date: isoDate });
export const attendanceBody = z.object({
  date: isoDate,
  records: z.array(z.object({
    childId: id,
    status: attendanceStatus,
    note: optionalText(300),
  })).min(1).max(60),
});

// ---------------------------------------------------------------- finance
export const invoiceStatusFilter = z.enum(["draft", "open", "partially_paid", "overdue", "paid", "void"]);

export const listInvoicesQuery = z.object({
  ...pageQuery,
  status: invoiceStatusFilter.optional(),
  childId: id.optional(),
  branchId: id.optional(),
  dueFrom: isoDate.optional(),
  dueTo: isoDate.optional(),
  sort: sortParam(["due_date", "issue_date", "total_minor", "balance_minor", "number", "created_at"] as const, "-created_at"),
});

export const invoiceLineBody = z.object({
  kind: z.enum(["tuition", "fee", "discount", "late_fee", "adjustment"]),
  description: z.string().trim().min(1).max(200),
  /** decimal quantities as strings (e.g. "1.5") to avoid binary floating point */
  quantity: z.union([z.string().regex(/^\d{1,6}(\.\d{1,3})?$/), z.number().int().positive()]).default("1").transform(String),
  unitAmountMinor: minorAmount,
  feePlanId: id.optional(),
  discountId: id.optional(),
});

export const createInvoiceBody = z.object({
  childId: id,
  periodStart: isoDate.optional(),
  periodEnd: isoDate.optional(),
  dueDate: isoDate.optional(),
  notes: optionalText(500),
  lines: z.array(invoiceLineBody).max(50).default([]),
  /** issue immediately after creating (assigns the gapless number) */
  issue: z.boolean().default(false),
});

export const voidBody = z.object({ reason });

export const generateInvoicesBody = z.object({
  /** first day of the billing month */
  period: isoDate.refine((d) => d.endsWith("-01"), "period must be the first day of a month"),
  branchId: id.optional(),
  issue: z.boolean().default(false),
});

export const lateFeesBody = z.object({ asOf: isoDate });

const allocation = z.object({ invoiceId: id, amountMinor: positiveMinor });

export const recordPaymentBody = z.object({
  branchId: id,
  childId: id.optional(),
  payerGuardianId: id.optional(),
  methodId: id,
  amountMinor: positiveMinor,
  currency: currency.optional(),
  paidOn: isoDate,
  reference: optionalText(120),
  allocations: z.array(allocation).max(24).default([]),
  /** idempotency: resubmitting the same key returns the first payment */
  requestKey: id.optional(),
}).refine((b) => b.allocations.reduce((s, a) => s + a.amountMinor, 0) <= b.amountMinor,
  { message: "allocations exceed the payment amount", path: ["allocations"] });

export const reportPaymentBody = z.object({
  childId: id,
  methodId: id,
  amountMinor: positiveMinor,
  paidOn: isoDate,
  reference: optionalText(120),
  invoiceId: id.optional(),
  requestKey: id.optional(),
});

export const listPaymentsQuery = z.object({
  ...pageQuery,
  status: z.enum(["pending_confirmation", "confirmed", "rejected", "voided"]).optional(),
  childId: id.optional(),
  branchId: id.optional(),
  sort: sortParam(["created_at", "paid_on", "amount_minor"] as const, "-created_at"),
});

export const applyCreditBody = z.object({ invoiceId: id, amountMinor: positiveMinor });

export const listBalancesQuery = z.object({
  ...pageQuery,
  branchId: id.optional(),
  onlyOverdue: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  sort: sortParam(["outstanding_minor", "overdue_minor", "credit_minor"] as const, "-outstanding_minor"),
});

// ---------------------------------------------------------------- files
/** Buckets served by the generic file endpoints. The moderated gallery (kindergarten-media) has its own workflow. */
export const bucket = z.enum(["listing-media", "teacher-documents", "child-documents", "daily-media", "finance-documents"]);
export type Bucket = z.infer<typeof bucket>;

/** Mirrors storage.buckets.allowed_mime_types (migration 1700); Storage enforces it again. */
export const BUCKET_MIME: Record<Bucket, readonly string[]> = {
  "listing-media": ["image/jpeg", "image/png", "image/webp"],
  "teacher-documents": ["application/pdf", "image/jpeg", "image/png", "image/webp"],
  "child-documents": ["application/pdf", "image/jpeg", "image/png", "image/webp"],
  "daily-media": ["image/jpeg", "image/png", "image/webp", "image/heic", "video/mp4"],
  "finance-documents": ["application/pdf", "image/jpeg", "image/png", "image/webp"],
};
export const BUCKET_MAX_BYTES: Record<Bucket, number> = {
  "listing-media": 5 * 1024 * 1024,
  "teacher-documents": 10 * 1024 * 1024,
  "child-documents": 10 * 1024 * 1024,
  "daily-media": 15 * 1024 * 1024,
  "finance-documents": 10 * 1024 * 1024,
};

/** Object keys: segments of [A-Za-z0-9._-], no traversal, max 8 levels. Final rules are in SQL. */
export const objectPath = z.string().max(512)
  .regex(/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}\/){1,7}[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/, "invalid object path")
  .refine((p) => !p.split("/").some((s) => s === "." || s === ".." || s.includes("..")), "invalid object path");

export const downloadUrlQuery = z.object({ bucket, path: objectPath });

export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic",
  "application/pdf": "pdf", "video/mp4": "mp4",
};

export const uploadUrlBody = z.object({
  bucket,
  /** folder prefix, e.g. "<org>/<child>"; the server appends a random uuid file name */
  folder: z.string().max(400).regex(/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]{0,127})(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}){0,6}$/, "invalid folder"),
  contentType: z.enum(Object.keys(ALLOWED_UPLOAD_TYPES) as [string, ...string[]]),
  byteSize: z.number().int().positive().max(200 * 1024 * 1024),
});
