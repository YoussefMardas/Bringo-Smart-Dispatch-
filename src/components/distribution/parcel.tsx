import { cn } from "@/lib/utils";

const DONE_GREEN = "#16a34a";
export const PARCEL_COLORS = ["#2563eb", "#7c3aed", "#ea580c", "#0891b2", "#db2777", "#ca8a04", "#4f46e5", "#0d9488", "#9333ea", "#e11d48"];

/** Plafond d'affichage des boules (au-delà, la valeur exacte reste indiquée sous le colis). */
const MAX_BALLS = 60;

/**
 * Colis en carton. Ouvert tant que la commande n'est pas terminée : une boule par article (couleur du colis),
 * `shown` boules visibles. Terminé : fermé et vert.
 */
export function Parcel({
  color,
  articles,
  shown,
  done,
  justDone = false,
  lastDropped = -1,
}: {
  color: string;
  articles: number;
  shown: number;
  done: boolean;
  justDone?: boolean;
  /** Index de la boule qui vient d'être posée (animation de chute). */
  lastDropped?: number;
}) {
  const main = done ? DONE_GREEN : color;
  const n = Math.min(articles, MAX_BALLS);
  // Grille de boules dans l'intérieur du colis (x 22–98, y 48–74), remplie du bas vers le haut.
  const cols = Math.max(1, Math.ceil(Math.sqrt(n * (76 / 26))));
  const rows = Math.ceil(n / cols);
  const r = Math.max(1.6, Math.min(6, 76 / cols / 2 - 0.6, 26 / rows / 2 - 0.6));
  const balls = Array.from({ length: Math.min(shown, n) }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, n - row * cols);
    const x = 60 - ((inRow - 1) * (2 * r + 1)) / 2 + col * (2 * r + 1);
    const y = 74 - r - row * (2 * r + 1);
    return { i, x, y };
  });

  return (
    <svg viewBox="0 0 120 100" className={cn("h-[88px] w-[106px]", justDone && "parcel-done")} role="img" aria-label={done ? "Colis fermé, commande terminée" : "Colis ouvert"}>
      {done ? (
        <>
          <rect className="parcel-fill" x="12" y="38" width="96" height="52" rx="4" fill={main} fillOpacity="0.9" stroke="#15803d" strokeWidth="2.5" />
          <rect className="parcel-fill" x="8" y="28" width="104" height="14" rx="3" fill={main} stroke="#15803d" strokeWidth="2.5" />
          <rect x="52" y="28" width="16" height="62" fill="#ffffff" fillOpacity="0.55" />
          <path d="M44 66 l11 11 l22 -24" fill="none" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          {/* rabats ouverts */}
          <path className="parcel-fill" d="M12 44 L2 22 L30 30 L38 44 Z" fill={main} fillOpacity="0.35" stroke={main} strokeWidth="2" strokeLinejoin="round" />
          <path className="parcel-fill" d="M108 44 L118 22 L90 30 L82 44 Z" fill={main} fillOpacity="0.35" stroke={main} strokeWidth="2" strokeLinejoin="round" />
          <path className="parcel-fill" d="M38 44 L42 14 L78 14 L82 44 Z" fill={main} fillOpacity="0.2" stroke={main} strokeWidth="2" strokeLinejoin="round" />
          {/* carton : intérieur puis face avant */}
          <rect className="parcel-fill" x="12" y="42" width="96" height="48" rx="3" fill="#f6efe6" stroke={main} strokeWidth="2.5" />
          <rect x="16" y="46" width="88" height="40" rx="2" fill={main} fillOpacity="0.12" />
          {balls.map((b) => (
            <circle key={b.i} cx={b.x} cy={b.y} r={r} fill={color} stroke="#ffffff" strokeWidth="0.8" className={b.i === lastDropped ? "ball-drop" : undefined} />
          ))}
          <rect className="parcel-fill" x="12" y="76" width="96" height="14" rx="3" fill={main} fillOpacity="0.28" stroke={main} strokeWidth="2.5" />
        </>
      )}
    </svg>
  );
}
