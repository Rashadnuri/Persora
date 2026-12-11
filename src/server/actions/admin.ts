"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db, requireViewer } from "../auth/viewer";
import { formObject, runAction, type ActionState } from "./result";

/*
 * Platform console actions. Platform roles are checked inside each SECURITY DEFINER function
 * (super_admin / moderator / support), never from anything the client sends; every decision is
 * written to the audit log by the database.
 */

const id = z.guid();
const note = z.string().trim().max(1000).optional();

async function start(fd: FormData) {
  await requireViewer("/admin");
  return formObject(fd);
}
const done = () => revalidatePath("/admin", "layout");

export async function decideVerificationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({ requestId: id, decision: z.enum(["approved", "rejected"]), note }).parse(await start(fd));
    await db((tx) => tx`select 1 from public.admin_decide_verification(${v.requestId}, ${v.decision}::public.verification_status, ${v.note ?? null})`);
    done();
    return v.decision === "approved" ? "Təşkilat təsdiqləndi və aktivləşdirildi; yoxlamada olan profilləri dərc olundu." : "Sorğu rədd edildi.";
  });
}

export async function setOrganizationStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({ orgId: id, status: z.enum(["active", "suspended", "archived"]), reason: note }).parse(await start(fd));
    await db((tx) => tx`select 1 from public.admin_set_organization_status(${v.orgId}, ${v.status}::public.org_status, ${v.reason ?? null})`);
    done();
    return v.status === "suspended" ? "Təşkilat dayandırıldı: ictimai profil gizlədildi, əməliyyatlar bağlandı." : "Status yeniləndi.";
  });
}

export async function moderateListingAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({ listingId: id, status: z.enum(["published", "rejected", "unpublished"]), note }).parse(await start(fd));
    await db((tx) => tx`select 1 from public.admin_moderate_listing(${v.listingId}, ${v.status}::public.listing_status, ${v.note ?? null})`);
    done();
    return "Profil statusu yeniləndi.";
  });
}

export async function moderateReviewAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({ reviewId: id, status: z.enum(["published", "rejected", "hidden"]), note }).parse(await start(fd));
    await db((tx) => tx`select 1 from public.moderate_review(${v.reviewId}, ${v.status}::public.review_status, ${v.note ?? null})`);
    done();
    return "Rəy yeniləndi.";
  });
}

export async function setPlatformRoleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({ userId: id, role: z.enum(["none", "super_admin", "moderator", "support"]) }).parse(await start(fd));
    await db((tx) => tx`select public.admin_set_platform_role(${v.userId}, ${v.role === "none" ? null : v.role}::public.platform_role)`);
    done();
    return "Platforma rolu yeniləndi.";
  });
}

export async function setSubscriptionAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({
      orgId: id, plan: z.string().regex(/^[a-z_]{2,40}$/), status: z.enum(["trialing", "active", "past_due", "cancelled"]),
      periodEnd: z.iso.date("Bitmə tarixini seçin"), notes: note,
    }).parse(await start(fd));
    await db((tx) => tx`select 1 from public.admin_set_subscription(${v.orgId}, ${v.plan}, ${v.status}::public.subscription_status, ${v.periodEnd}::date, ${v.notes ?? null})`);
    done();
    return "Abunəlik yeniləndi (əvvəlki qeyd tarixçədə saxlanıldı).";
  });
}

export async function setTicketStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = z.object({ kind: z.enum(["report", "ticket"]), itemId: id, status: z.enum(["open", "pending", "resolved", "closed"]) }).parse(await start(fd));
    await db((tx) => tx`select public.admin_set_ticket_status(${v.kind}, ${v.itemId}, ${v.status}::public.ticket_status)`);
    done();
    return "Status yeniləndi.";
  });
}
