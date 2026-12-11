import { useEffect } from "react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { getEnglishContentByFrId } from "@/data/procedures107English";
import { ENGLISH_PROCEDURE_ENTRIES } from "@/lib/englishProcedures";
import { englishAssessmentHref } from "@shared/englishProcedurePages";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import { EN_COMMERCIAL_PAGES_VALIDATED } from "@shared/enCommercialPages";

/** Regroupement de l'annuaire anglais par type de procédure (e-Visa repérés par leur identifiant). */
const PROCEDURE_GROUPS = [
  { key: "work", label: "Work visa", title: "Work", introduction: "Work permits and employer-sponsored routes, destination by destination.", match: (frId: string, visaType: string) => visaType === "travail" && !frId.endsWith("-evisa") },
  { key: "study", label: "Study visa", title: "Study", introduction: "Study permits and student visas: admission, funds and documents.", match: (frId: string, visaType: string) => visaType === "etudes" && !frId.endsWith("-evisa") },
  { key: "visitor", label: "Visitor visa", title: "Visit and short stay", introduction: "Short-stay and Schengen visitor visas.", match: (frId: string, visaType: string) => visaType === "visiteur" && !frId.endsWith("-evisa") },
  { key: "evisa", label: "e-Visa", title: "e-Visas", introduction: "Online visas: eligibility, documents and the official portal to check.", match: (frId: string) => frId.endsWith("-evisa") },
] as const;

export default function EnProcedures() {
  useEffect(() => {
    setPageSeo({
      title: "Procedures by destination | 3M TRAVEL AGENCY",
      description: "Steps, documents and key points by destination for visas, study abroad and work. Free assessment before any commitment.",
      noindex: !EN_COMMERCIAL_PAGES_VALIDATED,
    });
    document.documentElement.lang = "en";
  }, []);

  return (
    <ServicePageShell
      lang="en"
      eyebrow="Procedures · By destination"
      title="Procedures by destination"
      introduction="Each procedure is adapted to the destination: main steps, documents to prepare and points to check with the official authority."
      primaryHref={englishAssessmentHref("travail")}
      primaryLabel="Start the free assessment"
      secondaryHref="/procedures"
      secondaryLabel="Version française"
      notice="Rules change. Always check with the official authority concerned. No result is guaranteed."
      heroVisual={getServiceVisual("mobilite")}
    >
      <div data-testid="en-procedures-list">
      {PROCEDURE_GROUPS.map((group) => {
        const entries = ENGLISH_PROCEDURE_ENTRIES.filter((entry) => group.match(entry.frId, entry.visaType));
        if (entries.length === 0) return null;
        return (
          <ServiceSection key={group.key} title={group.title} introduction={group.introduction}>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid={`en-procedures-${group.key}`}>
              {entries.map((entry) => (
                <li key={entry.enSlug} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <a href={entry.enPath} className="text-base font-black text-blue-900 hover:underline">{entry.name} — {group.label}</a>
                  {getEnglishContentByFrId(entry.frId) && <p className="mt-1 text-sm leading-6 text-slate-600">{getEnglishContentByFrId(entry.frId)?.description}</p>}
                </li>
              ))}
            </ul>
          </ServiceSection>
        );
      })}
      </div>
    </ServicePageShell>
  );
}
