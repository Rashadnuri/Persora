import * as React from "react";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/app/action-form";
import { cn } from "@/lib/utils";

/**
 * Label + control + server-side error for the field `name`. Deliberately NOT a client module: the
 * control is cloned where it was created (server or client), never across the RSC boundary.
 */
export function FormField({ name, label, hint, optional, className, scope, children }: {
  name: string; label: string; hint?: string; optional?: boolean; className?: string;
  /** Distinguishes ids when the same form is rendered more than once on a page (e.g. one per row). */
  scope?: string;
  children: React.ReactElement<{ id?: string; name?: string; "aria-describedby"?: string }>;
}) {
  const id = `f-${scope ? `${scope}-` : ""}${name}`;
  const control = React.cloneElement(children, {
    id: children.props.id ?? id, name: children.props.name ?? name,
    "aria-describedby": `${id}-error${hint ? ` ${id}-hint` : ""}`,
  });
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={children.props.id ?? id}>
        {label}
        {optional && <span className="ml-1 font-normal text-charcoal-500">(istəyə bağlı)</span>}
      </Label>
      {control}
      <FieldError name={name} id={`${id}-error`} />
      {hint && <p id={`${id}-hint`} className="text-xs text-charcoal-500">{hint}</p>}
    </div>
  );
}

function newRequestKey() {
  return crypto.randomUUID();
}

/**
 * One-time idempotency key for a form that creates money records. Rendered on the server; a second
 * submission of the same rendered form (double tap, retry, back button) returns the first record.
 */
export function RequestKey() {
  return <input type="hidden" name="requestKey" value={newRequestKey()} />;
}
