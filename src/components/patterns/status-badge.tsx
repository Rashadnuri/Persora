import { Ban, CircleCheck, CircleDashed, CircleDot, Clock, Hourglass, OctagonAlert, PieChart } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/**
 * Single source of truth for statuses. Icon + label + colour, never colour alone.
 * Finance vocabulary is fixed: unconfirmed records never read as "paid".
 */
const map = {
  paid: { label: "Ödənilib", variant: "success", Icon: CircleCheck },
  confirmed: { label: "Təsdiqlənib", variant: "success", Icon: CircleCheck },
  partially_paid: { label: "Qismən ödənilib", variant: "info", Icon: PieChart },
  open: { label: "Açıq", variant: "neutral", Icon: CircleDot },
  overdue: { label: "Gecikmiş", variant: "danger", Icon: OctagonAlert },
  pending_confirmation: { label: "Təsdiq gözləyir", variant: "warning", Icon: Hourglass },
  rejected: { label: "Rədd edilib", variant: "danger", Icon: Ban },
  voided: { label: "Ləğv edilib", variant: "neutral", Icon: Ban },
  void: { label: "Ləğv edilib", variant: "neutral", Icon: Ban },
  draft: { label: "Qaralama", variant: "outline", Icon: CircleDashed },
  present: { label: "Gəlib", variant: "success", Icon: CircleCheck },
  absent: { label: "Gəlməyib", variant: "danger", Icon: Ban },
  late: { label: "Gecikib", variant: "warning", Icon: Clock },
  excused: { label: "Üzrlü", variant: "info", Icon: CircleDot },
} as const;

export type StatusKey = keyof typeof map;

export function StatusBadge({ status, label, className }: { status: StatusKey; label?: string; className?: string }) {
  const m = map[status];
  return (
    <Badge variant={m.variant} className={className}>
      <m.Icon aria-hidden />
      {label ?? m.label}
    </Badge>
  );
}

export const statusLabel = (s: StatusKey) => map[s].label;
