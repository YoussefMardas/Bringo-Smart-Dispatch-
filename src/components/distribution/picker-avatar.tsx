const SKINS = ["#f5cba7", "#e0ac69", "#c68642", "#8d5524"];
const HAIRS = ["#3b2f2f", "#1b1b1b", "#6b4423", "#2f2a26"];

/**
 * Préparateur de commandes : personnage humain illustré, casquette et gilet violet de logistique.
 * Dessin original (aucun logo de marque) ; `variant` change teint et cheveux pour distinguer les pickers.
 * `carrying` : couleur de l'article porté en main (aller-retour vers le colis).
 */
export function PickerAvatar({
  variant = 0,
  working = false,
  carrying,
  size = 64,
}: {
  variant?: number;
  working?: boolean;
  carrying?: string | null;
  size?: number;
}) {
  const skin = SKINS[variant % SKINS.length];
  const hair = HAIRS[(variant + 1) % HAIRS.length];
  return (
    <svg
      viewBox="0 0 64 88"
      width={size}
      height={(size * 88) / 64}
      role="img"
      aria-label="Préparateur de commandes"
      className={working ? "avatar-bob" : undefined}
    >
      {/* jambes et chaussures */}
      <rect x="21" y="60" width="9" height="22" rx="3" fill="#1f2a44" />
      <rect x="34" y="60" width="9" height="22" rx="3" fill="#1f2a44" />
      <rect x="18" y="80" width="13" height="6" rx="3" fill="#0f172a" />
      <rect x="33" y="80" width="13" height="6" rx="3" fill="#0f172a" />
      {/* bras (manches) */}
      <rect x="9" y="38" width="9" height="22" rx="4.5" fill="#dbeafe" />
      <rect x="46" y="38" width="9" height="22" rx="4.5" fill="#dbeafe" />
      <circle cx="13.5" cy="61" r="4.5" fill={skin} />
      <circle cx="50.5" cy="61" r="4.5" fill={skin} />
      {/* buste + gilet violet */}
      <rect x="15" y="34" width="34" height="30" rx="8" fill="#dbeafe" />
      <path d="M17 36 h11 l4 6 l4 -6 h11 v26 a3 3 0 0 1 -3 3 h-24 a3 3 0 0 1 -3 -3 z" fill="#7c3aed" />
      <rect x="17" y="50" width="30" height="3.5" fill="#e9d5ff" />
      <rect x="17" y="57" width="30" height="3.5" fill="#e9d5ff" />
      <path d="M32 42 v23" stroke="#5b21b6" strokeWidth="1.5" />
      {/* cou et tête */}
      <rect x="28" y="28" width="8" height="8" rx="3" fill={skin} />
      <circle cx="32" cy="22" r="12" fill={skin} />
      <path d="M20.5 22 c0 -3 1.5 -5 3 -6 l1 6 z" fill={hair} />
      <path d="M43.5 22 c0 -3 -1.5 -5 -3 -6 l-1 6 z" fill={hair} />
      <circle cx="27.5" cy="23" r="1.6" fill="#0f172a" />
      <circle cx="36.5" cy="23" r="1.6" fill="#0f172a" />
      <path d="M27.5 28 q4.5 4 9 0" fill="none" stroke="#7f1d1d" strokeWidth="1.8" strokeLinecap="round" />
      {/* casquette */}
      <path d="M19.5 18 a12.5 12 0 0 1 25 0 z" fill="#1e3a8a" />
      <path d="M19 18 h26 q6 0 9 3 q-4 1.5 -9 1.5 h-26 z" fill="#172c6b" />
      <circle cx="32" cy="12" r="2.2" fill="#f59e0b" />
      {/* article porté */}
      {carrying && <circle cx="50.5" cy="53" r="5" fill={carrying} stroke="#ffffff" strokeWidth="1.5" />}
    </svg>
  );
}
