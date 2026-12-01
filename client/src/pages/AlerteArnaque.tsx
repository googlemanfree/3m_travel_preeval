import { useEffect } from "react";
import { AlertTriangle, ExternalLink, Mail, MessageCircle, Phone } from "lucide-react";
import { ChecklistSection } from "@/components/PageEnrichment";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import { setPageSeo } from "@/lib/pageSeo";

const TITLE = "Alerte arnaque : nos seuls canaux officiels | 3M TRAVEL AGENCY";
const DESCRIPTION =
  "Des escrocs peuvent usurper le nom d’une agence. Voici les seuls canaux officiels de 3M TRAVEL AGENCY, comment vérifier un message et comment signaler une tentative.";

/** Gestes à faire dès qu'un message ou un appel semble suspect. */
export const SCAM_ALERT_CHECKS = [
  "Un message qui promet un visa, un emploi ou une admission « garantis » n'est pas un message de notre agence : nous ne promettons jamais de décision.",
  "Vérifiez le numéro ou l'adresse e-mail de l'expéditeur : ils doivent figurer dans la liste ci-dessus, caractère par caractère.",
  "Ne payez jamais sous la pression d'un délai (« dernière place », « payez dans l'heure »). Demandez les conditions par écrit et vérifiez-les avec nous par un canal officiel.",
  "Ne transmettez jamais un mot de passe, un code reçu par SMS ou une photo de carte bancaire : aucun conseiller n'en a besoin.",
  "En cas de doute, ne répondez pas au message reçu : écrivez-nous vous-même sur un canal officiel pour confirmer.",
] as const;

export default function AlerteArnaque() {
  useEffect(() => {
    setPageSeo({ title: TITLE, description: DESCRIPTION });
  }, []);

  const yaounde = COMPANY_PROFILE.offices.cameroon;
  const ottawa = COMPANY_PROFILE.offices.ottawa;
  const chip = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-300 bg-white px-4 py-2 text-sm font-black text-blue-900 hover:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2";

  return (
    <ServicePageShell
      eyebrow="Confiance · Alerte arnaque"
      title="Alerte arnaque : nos seuls canaux officiels"
      introduction="Des personnes mal intentionnées peuvent se faire passer pour une agence, copier son nom ou ses photos et vous demander de l'argent. Voici comment reconnaître nos vrais canaux et signaler une tentative."
      primaryHref="/contact"
      primaryLabel="Vérifier un message auprès de l’agence"
      secondaryHref="/verifier-une-agence"
      secondaryLabel="Vérifier une agence avant de payer"
      notice="Cette page est un guide de prévention. En cas de paiement déjà effectué à un faux interlocuteur, conservez les preuves et signalez-le aussi aux autorités compétentes de votre pays."
    >
      <ServiceSection title="Nos seuls canaux officiels" introduction="Toute autre adresse, tout autre numéro ou tout autre compte qui se réclame de nous doit être considéré comme suspect jusqu'à vérification.">
        <div className="grid gap-4 md:grid-cols-2" data-testid="scam-official-channels">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm">
            <p className="font-black text-slate-950">{yaounde.label}</p>
            <ul className="mt-3 space-y-2 text-slate-700">
              <li className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-blue-700" aria-hidden="true" /> WhatsApp (canal principal) : <strong>{yaounde.whatsappDisplay}</strong></li>
              <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-blue-700" aria-hidden="true" /> Ligne fixe (appels uniquement) : <strong>{yaounde.phoneDisplay}</strong></li>
              <li>{yaounde.addressLines.join(", ")}</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm">
            <p className="font-black text-slate-950">{ottawa.label}</p>
            <ul className="mt-3 space-y-2 text-slate-700">
              <li className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-blue-700" aria-hidden="true" /> WhatsApp (sur rendez-vous) : <strong>{ottawa.whatsappDisplay}</strong></li>
              <li>{ottawa.addressLines.join(", ")}</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm md:col-span-2">
            <p className="font-black text-slate-950">En ligne</p>
            <ul className="mt-3 space-y-2 text-slate-700">
              <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-blue-700" aria-hidden="true" /> E-mail : <strong>{COMPANY_PROFILE.publicEmail}</strong></li>
              <li>Site : <strong>{COMPANY_PROFILE.website.replace("https://", "")}</strong></li>
            </ul>
          </div>
        </div>
      </ServiceSection>

      <ChecklistSection title="Avant de répondre ou de payer" introduction="Cinq réflexes simples." items={[...SCAM_ALERT_CHECKS]} tone="slate" testId="scam-checks" />

      <ServiceSection title="Signaler une tentative" introduction="Dites-nous ce qui vous a été envoyé : cela protège d'autres candidats.">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-sm leading-6 text-slate-800" data-testid="scam-report">
          <p className="flex items-center gap-2 font-black text-slate-950"><AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" /> Que nous transmettre ?</p>
          <ul className="mt-3 list-disc space-y-1 pl-5">
            <li>Une capture d'écran du message, avec le numéro ou l'adresse de l'expéditeur.</li>
            <li>Le lien du site ou du compte utilisé, s'il y en a un.</li>
            <li>La date et, le cas échéant, le moyen de paiement demandé (sans nous envoyer de code ni de mot de passe).</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <a className={chip} href={`mailto:${COMPANY_PROFILE.publicEmail}?subject=${encodeURIComponent("Signalement d'une tentative d'arnaque")}`}>Signaler par e-mail <Mail className="h-4 w-4" aria-hidden="true" /></a>
            <a className={chip} href={`https://wa.me/${yaounde.whatsappNumber}`} target="_blank" rel="noopener noreferrer">Signaler sur WhatsApp <ExternalLink className="h-4 w-4" aria-hidden="true" /></a>
          </div>
        </div>
      </ServiceSection>
    </ServicePageShell>
  );
}
