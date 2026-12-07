"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangle, LifeBuoy, ShieldCheck } from "lucide-react";
import type { DistributionResult, OrderInput } from "@/lib/distribution";
import { MAX_PREP_MINUTES } from "@/lib/rules";
import { ORDER_STATUS_LABELS, PICKER_STATUS_LABELS, MAX_PICKER_NAME, effectivePickerStatus, pickerLabel, type Progress } from "@/lib/tracking";
import { cn, fmtMinutes } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { PickerAvatar } from "@/components/distribution/picker-avatar";
import { PARCEL_COLORS, Parcel } from "@/components/distribution/parcel";
import { PICKER_STATUS_STYLE } from "@/components/distribution/status-style";
import { setPickerNameAction } from "@/app/(app)/[storeId]/distribution/actions";

interface Props {
  result: DistributionResult;
  orders: OrderInput[];
  progress: Progress;
  minutesPerArticle: number;
  /** Numéro du picker de réserve (pivot). */
  pivot?: number;
  /** Renommage des pickers (Master Opérations E-commerce, Master Magasin, Super Admin). */
  rename?: { storeId: string; distributionId: string } | null;
}

/**
 * Chronologie animée : une ligne par picker, ses colis alignés horizontalement avec l'Order ID dessous.
 * Les statuts viennent de Redash (via `progress`) : colis ouvert tant que la commande n'est pas terminée,
 * vert et fermé quand elle l'est. Une commande en cours montre des boules déposées une à une (une par article).
 */
