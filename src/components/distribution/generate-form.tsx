"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Shuffle } from "lucide-react";
import { MAX_ORDERS_PER_PICKER } from "@/lib/rules";
import { usePortalBase } from "@/lib/use-portal";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { generateDistributionAction } from "@/app/(app)/[storeId]/distribution/actions";

interface Props {
  storeId: string;
  date: string;
  slot: string;
  orderCount: number;
  initialPickers: number;
  /** true quand une distribution existe déjà pour ce créneau (le bouton devient « Régénérer »). */
  regenerate?: boolean;
}

/** Nombre de pickers + « Générer la distribution » : génère, enregistre, puis ouvre la page de dispatch. */
export function GenerateForm({ storeId, date, slot, orderCount, initialPickers, regenerate = false }: Props) {
  const router = useRouter();
  const base = usePortalBase();
  const [pickers, setPickers] = useState(initialPickers > 0 ? String(initialPickers) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const minPickers = Math.max(1, Math.ceil(orderCount / MAX_ORDERS_PER_PICKER));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(pickers);
    if (!Number.isInteger(n) || n < 1) return setError("Saisissez un nombre de pickers (entier ≥ 1).");
    if (orderCount === 0) return setError("Aucune commande à distribuer sur ce créneau.");
    if (n < minPickers) {
      return setError(`${orderCount} commandes à répartir : avec ${MAX_ORDERS_PER_PICKER} commandes maximum par picker, il faut au moins ${minPickers} pickers.`);
    }
    startTransition(async () => {
      setError(null);
      const r = await generateDistributionAction({ storeId, date, slot, pickers: n });
      if (!r.ok) return setError(r.error);
      router.push(`${base}/${storeId}/distribution?date=${date}&slot=${encodeURIComponent(slot)}`);
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-44 flex-col gap-2">
          <Label htmlFor={`pickers-${regenerate ? "r" : "g"}`}>Number of Pickers</Label>
          <Input
            id={`pickers-${regenerate ? "r" : "g"}`}
            type="number"
            min={1}
            inputMode="numeric"
            placeholder={`min. ${minPickers}`}
            value={pickers}
            onChange={(e) => setPickers(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={pending || orderCount === 0} variant={regenerate ? "outline" : "default"}>
          <Shuffle size={15} />
          {pending ? "Génération…" : regenerate ? "Régénérer la distribution" : "Générer la distribution"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {orderCount} commande(s) · {MAX_ORDERS_PER_PICKER} commandes maximum par picker, soit au moins {minPickers} pickers pour ce créneau.
      </p>
      {error && <p className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{error}</p>}
    </form>
  );
}
