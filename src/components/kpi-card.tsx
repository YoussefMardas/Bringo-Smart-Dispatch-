/** Carte indicateur : fond teinté, libellé à chasse fixe, grand chiffre ; `tone` colore le chiffre, `active` l'entoure. */
export function KpiCard({
  label,
  value,
  hint,
  index = 0,
  tone = "default",
  active = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  index?: number;
  tone?: "default" | "violet" | "danger" | "success" | "primary";
  active?: boolean;
}) {
  const color = { default: "text-foreground", violet: "text-violet", danger: "text-destructive", success: "text-success", primary: "text-primary" }[tone];
  return (
    <div
      className={`animate-rise rounded-2xl border bg-muted p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-soft ${active ? "border-primary ring-1 ring-primary" : "border-border"}`}
      style={{ ["--d" as string]: `${index * 70}ms` }}
    >
      <p className="label-mono">{label}</p>
      <p className={`mt-2.5 text-[2.1rem] font-bold leading-none tracking-tight tabular-nums ${color}`}>{value}</p>
      {hint && <p className="mt-2.5 text-xs leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}
