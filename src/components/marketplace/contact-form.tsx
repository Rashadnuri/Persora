"use client";
import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CircleCheck, LoaderCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { submitContactAction } from "@/server/actions/marketplace";

const schema = z.object({
  role: z.enum(["parent", "kindergarten", "other"]),
  name: z.string().trim().min(2, "Adınızı yazın"),
  email: z.string().trim().email("E-poçt ünvanını düzgün yazın"),
  org: z.string().optional(),
  message: z.string().trim().min(10, "Mesaj ən azı 10 simvol olmalıdır").max(2000),
});
type V = z.infer<typeof schema>;

const roles = [
  { v: "parent", l: "Valideynəm" },
  { v: "kindergarten", l: "Bağça rəhbəriyəm" },
  { v: "other", l: "Digər" },
] as const;

export function ContactForm() {
  const sp = useSearchParams();
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { register, handleSubmit, control, setValue, reset, formState: { errors, isSubmitting } } = useForm<V>({
    resolver: zodResolver(schema),
    defaultValues: { role: sp.get("role") === "kindergarten" ? "kindergarten" : "parent", name: "", email: "", org: "", message: "" },
  });
  const role = useWatch({ control, name: "role" });

  if (sent) {
    return (
      <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center shadow-xs" role="status">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-50"><CircleCheck className="size-7 text-success-600" /></span>
        <h2 className="mt-5 font-display text-xl font-semibold">Mesajınız göndərildi</h2>
        <p className="mt-2 max-w-sm text-sm text-charcoal-600">Mesajınız platforma komandasının növbəsinə düşdü. Cavab göstərdiyiniz e-poçt ünvanına yazılacaq.</p>
        <Button variant="outline" className="mt-6" onClick={() => { reset(); setSent(false); }}>Yeni mesaj</Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(async (v) => {
      setError(null);
      const r = await submitContactAction(v);
      if (r?.ok) setSent(true);
      else setError(r?.message ?? "Mesaj göndərilmədi. Yenidən cəhd edin.");
    })} noValidate className="space-y-5 rounded-2xl border bg-card p-6 shadow-xs md:p-8">
      <fieldset>
        <legend className="mb-3 text-sm font-medium text-charcoal-800">Kimsiniz?</legend>
        <RadioGroup value={role} onValueChange={(v) => setValue("role", v as V["role"])} className="grid gap-2 sm:grid-cols-3">
          {roles.map((r) => (
            <Label key={r.v} htmlFor={`role-${r.v}`} className={cn("cursor-pointer rounded-lg border p-3.5 font-medium transition-colors", role === r.v ? "border-forest-600 bg-forest-50/60 ring-1 ring-forest-600" : "hover:border-charcoal-300")}>
              <RadioGroupItem id={`role-${r.v}`} value={r.v} />
              {r.l}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="c-name">Ad, soyad</Label>
          <Input id="c-name" autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
          {errors.name && <p className="text-[13px] text-danger-600" role="alert">{errors.name.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="c-email">E-poçt</Label>
          <Input id="c-email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
          {errors.email && <p className="text-[13px] text-danger-600" role="alert">{errors.email.message}</p>}
        </div>
      </div>
      {role === "kindergarten" && (
        <div className="space-y-1.5 animate-in fade-in-0">
          <Label htmlFor="c-org">Bağçanın adı və şəhəri</Label>
          <Input id="c-org" {...register("org")} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="c-msg">Mesaj</Label>
        <Textarea id="c-msg" rows={5} aria-invalid={!!errors.message} {...register("message")} />
        {errors.message && <p className="text-[13px] text-danger-600" role="alert">{errors.message.message}</p>}
      </div>
      {error && <p role="alert" className="rounded-md bg-danger-50 px-3 py-2 text-[13px] font-medium text-danger-700">{error}</p>}
      <Button type="submit" size="lg" disabled={isSubmitting} className="w-full sm:w-auto">
        {isSubmitting ? <LoaderCircle className="animate-spin" /> : <Send />} Göndər
      </Button>
    </form>
  );
}
