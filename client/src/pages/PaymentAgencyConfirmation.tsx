import { ArrowRight, Building2, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import { Link } from 'wouter';
import AuthGuard from '@/components/AuthGuard';
import { useCandidateAuth } from '@/hooks/useCandidateAuth';
import { OPENING_FEE_UNKNOWN_LABEL, openingFeeLabelFromSearch } from '@shared/openingFee';
import { COMPANY_CONTACTS, COMPANY_PROFILE } from '@/lib/companyContacts';
import '@/styles/carnetSerie27.css';

/**
 * Paiement en agence. Cette page n'enregistre rien et n'envoie aucun e-mail : elle explique comment régler au bureau.
 * Elle ne doit donc jamais dire « paiement confirmé » ni « e-mail envoyé » (l'ancienne version le faisait, avec une
 * adresse à Douala qui n'est pas celle de l'agence).
 */
function AgencyPaymentContent() {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const amountLabel = openingFeeLabelFromSearch(search);
  const amountKnown = amountLabel !== OPENING_FEE_UNKNOWN_LABEL;
  const dossier = new URLSearchParams(search).get('dossier');
  const { candidate } = useCandidateAuth();
  const office = COMPANY_CONTACTS.yaounde;
  const hours = COMPANY_PROFILE.offices.cameroon.openingHours;

  const steps = [
    `Présentez-vous au bureau de Yaoundé avec ${dossier ? `le numéro de dossier ${dossier}` : 'votre numéro de dossier'} et une pièce d’identité.`,
    `Versez ${amountKnown ? amountLabel : 'le montant confirmé par écrit par votre conseiller'}, en espèces ou par virement sur le compte que l’agence vous confirme.`,
    'Exigez le reçu signé et tamponné : c’est votre preuve de paiement.',
    'L’équipe enregistre le paiement ; Mon espace affiche alors « payé » et les étapes suivantes s’ouvrent.',
  ];

  return (
    <main className="min-h-screen bg-[var(--brand-paper,#faf8f3)] px-4 py-12 sm:py-16" data-testid="payment-agency">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8">
          <p className="section-kicker"><span data-kicker-no>02</span>Paiement en agence</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Régler au bureau de Yaoundé</h1>
          <p className="mt-3 text-base leading-7 text-slate-700">
            Voici comment payer en agence. Rien n’est encore réglé : votre dossier passe à « payé » seulement quand l’agence a
            reçu votre versement et vous a remis un reçu.
          </p>
        </header>

        <section className="pay-sheet mb-8 p-5 sm:p-6" aria-labelledby="agency-sheet-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 id="agency-sheet-title" className="flex items-center gap-2 text-lg font-black text-slate-950">
              <Building2 className="h-5 w-5 text-[#14532d]" aria-hidden="true" />Bordereau à présenter
            </h2>
            <span className="pay-stamp" data-testid="payment-agency-status"><Clock className="h-3.5 w-3.5" aria-hidden="true" />En attente de votre versement</span>
          </div>
          <dl className="mt-4">
            {candidate?.fullName && <div className="pay-line"><dt>Candidat</dt><dd>{candidate.fullName}</dd></div>}
            {dossier && <div className="pay-line"><dt>Dossier</dt><dd className="font-mono">{dossier}</dd></div>}
            <div className="pay-line"><dt>Objet</dt><dd>Frais d’ouverture de dossier</dd></div>
            <div className="pay-line"><dt>Montant</dt><dd data-testid="payment-agency-amount">{amountLabel}</dd></div>
          </dl>
        </section>

        <section className="mb-8" aria-labelledby="agency-steps-title">
          <h2 id="agency-steps-title" className="text-lg font-black text-slate-950">Les étapes</h2>
          <ol className="itinerary mt-4 text-sm leading-6 text-slate-700" data-testid="payment-agency-steps">
            {steps.map((step, index) => (
              <li key={step} data-state={index === 0 ? 'current' : 'todo'}>
                <span className="itinerary__stop" aria-hidden="true">{index + 1}</span>
                <p className="pt-1">{step}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="pay-sheet mb-8 p-5 sm:p-6" aria-labelledby="agency-office-title" data-testid="payment-agency-office">
          <h2 id="agency-office-title" className="text-lg font-black text-slate-950">{office.label}</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
            <li className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a12]" aria-hidden="true" />{office.address}</li>
            {hours.length > 0 && <li className="flex gap-3"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a12]" aria-hidden="true" />{hours.join(' · ')}</li>}
            {office.phone && (
              <li className="flex gap-3"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a12]" aria-hidden="true" />
                <a href={`tel:${office.phone.replace(/[^+\d]/g, '')}`} className="font-bold text-[#0a2b5c] underline underline-offset-2">{office.phone}</a>
              </li>
            )}
            <li className="flex gap-3"><MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a12]" aria-hidden="true" />
              <span>
                <a href={office.whatsappUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-[#0a2b5c] underline underline-offset-2">WhatsApp {office.whatsappNumber}</a>
                <span className="block text-slate-500">Prévenez de votre passage.</span>
              </span>
            </li>
          </ul>
        </section>

        <aside className="field-note mb-8 p-5 sm:p-6">
          <p className="text-sm leading-6 text-slate-700">
            Vous préférez un virement ou un dépôt Mobile Money sans vous déplacer ? Les seules coordonnées valables sont sur la{' '}
            <Link href={dossier ? `/paiement?ref=${encodeURIComponent(dossier)}` : '/paiement'} className="font-bold text-[#0a2b5c] underline underline-offset-2">page des moyens de paiement</Link>.
            Ne payez jamais sur un numéro reçu d’un tiers.
          </p>
        </aside>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/mon-espace" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0a2b5c] px-6 py-3 text-sm font-black !text-white hover:bg-[#071a36]" data-testid="payment-agency-space">
            Suivre mon dossier dans Mon espace<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href={`/payment/method-selection${search}`} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50">
            Payer plutôt en ligne
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function PaymentAgencyConfirmation() {
  return (
    <AuthGuard message="Connectez-vous pour voir comment régler votre dossier en agence.">
      <AgencyPaymentContent />
    </AuthGuard>
  );
}
