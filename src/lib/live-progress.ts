import "server-only";
import { prisma } from "@/lib/prisma";
import { hasProgressColumns, orderProgressFromRaw } from "@/lib/order-progress";
import type { OrderStatus } from "@/lib/tracking";

/** Statuts actuels des commandes (d'après la dernière synchronisation Redash). */
export async function loadLiveStatuses(storeId: string, orderIds: string[]): Promise<{ statuses: Record<string, OrderStatus>; hasColumns: boolean }> {
  if (orderIds.length === 0) return { statuses: {}, hasColumns: true };
  const rows = await prisma.order.findMany({
    where: { id: { in: orderIds }, storeId },
    select: { id: true, status: true, raw: true },
  });
  const statuses: Record<string, OrderStatus> = {};
  let hasColumns = rows.length === 0;
  for (const r of rows) {
    const raw = r.raw && typeof r.raw === "object" && !Array.isArray(r.raw) ? (r.raw as Record<string, unknown>) : null;
    statuses[r.id] = orderProgressFromRaw(raw, r.status);
    if (hasProgressColumns(raw)) hasColumns = true;
  }
  return { statuses, hasColumns };
}
