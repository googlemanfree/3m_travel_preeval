import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import { trpc } from "@/lib/trpc";

const office = COMPANY_PROFILE.offices.cameroon;

/**
 * Demande de suppression de compte et de données SANS connexion. Page publique exigée par Google Play et l'App Store
 * (une personne qui a perdu son accès doit pouvoir la demander). Rien n'est supprimé automatiquement : un conseiller vérifie
 * l'identité et les obligations de conservation, puis répond. La réponse affichée est la même que l'adresse corresponde ou non à un compte.
 */
export default function SupprimerMonCompte() {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const request = trpc.candidatePrivacy.requestDeletionPublic.useMutation();
  const sent = request.isSuccess;
  const whatsappHref = `https://wa.me/${office.whatsappNumber}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, je souhaite supprimer mon compte et mes données.")}`;

  return (
    <ServicePageShell
      eyebrow="Données personnelles"
      title="Supprimer mon compte et mes données"
      introduction="Vous pouvez demander la suppression de votre compte 3M TRAVEL AGENCY et des données associées, même sans pouvoir vous connecter."
      primaryHref="/politique-confidentialite"
      primaryLabel="Politique de confidentialité"
      notice="Rien n’est supprimé automatiquement : un conseiller vérifie d’abord votre identité et vos dossiers en cours."
    >
      <ServiceSection title="Faire la demande">
        {sent ? (
          <div role="status" className="max-w-xl rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950" data-testid="deletion-sent">
            <p className="flex items-center gap-2 font-black"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />Demande reçue</p>
            <p className="mt-2 text-sm leading-6">Nous avons envoyé un accusé de réception à l’adresse indiquée. Un conseiller vous répond sous 7 jours ouvrés, après vérification de votre identité. Si vous ne recevez rien, vérifiez vos courriers indésirables ou écrivez-nous sur WhatsApp.</p>
          </div>
        ) : (
          <form
            className="grid max-w-xl gap-3"
            data-testid="public-deletion-form"
            onSubmit={(event) => { event.preventDefault(); request.mutate({ email: email.trim(), fullName: fullName.trim() }); }}
          >
            <label className="text-sm font-bold text-slate-800" htmlFor="deletion-email">Adresse e-mail de votre compte</label>
            <input id="deletion-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" inputMode="email" maxLength={320} required className="h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
            <label className="text-sm font-bold text-slate-800" htmlFor="deletion-name">Nom complet <span className="font-normal text-slate-500">(facultatif)</span></label>
            <input id="deletion-name" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" maxLength={120} className="h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
            <button type="submit" disabled={request.isPending || !email.includes("@")} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-rose-700 px-5 text-sm font-black text-white disabled:opacity-60" data-testid="public-deletion-submit">
              {request.isPending ? "Envoi…" : "Demander la suppression"}
            </button>
            {request.error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" data-testid="public-deletion-error">{request.error.message}</p>}
          </form>
        )}
      </ServiceSection>

      <ServiceSection title="Ce qui se passe ensuite">
        <ul className="grid max-w-2xl list-disc gap-2 pl-5 text-sm leading-6 text-slate-700">
          <li>Vous recevez un accusé de réception à l’adresse indiquée. Si vous n’êtes pas à l’origine de la demande, ignorez ce message : rien n’est supprimé sans vérification.</li>
          <li>Un conseiller contrôle votre identité et l’existence de dossiers en cours, puis vous répond sous 7 jours ouvrés.</li>
          <li><strong>Supprimés :</strong> votre compte, votre profil, vos documents déposés et vos préférences.</li>
          <li><strong>Conservés si la loi l’impose :</strong> les pièces comptables et les éléments d’un dossier déjà traité, jusqu’à 5 ans après clôture, puis supprimés. Nous vous indiquons ce qui est conservé et pourquoi.</li>
        </ul>
      </ServiceSection>

      <ServiceSection title="Une autre façon de nous joindre">
        <p className="max-w-2xl text-sm leading-6 text-slate-700">
          Écrivez-nous sur <a className="font-bold text-blue-800 underline" href={whatsappHref} rel="noopener noreferrer" target="_blank">WhatsApp</a> ({office.whatsappDisplay}) ou par e-mail à <a className="font-bold text-blue-800 underline" href={`mailto:${COMPANY_PROFILE.publicEmail}`}>{COMPANY_PROFILE.publicEmail}</a>. Connecté à votre espace, vous pouvez aussi exporter vos données et faire la demande depuis « Mes données personnelles ».
        </p>
      </ServiceSection>
    </ServicePageShell>
  );
}
