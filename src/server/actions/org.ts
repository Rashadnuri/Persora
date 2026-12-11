"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, requireViewer } from "../auth/viewer";
import { AppError } from "../http/errors";
import * as children from "../repositories/children";
import * as attendance from "../repositories/attendance";
import * as finance from "../repositories/finance";
import * as orgs from "../repositories/organizations";
import { createInvoice } from "../services/finance";
import { getEnv } from "../env";
import { parseMinor } from "@/lib/money";
import { formObject, runAction, type ActionState } from "./result";

/*
 * Server Actions of the kindergarten workspace (/app/[org]). They identify the caller from the
 * verified session and run every statement under RLS as that caller: the organization id in the
 * form only narrows the query. Permission, tenancy and state rules are enforced by the database
 * (policies, SECURITY DEFINER RPCs, triggers) — the UI hiding a control is never the check.
 */

const id = z.guid();
const opt = (max: number) => z.string().trim().max(max).optional();
const on = z.string().optional().transform((v) => v === "on" || v === "true");
const date = (msg = "Tarixi seçin") => z.iso.date(msg);
const amount = z.string().transform((v, ctx) => {
  const m = parseMinor(v);
  if (m === null || m <= 0) { ctx.addIssue({ code: "custom", message: "Məbləği düzgün yazın (məs. 150 və ya 150,50)" }); return z.NEVER; }
  return m;
});
const optAmount = z.string().optional().transform((v, ctx) => {
  if (!v) return undefined;
  const m = parseMinor(v);
  if (m === null || m < 0) { ctx.addIssue({ code: "custom", message: "Məbləği düzgün yazın" }); return z.NEVER; }
  return m;
});
const phone = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Telefonu +994XXXXXXXXX formatında yazın").optional();
const email = z.email("E-poçt ünvanı yanlışdır").max(320).optional();
const reasonText = z.string().trim().min(5, "Səbəbi ən azı 5 simvolla yazın").max(500);
const months = (label: string) => z.string().optional().transform((v, ctx) => {
  if (!v) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 96) { ctx.addIssue({ code: "custom", message: `${label}: 0–96 ay` }); return z.NEVER; }
  return n;
});

async function start(fd: FormData) {
  const raw = formObject(fd);
  const org = id.parse(raw.org);
  const actor = await requireViewer(`/app/${org}`);
  return { raw, org, actor };
}
const done = () => revalidatePath("/app", "layout");

// ---------------------------------------------------------------- children & guardians
export async function createChildAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let target: string | undefined;
  const r = await runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      branchId: z.guid("Filialı seçin"), firstName: z.string().trim().min(1, "Adı yazın").max(80),
      lastName: z.string().trim().min(1, "Soyadı yazın").max(80), patronymic: opt(80), birthDate: date("Doğum tarixini seçin"),
      gender: z.enum(["female", "male"]).optional(),
    }).parse(raw);
    const childId = await db((tx) => children.insertChild(tx, org, { ...v, status: "applicant" }));
    target = `/app/${org}/usaqlar/${childId}`;
  });
  if (r?.ok && target) { done(); redirect(target); }
  return r;
}

export async function enrollChildAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ childId: id, classroomId: z.guid("Qrupu seçin"), feePlanId: id.optional(), startsOn: date() }).parse(raw);
    await db((tx) => children.enrollChild(tx, v.childId, v));
    done();
    return "Uşaq qrupa yazıldı.";
  });
}

