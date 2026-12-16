/** Charge en cours d'un picker (commandes non terminées). */
export interface OpenLoad {
  openOrders: number;
  openArticles: number;
}

/**
 * Picker (index 0-based) qui reçoit une nouvelle commande : celui qui a le moins de commandes en cours ;
 * à égalité, le moins d'articles restants, puis le plus petit numéro. Module pur.
 */
export function pickNewOrderTarget(loads: OpenLoad[]): number {
  let best = 0;
  for (let i = 1; i < loads.length; i++) {
    const a = loads[i], b = loads[best];
    if (a.openOrders < b.openOrders || (a.openOrders === b.openOrders && a.openArticles < b.openArticles)) best = i;
  }
  return best;
}
