import type {
  Assignment,
  AssistEvent,
  DistributionOptions,
  DistributionResult,
  OrderInput,
  PickerResult,
  Segment,
  Strategy,
} from "./types";

/**
 * Moteur de distribution des commandes entre pickers.
 *
 * Principe
 * --------
 * 1. Répartition initiale « flexible » : on ne cherche pas l'égalité des charges.
 *    Une moitié des pickers (les « chargés ») reçoit une charge supérieure à la moyenne,
 *    l'autre moitié (les « légers ») une charge réduite (LIGHT_PICKER_FACTOR × la moyenne).
 *    Les pickers légers terminent plus tôt et restent disponibles pour les imprévus,
 *    les retards ou les nouvelles commandes. Chaque commande est confiée à UN seul picker,
 *    dans la limite de `maxOrdersPerPicker`.
 *    (Les anciennes heuristiques « best-fit » et « lpt », équilibrées, restent exportées
 *    pour relire l'historique.)
 * 2. Simulation avec renforts suggérés : tous les pickers ont la même productivité
 *    (1 article par unité de temps). Dès qu'un picker a fini sa file, il peut rejoindre la
 *    commande en cours qui a le plus d'articles restants par préparateur, tant que
 *    chaque participant garde au moins `minAssistChunk` articles à traiter.
 *
 * Aucune dépendance à l'UI ni à la base de données.
 */

const EPS = 1e-9;
export const DEFAULT_MIN_ASSIST_CHUNK = 5;
/** Part de la charge moyenne confiée à un picker « léger » (les autres se partagent le reste). */
export const LIGHT_PICKER_FACTOR = 0.5;

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validate(orders: OrderInput[], pickers: number, cap = Infinity): void {
  if (!Number.isInteger(pickers) || pickers < 1) {
    throw new Error("Le nombre de pickers doit être un entier supérieur ou égal à 1.");
  }
  if (cap !== Infinity && (!Number.isInteger(cap) || cap < 1)) {
    throw new Error("La limite de commandes par picker doit être un entier supérieur ou égal à 1.");
  }
  if (orders.length > pickers * cap) {
    throw new Error(
      `${orders.length} commandes pour ${pickers} picker(s) : impossible avec ${cap} commandes maximum par picker. ` +
        `Prévoyez au moins ${Math.ceil(orders.length / cap)} pickers.`,
    );
  }
  const ids = new Set<string>();
  for (const o of orders) {
    if (!Number.isInteger(o.articles) || o.articles < 1) {
      throw new Error(`La commande « ${o.reference} » doit contenir au moins 1 article (entier).`);
    }
    if (ids.has(o.id)) throw new Error(`Identifiant de commande en double : ${o.id}`);
    ids.add(o.id);
  }
}

function validateAssignment(orders: OrderInput[], assignment: Assignment): void {
  const seen = new Set<string>();
  const known = new Set(orders.map((o) => o.id));
  for (const ids of assignment) {
    for (const id of ids) {
      if (!known.has(id)) throw new Error(`Commande inconnue dans la répartition : ${id}`);
      if (seen.has(id)) throw new Error(`Commande affectée plusieurs fois : ${id}`);
      seen.add(id);
    }
  }
  if (seen.size !== known.size) {
    throw new Error("Toutes les commandes doivent être affectées à un picker.");
  }
}

// ---------------------------------------------------------------------------
// Répartitions initiales
// ---------------------------------------------------------------------------

function sortedDesc(orders: OrderInput[]): OrderInput[] {
  // Tri stable : à taille égale, l'ordre de saisie est conservé.
  return orders
    .map((o, index) => ({ o, index }))
    .sort((a, b) => b.o.articles - a.o.articles || a.index - b.index)
    .map((x) => x.o);
}

/** Best-fit decreasing vers la charge cible total / pickers. */
export function buildBestFitAssignment(orders: OrderInput[], pickers: number, cap = Infinity): Assignment {
  validate(orders, pickers, cap);
  const total = orders.reduce((s, o) => s + o.articles, 0);
  const target = total / pickers;
  const loads: number[] = Array(pickers).fill(0);
  const result: Assignment = Array.from({ length: pickers }, () => []);

  for (const order of sortedDesc(orders)) {
    let chosen = -1;
    for (let p = 0; p < pickers; p++) {
      if (result[p].length >= cap) continue;
      if (loads[p] + order.articles <= target + EPS) {
        // Parmi les pickers où la commande « tient », on prend le plus rempli.
        if (chosen === -1 || loads[p] > loads[chosen] + EPS) chosen = p;
      }
    }
    if (chosen === -1) {
      // Aucune place sous la cible : picker le moins chargé qui peut encore recevoir une commande.
      for (let p = 0; p < pickers; p++) {
        if (result[p].length >= cap) continue;
        if (chosen === -1 || loads[p] + EPS < loads[chosen]) chosen = p;
      }
    }
    result[chosen].push(order.id);
    loads[chosen] += order.articles;
  }
  return result;
}

