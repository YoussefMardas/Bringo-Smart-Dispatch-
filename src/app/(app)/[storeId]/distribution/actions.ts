"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { canAccessStore } from "@/lib/permissions";
import { isDateString, toDbDate } from "@/lib/slots";
import { MAX_ARTICLES_PER_PICKER, MINUTES_PER_ARTICLE, MAX_ORDERS_PER_PICKER } from "@/lib/rules";
import { distributeOrders, DEFAULT_MIN_ASSIST_CHUNK } from "@/lib/distribution";
import type { StoredDistribution } from "@/lib/stored";
import { DISPATCH_WHERE } from "@/lib/order-status";
import { bumpVersion } from "@/lib/sync-state";
import { notifyOps } from "@/lib/notifications";
import { pickerChangeText } from "@/lib/notification-text";
import { compareSlots, formatSlot } from "@/lib/slots";
import { pivotOf, rotationPriority } from "@/lib/rotation";
import { cleanName, defaultProgress, normalizeProgress, type Progress } from "@/lib/tracking";

export type ActionResult<T = undefined> = ({ ok: true } & (T extends undefined ? object : T)) | { ok: false; error: string };

const MAX_PICKERS = 200;

interface SlotRef {
  storeId: string;
  date: string;
  slot: string;
}

async function authorize(storeId: string) {
  const user = await requireUser();
  const store = await prisma.store.findUnique({ where: { id: storeId } });
  if (!store || !canAccessStore(user, store)) throw new Error("Accès refusé à ce magasin.");
  return user;
}

function checkSlotRef({ date, slot }: SlotRef): string | null {
  if (!isDateString(date)) return "Date invalide.";
  if (typeof slot !== "string" || !slot.trim() || slot.length > 40) return "Créneau invalide.";
  return null;
}

async function refresh(storeId: string) {
  await bumpVersion(); // les autres comptes ouverts se rafraîchissent automatiquement
  revalidatePath(`/${storeId}/distribution`);
  revalidatePath(`/${storeId}/dashboard`);
  revalidatePath(`/${storeId}/history`);
}

/** Master Magasin, Master Opérations E-commerce et Super Admin renomment les pickers ; les statuts viennent de Redash, jamais d'une saisie. */
function assertCanEdit(role: string) {
  if (role !== "STORE_MASTER" && role !== "OPS_MASTER" && role !== "SUPER_ADMIN") throw new Error("Vous ne pouvez pas renommer les pickers.");
}

const fail = (e: unknown): { ok: false; error: string } => ({
  ok: false,
  error: e instanceof Error ? e.message : "Erreur inattendue.",
});

// --- Génération ------------------------------------------------------------

/**
 * Génère la distribution (stratégie flexible) à partir des commandes en base, l'enregistre
 * et renvoie son identifiant : l'écran redirige ensuite vers la page de dispatch.
 * Le serveur relit les commandes lui-même : rien n'est calculé côté client.
 */
