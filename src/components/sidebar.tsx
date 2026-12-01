"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Database, KeyRound, Search, Settings, X } from "lucide-react";
import { cn, ROLE_LABELS } from "@/lib/utils";
import { usePortalBase } from "@/lib/use-portal";

export interface SidebarStore {
  id: string;
  name: string;
}

interface SidebarProps {
  user: { name: string; role: keyof typeof ROLE_LABELS };
  /** Magasins issus de la colonne Store de la source (liste mise à jour à chaque synchronisation). */
  stores: SidebarStore[];
  /** Tiroir mobile : ouvert / fermeture. */
  open: boolean;
  onClose: () => void;
}

const SECTION_KEYS = ["dashboard", "distribution", "history"];

/** Panneau gauche : pilotage, recherche et liste des magasins, administration, profil. */
export function Sidebar({ user, stores, open, onClose }: SidebarProps) {
  const base = usePortalBase();
  const pathname = usePathname().slice(base.length) || "/";
  const [first, section] = pathname.split("/").filter(Boolean);
  const currentId = stores.find((s) => s.id === first)?.id ?? null;
  const currentSection = SECTION_KEYS.includes(section) ? section : "dashboard";
  const canManage = user.role === "SUPER_ADMIN" || user.role === "OPS_MASTER";
  const [q, setQ] = useState("");
  const shown = useMemo(() => stores.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase())), [stores, q]);

  const link = (active: boolean) =>
    cn(
      "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-all duration-200",
      active ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground/75 hover:bg-muted hover:text-foreground",
    );

  return (
    <>
      {open && <div className="animate-fade fixed inset-0 z-40 bg-[#0a1020]/50 backdrop-blur-[2px] lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[19rem] max-w-[86vw] flex-col gap-3 bg-background p-3 transition-transform duration-300 lg:sticky lg:top-[4.25rem] lg:z-10 lg:h-[calc(100vh-4.25rem)] lg:w-72 lg:translate-x-0 lg:p-0 lg:pb-4 lg:pl-4 lg:pt-4",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-border bg-card p-3 shadow-soft">
          <div className="mb-2 flex items-center justify-between lg:hidden">
            <span className="label-mono">Navigation</span>
            <button type="button" aria-label="Fermer" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
              <X size={16} />
            </button>
          </div>

          {canManage && (
            <div className="space-y-1 pb-3">
              <p className="label-mono px-3 pb-1">Pilotage</p>
              <Link href={`${base}/import`} onClick={onClose} className={link(pathname.startsWith("/import"))}>
                <Database size={15} /> Source des données
              </Link>
              <Link href={`${base}/accounts`} onClick={onClose} className={link(pathname.startsWith("/accounts"))}>
                <KeyRound size={15} /> Comptes magasins
              </Link>
            </div>
          )}

          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher un magasin…"
              aria-label="Rechercher un magasin"
              className="h-10 w-full rounded-xl border border-transparent bg-muted pl-9 pr-3 text-[13px] font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/80 focus:border-primary/60 focus:bg-card focus:ring-4 focus:ring-primary/12"
            />
          </div>

          <p className="label-mono px-3 pb-1.5 pt-4">Magasins</p>
          <nav className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1">
            {stores.length === 0 && (
              <p className="px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                {canManage ? "Les magasins apparaissent dès la première synchronisation de la source." : "Aucune donnée disponible."}
              </p>
            )}
            {stores.length > 0 && shown.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">Aucun résultat.</p>}
            {shown.map((s) => {
              const active = s.id === currentId;
              return (
                <Link key={s.id} href={`${base}/${s.id}/${currentSection}`} onClick={onClose} className={link(active)}>
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", active ? "bg-accent" : "bg-violet")} />
                  <span className="truncate">{s.name}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-2 space-y-1 border-t border-border pt-3">
            <p className="num-mono px-3 pb-1 text-[11px] text-muted-foreground">
              {stores.length} magasin{stores.length > 1 ? "s" : ""}
            </p>
            {user.role === "SUPER_ADMIN" && (
              <Link href={`${base}/settings`} onClick={onClose} className={link(pathname.startsWith("/settings"))}>
                <Settings size={15} /> Paramètres
              </Link>
            )}
            <Link href={`${base}/account`} onClick={onClose} className={cn(link(pathname.startsWith("/account")), "gap-3")}>
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  pathname.startsWith("/account") ? "bg-white/20" : "bg-accent/20 text-accent-ink",
                )}
              >
                {user.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate">{user.name}</span>
                <span className="block truncate text-[11px] font-normal opacity-70">{ROLE_LABELS[user.role]}</span>
              </span>
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
