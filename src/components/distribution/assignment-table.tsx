"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import type { DistributionResult, OrderInput } from "@/lib/distribution";
import {
  ORDER_STATUS_LABELS,
  PICKER_STATUS_LABELS,
  MAX_PICKER_NAME,
  effectivePickerStatus,
  pickerLabel,
  type OrderStatus,
  type Progress,
} from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ORDER_STATUS_STYLE, PICKER_STATUS_STYLE } from "@/components/distribution/status-style";
import { setPickerNameAction } from "@/app/(app)/[storeId]/distribution/actions";

interface Props {
  storeId: string;
  distributionId: string;
  result: DistributionResult;
  orders: OrderInput[];
  progress: Progress;
  /** Master Magasin : noms des pickers modifiables. Les statuts (couleurs) viennent de Redash, en lecture seule. */
  canEdit: boolean;
}

/** Tableau « Affectation des commandes » : nom du picker, statut du picker et commandes colorées d'après Redash. */
export function AssignmentTable({ storeId, distributionId, result, orders, progress, canEdit }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(orders.map((o) => [o.id, o]));
  const articles = Object.fromEntries(orders.map((o) => [o.id, o.articles]));

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    startTransition(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error);
    });

  return (
    <div className="flex flex-col gap-3">
      {error && <p className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{error}</p>}
      <Table>
        <THead>
          <TR>
            <TH>Picker</TH>
            <TH>Statut</TH>
            <TH>Commandes affectées</TH>
            <TH className="text-right">Articles affectés</TH>
          </TR>
        </THead>
        <TBody>
          {result.pickers.map((p) => {
            const status = effectivePickerStatus(progress, p.orderIds, articles);
            const name = progress.pickerNames[p.picker - 1] ?? "";
            return (
              <TR key={p.picker}>
                <TD className="min-w-44 align-top">
                  {canEdit ? (
                    <Input
                      key={`${p.picker}|${name}`}
                      defaultValue={name}
                      maxLength={MAX_PICKER_NAME}
                      placeholder={`Picker ${p.picker}`}
                      aria-label={`Nom du picker ${p.picker}`}
                      className="h-9 min-w-36"
                      disabled={pending}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== name) run(() => setPickerNameAction({ storeId, distributionId, picker: p.picker, name: e.target.value }));
                      }}
                    />
                  ) : (
                    <span className="font-semibold">{pickerLabel(progress.pickerNames, p.picker)}</span>
                  )}
                </TD>
                <TD className="align-top">
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset", PICKER_STATUS_STYLE[status].chip)}>
                    <span className={cn("h-2 w-2 rounded-full", PICKER_STATUS_STYLE[status].dot)} />
                    {PICKER_STATUS_LABELS[status]}
                  </span>
                </TD>
                <TD className="align-top">
                  {p.orderIds.length === 0 ? (
                    <span className="text-muted-foreground">Aucune commande (disponible pour les imprévus)</span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {p.orderIds.map((id) => {
                        const st: OrderStatus = progress.orderStatus[id] ?? "PENDING";
                        return (
                          <span
                            key={id}
                            className={cn("inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-inset", ORDER_STATUS_STYLE[st].chip)}
                          >
                            {st === "DONE" ? <Check size={12} /> : <span className={cn("h-2 w-2 rounded-full", ORDER_STATUS_STYLE[st].dot)} />}
                            <span>
                              {byId.get(id)?.reference ?? id} · {byId.get(id)?.articles ?? "?"}
                            </span>
                            <span className="font-medium opacity-80">{ORDER_STATUS_LABELS[st]}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </TD>
                <TD className="num-mono text-right align-top font-bold">{p.assignedArticles}</TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </div>
  );
}
