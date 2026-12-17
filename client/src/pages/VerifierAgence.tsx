import { useEffect, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { ChecklistSection, CommitmentsSection, FaqSection, StepsSection } from "@/components/PageEnrichment";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import { CopyIdentifierChip } from "@/components/CopyIdentifierChip";
import { AGENCY_3M_DOES, AGENCY_CHECKS, AGENCY_CHECK_FAQ, AGENCY_IF_SCAMMED, AGENCY_RED_FLAGS } from "@/data/contentCampaign";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import { LEGAL_ENTITY, SINCE_SHORT_FR } from "@shared/legalIdentity";

const TITLE = "Vérifier une agence avant de payer | 3M TRAVEL AGENCY";
const DESCRIPTION = "Signes d’une offre frauduleuse, vérifications à faire avant de payer une agence de visa, d’études ou d’emploi, et ce que 3M TRAVEL AGENCY s’engage à faire et à ne jamais faire.";

export default function VerifierAgence() {
  useEffect(() => {
    setPageSeo({ title: TITLE, description: DESCRIPTION });
  }, []);

  const identity = COMPANY_PROFILE.legalIdentifiers;

  return (
    <ServicePageShell
      eyebrow="Confiance · Se protéger des arnaques"
      title="Vérifier une agence avant de payer"
      introduction="Les promesses de visa, d’emploi ou d’admission « assurés » sont le signe le plus courant d’une escroquerie. Voici comment reconnaître une offre douteuse, quoi vérifier avant de payer, et ce que vous pouvez exiger de nous."
      primaryHref="/contact"
      primaryLabel="Poser une question à l’agence"
      secondaryHref="/faq"
      secondaryLabel="Questions fréquentes"
      notice="Cette page est un guide général de prévention. Aucune agence, y compris la nôtre, ne peut décider à la place des autorités, des écoles ou des employeurs."
      heroVisual={getServiceVisual("mobilite")}
    >
      <CommitmentsSection
        title="Les signaux d’alerte"
        introduction="Un seul de ces signes suffit pour suspendre tout paiement et vérifier."
        items={AGENCY_RED_FLAGS}
        tone="slate"
        testId="agency-red-flags"
      />

      <StepsSection
        title="Ce qu’il faut vérifier avant de payer"
        introduction="Six vérifications simples, à faire avec n’importe quelle agence."
        steps={AGENCY_CHECKS}
        testId="agency-checks"
      />

      <ChecklistSection
        title="Ce que 3M TRAVEL AGENCY s’engage à faire"
        introduction="Vous pouvez nous les réclamer à tout moment."
        items={AGENCY_3M_DOES}
        tone="white"
        testId="agency-3m-does"
      />

      <ServiceSection title="Vérifier 3M TRAVEL AGENCY" introduction="Ne nous croyez pas sur parole : recoupez ces informations.">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]" data-testid="agency-identity">
          {/* Fiche d'identité légale en bordereau : chaque numéro se copie pour être collé dans la recherche du registre. */}
          <article className="carnet-bordereau">
            <header className="carnet-bordereau__head">
              <div className="min-w-0">
                <p className="carnet-bordereau__ref">Fiche d’identité légale</p>
                <p className="carnet-title mt-1 text-xl text-slate-950">{COMPANY_PROFILE.publicName}</p>
              </div>
              <span className="carnet-stamp" data-tone="paid" aria-hidden="true">Immatriculée</span>
            </header>
            <dl className="px-5 py-2 text-sm sm:px-6">
              <IdentityLine label="Raison sociale">{LEGAL_ENTITY}</IdentityLine>
              <IdentityLine label="Registre">{identity.registryAuthority}</IdentityLine>
              <IdentityLine label="Numéro RCCM" mono>
                {identity.registration}
                <CopyIdentifierChip value={identity.registration} label="numéro RCCM" />
              </IdentityLine>
              <IdentityLine label="NIU (identifiant fiscal)" mono>
                {identity.taxpayerId}
                <CopyIdentifierChip value={identity.taxpayerId} label="NIU" />
              </IdentityLine>
              {SINCE_SHORT_FR && (
                <div className="carnet-bordereau__line flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5" data-testid="agency-since">
                  <dt className="text-slate-600">Ancienneté</dt>
                  <dd className="text-right font-semibold text-slate-900">{SINCE_SHORT_FR}</dd>
                </div>
              )}
              <IdentityLine label="Adresse" last>Biyem-Assi, Montée Chapelle Obili, Yaoundé, Cameroun</IdentityLine>
            </dl>
          </article>
          <div className="field-note p-6 text-sm leading-6 text-slate-700">
            <p className="font-black text-slate-950">Comment recouper</p>
            <ol className="itinerary mt-4">
              <li data-state="todo"><span className="itinerary__stop" aria-hidden="true">1</span><p className="pt-1">Copiez notre numéro RCCM et collez-le dans la recherche du registre officiel : il doit correspondre à notre raison sociale.</p></li>
              <li data-state="todo"><span className="itinerary__stop" aria-hidden="true">2</span><p className="pt-1">Venez à l’agence à Yaoundé ou demandez un échange en visioconférence.</p></li>
              <li data-state="todo"><span className="itinerary__stop" aria-hidden="true">3</span><p className="pt-1">Écrivez-nous depuis notre domaine officiel : <strong className="break-all">{COMPANY_PROFILE.publicEmail}</strong>.</p></li>
            </ol>
            <a href={identity.registrySearchUrl} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0a2b5c] px-4 py-2 text-sm font-black text-white hover:bg-[#061a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c] focus-visible:ring-offset-2">
              Ouvrir le registre officiel <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </ServiceSection>

      <ChecklistSection
        title="Si vous avez déjà payé une agence douteuse"
        introduction="Agissez vite et gardez tout."
        items={AGENCY_IF_SCAMMED}
        tone="slate"
        testId="agency-if-scammed"
      />

      <FaqSection title="Questions sur la vérification" items={AGENCY_CHECK_FAQ} testId="agency-faq" />
    </ServicePageShell>
  );
}

function IdentityLine({ label, children, mono, last }: { label: string; children: ReactNode; mono?: boolean; last?: boolean }) {
  return (
    <div className={`${last ? "" : "carnet-bordereau__line "}flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5`}>
      <dt className="text-slate-600">{label}</dt>
      <dd className={`flex flex-wrap items-center justify-end gap-2 text-right font-semibold text-slate-900 ${mono ? "font-mono" : ""}`}>{children}</dd>
    </div>
  );
}
