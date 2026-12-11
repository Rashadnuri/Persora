import { z } from "zod";

/** Any Postgres uuid (z.uuid() in zod 4 also enforces RFC version bits, which Postgres does not). */
export const id = z.guid({ message: "must be a UUID" });

/** Calendar date YYYY-MM-DD. */
export const isoDate = z.iso.date();

/** Money in integer minor units (qəpik for AZN). Never floats. */
export const minorAmount = z.number().int("amount must be an integer number of minor units").safe();
export const positiveMinor = minorAmount.positive();

export const currency = z.string().regex(/^[A-Z]{3}$/).default("AZN");

/** Reasons recorded in the audit trail for destructive or financial actions. */
export const reason = z.string().trim().min(5, "give a reason of at least 5 characters").max(500);

export const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

/** Query-string boolean: "true"/"false". */
export const queryBool = z.enum(["true", "false"]).transform((v) => v === "true");

export const idParams = z.object({ id });
