import { Gauge } from "lucide-react";
import { DATA_SAVER_LABELS, type DataSaverPreference } from "@shared/dataSaver";
import { useAnimationPreferences } from "@/contexts/AnimationPreferencesContext";

const ORDER: DataSaverPreference[] = ["auto", "on", "off"];

/** Réglage « Économie de données » (pied de page) : moins d'images lourdes et plus d'animations, pour les petites connexions. */
export default function DataSaverToggle({ className = "" }: { className?: string }) {
  const { dataSaverPreference, setDataSaverPreference, dataSaver } = useAnimationPreferences();
  return (
    <div className={`flex flex-wrap items-center gap-2 text-xs text-slate-300 ${className}`} role="group" aria-label="Économie de données" data-testid="data-saver-toggle">
      <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Économie de données</span>
      {ORDER.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={dataSaverPreference === value}
          onClick={() => setDataSaverPreference(value)}
          className={`rounded-full border px-2.5 py-0.5 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${dataSaverPreference === value ? "border-amber-300 bg-amber-300 text-slate-950" : "border-white/30 text-slate-100 hover:bg-white/10"}`}
          data-testid={`data-saver-${value}`}
        >
          {DATA_SAVER_LABELS[value]}
        </button>
      ))}
      {dataSaverPreference === "auto" && <span className="text-slate-400" data-testid="data-saver-state">{dataSaver ? "(actif sur cette connexion)" : "(inactif)"}</span>}
    </div>
  );
}