export async function endEnrollmentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ enrollmentId: id, endsOn: date() }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.enrollments set status = 'ended', ends_on = ${v.endsOn}::date
                           where id = ${v.enrollmentId} and status in ('active','pending','paused')`;
      if (res.count !== 1) throw new AppError("NOT_FOUND", "Enrollment not found.");
    });
    done();
    return "Qeydiyyat bitirildi.";
  });
}

/** Creates an org-scoped guardian contact and links it to the child with explicit capabilities (one transaction). */
export async function addGuardianAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      childId: id, fullName: z.string().trim().min(2, "Ad və soyadı yazın").max(120), phone, email,
      relationship: z.enum(["mother", "father", "grandparent", "legal_guardian", "other"]),
      isPrimary: on, isLegalGuardian: on, canPickup: on, canViewReports: on, canViewFinance: on, canMessage: on,
    }).parse(raw);
    await db(async (tx) => {
      const gid = crypto.randomUUID();
      await tx`insert into public.guardians (id, organization_id, full_name, phone, email)
               values (${gid}, ${org}, ${v.fullName}, ${v.phone ?? null}, ${v.email ?? null})`;
      await tx`insert into public.child_guardians (child_id, guardian_id, organization_id, relationship, is_primary, is_legal_guardian,
                                                    can_pickup, can_view_reports, can_view_finance, can_message)
               values (${v.childId}, ${gid}, ${org}, ${v.relationship}, ${v.isPrimary}, ${v.isLegalGuardian},
                       ${v.canPickup}, ${v.canViewReports}, ${v.canViewFinance}, ${v.canMessage})`;
    });
    done();
    return "Valideyn əlavə edildi. Hesabı ilə əlaqələndirmək üçün dəvət yaradın.";
  });
}

export async function updateGuardianLinkAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ childId: id, guardianId: id, canPickup: on, canViewReports: on, canViewFinance: on, canMessage: on, active: on }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.child_guardians set can_pickup = ${v.canPickup}, can_view_reports = ${v.canViewReports},
                             can_view_finance = ${v.canViewFinance}, can_message = ${v.canMessage}, is_active = ${v.active}
                           where child_id = ${v.childId} and guardian_id = ${v.guardianId}`;
      if (res.count !== 1) throw new AppError("NOT_FOUND", "Link not found.");
    });
    done();
    return "İcazələr yeniləndi.";
  });
}

function inviteLink(token: string) {
  const base = getEnv().APP_URL?.replace(/\/$/, "") ?? "";
  return `${base}/devet?token=${token}`;
}

export async function inviteGuardianAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({ guardianId: id, email, phone }).refine((b) => b.email || b.phone, { message: "E-poçt və ya telefon yazın", path: ["email"] }).parse(raw);
    const inv = await db((tx) => orgs.createInvitation(tx, org, { kind: "guardian", guardianId: v.guardianId, email: v.email, phone: v.phone }));
    done();
    return `Dəvət yaradıldı (7 gün etibarlıdır). Linki valideynə özünüz göndərin — avtomatik e-poçt göndərilmir: ${inviteLink(inv.token)}`;
  });
}

export async function addObservationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      childId: id, kind: z.enum(["observation", "feedback", "assessment"]), body: z.string().trim().min(3, "Qeydi yazın").max(4000),
      level: opt(80), observedOn: date(), shareWithGuardians: on,
    }).parse(raw);
    await db((tx) => tx`
      insert into public.development_observations (organization_id, child_id, kind, level, body, visibility, observed_on, author_id)
      values (${org}, ${v.childId}, ${v.kind}, ${v.level ?? null}, ${v.body},
              ${v.shareWithGuardians ? "guardians" : "internal"}::public.visibility, ${v.observedOn}::date, auth.uid())`);
    done();
    return "Qeyd əlavə edildi.";
  });
}

// ---------------------------------------------------------------- classrooms
export async function createClassroomAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      branchId: z.guid("Filialı seçin"), name: z.string().trim().min(1, "Adı yazın").max(80),
      capacity: z.coerce.number({ error: "Tutumu yazın" }).int().min(1, "Ən azı 1").max(60, "Ən çox 60"),
    }).parse(raw);
    await db((tx) => tx`insert into public.classrooms (organization_id, branch_id, name, capacity)
                         values (${org}, ${v.branchId}, ${v.name}, ${v.capacity})`);
    done();
    return "Qrup yaradıldı.";
  });
}

export async function updateClassroomAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ classroomId: id, name: z.string().trim().min(1).max(80), capacity: z.coerce.number().int().min(1).max(60) }).parse(raw);
    await db(async (tx) => {
      const [cnt] = await tx<{ taken: number }[]>`select count(*)::int as taken from public.enrollments
        where classroom_id = ${v.classroomId} and status in ('active','pending')`;
      if (v.capacity < (cnt?.taken ?? 0)) throw new AppError("CONFLICT", "Capacity below enrolled count.", { rule: "BH_CLASSROOM_FULL" });
      const res = await tx`update public.classrooms set name = ${v.name}, capacity = ${v.capacity} where id = ${v.classroomId}`;
      if (res.count !== 1) throw new AppError("FORBIDDEN", "Cannot manage classroom.");
    });
    done();
    return "Qrup yeniləndi.";
  });
}

/** Assigning a member to a classroom grants classroom-scoped roles (teacher/assistant) their permissions there. */
export async function assignClassroomStaffAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({ classroomId: id, memberId: z.guid("Əməkdaşı seçin"), isLead: on }).parse(raw);
    await db((tx) => tx`insert into public.classroom_staff (classroom_id, member_id, organization_id, is_lead)
                         values (${v.classroomId}, ${v.memberId}, ${org}, ${v.isLead})
                         on conflict (classroom_id, member_id) do update set is_lead = excluded.is_lead`);
    done();
    return "Əməkdaş qrupa təyin edildi.";
  });
}

