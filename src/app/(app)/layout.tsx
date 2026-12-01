import { portalBase } from "@/lib/portal";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listSidebarStores } from "@/lib/permissions";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const base = await portalBase();
  const stores = await listSidebarStores(user);

  const banner = user.mustChangePassword ? (
    <div className="border-b border-accent/30 bg-accent/10 px-4 py-2.5 text-sm text-accent-ink sm:px-6">
      Votre mot de passe est temporaire.{" "}
      <Link href={`${base}/account`} className="font-semibold underline underline-offset-2">
        Le modifier maintenant
      </Link>
      .
    </div>
  ) : null;

  return (
    <AppShell
      user={{ name: user.name, role: user.role }}
      stores={stores.map((s) => ({ id: s.id, name: s.name }))}
      showBell={user.role === "OPS_MASTER"}
      banner={banner}
    >
      {children}
    </AppShell>
  );
}
