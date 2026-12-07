import { DISPATCH_WHERE } from "@/lib/order-status";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getStoreOrNotFound } from "@/lib/permissions";
import { formatDateFr, formatSlot, resolveSelection, toDbDate } from "@/lib/slots";
import { getSlotOptions } from "@/lib/slot-options";
import type { StoredDistribution } from "@/lib/stored";
import { normalizeProgress } from "@/lib/tracking";
import { loadLiveStatuses } from "@/lib/live-progress";
import { NoData } from "@/components/no-data";
import { SlotPicker } from "@/components/slot-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GenerateForm } from "@/components/distribution/generate-form";
import { ResultView } from "@/components/distribution/result-view";

interface PageProps {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DistributionPage({ params, searchParams }: PageProps) {
  const { storeId } = await params;
  const user = await requireUser();
  const store = await getStoreOrNotFound(user, storeId);
  const options = await getSlotOptions(storeId);
  const { date, slot } = resolveSelection(options, await searchParams);
  if (slot === null) return <NoData title="Dispatch" storeName={store.name} role={user.role} />;
  const dbDate = toDbDate(date);

  const [workSlot, latest] = await Promise.all([
    prisma.workSlot.findUnique({
      where: { storeId_date_slot: { storeId, date: dbDate, slot } },
      include: { orders: { where: DISPATCH_WHERE, orderBy: { createdAt: "asc" } } },
    }),
    prisma.distribution.findFirst({ where: { storeId, date: dbDate, slot }, orderBy: { createdAt: "desc" } }),
  ]);

  const current = (workSlot?.orders ?? []).map((o) => ({ id: o.id, reference: o.reference, articles: o.articles }));
  const stored = latest ? (latest.result as unknown as StoredDistribution) : null;
  const signature = (list: { id: string; articles: number }[]) =>
    list
      .map((o) => `${o.id}:${o.articles}`)
      .sort()
      .join("|");
  const outdated = stored !== null && signature(stored.orders) !== signature(current);
  const live = stored ? await loadLiveStatuses(storeId, stored.orders.map((o) => o.id)) : null;
  const canEdit = user.role === "STORE_MASTER" || user.role === "OPS_MASTER" || user.role === "SUPER_ADMIN";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={store.name} title="Dispatch" description={`${formatDateFr(date)} · ${formatSlot(slot)}`}>
        <SlotPicker options={options} date={date} slot={slot} />
      </PageHeader>

      {latest && stored ? (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-end justify-between gap-4 pt-5">
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-semibold">
                  {stored.result.totalOrders} commandes · {latest.pickerCount} pickers
                </p>
                {outdated ? (
                  <Badge variant="warning">Commandes modifiées depuis la génération : régénérez</Badge>
                ) : (
                  <Badge variant="muted">Distribution à jour</Badge>
                )}
              </div>
              <GenerateForm
                key={latest.id}
                storeId={storeId}
                date={date}
                slot={slot}
                orderCount={current.length}
                initialPickers={latest.pickerCount}
                regenerate
              />
            </CardContent>
          </Card>

          <ResultView
            result={stored.result}
            pivot={stored.pivot}
            orders={stored.orders}
            minutesPerArticle={stored.minutesPerArticle}
            tracking={{
              storeId,
              distributionId: latest.id,
              progress: normalizeProgress(
                latest.progress,
                stored.result.pickers.map((p) => p.orderIds),
                live?.statuses,
              ),
              canEdit,
              sourceHasProgress: live?.hasColumns,
            }}
          />
        </>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Générer la distribution</CardTitle>
            <CardDescription>
              Indiquez le nombre de pickers : la distribution est générée automatiquement et le suivi du dispatch s'ouvre.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GenerateForm
              storeId={storeId}
              date={date}
              slot={slot}
              orderCount={current.length}
              initialPickers={workSlot?.pickers ?? 0}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