export async function removeClassroomStaffAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ classroomId: id, memberId: id }).parse(raw);
    await db(async (tx) => {
      const res = await tx`delete from public.classroom_staff where classroom_id = ${v.classroomId} and member_id = ${v.memberId}`;
      if (res.count !== 1) throw new AppError("FORBIDDEN", "Cannot manage classroom.");
    });
    done();
    return "Təyinat silindi.";
  });
}

// ---------------------------------------------------------------- attendance, reports, lessons
export async function saveAttendanceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, actor } = await start(fd);
    const v = z.object({ classroomId: id, date: date() }).parse(raw);
    const records: { childId: string; status: string; note?: string }[] = [];
    for (const [k, val] of Object.entries(raw)) {
      if (!k.startsWith("status:") || typeof val !== "string") continue;
      const childId = id.parse(k.slice(7));
      const status = z.enum(["present", "absent", "late", "excused", "sick"]).parse(val);
      const note = typeof raw[`note:${childId}`] === "string" ? (raw[`note:${childId}`] as string).slice(0, 300) : undefined;
      records.push({ childId, status, note });
    }
    if (records.length === 0) throw new z.ZodError([{ code: "custom", path: ["_"], message: "Ən azı bir uşaq üçün status seçin", input: undefined }]);
    const n = await db(async (tx) => {
      const room = await attendance.getClassroom(tx, v.classroomId);
      if (!room) throw new AppError("NOT_FOUND", "Classroom not found.");
      return attendance.upsertAttendance(tx, room, v.date, records, actor.userId);
    });
    done();
    return `${n} qeyd yadda saxlanıldı. Valideynlərə bildiriş göndərildi.`;
  });
}

