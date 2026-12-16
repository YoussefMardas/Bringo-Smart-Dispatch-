import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DISPATCH_WHERE } from "@/lib/order-status";
import { evaluateAssignment, DEFAULT_MIN_ASSIST_CHUNK, type OrderInput } from "@/lib/distribution";
import { pickNewOrderTarget } from "@/lib/assign-new";
import { orderProgressFromRaw } from "@/lib/order-progress";
import { normalizeProgress } from "@/lib/tracking";
import type { StoredDistribution } from "@/lib/stored";

const asRaw = (raw: unknown) => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null);

/**
 * Affecte automatiquement les commandes arrivées après un dispatch (même magasin, jour et créneau) :
 * chacune va au picker qui a le moins de commandes en cours. Aucun nouveau dispatch n'est nécessaire.
 * Appelée après chaque synchronisation Redash ; renvoie le nombre de commandes affectées.
 */
export async function autoAssignNewOrders(): Promise<number> {
  const since = new Date(Date.now() - 2 * 86_400_000); // seuls les jours récents peuvent encore recevoir des commandes
  const recent = await prisma.distribution.findMany({
    where: { date: { gte: since } },
    orderBy: { createdAt: "desc" },
    select: { id: true, storeId: true, date: true, slot: true },
  });
  const latest = new Map<string, { id: string; storeId: string; date: Date; slot: string }>();
  for (const d of recent) {
    const key = `${d.storeId}|${d.date.toISOString()}|${d.slot}`;
    if (!latest.has(key)) latest.set(key, d);
  }

  let assigned = 0;
  for (const d of latest.values()) {
    try {
      assigned += await assignForDistribution(d);
    } catch (e) {
      console.error("[auto-assign]", d.id, e);
    }
  }
  return assigned;
}

async function assignForDistribution(d: { id: string; storeId: string; date: Date; slot: string }): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Distribution" WHERE id = ${d.id} FOR UPDATE`;
    const dist = await tx.distribution.findUnique({ where: { id: d.id }, select: { result: true, progress: true } });
    if (!dist) return 0;
    const stored = dist.result as unknown as StoredDistribution;
    const known = new Set(stored.orders.map((o) => o.id));

    const slot = await tx.workSlot.findUnique({
      where: { storeId_date_slot: { storeId: d.storeId, date: d.date, slot: d.slot } },
      include: { orders: { where: DISPATCH_WHERE, orderBy: { createdAt: "asc" }, select: { id: true, reference: true, articles: true } } },
    });
    const fresh = (slot?.orders ?? []).filter((o) => !known.has(o.id));
    if (fresh.length === 0) return 0;

    // Avancement réel (Redash) des commandes déjà réparties : une commande terminée ne compte plus comme « en cours ».
    const current = await tx.order.findMany({
      where: { id: { in: stored.orders.map((o) => o.id) }, storeId: d.storeId },
      select: { id: true, status: true, raw: true },
    });
    const done = new Set(current.filter((o) => orderProgressFromRaw(asRaw(o.raw), o.status) === "DONE").map((o) => o.id));
    const articles = new Map(stored.orders.map((o) => [o.id, o.articles]));

    const queues = stored.result.pickers.map((p) => [...p.orderIds]);
    const added: OrderInput[] = [];
    for (const o of fresh) {
      const open = queues.map((q) => q.filter((id) => !done.has(id)));
      const target = pickNewOrderTarget(open.map((ids) => ({ openOrders: ids.length, openArticles: ids.reduce((s, id) => s + (articles.get(id) ?? 0), 0) })));
      queues[target].push(o.id);
      articles.set(o.id, o.articles);
      added.push({ id: o.id, reference: o.reference, articles: o.articles });
    }

    const orders = [...stored.orders, ...added];
    // Pas de plafond de commandes ici : la règle des 3 commandes vise les commandes en cours, décidées ci-dessus.
    const result = evaluateAssignment(orders, queues, { minAssistChunk: stored.minAssistChunk ?? DEFAULT_MIN_ASSIST_CHUNK }, stored.result.strategy);
    const payload: StoredDistribution = { ...stored, orders, result };
    const progress = normalizeProgress(dist.progress, queues);
    await tx.distribution.update({
      where: { id: d.id },
      data: {
        orderCount: result.totalOrders,
        totalArticles: result.totalArticles,
        makespan: result.makespan,
        result: payload as unknown as Prisma.InputJsonValue,
        progress: progress as unknown as Prisma.InputJsonValue,
      },
    });
    return added.length;
  });
}
