"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { db, requireViewer } from "../auth/viewer";
import { createOrganization, acceptInvitation } from "../repositories/organizations";
import { formObject, runAction, type ActionState } from "./result";

/** A signed-in user registers a kindergarten: org + first branch + owner membership (one RPC, pending verification). */
export async function createOrganizationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let target: string | undefined;
  const r = await runAction(async () => {
    await requireViewer("/qosul");
    const v = z.object({
      displayName: z.string().trim().min(2, "Bağçanın adını yazın").max(120),
      slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "3–50 simvol: kiçik latın hərfləri, rəqəm və tire"),
      branchName: z.string().trim().min(2, "Filialın adını yazın").max(120),
      cityId: z.coerce.number().int().positive().optional(),
      districtId: z.coerce.number().int().positive().optional(),
    }).parse(formObject(fd));
    const org = await db((tx) => createOrganization(tx, v));
    target = `/app/${org.id}/ayarlar`;
  });
  if (r?.ok && target) redirect(target);
  return r;
}

export async function acceptInvitationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let target: string | undefined;
  const r = await runAction(async () => {
    const v = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/, "Dəvət linki yanlışdır") }).parse(formObject(fd));
    await requireViewer(`/devet?token=${v.token}`);
    const res = await db((tx) => acceptInvitation(tx, v.token));
    target = res.kind === "staff" ? `/app/${res.organizationId}` : "/valideyn";
  });
  if (r?.ok && target) redirect(target);
  return r;
}