export async function checkOutAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ recordId: id }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.attendance_records set check_out_at = now(), checked_out_by = auth.uid()
                           where id = ${v.recordId} and check_in_at is not null and check_out_at is null`;
      if (res.count !== 1) throw new AppError("CONFLICT", "Already checked out or not checked in.");
    });
    done();
    return "Çıxış qeyd edildi.";
  });
}

export async function saveDailyReportAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      classroomId: id, childId: id, date: date(), mood: z.enum(["great", "good", "okay", "unsettled", "unwell"]).optional(),
      summary: z.string().trim().max(2000).optional(), meals: opt(300), nap: opt(120), activities: opt(500),
      publish: on,
    }).parse(raw);
    if (v.publish && !v.summary && !v.mood) throw new z.ZodError([{ code: "custom", path: ["summary"], message: "Dərc etmək üçün əhval və ya xülasə yazın", input: undefined }]);
    const entries = [
      v.meals && { kind: "meal", text: v.meals },
      v.nap && { kind: "nap", text: v.nap },
      v.activities && { kind: "activity", text: v.activities },
    ].filter(Boolean);
    await db(async (tx) => {
      const [room] = await tx<{ branchId: string }[]>`select branch_id from public.classrooms where id = ${v.classroomId}`;
      if (!room) throw new AppError("NOT_FOUND", "Classroom not found.");
      const res = await tx`
        insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, mood, summary, entries)
        values (${org}, ${room.branchId}, ${v.classroomId}, ${v.childId}, ${v.date}::date,
                ${v.publish ? "published" : "draft"}::public.publish_status, ${v.mood ?? null}, ${v.summary ?? null}, ${tx.json(entries)})
        on conflict (child_id, date) do update set
          mood = excluded.mood, summary = excluded.summary, entries = excluded.entries,
          status = case when daily_reports.status = 'published' then daily_reports.status else excluded.status end
        where daily_reports.classroom_id = excluded.classroom_id`;
      if (res.count !== 1) throw new AppError("CONFLICT", "Report belongs to another classroom.");
    });
    done();
    return v.publish ? "Hesabat dərc edildi və valideynlərə bildiriş göndərildi." : "Qaralama yadda saxlanıldı.";
  });
}

export async function createLessonPlanAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      classroomId: z.guid("Qrupu seçin"), date: date(), title: z.string().trim().min(2, "Mövzunu yazın").max(200),
      objectives: opt(2000), activities: opt(2000), materials: opt(1000), shareWithGuardians: on,
    }).parse(raw);
    const acts = (v.activities ?? "").split("\n").map((s) => s.trim()).filter(Boolean).map((title) => ({ title }));
    await db(async (tx) => {
      const [room] = await tx<{ branchId: string }[]>`select branch_id from public.classrooms where id = ${v.classroomId}`;
      if (!room) throw new AppError("NOT_FOUND", "Classroom not found.");
      await tx`insert into public.lesson_plans (organization_id, branch_id, classroom_id, date, title, objectives, activities, materials, visibility, author_id)
               values (${org}, ${room.branchId}, ${v.classroomId}, ${v.date}::date, ${v.title}, ${v.objectives ?? null}, ${tx.json(acts)},
                       ${v.materials ?? null}, ${v.shareWithGuardians ? "guardians" : "internal"}::public.visibility, auth.uid())`;
    });
    done();
    return "Dərs planı əlavə edildi.";
  });
}

export async function deleteLessonPlanAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ planId: id }).parse(raw);
    await db(async (tx) => {
      const res = await tx`delete from public.lesson_plans where id = ${v.planId}`;
      if (res.count !== 1) throw new AppError("NOT_FOUND", "Plan not found.");
    });
    done();
    return "Silindi.";
  });
}

// ---------------------------------------------------------------- finance
export async function createInvoiceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({
      childId: z.guid("Uşağı seçin"), description: z.string().trim().min(1, "Təsviri yazın").max(200), amount,
      kind: z.enum(["tuition", "fee"]).default("tuition"), dueDate: date("Son ödəmə tarixini seçin"),
      periodStart: z.iso.date().optional(), periodEnd: z.iso.date().optional(), notes: opt(500), issue: on,
    }).parse(raw);
    const inv = await db((tx) => createInvoice(tx, {
      childId: v.childId, dueDate: v.dueDate, periodStart: v.periodStart, periodEnd: v.periodEnd, notes: v.notes, issue: v.issue,
      lines: [{ kind: v.kind, description: v.description, quantity: "1", unitAmountMinor: v.amount }],
    }));
    done();
    return v.issue ? `Hesab ${inv.number ?? ""} təqdim edildi.` : "Qaralama hesab yaradıldı.";
  });
}

export async function issueInvoiceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ invoiceId: id }).parse(raw);
    await db((tx) => finance.issueInvoice(tx, v.invoiceId));
    done();
    return "Hesab təqdim edildi.";
  });
}

export async function discardDraftAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ invoiceId: id }).parse(raw);
    await db((tx) => finance.discardDraft(tx, v.invoiceId));
    done();
    return "Qaralama silindi.";
  });
}

export async function voidInvoiceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ invoiceId: id, reason: reasonText }).parse(raw);
    await db((tx) => finance.voidInvoice(tx, v.invoiceId, v.reason));
    done();
    return "Hesab ləğv edildi (tarixçədə qalır).";
  });
}

export async function generateMonthlyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, "Ayı seçin"), branchId: id.optional(), issue: on }).parse(raw);
    const r = await db((tx) => finance.generateMonthly(tx, org, `${v.month}-01`, v.branchId, v.issue));
    done();
    return `${r.created} hesab yaradıldı, ${r.issued} təqdim edildi. Artıq hesabı olan uşaqlar ötürüldü.`;
  });
}

/** Staff record money received at the kindergarten (cash/bank). Recorded = confirmed; the platform collects nothing. */
export async function recordPaymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      childId: z.guid("Uşağı seçin"), methodId: z.guid("Ödəniş üsulunu seçin"), amount, paidOn: date(),
      reference: opt(120), invoiceId: id.optional(), requestKey: id.optional(),
    }).parse(raw);
    const receipt = await db(async (tx) => {
      const [child] = await tx<{ branchId: string }[]>`select branch_id from public.children where id = ${v.childId}`;
      if (!child) throw new AppError("NOT_FOUND", "Child not found.");
      let allocations: { invoiceId: string; amountMinor: number }[] = [];
      if (v.invoiceId) {
        const [inv] = await tx<{ balanceMinor: number }[]>`select balance_minor from public.invoices
          where id = ${v.invoiceId} and child_id = ${v.childId} and status = 'issued'`;
        if (!inv) throw new AppError("NOT_FOUND", "Invoice not found.", { rule: "BH_INVOICE_NOT_ISSUED" });
        const alloc = Math.min(Number(inv.balanceMinor), v.amount);
        if (alloc > 0) allocations = [{ invoiceId: v.invoiceId, amountMinor: alloc }];
      }
      const pid = await finance.recordPayment(tx, org, { branchId: child.branchId, childId: v.childId, methodId: v.methodId,
        amountMinor: v.amount, paidOn: v.paidOn, reference: v.reference, allocations, requestKey: v.requestKey });
      const p = await finance.getPayment(tx, pid);
      return p?.receiptNumber ?? null;
    });
    done();
    return receipt ? `Ödəniş qeydə alındı. Qəbz: ${receipt}` : "Ödəniş qeydə alındı.";
  });
}

export async function confirmPaymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ paymentId: id }).parse(raw);
    await db((tx) => finance.confirmPayment(tx, v.paymentId));
    done();
    return "Ödəniş təsdiqləndi.";
  });
}

export async function rejectPaymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ paymentId: id, reason: reasonText }).parse(raw);
    await db((tx) => finance.rejectPayment(tx, v.paymentId, v.reason));
    done();
    return "Ödəniş rədd edildi.";
  });
}

export async function voidPaymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ paymentId: id, reason: reasonText }).parse(raw);
    await db((tx) => finance.voidPayment(tx, v.paymentId, v.reason));
    done();
    return "Ödəniş ləğv edildi (tarixçədə qalır).";
  });
}

export async function createFeePlanAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      name: z.string().trim().min(2, "Adı yazın").max(120), amount: z.string().transform((s, ctx) => {
        const m = parseMinor(s); if (m === null || m < 0) { ctx.addIssue({ code: "custom", message: "Məbləği yazın" }); return z.NEVER; } return m;
      }),
      frequency: z.enum(["monthly", "quarterly", "termly", "annual", "one_time"]),
      dueDay: z.coerce.number().int().min(1).max(28).optional(), branchId: id.optional(),
    }).parse(raw);
    await db((tx) => tx`insert into public.fee_plans (organization_id, branch_id, name, amount_minor, frequency, due_day)
                         values (${org}, ${v.branchId ?? null}, ${tx.json({ az: v.name })}, ${v.amount}, ${v.frequency}::public.billing_frequency, ${v.dueDay ?? null})`);
    done();
    return "Ödəniş planı yaradıldı.";
  });
}

export async function createPaymentMethodAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({ kind: z.enum(["cash", "bank_transfer", "card_external", "other"]), label: z.string().trim().min(2, "Adı yazın").max(80), instructions: opt(500) }).parse(raw);
    await db((tx) => tx`insert into public.payment_methods (organization_id, kind, label, instructions)
                         values (${org}, ${v.kind}::public.payment_method_kind, ${tx.json({ az: v.label })}, ${tx.json(v.instructions ? { az: v.instructions } : {})})`);
    done();
    return "Ödəniş üsulu əlavə edildi.";
  });
}

export async function queueRemindersAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { org } = await start(fd);
    const [row] = await db((tx) => tx<{ n: number }[]>`select public.queue_payment_reminders(${org}, 3) as n`);
    done();
    return `${row?.n ?? 0} xatırlatma bildirişi yaradıldı (son 3 gün ərzində ödəniş vaxtı çatan hesablar).`;
  });
}

// ---------------------------------------------------------------- admissions
export async function setInquiryStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ inquiryId: id, status: z.enum(["contacted", "visit_scheduled", "offered", "waitlisted", "closed_lost"]), note: opt(1000) }).parse(raw);
    await db((tx) => tx`select 1 from public.set_inquiry_status(${v.inquiryId}, ${v.status}::public.inquiry_status, ${v.note ?? null})`);
    done();
    return "Status yeniləndi. Valideynə bildiriş göndərildi.";
  });
}

/** Atomic in the database: child + guardian link + enrollment (capacity-checked) + inquiry status. */
export async function approveApplicationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let target: string | undefined;
  const r = await runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      inquiryId: id, classroomId: z.guid("Qrupu seçin"), feePlanId: id.optional(), startsOn: date("Başlama tarixini seçin"),
      relationship: z.enum(["mother", "father", "grandparent", "legal_guardian", "other"]).default("other"),
    }).parse(raw);
    const [row] = await db((tx) => tx<{ childId: string }[]>`
      select public.approve_application(${v.inquiryId}, ${v.classroomId}, ${v.feePlanId ?? null}, ${v.startsOn}::date, ${v.relationship}) as child_id`);
    target = `/app/${org}/usaqlar/${row!.childId}`;
  });
  if (r?.ok && target) { done(); redirect(target); }
  return r;
}

export async function confirmVisitAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ visitId: id, slot: z.coerce.number().int().min(0).max(2), note: opt(500) }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.visit_requests set status = 'confirmed', confirmed_slot = preferred_slots[${v.slot + 1}],
                             staff_note = ${v.note ?? null}, updated_at = now()
                           where id = ${v.visitId} and preferred_slots[${v.slot + 1}] is not null`;
      if (res.count !== 1) throw new AppError("NOT_FOUND", "Visit not found.");
      await tx`select 1 from public.set_inquiry_status((select inquiry_id from public.visit_requests where id = ${v.visitId}),
                                                      'visit_scheduled', ${v.note ?? null})`;
    });
    done();
    return "Ziyarət təsdiqləndi.";
  });
}

