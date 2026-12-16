import "server-only";
import { parseRedashCsv } from "@/lib/order-source";
import { ingestRows, MAX_ROWS_PER_CHUNK, type ImportRow } from "@/lib/ingest";
import { ensureStoreAccounts } from "@/lib/accounts";
import { notifyOps } from "@/lib/notifications";
import { autoAssignNewOrders } from "@/lib/auto-assign";
import { finishSync, tryAcquireSync, type SyncSummary } from "@/lib/sync-state";

/** URL du CSV Redash (contient la clé d'API) : variable d'environnement serveur uniquement, jamais envoyée au navigateur. */
const sourceUrl = () => process.env.REDASH_CSV_URL?.trim() || "";

export const sourceConfigured = () => sourceUrl() !== "";

/** Retire toute clé d'API d'un message d'erreur avant de l'enregistrer ou de l'afficher. */
const scrub = (msg: string) => msg.replace(/api_key=[^&\s"')]+/gi, "api_key=***").replace(/https?:\/\/\S+/g, "[source]");

/**
 * Cause principale des « nouvelles commandes qui apparaissent avec 20 minutes de retard » : l'URL `results.csv` de Redash
 * renvoie le DERNIER RÉSULTAT EN CACHE de la requête, qui n'est recalculé que selon la planification propre à Redash.
 * On demande donc à Redash d'exécuter la requête (max_age = 0) avant de lire le CSV. Au mieux, jamais bloquant :
 * si la clé n'a pas le droit d'exécuter (HTTP 403) ou si Redash est lent, on lit le dernier résultat disponible.
 * Désactivable avec REDASH_REFRESH=0 ; au plus une exécution par minute.
 */
let lastRefreshAt = 0;
async function refreshRedashQuery(): Promise<void> {
  if (process.env.REDASH_REFRESH === "0" || Date.now() - lastRefreshAt < 60_000) return;
  lastRefreshAt = Date.now();
  try {
    const u = new URL(sourceUrl());
    const m = u.pathname.match(/^(.*)\/api\/queries\/(\d+)\//);
    const key = u.searchParams.get("api_key");
    if (!m || !key) return;
    const base = `${u.origin}${m[1]}/api`;
    const headers = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
    const res = await fetch(`${base}/queries/${m[2]}/results`, { method: "POST", headers, body: JSON.stringify({ max_age: 0 }), cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return;
    const data = (await res.json()) as { job?: { id?: string } };
    const jobId = data.job?.id;
    for (let i = 0; jobId && i < 12; i++) {
      await new Promise((r) => setTimeout(r, 1_000));
      const j = await fetch(`${base}/jobs/${jobId}`, { headers, cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (!j.ok) return;
      const status = ((await j.json()) as { job?: { status?: number } }).job?.status;
      if (status === 3 || status === 4) return; // 3 = terminé, 4 = échec
    }
  } catch {
    // Silencieux : on lira le dernier résultat disponible.
  }
}

async function fetchCsv(): Promise<string> {
  await refreshRedashQuery();
  let res: Response;
  try {
    res = await fetch(sourceUrl(), { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { Accept: "text/csv" } });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new Error(timeout ? "La source ne répond pas (délai de 20 s dépassé)." : `Source injoignable : ${scrub(e instanceof Error ? e.message : "erreur réseau")}.`);
  }
  if (!res.ok) {
    throw new Error(res.status === 401 || res.status === 403 ? "Accès refusé par la source (clé d'API invalide ou expirée)." : `La source a répondu HTTP ${res.status}.`);
  }
  const text = await res.text();
  if (/^\s*<(!doctype|html)/i.test(text)) throw new Error("La source a renvoyé une page web au lieu d'un CSV (clé d'API ou URL incorrecte).");
  return text;
}

/** Une passe complète : lecture du CSV, ingestion par lots, comptes magasins, notification. Lève en cas d'échec. */
async function runOnce(): Promise<{ summary: SyncSummary; changed: boolean }> {
  const started = Date.now();
  const csv = await fetchCsv();
  const tFetch = Date.now() - started;
  const parsed = parseRedashCsv(csv);

  // Jours récents d'abord (aujourd'hui en priorité) ; un lot en échec n'interrompt pas les suivants.
  const rows: ImportRow[] = [...parsed.orders]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((o) => ({ orderNumber: o.orderNumber, store: o.store, slot: o.slot, date: o.date, products: o.products, raw: o.raw }));
  let added = 0, updated = 0, unchanged = 0, skipped = 0;
  const problems = [...parsed.errors.slice(0, 10)];
  const failures: string[] = [];
  for (let i = 0; i < rows.length; i += MAX_ROWS_PER_CHUNK) {
    try {
      const r = await ingestRows({ rows: rows.slice(i, i + MAX_ROWS_PER_CHUNK) });
      added += r.added;
      updated += r.updated;
      unchanged += r.unchanged;
      skipped += r.skipped;
      problems.push(...r.problems);
    } catch (e) {
      failures.push(`lignes ${i + 1}–${Math.min(i + MAX_ROWS_PER_CHUNK, rows.length)} : ${scrub(e instanceof Error ? e.message : "erreur")}`);
    }
  }
  console.log(`[source-sync] lecture ${tFetch} ms, total ingestion ${Date.now() - started} ms, ${rows.length} commandes Hyper`);
  if (failures.length) throw new Error(`Import partiel, ${failures.length} lot(s) en échec (${failures[0]}). Nouvelle tentative automatique.`);

  // Nouvelles commandes d'un créneau déjà dispatché : affectées seules au picker le moins chargé (sans relancer le dispatch).
  let autoAssigned = 0;
  try {
    autoAssigned = await autoAssignNewOrders();
  } catch (e) {
    console.error("[auto-assign]", e);
  }

  // Chaque Hyper reçoit son compte Master Magasin (mot de passe temporaire : à générer dans « Comptes magasins »).
  const accounts = await ensureStoreAccounts();
  if (accounts.length > 0) {
    await notifyOps({
      type: "accounts_created",
      title: `${accounts.length} compte(s) magasin créé(s)`,
      message: `Comptes créés pour : ${accounts.map((a) => a.storeName).join(", ")}. Ouvrez « Comptes magasins » pour générer leurs mots de passe temporaires.`,
    });
  }

  return {
    changed: added + updated > 0 || accounts.length > 0 || autoAssigned > 0,
    summary: {
      at: new Date().toISOString(),
      durationMs: Date.now() - started,
      rowsRead: parsed.totalRows,
      hyperOrders: parsed.orders.length,
      skippedNonHyper: parsed.skippedNonHyper,
      added,
      updated,
      unchanged,
      skipped: skipped + parsed.errors.length,
      problems: problems.slice(0, 20),
    },
  };
}

/**
 * Lance une synchronisation si la source est configurée et qu'une passe est due (verrou + planification en base).
 * Succès : prochaine passe dans 30 s (SYNC_INTERVAL_SECONDS). Échec : l'erreur est enregistrée (visible dans la barre de statut) et la
 * passe est relancée automatiquement après 5, 10, 20, 40 puis 60 s.
 */
export async function syncIfDue(): Promise<void> {
  if (!sourceConfigured() || !(await tryAcquireSync())) return;
  try {
    // Garde-fou : la fonction est tuée à 60 s ; on préfère échouer proprement à 50 s (erreur visible, verrou libéré, relance auto).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("La synchronisation dépasse 50 s (base de données lente ?). Nouvelle tentative automatique.")), 50_000);
    });
    const { summary, changed } = await Promise.race([runOnce(), deadline]).finally(() => clearTimeout(timer));
    await finishSync({ ok: true, changed, summary });
  } catch (e) {
    await finishSync({ ok: false, changed: false, error: scrub(e instanceof Error ? e.message : "Erreur de synchronisation.") });
  }
}
