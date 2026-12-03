import { useEffect } from "react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { PROCEDURES_ENGLISH_CONTENT } from "@/data/procedures107English";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import { EN_COMMERCIAL_PAGES_VALIDATED } from "@shared/enCommercialPages";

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
      primaryHref="/?project=travail#evaluation-multi"
      primaryLabel="Start the free assessment"
      secondaryHref="/procedures"
      secondaryLabel="Version française"
      notice="Rules change. Always check with the official authority concerned. No result is guaranteed."
      heroVisual={getServiceVisual("mobilite")}
    >
      <ServiceSection title="Available in English" introduction="Choose a destination to see its steps and documents.">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="en-procedures-list">
          {PROCEDURES_ENGLISH_CONTENT.map((entry) => (
            <li key={entry.enSlug} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <a href={`/en/procedures/${entry.enSlug}`} className="text-base font-black text-blue-900 hover:underline">{entry.name}</a>
              <p className="mt-1 text-sm leading-6 text-slate-600">{entry.description}</p>
            </li>
          ))}
        </ul>
      </ServiceSection>
    </ServicePageShell>
  );
}
