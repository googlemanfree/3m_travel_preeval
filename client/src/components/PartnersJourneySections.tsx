import { ArrowRight, CheckCircle2 } from "lucide-react";
import { CommitmentsSection, StepsSection } from "@/components/PageEnrichment";
import { ServiceSection } from "@/components/ServicePageShell";
import { PARTNERS_GUARANTEES, PARTNERS_HERO, PARTNERS_MODEL, PARTNERS_PROCESS, PARTNERS_WHY, type Lang } from "@/data/partnersJourney";
import { PARTNER_ROUTES } from "@shared/partnerModule";

/**
 * Parcours « Employeurs et agences partenaires » : pourquoi 3M, circuit de vérification et de traitement des profils,
 * garanties et modèle économique. Les demandes de partenariat renvoient vers l'inscription B2B existante (/employeurs).
 */
export function PartnersJourneySections({ lang }: { lang: Lang }) {
  const why = PARTNERS_WHY[lang];
  const process = PARTNERS_PROCESS[lang];
  const guarantees = PARTNERS_GUARANTEES[lang];
  const model = PARTNERS_MODEL[lang];
  return (
    <div data-testid="partners-journey">
      <CommitmentsSection title={why.title} introduction={why.intro} items={why.items} tone="white" testId="partners-why" />
      <StepsSection title={process.title} introduction={process.intro} steps={process.steps} tone="slate" testId="partners-process" />
      <CommitmentsSection title={guarantees.title} items={guarantees.items} tone="blue" testId="partners-guarantees" />
      <ServiceSection title={model.title} tone="white">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6" data-testid="partners-model">
          <ul className="grid gap-3">
            {model.items.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm font-medium leading-6 text-slate-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-600">{model.note}</p>
          <a href={PARTNER_ROUTES.register} data-testid="partners-model-cta" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white hover:bg-blue-800">
            {PARTNERS_HERO[lang].primary} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </ServiceSection>
    </div>
  );
}