/**
 * Répartition flexible : pickers « chargés » (premiers numéros) et pickers « légers » (derniers).
 * Les grosses commandes se concentrent sur les pickers chargés (best-fit vers leur cible),
 * les pickers légers ne prennent que de quoi finir tôt. Contrainte stricte : `cap` commandes par picker.
 */
export interface FlexibleOptions {
  /**
   * Ordre des pickers (indices 0-based) du plus chargé au plus léger : les premiers reçoivent une charge
   * supérieure à la moyenne, le dernier est le « pivot » (réserve pour les imprévus). Défaut : 0, 1, 2…
   */
  priority?: number[];
  /** Plafond souhaité d'articles par picker (2 h à 2 min/article = 60) : respecté dans la mesure du possible. */
  maxArticles?: number;
}

export function buildFlexibleAssignment(orders: OrderInput[], pickers: number, cap = Infinity, opts: FlexibleOptions = {}): Assignment {
  validate(orders, pickers, cap);
  const priority = opts.priority ?? Array.from({ length: pickers }, (_, i) => i);
  if (priority.length !== pickers || new Set(priority).size !== pickers || priority.some((p) => !Number.isInteger(p) || p < 0 || p >= pickers)) {
    throw new Error("L'ordre de priorité des pickers est invalide.");
  }
  const softCap = opts.maxArticles ?? Infinity;
  const total = orders.reduce((s, o) => s + o.articles, 0);
  const light = pickers >= 2 ? Math.floor(pickers / 2) : 0;
  const heavy = pickers - light;
  const avg = total / pickers;
  const pivot = pickers >= 2 ? priority[pickers - 1] : -1;
  const targets: number[] = Array(pickers).fill(0);
  priority.forEach((picker, rank) => {
    const t = rank < heavy ? (total - avg * LIGHT_PICKER_FACTOR * light) / heavy : avg * LIGHT_PICKER_FACTOR;
    targets[picker] = Math.min(t, softCap);
  });
  const loads: number[] = Array(pickers).fill(0);
  const result: Assignment = Array.from({ length: pickers }, () => []);
  const groups = [priority.slice(0, heavy), priority.slice(heavy)];

  for (const order of sortedDesc(orders)) {
    let chosen = -1;
    // 1) Place sous la cible : d'abord chez les chargés, puis chez les légers (le plus rempli d'abord).
    for (const group of groups) {
      for (const p of group) {
        if (result[p].length >= cap || loads[p] + order.articles > targets[p] + EPS) continue;
        if (chosen === -1 || loads[p] > loads[chosen] + EPS) chosen = p;
      }
      if (chosen !== -1) break;
    }
    // 2) Sinon : d'abord sous le plafond (2 h), puis au plus proche ; le picker qui dépasse le moins sa cible
    //    (en proportion) est préféré, et le pivot n'est sollicité qu'en dernier à plafond égal.
    if (chosen === -1) {
      search: for (const underCap of [true, false]) {
        for (const sparePivot of pivot >= 0 ? [true, false] : [false]) {
          let best = Infinity;
          for (let p = 0; p < pickers; p++) {
            if (result[p].length >= cap || (sparePivot && p === pivot)) continue;
            if (underCap && loads[p] + order.articles > softCap + EPS) continue;
            const ratio = (loads[p] + order.articles) / Math.max(targets[p], EPS);
            if (ratio + EPS < best) {
              best = ratio;
              chosen = p;
            }
          }
          if (chosen !== -1) break search;
        }
      }
    }
    result[chosen].push(order.id);
    loads[chosen] += order.articles;
  }
  return result;
}

