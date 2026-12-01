"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { loginAction, type LoginState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function LoginPage() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const [show, setShow] = useState(false);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="animate-rise w-full max-w-[26rem] rounded-3xl border border-border bg-card p-8 shadow-lift sm:p-10">
        <div className="flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-2xl font-bold text-primary-foreground shadow-sm">B</span>
          <h1 className="mt-5 text-2xl font-bold tracking-tight">
            Bringo <span className="text-accent-ink">Dispatch</span>
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Connectez-vous pour accéder à l&apos;outil.</p>
        </div>
        <form action={action} className="mt-8 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Identifiant</Label>
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="prenom@entreprise.com" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Mot de passe</Label>
            <div className="relative">
              <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" className="pr-11" required />
              <button
                type="button"
                aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                onClick={() => setShow((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          {state.error && <p className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="mt-1 h-12 text-[15px]">
            {pending ? "Connexion…" : "Se connecter"}
          </Button>
        </form>
        <p className="label-mono mt-8 text-center text-[9.5px]">© Bringo — Opérations e-commerce</p>
      </div>
    </main>
  );
}