// ---------------------------------------------------------------- communication
export async function createAnnouncementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      title: z.string().trim().min(2, "Başlığı yazın").max(200), body: z.string().trim().min(2, "Mətni yazın").max(5000),
      scope: z.string().optional(), isUrgent: on, publish: on,
    }).parse(raw);
    // scope: "" (whole org) | "b:<branch>" | "c:<classroom>"
    await db(async (tx) => {
      let branchId: string | null = null, classroomId: string | null = null;
      if (v.scope?.startsWith("b:")) branchId = id.parse(v.scope.slice(2));
      if (v.scope?.startsWith("c:")) {
        classroomId = id.parse(v.scope.slice(2));
        const [c] = await tx<{ branchId: string }[]>`select branch_id from public.classrooms where id = ${classroomId}`;
        if (!c) throw new AppError("NOT_FOUND", "Classroom not found.");
        branchId = c.branchId;
      }
      await tx`insert into public.announcements (organization_id, branch_id, classroom_id, title, body, is_urgent, status, author_id)
               values (${org}, ${branchId}, ${classroomId}, ${v.title}, ${v.body}, ${v.isUrgent},
                       ${v.publish ? "published" : "draft"}::public.publish_status, auth.uid())`;
    });
    done();
    return v.publish ? "Elan dərc edildi." : "Qaralama yadda saxlanıldı.";
  });
}

