/**
 * Avancement d'une commande d'après la source Redash (colonnes « Status Préparation »,
 * « Status Chargement », « Status LastMile », « Status », « Heure fin préparation »,
 * « Order Preparation End »). Aucune saisie manuelle : le statut suit la source à chaque synchronisation.
 * Module pur ; les libellés reconnus sont regroupés ici pour être ajustés au besoin.
 */
import type { OrderStatus } from "@/lib/tracking";

const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Colonnes qui renseignent l'avancement : si aucune n'existe dans la source, le suivi ne peut pas évoluer. */
export const PROGRESS_COLUMNS = ["Status Préparation", "Heure fin préparation", "Order Preparation End"] as const;

const DONE = /termin|pret|fini|complet|livr|charg|cloture|deliver|done|ready/;
const LATE = /retard|late|depass/;
const STARTED = /en cours|cours de|prepar|demarr|debut|commenc|start|progress/;
const NOT_STARTED = /non |pas |attente|a preparer|en attente|pending|aucun|^non$/;

export function hasProgressColumns(raw: Record<string, unknown> | null | undefined): boolean {
  return !!raw && PROGRESS_COLUMNS.some((c) => c in raw);
}

/** `status` = statut d'acceptation calculé (OK | LATE | CANCELLED | OTHER) : une commande acceptée en retard et non terminée reste « En retard ». */
export function orderProgressFromRaw(raw: Record<string, unknown> | null | undefined, status?: string): OrderStatus {
  const prep = norm(raw?.["Status Préparation"]);
  const general = norm(raw?.["Status"]);
  const loading = norm(raw?.["Status Chargement"]);
  const lastMile = norm(raw?.["Status LastMile"]);
  const endedAt = norm(raw?.["Heure fin préparation"]) || norm(raw?.["Order Preparation End"]);

  if (prep && !NOT_STARTED.test(prep) && DONE.test(prep)) return "DONE";
  if (endedAt) return "DONE";
  if (DONE.test(general) || DONE.test(loading) || DONE.test(lastMile)) return "DONE";
  if (LATE.test(prep) || LATE.test(general)) return "DELAYED";
  if (status === "LATE") return "DELAYED";
  if (prep && !NOT_STARTED.test(prep) && STARTED.test(prep)) return "IN_PROGRESS";
  return "PENDING";
}
