import type { OrderStatus, PickerStatus } from "@/lib/tracking";

/** Couleurs communes : vert = terminé / disponible, jaune = presque terminé, rouge = chargé / en retard. */
export const ORDER_STATUS_STYLE: Record<OrderStatus, { chip: string; dot: string }> = {
  DONE: { chip: "bg-success/15 text-success ring-success/35", dot: "bg-success" },
  IN_PROGRESS: { chip: "bg-primary/10 text-primary ring-primary/30", dot: "bg-primary" },
  PENDING: { chip: "bg-muted text-muted-foreground ring-border", dot: "bg-muted-foreground/50" },
  DELAYED: { chip: "bg-destructive/10 text-destructive ring-destructive/30", dot: "bg-destructive" },
};

export const PICKER_STATUS_STYLE: Record<PickerStatus, { chip: string; dot: string }> = {
  AVAILABLE: { chip: "bg-success/15 text-success ring-success/35", dot: "bg-success" },
  ALMOST: { chip: "bg-accent/20 text-accent-ink ring-accent/45", dot: "bg-accent" },
  BUSY: { chip: "bg-destructive/10 text-destructive ring-destructive/30", dot: "bg-destructive" },
};