export async function publishAnnouncementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ announcementId: id }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.announcements set status = 'published' where id = ${v.announcementId} and status = 'draft'`;
      if (res.count !== 1) throw new AppError("NOT_FOUND", "Announcement not found.");
    });
    done();
    return "Elan dərc edildi.";
  });
}

export async function respondReviewAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ reviewId: id, response: z.string().trim().min(2, "Cavabı yazın").max(2000) }).parse(raw);
    await db((tx) => tx`select 1 from public.respond_review(${v.reviewId}, ${v.response})`);
    done();
    return "Cavab dərc edildi.";
  });
}

// ---------------------------------------------------------------- team
export async function inviteStaffAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      email: z.email("E-poçt ünvanını yazın"), role: z.enum(["admin", "branch_manager", "admissions", "accountant", "teacher", "assistant"]),
      branchId: id.optional(),
    }).parse(raw);
    const inv = await db((tx) => orgs.createInvitation(tx, org, { kind: "staff", email: v.email.toLowerCase(), role: v.role, branchId: v.branchId }));
    done();
    return `Dəvət yaradıldı (7 gün). Linki əməkdaşa özünüz göndərin — avtomatik e-poçt göndərilmir: ${inviteLink(inv.token)}`;
  });
}

export async function revokeInvitationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ invitationId: id }).parse(raw);
    await db((tx) => orgs.revokeInvitation(tx, v.invitationId));
    done();
    return "Dəvət ləğv edildi.";
  });
}

export async function assignRoleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ memberId: id, role: z.enum(["owner", "admin", "branch_manager", "admissions", "accountant", "teacher", "assistant"]), branchId: id.optional() }).parse(raw);
    await db((tx) => orgs.assignRole(tx, v.memberId, v.role, v.branchId));
    done();
    return "Rol əlavə edildi.";
  });
}

export async function revokeRoleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ memberRoleId: id }).parse(raw);
    await db((tx) => orgs.revokeRole(tx, v.memberRoleId));
    done();
    return "Rol götürüldü.";
  });
}

export async function removeMemberAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ memberId: id }).parse(raw);
    await db((tx) => orgs.removeMember(tx, v.memberId));
    done();
    return "Əməkdaş çıxarıldı.";
  });
}

export async function saveTeacherAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      teacherId: id.optional(), branchId: z.guid("Filialı seçin"), fullName: z.string().trim().min(2, "Ad və soyadı yazın").max(120),
      position: z.string().trim().min(2).max(80).default("teacher"), email, phone, bio: opt(1500), memberId: id.optional(),
      publicConsent: on,
    }).parse(raw);
    await db(async (tx) => {
      if (v.teacherId) {
        const res = await tx`update public.teachers set branch_id = ${v.branchId}, full_name = ${v.fullName}, position = ${v.position},
                               email = ${v.email ?? null}, phone = ${v.phone ?? null}, bio = ${tx.json(v.bio ? { az: v.bio } : {})},
                               member_id = ${v.memberId ?? null}, updated_at = now(),
                               public_profile_consent_at = case when ${v.publicConsent} then coalesce(public_profile_consent_at, now()) end
                             where id = ${v.teacherId}`;
        if (res.count !== 1) throw new AppError("NOT_FOUND", "Teacher not found.");
      } else {
        await tx`insert into public.teachers (organization_id, branch_id, full_name, position, email, phone, bio, member_id, public_profile_consent_at)
                 values (${org}, ${v.branchId}, ${v.fullName}, ${v.position}, ${v.email ?? null}, ${v.phone ?? null},
                         ${tx.json(v.bio ? { az: v.bio } : {})}, ${v.memberId ?? null}, case when ${v.publicConsent} then now() end)`;
      }
    });
    done();
    return "Müəllim profili yadda saxlanıldı.";
  });
}

// ---------------------------------------------------------------- settings, listing, verification
export async function createBranchAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      name: z.string().trim().min(2, "Adı yazın").max(120), cityId: z.coerce.number().int().positive().optional(),
      districtId: z.coerce.number().int().positive().optional(), addressLine: opt(300), phone, email,
    }).parse(raw);
    await db((tx) => tx`insert into public.branches (organization_id, name, city_id, district_id, address_line, phone, email)
                         values (${org}, ${v.name}, ${v.cityId ?? null}, ${v.districtId ?? null}, ${v.addressLine ?? null}, ${v.phone ?? null}, ${v.email ?? null})`);
    done();
    return "Filial yaradıldı.";
  });
}

export async function updateBranchAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({
      branchId: id, name: z.string().trim().min(2).max(120), cityId: z.coerce.number().int().positive().optional(),
      districtId: z.coerce.number().int().positive().optional(), addressLine: opt(300), phone, email, hours: opt(200),
    }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.branches set name = ${v.name}, city_id = ${v.cityId ?? null}, district_id = ${v.districtId ?? null},
                             address_line = ${v.addressLine ?? null}, phone = ${v.phone ?? null}, email = ${v.email ?? null},
                             opening_hours = ${tx.json(v.hours ? { text: v.hours } : {})}, updated_at = now()
                           where id = ${v.branchId}`;
      if (res.count !== 1) throw new AppError("FORBIDDEN", "Cannot manage branch.");
    });
    done();
    return "Filial yeniləndi.";
  });
}

