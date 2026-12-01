import type { ReactNode } from "react";
import { Store, type LucideIcon } from "lucide-react";

/** En-tête de page : carte blanche avec pastille d'icône, titre en gras, description et actions. */
export function PageHeader({
  eyebrow,
  title,
  description,
  icon: Icon = Store,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6">
      <div className="flex min-w-0 items-center gap-4 sm:gap-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-primary sm:h-16 sm:w-16">
          <Icon size={28} strokeWidth={1.6} />
        </span>
        <div className="min-w-0">
          {eyebrow && <p className="label-mono mb-1 truncate">{eyebrow}</p>}
          <h1 className="text-xl font-bold leading-tight tracking-tight sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-end gap-3">{children}</div>}
    </header>
  );
}
