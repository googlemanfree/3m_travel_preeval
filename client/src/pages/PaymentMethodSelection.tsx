import { useState } from 'react';
import { ArrowRight, Building2, CreditCard, LoaderCircle, MessageCircle, ReceiptText } from 'lucide-react';
import { useLocation } from 'wouter';
import AuthGuard from '@/components/AuthGuard';
import { useCandidateAuth } from '@/hooks/useCandidateAuth';
import { openingFeeLabelFromSearch } from '@shared/openingFee';
import { COMPANY_CONTACTS } from '@/lib/companyContacts';
import '@/styles/carnetSerie27.css';

type Method = 'online' | 'agency';

/** Paramètres transmis à l'écran suivant : dossier et montant restent attachés au choix. */
export function paymentChoiceTarget(method: Method, search: string): string {
  const params = new URLSearchParams(search);
  const dossier = params.get('dossier');
  const montant = params.get('montant');
  if (method === 'online') {
    return dossier ? `/payment/${encodeURIComponent(dossier)}?payment=online` : '/paiement?payment=online';
  }
  const next = new URLSearchParams();
  if (dossier) next.set('dossier', dossier);
  if (montant) next.set('montant', montant);
  const query = next.toString();
  return `/payment/agency-confirmation${query ? `?${query}` : ''}`;
}

const OPTIONS: Array<{
  method: Method;
  code: string;
  title: string;
  subtitle: string;
  icon: typeof CreditCard;
  means: string;
  steps: string[];
  cta: string;
}> = [
  {
    method: 'online',
    code: 'WEB',
    title: 'Payer en ligne',
    subtitle: 'Carte bancaire ou Mobile Money',
    icon: CreditCard,
    means: 'Carte bancaire, MTN Mobile Money, Orange Money (passerelle CinetPay)',
    steps: [
      'Vous réglez sur la page sécurisée de la passerelle.',
      'Le dossier est activé dès que la passerelle confirme le paiement (pas avant).',
      'Le reçu apparaît dans Mon espace.',
    ],
    cta: 'Continuer vers le paiement en ligne',
  },
  {
    method: 'agency',
    code: 'AGC',
    title: 'Payer en agence',
    subtitle: 'À Yaoundé, en espèces ou par virement',
    icon: Building2,
    means: 'Espèces au bureau de Yaoundé ou virement sur le compte confirmé par l’agence',
    steps: [
      'Vous versez le montant au bureau, avec votre numéro de dossier.',
      'L’agence vous remet un reçu signé.',
      'L’équipe enregistre le paiement ; Mon espace se met alors à jour.',
    ],
    cta: 'Voir comment payer en agence',
  },
];

function PaymentMethodContent() {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const amountLabel = openingFeeLabelFromSearch(search);
  const dossier = new URLSearchParams(search).get('dossier');
  const [, navigate] = useLocation();
  const { candidate } = useCandidateAuth();
  const [pending, setPending] = useState<Method | null>(null);

  const choose = (method: Method) => {
    if (pending) return;
    setPending(method);
    navigate(paymentChoiceTarget(method, search));
  };

  return (
    <main className="min-h-screen bg-[var(--brand-paper,#faf8f3)] px-4 py-12 sm:py-16" data-testid="payment-method-selection">
      <div className="mx-auto max-w-4xl">
        <header className="mb-10 max-w-2xl">
          <p className="section-kicker"><span data-kicker-no>01</span>Frais d’ouverture</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Choisissez comment régler</h1>
          <p className="mt-3 text-base leading-7 text-slate-700">
            Deux canaux officiels seulement. Quel que soit votre choix, le paiement n’est pris en compte qu’une fois confirmé,
            et un reçu vous est remis.
          </p>
        </header>

        <dl className="pay-sheet mb-10 px-5 py-2 sm:px-6" data-testid="payment-method-summary">
          {candidate?.fullName && <div className="pay-line"><dt>Candidat</dt><dd>{candidate.fullName}</dd></div>}
          {candidate?.email && <div className="pay-line"><dt>E-mail</dt><dd>{candidate.email}</dd></div>}
          {dossier && <div className="pay-line"><dt>Dossier</dt><dd className="font-mono">{dossier}</dd></div>}
          <div className="pay-line"><dt>Montant</dt><dd>{amountLabel}</dd></div>
        </dl>

        <div className="grid gap-6 md:grid-cols-2">
          {OPTIONS.map((option, index) => {
            const Icon = option.icon;
            const busy = pending === option.method;
            return (
              <article key={option.method} className={`route-ticket pay-choice ${option.method === 'agency' ? 'pay-choice--agency' : ''}`} data-testid={`payment-choice-${option.method}`}>
                <div className="route-ticket__stub">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Option {String(index + 1).padStart(2, '0')}</p>
                    <h2 className="mt-1 flex items-center gap-2 text-xl font-extrabold leading-tight text-white">
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />{option.title}
                    </h2>
                    <p className="mt-1 text-sm text-white/80">{option.subtitle}</p>
                  </div>
                  <span className="route-ticket__code text-white/90" aria-hidden="true">{option.code}</span>
                </div>
                <div className="flex flex-1 flex-col px-6 pb-5 pt-5">
                  <ol className="itinerary text-sm leading-6 text-slate-700">
                    {option.steps.map((step, stepIndex) => (
                      <li key={step} data-state="todo">
                        <span className="itinerary__stop" aria-hidden="true">{stepIndex + 1}</span>
                        <p className="pt-1">{step}</p>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-5 text-xs leading-5 text-slate-600"><strong className="text-slate-800">Moyens acceptés :</strong> {option.means}</p>
                </div>
                <div className="route-ticket__perforation" aria-hidden="true" />
                <div className="p-4">
                  <button
                    type="button"
                    onClick={() => choose(option.method)}
                    disabled={pending !== null}
                    aria-busy={busy}
                    className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-black text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 disabled:opacity-70 ${option.method === 'online' ? 'bg-[#0a2b5c] hover:bg-[#071a36]' : 'bg-[#14532d] hover:bg-[#0f3d21]'}`}
                    data-testid={`payment-choice-${option.method}-button`}
                  >
                    {busy ? (
                      <span className="flex items-center gap-2" role="status" aria-live="polite">
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{option.method === 'online' ? 'Préparation du paiement sécurisé…' : 'Ouverture…'}
                      </span>
                    ) : (
                      <>{option.cta}<ArrowRight className="h-4 w-4" aria-hidden="true" /></>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <aside className="field-note mt-10 p-5 sm:p-6" data-testid="payment-method-help">
          <h2 className="flex items-center gap-2 text-base font-black text-slate-950"><ReceiptText className="h-5 w-5" aria-hidden="true" />Avant de payer</h2>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
            <li>Ne versez jamais d’argent à un particulier ou sur un numéro reçu d’un tiers : seuls ces deux canaux sont officiels.</li>
            <li>Bureau de Yaoundé : {COMPANY_CONTACTS.yaounde.address}.</li>
            <li>
              Une question sur le montant ou le mode de paiement ?{' '}
              <a href={COMPANY_CONTACTS.yaounde.whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#0a2b5c] underline underline-offset-2">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />WhatsApp Yaoundé
              </a>
            </li>
          </ul>
        </aside>
      </div>
    </main>
  );
}

export default function PaymentMethodSelection() {
  return (
    <AuthGuard message="Connectez-vous pour choisir le mode de paiement de votre dossier.">
      <PaymentMethodContent />
    </AuthGuard>
  );
}
