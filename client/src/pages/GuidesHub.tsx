import { useEffect } from "react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { ArrowRight } from "lucide-react";
import { GUIDES, GUIDE_CODES } from "@/data/guidesData";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";

export const GUIDES_HUB_TITLE = "Guides pratiques mobilité | 3M TRAVEL AGENCY";
export const GUIDES_HUB_DESCRIPTION = "Documents, calendrier, financement, budget, premières démarches et vocabulaire : les guides pratiques pour préparer un projet de mobilité.";

export default function GuidesHub() {
  useEffect(() => {
    setPageSeo({ title: GUIDES_HUB_TITLE, description: GUIDES_HUB_DESCRIPTION });
  }, []);

  return (
    <ServicePageShell
      eyebrow="Aide · Guides pratiques"
      title="Les guides pour préparer votre projet"
      introduction="Des repères simples pour les points qui bloquent le plus souvent un dossier : documents, calendrier, financement, budget, premières démarches sur place et vocabulaire."
      primaryHref="/?project=travail#evaluation-multi"
      primaryLabel="Commencer l’évaluation gratuite"
      secondaryHref="/faq"
      secondaryLabel="Questions fréquentes"
      notice="Ces guides sont généraux et rédigés pour durer : les conditions, montants et délais changent et se vérifient auprès des autorités concernées. Aucun résultat n’est garanti."
      heroVisual={getServiceVisual("mobilite")}
    >
      <ServiceSection title="Tous les guides" introduction="Choisissez le sujet qui vous concerne.">
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="guides-list">
          {GUIDES.map((guide, index) => (
            <li key={guide.slug}>
              {/* Billet de guide : talon bleu nuit avec un code de trois lettres, perforation, puis le lien de lecture. */}
              <article className="route-ticket">
                <div className="route-ticket__stub bg-[#0a2b5c]">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Guide {String(index + 1).padStart(2, "0")}</p>
                  <span className="route-ticket__code text-white/90" aria-hidden="true">{GUIDE_CODES[guide.slug] ?? "GUI"}</span>
                </div>
                <div className="flex flex-1 flex-col px-5 pb-4 pt-4">
                  <h2 className="text-lg font-extrabold leading-snug text-slate-950">
                    <a href={`/guides/${guide.slug}`} className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">{guide.title}</a>
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{guide.description}</p>
                </div>
                <div className="route-ticket__perforation" aria-hidden="true" />
                <a href={`/guides/${guide.slug}`} className="inline-flex min-h-11 items-center gap-2 px-5 py-3 text-sm font-black text-[#0a2b5c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">
                  Lire le guide <span className="route-dash" aria-hidden="true" /><ArrowRight className="-ml-1 h-4 w-4" aria-hidden="true" />
                </a>
              </article>
            </li>
          ))}
        </ul>
      </ServiceSection>
    </ServicePageShell>
  );
}
