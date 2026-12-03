import type { DistributionResult, OrderInput } from "@/lib/distribution";
import { cn, fmt, fmtMinutes } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/components/kpi-card";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  PICKER_STATUSES,
  PICKER_STATUS_LABELS,
  defaultProgress,
  effectivePickerStatus,
  pickerLabel,
  type Progress,
} from "@/lib/tracking";
import { AssignmentTable } from "@/components/distribution/assignment-table";
import { ORDER_STATUS_STYLE, PICKER_STATUS_STYLE } from "@/components/distribution/status-style";

interface ResultViewProps {
  result: DistributionResult;
  orders: OrderInput[];
  /** Conversion d'estimation : minutes par article et par picker. */
  minutesPerArticle: number;
  /** Suivi en direct (statuts, noms). Absent : aucun suivi affiché. */
  tracking?: { storeId: string; distributionId: string; progress: Progress; canEdit: boolean; sourceHasProgress?: boolean };
}

/** Affichage commun : distribution du créneau (avec suivi en direct) ou distribution de l'historique. */
export function ResultView({ result, orders, minutesPerArticle, tracking }: ResultViewProps) {
  const min = (units: number) => fmtMinutes(units * minutesPerArticle);
  const queues = result.pickers.map((p) => p.orderIds);
  const progress = tracking?.progress ?? defaultProgress(queues);
  const names = progress.pickerNames;
  const articles = Object.fromEntries(orders.map((o) => [o.id, o.articles]));
  const byId = new Map(orders.map((o) => [o.id, o]));
  const statusOf = (picker: number) => effectivePickerStatus(progress, queues[picker - 1] ?? [], articles);
  const done = Object.values(progress.orderStatus).filter((s) => s === "DONE").length;
  const available = result.pickers.filter((p) => statusOf(p.picker) === "AVAILABLE").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Commandes terminées" value={`${done} / ${result.totalOrders}`} tone="success" />
        <KpiCard label="Pickers disponibles" value={`${available} / ${result.pickers.length}`} tone={available > 0 ? "success" : "default"} hint="Libres pour les imprévus" />
        <KpiCard label="Articles distribués" value={fmt(result.totalArticles)} hint={`${result.totalOrders} commandes`} />
        <KpiCard label="Fin estimée" value={min(result.makespan)} hint={`Borne théorique : ${min(result.lowerBound)}`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Affectation des commandes</CardTitle>
          <CardDescription>
            Charges volontairement inégales : certains pickers prennent plus de commandes, d'autres finissent tôt et restent disponibles pour les imprévus.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tracking ? (
            <AssignmentTable
              storeId={tracking.storeId}
              distributionId={tracking.distributionId}
              result={result}
              orders={orders}
              progress={progress}
              canEdit={tracking.canEdit}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Suivi non disponible pour cette distribution.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Séquence d'assistance suggérée</CardTitle>
          <CardDescription>
            Suivi en direct d'après Redash : la couleur de chaque commande et de chaque picker se met à jour à chaque synchronisation.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {tracking && tracking.sourceHasProgress === false && (
            <p className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-accent-ink">
              La source Redash ne fournit pas les colonnes d'avancement (« Status Préparation », « Heure fin préparation ») : toutes les commandes restent « En attente ». Ajoutez-les à la requête.
            </p>
          )}
          <div className="flex flex-col gap-3">
            <p className="label-mono">Disponibilité des pickers</p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {result.pickers.map((p) => {
                const st = statusOf(p.picker);
                const remaining = (queues[p.picker - 1] ?? []).filter((id) => progress.orderStatus[id] !== "DONE").length;
                return (
                  <div key={p.picker} className={cn("flex items-center gap-3 rounded-xl px-3.5 py-3 ring-1 ring-inset", PICKER_STATUS_STYLE[st].chip)}>
                    <span className={cn("h-3 w-3 shrink-0 rounded-full", PICKER_STATUS_STYLE[st].dot, st !== "AVAILABLE" && "pulse-dot")} />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-sm font-bold">{pickerLabel(names, p.picker)}</span>
                      <span className="block text-[11px] font-medium opacity-80">
                        {PICKER_STATUS_LABELS[st]} · {remaining} commande{remaining > 1 ? "s" : ""} restante{remaining > 1 ? "s" : ""}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
            <Legend
              items={[
                ...PICKER_STATUSES.map((s) => ({ dot: PICKER_STATUS_STYLE[s].dot, label: PICKER_STATUS_LABELS[s] })),
                ...ORDER_STATUSES.map((s) => ({ dot: ORDER_STATUS_STYLE[s].dot, label: `Commande ${ORDER_STATUS_LABELS[s].toLowerCase()}` })),
              ]}
            />
          </div>

          {result.assists.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune assistance nécessaire : les charges sont réparties sans renfort.</p>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {result.assists.map((a, i) => {
                const st = progress.orderStatus[a.orderId] ?? "PENDING";
                return (
                  <li key={i} className="flex items-start gap-3 text-sm">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-accent-ink">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">
                      À <strong>{min(a.time)}</strong> : <strong>{pickerLabel(names, a.helper)}</strong> aide <strong>{pickerLabel(names, a.owner)}</strong> sur la commande{" "}
                      <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold ring-1 ring-inset", ORDER_STATUS_STYLE[st].chip)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", ORDER_STATUS_STYLE[st].dot)} />
                        {byId.get(a.orderId)?.reference ?? a.reference} · {ORDER_STATUS_LABELS[st].toLowerCase()}
                      </span>{" "}
                      ({fmt(a.remainingBefore)} articles restants).
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chronologie estimée</CardTitle>
          <CardDescription>Chaque ligne est un picker ; les blocs ambrés sont des renforts.</CardDescription>
        </CardHeader>
        <CardContent>
          <Timeline result={result} minutesPerArticle={minutesPerArticle} names={names} />
        </CardContent>
      </Card>
    </div>
  );
}

function Legend({ items }: { items: { dot: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${i.dot}`} /> {i.label}
        </span>
      ))}
    </div>
  );
}

function Timeline({ result, minutesPerArticle, names }: { result: DistributionResult; minutesPerArticle: number; names: string[] }) {
  const total = Math.max(result.makespan, 1e-9);
  const min = (units: number) => fmtMinutes(units * minutesPerArticle);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * total);

  return (
    <div className="flex flex-col gap-2">
      {result.pickers.map((p) => (
        <div key={p.picker} className="grid grid-cols-[7rem_1fr] items-center gap-3">
          <span className="truncate text-sm font-semibold">{pickerLabel(names, p.picker)}</span>
          <div className="relative h-7 rounded bg-muted">
            {result.segments
              .filter((s) => s.picker === p.picker)
              .map((s, i) => (
                <div
                  key={i}
                  title={`${s.reference} — ${s.kind === "assist" ? "renfort" : "commande propre"} (${min(s.start)} → ${min(s.end)})`}
                  className={`absolute top-0.5 bottom-0.5 overflow-hidden rounded px-1 text-[10px] leading-6 ${
                    s.kind === "assist" ? "bg-accent text-[#1b1203]" : "bg-primary text-primary-foreground"
                  }`}
                  style={{ left: `${(s.start / total) * 100}%`, width: `${((s.end - s.start) / total) * 100}%` }}
                >
                  {s.reference}
                </div>
              ))}
          </div>
        </div>
      ))}
      <div className="grid grid-cols-[7rem_1fr] gap-3">
        <span />
        <div className="relative h-4 text-[10px] text-muted-foreground">
          {ticks.map((t, i) => (
            <span
              key={i}
              className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
              style={{ left: `${(t / total) * 100}%` }}
            >
              {min(t)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
