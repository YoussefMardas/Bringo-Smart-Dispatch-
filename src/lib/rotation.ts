/**
 * Rotation du picker de réserve (« pivot »).
 * Le pivot est le picker le plus léger d'un créneau. Au créneau suivant, celui qui a été le moins chargé
 * (le pivot précédent) devient le plus chargé, et le rôle passe à celui qui l'avait été le plus.
 * Le classement s'appuie sur la charge RÉELLE cumulée des créneaux précédents du même jour.
 */

/**
 * @param previousLoads une entrée par créneau précédent : articles affectés à chaque picker (index 0 = picker 1)
 * @returns indices des pickers (0-based) du plus chargé au plus léger pour le créneau à venir ; le dernier est le pivot
 */
export function rotationPriority(previousLoads: number[][], pickers: number): number[] {
  const cumulative = Array.from({ length: pickers }, (_, p) => previousLoads.reduce((s, loads) => s + (loads[p] ?? 0), 0));
  const idx = Array.from({ length: pickers }, (_, p) => p);
  // Les moins chargés jusqu'ici passent devant (charge plus forte maintenant) ; à égalité, ordre naturel.
  return idx.sort((a, b) => cumulative[a] - cumulative[b] || a - b);
}

/** Numéro (1-based) du pivot d'une priorité ; 0 s'il n'y a qu'un picker (pas de réserve possible). */
export function pivotOf(priority: number[]): number {
  return priority.length >= 2 ? priority[priority.length - 1] + 1 : 0;
}