const csv = z.string().optional().transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []));
const ints = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map(Number).filter(Number.isInteger)));
const strs = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]));

/** Creates (as draft) or updates the branch's marketplace listing. Publication needs platform approval. */
export async function saveListingAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      listingId: id.optional(), branchId: z.guid("Filialı seçin"),
      slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,80}$/, "Yalnız kiçik latın hərfləri, rəqəm və tire (3–80)"),
      name: z.string().trim().min(2, "Adı yazın").max(120), headline: z.string().trim().min(5, "Qısa təsviri yazın").max(200),
      description: opt(5000), cityId: z.coerce.number().int().positive().optional(), districtId: z.coerce.number().int().positive().optional(),
      ageMin: months("Minimum yaş"), ageMax: months("Maksimum yaş"), priceFrom: optAmount, priceTo: optAmount,
      languages: strs, serviceIds: ints, approachIds: ints, contactPhone: phone, contactEmail: email,
      schedule: opt(3000), facilities: csv,
      availability: z.enum(["available", "limited", "waitlist", "not_stated"]).optional(),
    }).refine((b) => b.priceTo === undefined || b.priceFrom === undefined || b.priceTo >= b.priceFrom, { message: "Maksimum qiymət minimumdan az ola bilməz", path: ["priceTo"] })
      .refine((b) => b.ageMax === undefined || b.ageMin === undefined || b.ageMax >= b.ageMin, { message: "Maksimum yaş minimumdan az ola bilməz", path: ["ageMax"] })
      .parse(raw);
    // "08:00 Səhər yeməyi" per line → [{time, title:{az}}]
    const schedule = (v.schedule ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = /^(\d{1,2}[:.]\d{2})\s+(.+)$/.exec(l);
      return m ? { time: m[1]!.replace(".", ":"), title: { az: m[2] } } : { title: { az: l } };
    });
    await db(async (tx) => {
      const fields = {
        slug: v.slug, name: v.name, headline: tx.json({ az: v.headline }), description: tx.json(v.description ? { az: v.description } : {}),
        city_id: v.cityId ?? null, district_id: v.districtId ?? null, age_min_months: v.ageMin ?? null, age_max_months: v.ageMax ?? null,
        price_from_minor: v.priceFrom ?? null, price_to_minor: v.priceTo ?? null, languages: v.languages, service_ids: v.serviceIds,
        approach_ids: v.approachIds, contact_phone: v.contactPhone ?? null, contact_email: v.contactEmail ?? null,
        daily_schedule: tx.json(schedule), facilities: tx.json(v.facilities), availability_override: v.availability && v.availability !== "not_stated" ? v.availability : null,
      };
      if (v.listingId) {
        const res = await tx`update public.listings set ${tx(fields)}, updated_at = now() where id = ${v.listingId}`;
        if (res.count !== 1) throw new AppError("FORBIDDEN", "Cannot manage listing.");
      } else {
        await tx`insert into public.listings ${tx({ ...fields, organization_id: org, branch_id: v.branchId, status: "draft" })}`;
      }
    });
    done();
    return "Profil yadda saxlanıldı.";
  });
}

