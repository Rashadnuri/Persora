"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db, getViewer } from "../auth/viewer";
import { AppError } from "../http/errors";
import { RATE_LIMITS } from "../http/rate-limit";
import { formObject, limitAction, runAction, type ActionState } from "./result";

const phone = z.string().regex(/^\+?[0-9 ()-]{7,20}$/, "Telefon nömrəsini düzgün yazın");
const optDate = z.iso.date("Tarixi seçin").optional();

const inquirySchema = z.object({
  listingId: z.guid(),
  kind: z.enum(["inquiry", "visit", "application"]),
  contactName: z.string().min(2, "Adınızı yazın").max(120),
  contactPhone: phone,
  contactEmail: z.email("E-poçtu düzgün yazın").max(320).optional(),
  childFirstName: z.string().max(80).optional(),
  childLastName: z.string().max(80).optional(),
  childBirthDate: optDate,
  desiredStart: optDate,
  message: z.string().max(2000).optional(),
  visitDate: optDate,
  visitTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vaxtı seçin").optional(),
  consent: z.literal("on", { error: "Razılıq tələb olunur" }),
});

/** Inquiry, visit request or enrollment application from a public listing. */
export async function submitInquiryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = inquirySchema.parse(formObject(fd));
    const viewer = await getViewer();
    await limitAction(RATE_LIMITS.inquiry, viewer?.userId);
    if (v.kind === "application" && (!v.childFirstName || !v.childLastName || !v.childBirthDate)) {
      throw new z.ZodError([{ code: "custom", path: ["childFirstName"], message: "Uşağın adı, soyadı və doğum tarixi tələb olunur", input: undefined }]);
    }
    let slots: string[] | null = null;
    if (v.kind === "visit") {
      if (!v.visitDate || !v.visitTime) {
        throw new z.ZodError([{ code: "custom", path: ["visitDate"], message: "Ziyarət tarixini və vaxtını seçin", input: undefined }]);
      }
      // Azerbaijan time (UTC+4, no DST); a visit slot is one hour
      const start = new Date(`${v.visitDate}T${v.visitTime}:00+04:00`);
      const end = new Date(start.getTime() + 3600_000);
      slots = [`[${start.toISOString()},${end.toISOString()})`];
    }
    await db((tx) => tx`
      select public.submit_inquiry(${v.listingId}, ${v.kind}, ${v.contactName}, ${v.contactPhone}, ${v.contactEmail ?? null},
        ${v.childFirstName ?? null}, ${v.childLastName ?? null}, ${v.childBirthDate ?? null}::date, ${v.desiredStart ?? null}::date,
        ${v.message ?? null}, true, ${slots}::tstzrange[])`);
    if (viewer) revalidatePath("/valideyn/muracietler");
    return v.kind === "application"
      ? "Müraciətiniz göndərildi. Bağçanın qərarını “Müraciətlərim” bölməsində izləyə bilərsiniz."
      : v.kind === "visit"
        ? "Ziyarət sorğunuz göndərildi. Bağça vaxtı sizinlə təsdiqləyəcək."
        : "Sorğunuz göndərildi. Bağça sizinlə əlaqə saxlayacaq.";
  });
}

const reviewSchema = z.object({
  listingId: z.guid(),
  slug: z.string().max(120),
  rating: z.coerce.number().int().min(1, "Qiymət seçin").max(5),
  body: z.string().min(20, "Ən azı 20 simvol yazın").max(3000),
});

/** Verified review: the database accepts it only from a family with a real enrollment there. */
export async function submitReviewAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const v = reviewSchema.parse(formObject(fd));
    const viewer = await getViewer();
    if (!viewer) throw new AppError("UNAUTHENTICATED", "Sign in to write a review.");
    await limitAction(RATE_LIMITS.review, viewer.userId);
    await db((tx) => tx`select public.submit_review(${v.listingId}, ${v.rating}, ${v.body})`);
    revalidatePath(`/bagcalar/${v.slug}`);
    return "Rəyiniz göndərildi. Moderasiyadan sonra dərc olunacaq.";
  });
}

const contactSchema = z.object({
  role: z.enum(["parent", "kindergarten", "other"]),
  name: z.string().trim().min(2).max(120),
  email: z.email().max(320),
  org: z.string().max(200).optional(),
  message: z.string().trim().min(10).max(2000),
});

/** Public contact form: stored as a support ticket for the platform team (never a simulated send). */
export async function submitContactAction(input: z.input<typeof contactSchema>): Promise<ActionState> {
  return runAction(async () => {
    const v = contactSchema.parse(input);
    const viewer = await getViewer();
    await limitAction(RATE_LIMITS.inquiry, viewer?.userId);
    await db((tx) => tx`select public.submit_contact(${v.role}, ${v.name}, ${v.email}, ${v.org ?? null}, ${v.message})`);
    return "Mesajınız qeydə alındı.";
  });
}
