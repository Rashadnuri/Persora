"use client";
import * as React from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Result of a Server Action (mirrors src/server/actions/result.ts ActionState). */
export type FormState = { ok: boolean; message: string; fields?: Record<string, string>; at?: number } | null;
export type FormAction = (state: FormState, fd: FormData) => Promise<FormState>;

const FieldErrors = React.createContext<Record<string, string>>({});

/**
 * A form bound to a Server Action. Shows the server's real outcome (never an optimistic success),
 * field errors from validation, and resets inputs after a successful submission.
 */
export function ActionForm({
  action, children, className, resetOnSuccess = true, onSuccess, hideMessage = false, id,
}: {
  action: FormAction; children: React.ReactNode; className?: string; resetOnSuccess?: boolean;
  onSuccess?: () => void; hideMessage?: boolean; id?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = React.useRef<HTMLFormElement>(null);
  const lastAt = React.useRef<number | undefined>(undefined);
  React.useEffect(() => {
    if (state?.at && state.at !== lastAt.current) {
      lastAt.current = state.at;
      if (state.ok) {
        if (resetOnSuccess) ref.current?.reset();
        onSuccess?.();
      }
    }
  }, [state, resetOnSuccess, onSuccess]);
  return (
    <FieldErrors.Provider value={state?.ok === false ? state.fields ?? {} : {}}>
      <form ref={ref} id={id} action={formAction} className={className} noValidate>
        {children}
        {!hideMessage && <FormMessage state={state} />}
      </form>
    </FieldErrors.Provider>
  );
}

export function FormMessage({ state, className }: { state: FormState; className?: string }) {
  if (!state) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={cn(
        "mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-[13px] font-medium",
        state.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700",
        className,
      )}
    >
      {state.ok ? <CircleCheck className="mt-px size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />}
      {state.message}
    </p>
  );
}

export function useFieldError(name: string) {
  return React.useContext(FieldErrors)[name];
}

/** Server-side validation message for the field `name` (rendered inside an ActionForm). */
export function FieldError({ name, id }: { name: string; id: string }) {
  const error = useFieldError(name);
  if (!error) return null;
  return <p id={id} role="alert" className="text-xs font-medium text-danger-600">{error}</p>;
}

export function SubmitButton({ children, pendingLabel, ...props }: ButtonProps & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {pending ? pendingLabel ?? children : children}
    </Button>
  );
}

const selectCls =
  "flex h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs outline-none hover:border-charcoal-300 focus-visible:border-forest-500 focus-visible:ring-[3px] focus-visible:ring-ring/20 aria-invalid:border-danger-600 disabled:opacity-50";

/** Native select: works without JavaScript and submits with FormData. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(selectCls, className)} {...props} />;
}

/**
 * A one-button form for a single action on a record (approve, publish, confirm…), with hidden
 * fields. Optional confirmation text is shown with the browser's confirm dialog.
 */
export function ActionButton({
  action, fields, children, confirm, variant = "outline", size = "sm", className,
}: {
  action: FormAction; fields: Record<string, string>; children: React.ReactNode; confirm?: string;
  variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className={cn("inline-flex flex-col items-start", className)}
      onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <SubmitButton variant={variant} size={size}>{children}</SubmitButton>
      {state && !state.ok && <span role="alert" className="mt-1 max-w-56 text-[12px] font-medium text-danger-600">{state.message}</span>}
    </form>
  );
}

/** Native checkbox with label; submits "on" when checked. */
export function CheckField({ name, label, defaultChecked, className }: { name: string; label: React.ReactNode; defaultChecked?: boolean; className?: string }) {
  const error = useFieldError(name);
  return (
    <div className={className}>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-charcoal-800">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} aria-invalid={error ? true : undefined} className="mt-0.5 size-4 shrink-0 accent-forest-700" />
        <span>{label}</span>
      </label>
      {error && <p role="alert" className="mt-1 text-xs font-medium text-danger-600">{error}</p>}
    </div>
  );
}
