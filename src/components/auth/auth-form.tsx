"use client";
import * as React from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "sign-in" | "sign-up" | "reset" | "update";

const ENDPOINT: Record<Mode, string> = {
  "sign-in": "/api/auth/sign-in",
  "sign-up": "/api/auth/sign-up",
  reset: "/api/auth/password/reset",
  update: "/api/auth/password/update",
};

/** Maps the API's stable error codes to Azerbaijani. The server's real answer is always shown. */
function messageFor(status: number, code: string | undefined, mode: Mode): string {
  if (code === "UPSTREAM_UNAVAILABLE" || status >= 500) return "Giriş xidməti hazırda əlçatan deyil. Bir az sonra yenidən yoxlayın.";
  if (code === "RATE_LIMITED") return "Çox sayda cəhd. Bir neçə dəqiqə sonra yenidən yoxlayın.";
  if (code === "EMAIL_NOT_VERIFIED") return "E-poçt ünvanınız təsdiqlənməyib. Gələnlər qutusundakı keçidi açın.";
  if (code === "UNAUTHENTICATED") return mode === "update" ? "Keçidin vaxtı bitib. Yeni bərpa keçidi istəyin." : "E-poçt və ya şifrə yanlışdır.";
  if (code === "VALIDATION_FAILED") return mode === "sign-in" ? "E-poçt və şifrəni yoxlayın." : "Şifrə ən azı 8 simvol olmalı və tələblərə cavab verməlidir.";
  return "Əməliyyat alınmadı. Yenidən cəhd edin.";
}

export function AuthForm({ mode, next }: { mode: Mode; next?: string }) {
  const [state, setState] = React.useState<{ ok: boolean; message: string } | null>(null);
  const [pending, setPending] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body: Record<string, string> = {};
    for (const k of ["email", "password", "fullName"]) { const v = fd.get(k); if (typeof v === "string" && v) body[k] = v.trim(); }
    if (mode === "sign-up" && next) body.next = next;
    if ((mode === "sign-up" || mode === "update") && fd.get("password") !== fd.get("password2")) {
      setState({ ok: false, message: "Şifrələr eyni deyil." });
      return;
    }
    setPending(true);
    setState(null);
    try {
      const res = await fetch(ENDPOINT[mode], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
      if (!res.ok) { setState({ ok: false, message: messageFor(res.status, json?.error?.code, mode) }); return; }
      if (mode === "sign-in" || mode === "update") {
        window.location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/kabinet");
        return;
      }
      setState({
        ok: true,
        message: mode === "sign-up"
          ? "Hesab yaradıldı. Təsdiq keçidi e-poçt ünvanınıza göndərildi; keçidi açdıqdan sonra daxil ola bilərsiniz."
          : "Ünvan qeydiyyatdadırsa, şifrə bərpa keçidi göndərildi.",
      });
    } catch {
      setState({ ok: false, message: "Şəbəkə xətası. İnternet bağlantısını yoxlayın." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
      {mode === "sign-up" && (
        <div className="space-y-1.5"><Label htmlFor="fullName">Ad, soyad</Label><Input id="fullName" name="fullName" autoComplete="name" required minLength={2} maxLength={120} /></div>
      )}
      {mode !== "update" && (
        <div className="space-y-1.5"><Label htmlFor="email">E-poçt</Label><Input id="email" name="email" type="email" autoComplete="email" required /></div>
      )}
      {mode !== "reset" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">{mode === "update" ? "Yeni şifrə" : "Şifrə"}</Label>
            {mode === "sign-in" && <Link href="/sifre" className="inline-flex min-h-6 items-center text-[13px] font-medium text-forest-700 hover:underline">Şifrəni unutmusunuz?</Link>}
          </div>
          <Input id="password" name="password" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required minLength={mode === "sign-in" ? 1 : 8} maxLength={128} />
        </div>
      )}
      {(mode === "sign-up" || mode === "update") && (
        <div className="space-y-1.5"><Label htmlFor="password2">Şifrənin təkrarı</Label><Input id="password2" name="password2" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></div>
      )}
      {state && (
        <p role={state.ok ? "status" : "alert"} className={`flex items-start gap-2 rounded-md px-3 py-2 text-[13px] font-medium ${state.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>
          {state.ok ? <CircleCheck className="mt-px size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />}{state.message}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {mode === "sign-in" ? "Daxil ol" : mode === "sign-up" ? "Hesab yarat" : mode === "reset" ? "Bərpa keçidi göndər" : "Şifrəni yenilə"}
      </Button>
    </form>
  );
}
