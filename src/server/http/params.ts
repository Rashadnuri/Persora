import { z } from "zod";
import { id } from "../validation/common";
import { AppError } from "./errors";

/** Validates route path ids. A malformed id is a 404 (not 422): it cannot name any record. */
export function pathId(value: string | undefined): string {
  const r = id.safeParse(value);
  if (!r.success) throw new AppError("NOT_FOUND", "Not found.");
  return r.data;
}

export const emptyBody = z.object({}).strict();