export function PickerTimeline({ result, orders, progress, minutesPerArticle, pivot, rename }: Props) {
  const [tick, setTick] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const colorOf = useMemo(() => new Map(orders.map((o, i) => [o.id, PARCEL_COLORS[i % PARCEL_COLORS.length]])), [orders]);
  const articles = useMemo(() => Object.fromEntries(orders.map((o) => [o.id, o.articles])), [orders]);
  const anyInProgress = Object.values(progress.orderStatus).some((s) => s === "IN_PROGRESS");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    if (!anyInProgress || reduced) return;
    const id = setInterval(() => setTick((t) => t + 1), 450);
    return () => clearInterval(id);
  }, [anyInProgress, reduced]);

  const pivotPicker = pivot ?? (result.pickers.length >= 2 ? [...result.pickers].sort((a, b) => a.assignedArticles - b.assignedArticles || b.picker - a.picker)[0].picker : 0);

  /** Pour un picker libre : le picker qui a le plus d'articles encore à préparer, et sa commande la plus lourde. */
  const helpTarget = (self: number) => {
    let best: { picker: number; orderId: string; remaining: number } | null = null;
    for (const p of result.pickers) {
      if (p.picker === self) continue;
      const open = p.orderIds.filter((id) => progress.orderStatus[id] !== "DONE");
      const remaining = open.reduce((s, id) => s + (articles[id] ?? 0), 0);
      if (remaining > 0 && (!best || remaining > best.remaining)) {
        const orderId = [...open].sort((a, b) => (articles[b] ?? 0) - (articles[a] ?? 0))[0];
        best = { picker: p.picker, orderId, remaining };
      }
    }
    return best;
  };

  const save = (picker: number, value: string) => {
    if (!rename) return;
    startTransition(async () => {
      setError(null);
      const r = await setPickerNameAction({ storeId: rename.storeId, distributionId: rename.distributionId, picker, name: value });
      if (!r.ok) setError(r.error);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {error && <p className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-success" /> Colis vert et fermé : commande terminée</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Colis ouvert : préparation en cours ou en attente</span>
        <span className="flex items-center gap-1.5"><ShieldCheck size={13} className="text-violet" /> Pivot : réserve pour les imprévus</span>
      </div>

      <div className="flex flex-col gap-3">
        {result.pickers.map((p) => {
          const status = effectivePickerStatus(progress, p.orderIds, articles);
          const name = progress.pickerNames[p.picker - 1] ?? "";
          const minutes = p.assignedArticles * minutesPerArticle;
          const over = minutes > MAX_PREP_MINUTES + 1e-9;
          const allDone = p.orderIds.length > 0 && p.orderIds.every((id) => progress.orderStatus[id] === "DONE");
          const help = allDone ? helpTarget(p.picker) : null;
          const firstOpen = p.orderIds.find((id) => progress.orderStatus[id] === "IN_PROGRESS");
          const working = firstOpen !== undefined;
          const carry = working && !reduced && tick % 2 === 1 ? colorOf.get(firstOpen) : null;
          return (
            <div key={p.picker} className="grid gap-3 rounded-2xl border border-border bg-muted/50 p-3 sm:grid-cols-[13.5rem_1fr]">
              <div className="flex items-center gap-3">
                <div className="w-16 shrink-0">
                  <PickerAvatar variant={p.picker - 1} working={working} carrying={carry} size={58} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  {rename ? (
                    <Input
                      key={`${p.picker}|${name}`}
                      defaultValue={name}
                      maxLength={MAX_PICKER_NAME}
                      placeholder={`Picker ${p.picker}`}
                      aria-label={`Nom du picker ${p.picker}`}
                      className="h-8 rounded-lg px-2.5 text-[13px] font-bold"
                      disabled={pending}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      onBlur={(e) => e.target.value.trim() !== name && save(p.picker, e.target.value)}
                    />
                  ) : (
                    <p className="truncate text-sm font-bold">{pickerLabel(progress.pickerNames, p.picker)}</p>
                  )}
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", PICKER_STATUS_STYLE[status].chip)}>
                    <span className={cn("h-2 w-2 rounded-full", PICKER_STATUS_STYLE[status].dot)} />
                    {PICKER_STATUS_LABELS[status]}
                  </span>
                  <p className={cn("flex items-center gap-1 text-[11px]", over ? "font-semibold text-destructive" : "text-muted-foreground")}>
                    {over && <AlertTriangle size={12} />}
                    ≈ {fmtMinutes(minutes)} · {p.orderIds.length} cmd · {p.assignedArticles} art.
                  </p>
                  {p.picker === pivotPicker && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet/10 px-2 py-0.5 text-[11px] font-semibold text-violet ring-1 ring-inset ring-violet/25">
                      <ShieldCheck size={11} /> Pivot
                    </span>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                {p.orderIds.length === 0 ? (
                  <p className="flex h-full items-center text-sm text-muted-foreground">Aucune commande : disponible pour les imprévus.</p>
                ) : (
                  <div className="flex items-end gap-3 overflow-x-auto pb-1">
                    {p.orderIds.map((id) => {
                      const o = byId.get(id);
                      const st = progress.orderStatus[id] ?? "PENDING";
                      const n = Math.min(o?.articles ?? 0, 60);
                      const done = st === "DONE";
                      let shown = 0;
                      let last = -1;
                      if (done) shown = n;
                      else if (st === "IN_PROGRESS" || st === "DELAYED") {
                        shown = reduced ? Math.ceil(n / 2) : Math.min(n, tick % (n + 4));
                        last = !reduced && shown > 0 && shown < n ? shown - 1 : -1;
                      }
                      return (
                        <div key={id} className="flex w-[7.5rem] shrink-0 flex-col items-center gap-0.5">
                          <Parcel color={colorOf.get(id) ?? PARCEL_COLORS[0]} articles={o?.articles ?? 0} shown={shown} done={done} lastDropped={last} justDone={done} />
                          <span className={cn("max-w-full truncate rounded-md px-1.5 text-[13px] font-bold tracking-tight [font-family:var(--font-mono)]", done ? "bg-success/15 text-success" : "text-foreground")}>
                            {o?.reference ?? id}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {o?.articles ?? "?"} art. · {ORDER_STATUS_LABELS[st]}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {help && (
                  <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-success/10 px-2.5 py-1.5 text-xs font-medium text-success">
                    <LifeBuoy size={14} />
                    Tout est terminé : peut aider {pickerLabel(progress.pickerNames, help.picker)} sur la commande {byId.get(help.orderId)?.reference ?? help.orderId} ({help.remaining} art. restants).
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
