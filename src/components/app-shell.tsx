"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, LayoutDashboard, LogOut, Menu, Shuffle } from "lucide-react";
import { cn, type ROLE_LABELS } from "@/lib/utils";
import { usePortalBase } from "@/lib/use-portal";
import { logoutAction } from "@/app/login/actions";
import { Sidebar, type SidebarStore } from "@/components/sidebar";
import { LiveStatus } from "@/components/live-status";
import { ThemeToggle } from "@/components/theme-toggle";

const SECTIONS = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "distribution", label: "Dispatch", icon: Shuffle },
  { key: "history", label: "Historique", icon: History },
] as const;

interface Props {
  user: { name: string; role: keyof typeof ROLE_LABELS };
  stores: SidebarStore[];
  showBell: boolean;
  banner?: React.ReactNode;
  children: React.ReactNode;
}

/** Cadre de l'application : barre supérieure blanche, panneau magasins à gauche (tiroir sur mobile), contenu à droite. */
export function AppShell({ user, stores, showBell, banner, children }: Props) {
  const base = usePortalBase();
  const pathname = usePathname().slice(base.length) || "/";
  const [first, section] = pathname.split("/").filter(Boolean);
  const currentId = stores.find((s) => s.id === first)?.id ?? null;
  const currentSection = SECTIONS.some((s) => s.key === section) ? section : "dashboard";
  const [open, setOpen] = useState(false);

  const segmented = currentId && (
    <div className="inline-flex rounded-xl bg-muted p-1" role="tablist">
      {SECTIONS.map(({ key, label, icon: Icon }) => {
        const active = currentSection === key;
        return (
          <Link
            key={key}
            href={`${base}/${currentId}/${key}`}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-all duration-200",
              active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon size={14} /> {label}
          </Link>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-xl">
        <div className="flex h-[4.25rem] items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            aria-label="Ouvrir le menu"
            onClick={() => setOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground/80 lg:hidden"
          >
            <Menu size={18} />
          </button>
          <Link href={`${base}/`} className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-lg font-bold text-primary-foreground shadow-sm">B</span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-base font-bold tracking-tight">
                Bringo <span className="text-accent-ink">Dispatch</span>
              </span>
              <span className="label-mono block text-[9.5px]">Smart distribution</span>
            </span>
          </Link>
          <div className="mx-auto hidden md:block">{segmented}</div>
          <div className="ml-auto flex items-center gap-2">
            <LiveStatus showBell={showBell} />
            <ThemeToggle />
            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="Se déconnecter"
                title="Se déconnecter"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground/80 transition-all hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut size={17} />
              </button>
            </form>
          </div>
        </div>
        {segmented && <div className="flex justify-center overflow-x-auto border-t border-border px-4 py-2 md:hidden">{segmented}</div>}
      </header>

      {banner}

      <div className="flex">
        <Sidebar user={user} stores={stores} open={open} onClose={() => setOpen(false)} />
        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 space-y-6 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