export async function generateDistributionAction(input: SlotRef & { pickers: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await authorize(input.storeId);
    const err = checkSlotRef(input);
    if (err) return { ok: false, error: err };
    if (!Number.isInteger(input.pickers) || input.pickers < 1 || input.pickers > MAX_PICKERS) {
      return { ok: false, error: `Le nombre de pickers doit être un entier entre 1 et ${MAX_PICKERS}.` };
    }
    const date = toDbDate(input.date);
    const where = { storeId_date_slot: { storeId: input.storeId, date, slot: input.slot } };
    const slot = await prisma.workSlot.findUnique({
      where,
      include: { orders: { where: DISPATCH_WHERE, orderBy: { createdAt: "asc" } } },
    });
    if (!slot || slot.orders.length === 0) return { ok: false, error: "Aucune commande à distribuer sur ce créneau." };
    const orders = slot.orders.map((o) => ({ id: o.id, reference: o.reference, articles: o.articles }));
    if (orders.length > input.pickers * MAX_ORDERS_PER_PICKER) {
      return {
        ok: false,
        error: `${orders.length} commandes à répartir : avec ${MAX_ORDERS_PER_PICKER} commandes maximum par picker, il faut au moins ${Math.ceil(
          orders.length / MAX_ORDERS_PER_PICKER,
        )} pickers.`,
      };
    }

    // Rotation du pivot : charge réelle des créneaux précédents du même jour (dernière distribution de chaque créneau).
    const sameDay = await prisma.distribution.findMany({
      where: { storeId: input.storeId, date, slot: { not: input.slot } },
      orderBy: { createdAt: "desc" },
      select: { slot: true, result: true },
    });
    const latestBySlot = new Map<string, number[]>();
    for (const d of sameDay) {
      if (latestBySlot.has(d.slot) || compareSlots(d.slot, input.slot) >= 0) continue;
      latestBySlot.set(d.slot, (d.result as unknown as StoredDistribution).result.pickers.map((p) => p.assignedArticles));
    }
    const priority = rotationPriority([...latestBySlot.values()], input.pickers);

    let result;
    try {
      result = distributeOrders(orders, {
        pickers: input.pickers,
        minAssistChunk: DEFAULT_MIN_ASSIST_CHUNK,
        maxOrdersPerPicker: MAX_ORDERS_PER_PICKER,
        maxArticlesPerPicker: MAX_ARTICLES_PER_PICKER,
        priority,
      });
    } catch (e) {
      return fail(e);
    }

    // Les noms réels déjà saisis pour ce créneau sont conservés d'une génération à l'autre.
    const previous = await prisma.distribution.findFirst({
      where: { storeId: input.storeId, date, slot: input.slot },
      orderBy: { createdAt: "desc" },
      select: { progress: true },
    });
    const previousNames = (previous?.progress as Partial<Progress> | null)?.pickerNames;
    const queues = result.pickers.map((p) => p.orderIds);
    const progress = defaultProgress(queues, Array.isArray(previousNames) ? previousNames : []);

    const payload: StoredDistribution = {
      version: 1,
      minAssistChunk: DEFAULT_MIN_ASSIST_CHUNK,
      minutesPerArticle: MINUTES_PER_ARTICLE,
      orders,
      result,
      pivot: pivotOf(priority) || undefined,
    };
    const before = slot.pickers;
    const saved = await prisma.$transaction(async (tx) => {
      await tx.workSlot.update({ where: { id: slot.id }, data: { pickers: input.pickers } });
      return tx.distribution.create({
        data: {
          storeId: input.storeId,
          date,
          slot: input.slot,
          orderCount: result.totalOrders,
          totalArticles: result.totalArticles,
          pickerCount: input.pickers,
          makespan: result.makespan,
          strategy: result.strategy,
          result: payload as unknown as Prisma.InputJsonValue,
          progress: progress as unknown as Prisma.InputJsonValue,
          createdById: user.id,
        },
      });
    });

    // Un Master Magasin qui change le nombre de pickers prévient le Master Opérations E-commerce.
    if (user.role === "STORE_MASTER" && before !== input.pickers) {
      const store = await prisma.store.findUnique({ where: { id: input.storeId }, select: { name: true } });
      const text = pickerChangeText({
        storeName: store?.name ?? "Magasin",
        actorName: user.name,
        before,
        after: input.pickers,
        date: input.date,
        slotLabel: formatSlot(input.slot),
      });
      await notifyOps({ type: "pickers_changed", storeId: input.storeId, ...text });
    }
    await refresh(input.storeId);
    return { ok: true, id: saved.id };
  } catch (e) {
    return fail(e);
  }
}

// --- Suivi : noms des pickers (les statuts viennent de Redash) --------------

/**
 * Lit la distribution (verrouillée), applique `change` sur son suivi et l'enregistre.
 * Le verrou évite que deux modifications simultanées s'écrasent.
 */
async function updateProgress(
  storeId: string,
  distributionId: string,
  change: (progress: Progress, queues: string[][]) => Progress,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Distribution" WHERE id = ${distributionId} FOR UPDATE`;
    const d = await tx.distribution.findFirst({ where: { id: distributionId, storeId }, select: { result: true, progress: true } });
    if (!d) throw new Error("Distribution introuvable.");
    const queues = (d.result as unknown as StoredDistribution).result.pickers.map((p) => p.orderIds);
    const next = change(normalizeProgress(d.progress, queues), queues);
    await tx.distribution.update({ where: { id: distributionId }, data: { progress: next as unknown as Prisma.InputJsonValue } });
  });
}

export async function setPickerNameAction(input: {
  storeId: string;
  distributionId: string;
  picker: number;
  name: string;
}): Promise<ActionResult> {
  try {
    const user = await authorize(input.storeId);
    assertCanEdit(user.role);
    if (!Number.isInteger(input.picker) || input.picker < 1 || input.picker > MAX_PICKERS) return { ok: false, error: "Picker invalide." };
    const name = cleanName(input.name);
    await updateProgress(input.storeId, input.distributionId, (p) => {
      const pickerNames = [...p.pickerNames];
      if (input.picker > pickerNames.length) throw new Error("Picker invalide.");
      pickerNames[input.picker - 1] = name;
      return { ...p, pickerNames };
    });
    await refresh(input.storeId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
