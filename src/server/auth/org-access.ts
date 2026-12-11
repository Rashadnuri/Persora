import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { db, getViewerContext, requireViewer } from "./viewer";
import { orgCapabilities, orgSummary, type OrgPerm } from "../queries/org";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Membership gate for the kindergarten workspace, shared (per request) by the layout and every
 * page. Non-members get a 404 — the organization's existence is not disclosed. This decides what
 * to render; the database independently enforces every row and every write.
 */
export const orgAccess = cache(async (org: string) => {
  if (!GUID.test(org)) notFound();
  const actor = await requireViewer(`/app/${org}`);
  const ctx = (await getViewerContext())!;
  const membership = ctx.memberships.find((m) => m.organizationId === org);
  if (!membership) notFound();
  const { caps, summary } = await db(async (tx) => ({ caps: await orgCapabilities(tx, org), summary: await orgSummary(tx, org) }));
  if (!summary) notFound();
  return { actor, ctx, membership, caps, summary };
});

/** As orgAccess, and the member must hold at least one of `perms` somewhere in the organization. */
export async function requireOrgCap(org: string, ...perms: OrgPerm[]) {
  const a = await orgAccess(org);
  if (!perms.some((p) => a.caps.has(p))) notFound();
  return a;
}
