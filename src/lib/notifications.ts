import { formatMoney } from "@/lib/format";

/** Turns a stored notification (title key + params written by database triggers) into Azerbaijani text. */
type P = Record<string, unknown>;
const money = (p: P, k: string) => (typeof p[k] === "number" ? formatMoney(p[k] as number, { decimals: true }) : "");
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10).split("-").reverse().join(".") : "");
const STATUS: Record<string, string> = {
  new: "qəbul edildi", contacted: "baxılır", visit_scheduled: "ziyarət planlaşdırıldı", offered: "yer təklif edildi",
  waitlisted: "gözləmə siyahısına salındı", enrolled: "təsdiqləndi — uşağınız qeydiyyata alındı", closed_lost: "bağlandı",
};

export function notificationText(titleKey: string, params: unknown): { title: string; body?: string } {
  const p = (params && typeof params === "object" ? params : {}) as P;
  switch (titleKey) {
    case "attendance.checked_in": return { title: "Uşağınız bağçaya gəldi" };
    case "attendance.checked_out": return { title: "Uşağınız bağçadan götürüldü" };
    case "daily_report.published": return { title: "Yeni gündəlik hesabat", body: date(p.date) };
    case "invoice.issued": return { title: `Yeni hesab-faktura ${p.number ?? ""}`.trim(), body: `${money(p, "total_minor")} · son tarix ${date(p.due_date)}` };
    case "invoice.due_soon": return { title: `Ödəniş tarixi yaxınlaşır: ${p.number ?? ""}`.trim(), body: `Qalıq ${money(p, "balance_minor")} · son tarix ${date(p.due_date)}` };
    case "payment.confirmed": return { title: "Ödəniş təsdiqləndi", body: `${money(p, "amount_minor")}${p.receipt_number ? ` · qəbz ${p.receipt_number}` : ""}` };
    case "application.status": return { title: `Müraciətiniz ${STATUS[String(p.status)] ?? String(p.status)}`, body: typeof p.note === "string" ? p.note : undefined };
    case "inquiry.received": return { title: p.kind === "application" ? "Yeni qeydiyyat müraciəti" : p.kind === "visit" ? "Yeni ziyarət sorğusu" : "Yeni sorğu", body: typeof p.listing === "string" ? p.listing : undefined };
    case "message.received": return { title: "Yeni mesaj", body: typeof p.subject === "string" ? p.subject : undefined };
    case "announcement.published": return { title: p.urgent ? "Təcili elan" : "Yeni elan", body: typeof p.title === "string" ? p.title : undefined };
    case "review.published": return { title: "Rəyiniz dərc olundu" };
    case "verification.submitted": return { title: "Yeni yoxlama sorğusu" };
    case "verification.approved": return { title: "Təşkilatınız təsdiqləndi", body: typeof p.note === "string" ? p.note : undefined };
    case "verification.rejected": return { title: "Yoxlama sorğusu rədd edildi", body: typeof p.note === "string" ? p.note : undefined };
    default: return { title: titleKey };
  }
}

export const NOTIFICATION_CATEGORIES: { key: string; label: string }[] = [
  { key: "attendance", label: "Davamiyyət (gəliş və gediş)" },
  { key: "daily_report", label: "Gündəlik hesabatlar" },
  { key: "finance", label: "Hesab-fakturalar və ödənişlər" },
  { key: "enrollment", label: "Müraciətlər və qeydiyyat" },
  { key: "messages", label: "Mesajlar" },
  { key: "announcements", label: "Elanlar" },
];