/** Moves a listing between the states the organization controls: draft → pending_review, published → unpublished. */
export async function setListingStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ listingId: id, status: z.enum(["pending_review", "unpublished", "draft"]) }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.listings set status = ${v.status}::public.listing_status, updated_at = now() where id = ${v.listingId}`;
      if (res.count !== 1) throw new AppError("FORBIDDEN", "Cannot manage listing.");
    });
    done();
    return v.status === "pending_review" ? "Profil platformanın yoxlamasına göndərildi." : "Profil ictimai axtarışdan çıxarıldı.";
  });
}

export async function addProgramAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      listingId: id, title: z.string().trim().min(2, "Adı yazın").max(120), description: opt(1000),
      ageMin: months("Minimum yaş"), ageMax: months("Maksimum yaş"), price: optAmount,
    }).parse(raw);
    await db((tx) => tx`insert into public.listing_programs (organization_id, listing_id, title, description, age_min_months, age_max_months, price_minor, sort)
                         values (${org}, ${v.listingId}, ${tx.json({ az: v.title })}, ${tx.json(v.description ? { az: v.description } : {})},
                                 ${v.ageMin ?? null}, ${v.ageMax ?? null}, ${v.price ?? null},
                                 (select coalesce(max(sort), 0) + 1 from public.listing_programs where listing_id = ${v.listingId}))`);
    done();
    return "Proqram əlavə edildi.";
  });
}

export async function deleteProgramAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw } = await start(fd);
    const v = z.object({ programId: id }).parse(raw);
    await db(async (tx) => {
      const res = await tx`delete from public.listing_programs where id = ${v.programId}`;
      if (res.count !== 1) throw new AppError("NOT_FOUND", "Program not found.");
    });
    done();
    return "Proqram silindi.";
  });
}

export async function updateOrganizationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({ displayName: z.string().trim().min(2, "Adı yazın").max(120), legalName: opt(200), taxId: opt(20) }).parse(raw);
    await db(async (tx) => {
      const res = await tx`update public.organizations set display_name = ${v.displayName}, legal_name = ${v.legalName ?? null},
                             tax_id = ${v.taxId ?? null}, updated_at = now() where id = ${org}`;
      if (res.count !== 1) throw new AppError("FORBIDDEN", "Cannot manage organization.");
    });
    done();
    return "Təşkilat məlumatları yeniləndi.";
  });
}

export async function submitVerificationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { raw, org } = await start(fd);
    const v = z.object({
      legalName: z.string().trim().min(2, "Hüquqi adı yazın").max(200), taxId: z.string().trim().regex(/^\d{10}$/, "VÖEN 10 rəqəmdən ibarətdir"),
      licenseNumber: opt(80), contactPerson: z.string().trim().min(2, "Əlaqə şəxsini yazın").max(120), contactPhone: phone,
      address: z.string().trim().min(5, "Ünvanı yazın").max(300), confirm: on,
    }).parse(raw);
    if (!v.confirm) throw new z.ZodError([{ code: "custom", path: ["confirm"], message: "Məlumatların doğruluğunu təsdiqləyin", input: undefined }]);
    await db((tx) => tx`select public.submit_verification(${org}, ${tx.json({
      legal_name: v.legalName, tax_id: v.taxId, license_number: v.licenseNumber ?? null, contact_person: v.contactPerson,
      contact_phone: v.contactPhone ?? null, address: v.address, declared_accurate: true,
    })}, ${[] as string[]}::text[])`);
    done();
    return "Yoxlama sorğusu göndərildi. Platforma komandası baxdıqdan sonra nəticə barədə bildiriş alacaqsınız.";
  });
}
