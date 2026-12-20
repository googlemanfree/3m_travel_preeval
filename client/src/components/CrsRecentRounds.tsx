import React from "react";
import { ExternalLink } from "lucide-react";
import { CRS_HISTORY_SOURCE, LATEST_INVITATION_ROUNDS, LATEST_ROUNDS_VERIFIED_AT, type InvitationCategory } from "@/data/crsHistoricalRounds";

const CATEGORY_LABELS: Record<InvitationCategory, string> = {
  cec: "Expérience canadienne (CEC)",
  provincial: "Candidats des provinces (PNP)",
  sante: "Santé et services sociaux",
};

/** Dernier tirage connu de chaque catégorie, tiré tel quel du fichier des rondes (jamais recalculé ni arrondi ici). */
export function latestRoundPerCategory() {
  const seen = new Set<InvitationCategory>();
  return LATEST_INVITATION_ROUNDS.filter((round) => {
    if (seen.has(round.category)) return false;
    seen.add(round.category);
    return true;
  });
}

/** Plus bas seuil parmi les derniers tirages hors PNP (le PNP inclut +600 points) : repère pour proposer d'autres voies. */
export function lowestRecentThreshold(): number {
  return Math.min(...latestRoundPerCategory().filter((round) => round.category !== "provincial").map((round) => round.minScore));
}

/** Repères des derniers tirages par catégorie, avec la date de chaque tirage et la date du relevé. */
export default function CrsRecentRounds({ score }: { score?: number }) {
  const rounds = latestRoundPerCategory();
  return (
    <section aria-labelledby="crs-recent-rounds-title" className="rounded-xl border border-slate-200 bg-white p-4" data-testid="crs-recent-rounds">
      <h4 id="crs-recent-rounds-title" className="text-sm font-black text-slate-950">Derniers tirages Entrée express, par catégorie</h4>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b border-slate-200 text-xs text-slate-600"><th className="py-1.5 pr-3 font-bold">Catégorie</th><th className="px-2 py-1.5 font-bold">Date du tirage</th><th className="px-2 py-1.5 text-right font-bold">Note minimale</th>{typeof score === "number" && <th className="px-2 py-1.5 text-right font-bold">Votre écart</th>}</tr></thead>
          <tbody>
            {rounds.map((round) => (
              <tr key={round.roundNum} className="border-b border-slate-100" data-testid={`crs-round-${round.category}`}>
                <td className="py-1.5 pr-3 text-slate-800">{CATEGORY_LABELS[round.category]}<span className="block text-[11px] text-slate-500">{round.roundNum}</span></td>
                <td className="px-2 py-1.5 text-slate-800">{round.date}</td>
                <td className="px-2 py-1.5 text-right font-black text-blue-900">{round.minScore}</td>
                {typeof score === "number" && <td className={`px-2 py-1.5 text-right font-bold ${score - round.minScore >= 0 ? "text-emerald-800" : "text-red-800"}`}>{score - round.minScore >= 0 ? `+${score - round.minScore}` : `−${Math.abs(score - round.minScore)}`}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-slate-600" data-testid="crs-recent-rounds-note">
        Relevé le {new Date(LATEST_ROUNDS_VERIFIED_AT).toLocaleDateString("fr-FR")} sur la page officielle d’IRCC ; des tirages plus récents ont pu avoir lieu depuis. Le seuil PNP inclut les 600 points de la désignation. La note minimale change à chaque tirage : ces repères n’annoncent aucune invitation.{" "}
        <a className="font-semibold text-blue-800 underline" href={CRS_HISTORY_SOURCE.url} target="_blank" rel="noreferrer noopener">Page officielle des tirages<ExternalLink className="ml-0.5 inline h-3 w-3" aria-hidden="true" /></a>
      </p>
    </section>
  );
}
