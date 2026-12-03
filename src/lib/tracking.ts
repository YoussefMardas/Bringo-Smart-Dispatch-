/**
 * Suivi en temps réel d'une distribution : le statut de chaque commande vient de la source Redash
 * (voir order-progress.ts) et la disponibilité de chaque picker en est déduite automatiquement.
 * Seuls les noms réels des pickers sont saisis ici (Distribution.progress). Module pur.
 */

export type OrderStatus = "PENDING" | "IN_PROGRESS" | "DONE" | "DELAYED";
export type PickerStatus = "AVAILABLE" | "ALMOST" | "BUSY";

export const ORDER_STATUSES: OrderStatus[] = ["PENDING", "IN_PROGRESS", "DONE", "DELAYED"];
export const PICKER_STATUSES: PickerStatus[] = ["AVAILABLE", "ALMOST", "BUSY"];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "En attente",
  IN_PROGRESS: "En cours",
  DONE: "Terminée",
  DELAYED: "En retard",
};

export const PICKER_STATUS_LABELS: Record<PickerStatus, string> = {
  AVAILABLE: "Disponible",
  ALMOST: "Presque terminé",
  BUSY: "Chargé / En retard",
};

export const MAX_PICKER_NAME = 40;

export interface Progress {
  version: 1;
  /** Noms réels des pickers (index 0 = picker 1) ; vide = nom générique « Picker n ». */
  pickerNames: string[];
  /** Statut de chaque commande, calculé à partir de Redash à chaque affichage (jamais saisi). */
  orderStatus: Record<string, OrderStatus>;
}

export function cleanName(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, MAX_PICKER_NAME) : "";
}

export function pickerLabel(names: string[] | undefined, picker: number): string {
  return cleanName(names?.[picker - 1]) || `Picker ${picker}`;
}

/** Progression initiale : tout en attente, noms repris si fournis. */
export function defaultProgress(queues: string[][], pickerNames: string[] = []): Progress {
  const orderStatus: Record<string, OrderStatus> = {};
  for (const q of queues) for (const id of q) orderStatus[id] = "PENDING";
  return { version: 1, pickerNames: queues.map((_, i) => cleanName(pickerNames[i])), orderStatus };
}

/** Relit le JSON stocké (noms uniquement) ; `live` = statuts issus de Redash, appliqués par-dessus. */
export function normalizeProgress(raw: unknown, queues: string[][], live: Record<string, OrderStatus> = {}): Progress {
  const names = raw && typeof raw === "object" && Array.isArray((raw as { pickerNames?: unknown }).pickerNames) ? (raw as { pickerNames: unknown[] }).pickerNames : [];
  const base = defaultProgress(queues, names.map((n) => cleanName(n)));
  for (const id of Object.keys(base.orderStatus)) if (live[id]) base.orderStatus[id] = live[id];
  return base;
}

/**
 * Statut calculé d'un picker d'après l'avancement de ses commandes :
 * - Disponible : tout est terminé (ou aucune commande) ;
 * - Presque terminé : au moins une commande terminée et il reste une seule commande, ou au plus la moitié des articles ;
 * - Chargé / En retard : le reste, et dès qu'une commande est en retard.
 */
export function derivePickerStatus(
  orderIds: string[],
  articles: Record<string, number>,
  orderStatus: Record<string, OrderStatus>,
): PickerStatus {
  const open = orderIds.filter((id) => orderStatus[id] !== "DONE");
  if (open.length === 0) return "AVAILABLE";
  if (open.some((id) => orderStatus[id] === "DELAYED")) return "BUSY";
  const done = orderIds.length - open.length;
  const assigned = orderIds.reduce((s, id) => s + (articles[id] ?? 0), 0);
  const remaining = open.reduce((s, id) => s + (articles[id] ?? 0), 0);
  if (done > 0 && (open.length === 1 || (assigned > 0 && remaining / assigned <= 1 / 2))) return "ALMOST";
  return "BUSY";
}

/** Statut affiché d'un picker : calculé d'après l'avancement de ses commandes dans Redash. */
export function effectivePickerStatus(progress: Progress, orderIds: string[], articles: Record<string, number>): PickerStatus {
  return derivePickerStatus(orderIds, articles, progress.orderStatus);
}
