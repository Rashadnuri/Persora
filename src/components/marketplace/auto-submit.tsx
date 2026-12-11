"use client";

/** A native select that submits its form on change (the form still works without JavaScript). */
export function AutoSubmitSelect({ name, defaultValue, options, className }: {
  name: string; defaultValue: string; options: { value: string; label: string }[]; className?: string;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
      className={className ?? "h-9 rounded-md border border-input bg-card px-2 text-sm"}
    >
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
