"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/** Bascule clair / sombre ; le choix est mémorisé (le script du layout l'applique avant le premier rendu). */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  return (
    <button
      type="button"
      aria-label={dark ? "Passer en mode clair" : "Passer en mode sombre"}
      title={dark ? "Mode clair" : "Mode sombre"}
      onClick={() => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle("dark", next);
        try {
          localStorage.setItem("bsd-theme", next ? "dark" : "light");
        } catch {}
      }}
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground/80 transition-all hover:border-primary/40 hover:bg-muted"
    >
      {dark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