/** LPT : plus grosse commande d'abord sur le picker le moins chargé. */
export function buildLptAssignment(orders: OrderInput[], pickers: number, cap = Infinity): Assignment {
  validate(orders, pickers, cap);
  const loads: number[] = Array(pickers).fill(0);
  const result: Assignment = Array.from({ length: pickers }, () => []);
  for (const order of sortedDesc(orders)) {
    let chosen = -1;
    for (let p = 0; p < pickers; p++) {
      if (result[p].length >= cap) continue;
      if (chosen === -1 || loads[p] + EPS < loads[chosen]) chosen = p;
    }
    result[chosen].push(order.id);
    loads[chosen] += order.articles;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Simulation avec renforts
// ---------------------------------------------------------------------------

/**
 * Évalue une répartition initiale (générée ou ajustée manuellement) en simulant
 * l'exécution avec renforts. Fonction pure et déterministe.
 */
export function evaluateAssignment(
  orders: OrderInput[],
  assignment: Assignment,
  options: Partial<DistributionOptions> = {},
  strategy: Strategy = "manual",
): DistributionResult {
  const P = assignment.length;
  const cap = options.maxOrdersPerPicker ?? Infinity;
  validate(orders, P, cap);
  validateAssignment(orders, assignment);
  assignment.forEach((ids, p) => {
    if (ids.length > cap) throw new Error(`Le picker ${p + 1} a ${ids.length} commandes (maximum ${cap}).`);
  });
  const minChunk = Math.max(0, options.minAssistChunk ?? DEFAULT_MIN_ASSIST_CHUNK);

  const order = new Map(orders.map((o, index) => [o.id, { ...o, index }]));
  // Dans une file, les grosses commandes démarrent d'abord : elles restent ainsi
  // disponibles plus longtemps pour recevoir des renforts.
  const queues = assignment.map((ids) =>
    ids
      .map((id) => order.get(id)!)
      .sort((a, b) => b.articles - a.articles || a.index - b.index),
  );

  const remaining = new Map<string, number>(orders.map((o) => [o.id, o.articles]));
  const workers = new Map<string, Set<number>>(); // uniquement les commandes en cours
  const ownerOf = new Map<string, number>();
  const active: (string | null)[] = Array(P).fill(null);
  const segStart: number[] = Array(P).fill(0);
  const segKind: ("own" | "assist")[] = Array(P).fill("own");
  const worked: number[] = Array(P).fill(0);
  const finish: number[] = Array(P).fill(0);
  const assists: AssistEvent[] = [];
  const segments: Segment[] = [];
  let t = 0;

  const begin = (p: number, id: string, kind: "own" | "assist") => {
    active[p] = id;
    segStart[p] = t;
    segKind[p] = kind;
    workers.get(id)!.add(p);
  };

  const assignIdle = () => {
    // 1) Les pickers libres démarrent la commande suivante de leur propre file.
    for (let p = 0; p < P; p++) {
      if (active[p] === null && queues[p].length > 0) {
        const next = queues[p].shift()!;
        workers.set(next.id, new Set());
        ownerOf.set(next.id, p);
        begin(p, next.id, "own");
      }
    }
    // 2) Les pickers sans travail viennent en renfort sur la commande la plus chargée
    //    (articles restants par préparateur), sans fragmenter en dessous du seuil.
    for (let p = 0; p < P; p++) {
      if (active[p] !== null || queues[p].length > 0) continue;
      let best: string | null = null;
      let bestScore = -1;
      for (const [id, ws] of workers) {
        const rem = remaining.get(id)!;
        if (rem <= EPS) continue;
        if (rem / (ws.size + 1) + EPS < minChunk) continue;
        const score = rem / ws.size;
        if (score > bestScore + EPS) {
          best = id;
          bestScore = score;
        }
      }
      if (best !== null) {
        assists.push({
          time: t,
          helper: p + 1,
          owner: ownerOf.get(best)! + 1,
          orderId: best,
          reference: order.get(best)!.reference,
          remainingBefore: remaining.get(best)!,
        });
        begin(p, best, "assist");
      }
    }
  };

  assignIdle();
  while (workers.size > 0) {
    // Prochain événement : fin de la première commande en cours.
    let dt = Infinity;
    for (const [id, ws] of workers) dt = Math.min(dt, remaining.get(id)! / ws.size);
    t += dt;
    for (const [id, ws] of workers) {
      remaining.set(id, remaining.get(id)! - dt * ws.size);
      for (const p of ws) worked[p] += dt;
    }
    for (const [id, ws] of [...workers]) {
      if (remaining.get(id)! > EPS) continue;
      remaining.set(id, 0);
      for (const p of ws) {
        segments.push({
          picker: p + 1,
          orderId: id,
          reference: order.get(id)!.reference,
          start: round4(segStart[p]),
          end: round4(t),
          kind: segKind[p],
        });
        finish[p] = t;
        active[p] = null;
      }
      workers.delete(id);
    }
    assignIdle();
  }

  const pickersResult: PickerResult[] = assignment.map((ids, p) => {
    const orderIds = ids
      .map((id) => order.get(id)!)
      .sort((a, b) => b.articles - a.articles || a.index - b.index)
      .map((o) => o.id);
    const assistArticles = segments
      .filter((s) => s.picker === p + 1 && s.kind === "assist")
      .reduce((sum, s) => sum + (s.end - s.start), 0);
    return {
      picker: p + 1,
      orderIds,
      assignedArticles: ids.reduce((s, id) => s + order.get(id)!.articles, 0),
      workedArticles: round4(worked[p]),
      assistArticles: round4(assistArticles),
      finishTime: round4(finish[p]),
    };
  });

  const totalArticles = orders.reduce((s, o) => s + o.articles, 0);
  return {
    strategy,
    pickers: pickersResult,
    assists: assists.map((a) => ({
      ...a,
      time: round4(a.time),
      remainingBefore: round4(a.remainingBefore),
    })),
    segments: segments.sort((a, b) => a.start - b.start || a.picker - b.picker),
    totalOrders: orders.length,
    totalArticles,
    makespan: round4(t),
    lowerBound: round4(totalArticles / P),
  };
}

// ---------------------------------------------------------------------------
// Point d'entrée
// ---------------------------------------------------------------------------

/**
 * Génère la distribution flexible (répartition initiale + renforts suggérés).
 */
export function distributeOrders(
  orders: OrderInput[],
  options: DistributionOptions,
): DistributionResult {
  const cap = options.maxOrdersPerPicker ?? Infinity;
  validate(orders, options.pickers, cap);

  const assignment = buildFlexibleAssignment(orders, options.pickers, cap, {
    priority: options.priority,
    maxArticles: options.maxArticlesPerPicker,
  });
  return evaluateAssignment(orders, assignment, options, "flexible");
}
