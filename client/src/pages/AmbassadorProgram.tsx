import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Loader2, MessageCircle } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { toast } from 'sonner';
import { INTERNATIONAL_BRAND } from '@/data/internationalBrand';
import { PremiumCoverImage } from '@/components/PremiumCoverImage';
import { getServiceVisual } from '@/data/premiumVisuals';
import { ChecklistSection, FaqSection, StepsSection } from '@/components/PageEnrichment';
import '@/styles/carnetSerie37.css';
import '@/styles/carnetSerie39.css';
import '@/styles/carnetSerie41.css';
import { AMBASSADOR_FAQ, AMBASSADOR_HOW_STEPS, AMBASSADOR_NEVER_SAY, AMBASSADOR_YOU_CAN_SAY } from '@/data/contentCampaignPartners';

const REFERRAL_CODE_STORAGE_KEY = '3m-travel:ambassador-referral-code';
const FIELD_CLASS = 'w-full min-h-11 rounded-lg border border-[#10233f]/25 bg-white px-3 text-base text-slate-900 outline-none focus:border-[#0a2b5c] focus:ring-2 focus:ring-[#0a2b5c]/25';
const STATUS_LABELS: Record<string, string> = { active: 'Actif', suspended: 'Suspendu' };
/** Message prérempli : il dit que l'expéditeur est ambassadeur, comme le demandent les règles du programme. */
const SHARE_MESSAGE = 'Je suis ambassadeur de 3M TRAVEL AGENCY et je peux recevoir une commission. L’agence évalue votre profil et explique les démarches, sans promettre de visa :';

export default function AmbassadorProgram() {
  const heroVisual = getServiceVisual('mobilite');
  const [activeTab, setActiveTab] = useState<'benefits' | 'join' | 'dashboard'>('benefits');
  const [ambassadorData, setAmbassadorData] = useState({
    fullName: '',
    email: '',
    phone: '',
    country: '',
    referralCode: ''
  });
  const [savedReferralCode, setSavedReferralCode] = useState<string | null>(null);
  const [registrationNotice, setRegistrationNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const referralLink = useMemo(() => {
    if (!savedReferralCode || typeof window === 'undefined') return '';
    return `${window.location.origin}/?ref=${encodeURIComponent(savedReferralCode)}`;
  }, [savedReferralCode]);

  useEffect(() => {
    try {
      setSavedReferralCode(window.localStorage.getItem(REFERRAL_CODE_STORAGE_KEY));
    } catch {
      // localStorage indisponible (navigation privée) : le tableau de bord proposera de saisir le code.
    }
  }, []);

  const registerMutation = trpc.ambassador.register.useMutation({
    onSuccess: (data) => {
      setAmbassadorData(prev => ({ ...prev, referralCode: data.referralCode }));
      setRegistrationNotice(data.alreadyRegistered ? 'Votre compte ambassadeur existe déjà. Votre lien personnel est prêt.' : 'Inscription réussie : votre lien personnel est prêt à être partagé.');
      try {
        window.localStorage.setItem(REFERRAL_CODE_STORAGE_KEY, data.referralCode);
      } catch {
        // Si le stockage échoue, le code reste affiché à l'écran mais ne sera pas retrouvé au prochain passage.
      }
      setSavedReferralCode(data.referralCode);
      toast.success(data.alreadyRegistered ? 'Cette adresse e-mail est déjà inscrite. Voici votre code existant.' : 'Inscription réussie !', {
        description: `Votre code de parrainage : ${data.referralCode}`,
      });
      setActiveTab('dashboard');
    },
    onError: (error) => {
      setRegistrationNotice(null);
      toast.error(error.message || "L'inscription n'a pas pu être enregistrée. Réessayez.");
    },
  });

  const statsQuery = trpc.ambassador.getStatsByCode.useQuery(
    { referralCode: savedReferralCode ?? '' },
    { enabled: Boolean(savedReferralCode) },
  );

  const benefits = [
    {
      title: 'Lien de parrainage traçable',
      description: 'Un code personnel pour présenter 3M TRAVEL AGENCY à votre réseau, avec suivi des dossiers associés.',
    },
    {
      title: 'Commissions sur paiements confirmés',
      description: 'Les commissions ne sont comptabilisées qu’après validation des dossiers et des paiements effectivement confirmés.',
    },
    {
      title: 'Tableau de bord personnel',
      description: 'Consultez parrainages, dossiers payés et statut de votre profil depuis cet espace.',
    },
    {
      title: 'Corridor Yaoundé · Ottawa',
      description: 'Vous orientez des candidats vers une méthode documentée — sans promettre visa, emploi ou admission.',
    },
  ];

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    registerMutation.mutate({
      fullName: ambassadorData.fullName,
      email: ambassadorData.email,
      phone: ambassadorData.phone,
      country: ambassadorData.country,
    });
  };

  /** Code reçu à l'inscription, saisi sur un autre appareil : il est vérifié par le serveur au chargement des chiffres. */
  const openWithCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = codeInput.trim().toUpperCase();
    if (!code) return;
    try {
      window.localStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code);
    } catch {
      // Navigation privée : le tableau de bord s'ouvre quand même pour cette visite.
    }
    setSavedReferralCode(code);
  };

  const forgetCode = () => {
    try {
      window.localStorage.removeItem(REFERRAL_CODE_STORAGE_KEY);
    } catch {
      // Rien n'était conservé.
    }
    setSavedReferralCode(null);
    setCodeInput('');
  };

  const copyReferralLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
      toast.success('Lien de parrainage copié dans le presse-papiers.');
    } catch {
      toast.error("Impossible de copier automatiquement. Copiez le lien manuellement.");
    }
  };

  return (
    <main className="premium-page-shell min-h-screen">
      <section className="relative overflow-hidden px-4 pb-14 pt-20 text-white sm:px-6 lg:px-8">
        <PremiumCoverImage
          visual={heroVisual}
          priority
          className="absolute inset-0"
          imgClassName="h-full w-full object-cover object-center opacity-90 brightness-105 saturate-110"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#061a36]/94 via-[#0a3264]/82 to-[#0e5b9f]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#061a36]/70 via-transparent to-[#061a36]/30" />
        <div className="relative z-10 mx-auto max-w-4xl text-center">
          <p className="font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200 sm:text-4xl">
            {INTERNATIONAL_BRAND.publicName}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">{INTERNATIONAL_BRAND.corridor}</p>
          <h1 className="mt-5 text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl">
            Programme Ambassadeur
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-blue-50">
            Présentez nos services à votre réseau avec un code de parrainage traçable. Les commissions dépendent des dossiers et paiements effectivement confirmés — jamais d’un résultat de visa ou d’emploi.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-8 flex flex-wrap gap-1 border-b border-[#10233f]/15 pb-3" role="tablist" aria-label="Sections du programme ambassadeur">
          {[
            { id: 'benefits' as const, label: 'Avantages' },
            { id: 'join' as const, label: 'Rejoindre' },
            { id: 'dashboard' as const, label: 'Tableau de bord' },
          ].map((tab) => (
            <button key={tab.id} id={`ambassador-tab-${tab.id}`} type="button" role="tab" aria-selected={activeTab === tab.id} aria-controls="ambassador-panel" onClick={() => setActiveTab(tab.id)} className="desk-tab">
              {tab.label}
            </button>
          ))}
        </div>

        <div id="ambassador-panel" role="tabpanel" aria-labelledby={`ambassador-tab-${activeTab}`}>
        {activeTab === 'benefits' && (
          <>
            <dl className="grid gap-x-10 md:grid-cols-2">
              {benefits.map((benefit) => (
                <div key={benefit.title} className="border-t border-dashed border-[#10233f]/25 py-5">
                  <dt className="text-lg font-bold text-slate-950">{benefit.title}</dt>
                  <dd className="mt-1 text-sm leading-6 text-slate-700">{benefit.description}</dd>
                </div>
              ))}
            </dl>
            <button type="button" onClick={() => setActiveTab('join')} className="mt-4 inline-flex min-h-12 items-center rounded-lg bg-[#0a2b5c] px-6 text-sm font-bold text-white hover:bg-[#071a36]">Rejoindre le programme</button>
          </>
        )}

        {activeTab === 'join' && (
          <div className="desk-sheet mx-auto max-w-2xl p-5 sm:p-8">
            <h2 className="text-2xl font-semibold text-[#0a2b5c]">Rejoignez le programme</h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              Votre code et votre lien s’affichent dès l’inscription. Aucun paiement n’est demandé, et aucun résultat administratif ne doit être promis aux personnes que vous orientez.
            </p>

            <form onSubmit={handleJoin} className="mt-6 grid gap-4 sm:grid-cols-2">
              {([
                { key: 'fullName', label: 'Nom complet', type: 'text', autoComplete: 'name', maxLength: 255 },
                { key: 'email', label: 'E-mail', type: 'email', autoComplete: 'email', maxLength: 320 },
                { key: 'phone', label: 'Téléphone', type: 'tel', autoComplete: 'tel', maxLength: 50 },
                { key: 'country', label: 'Pays', type: 'text', autoComplete: 'country-name', maxLength: 100 },
              ] as const).map((field) => (
                <label key={field.key} className="text-sm font-semibold text-slate-800">
                  <span className="mb-1.5 block">{field.label} *</span>
                  <input
                    type={field.type}
                    autoComplete={field.autoComplete}
                    maxLength={field.maxLength}
                    required
                    value={ambassadorData[field.key]}
                    onChange={(e) => setAmbassadorData((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className={FIELD_CLASS}
                  />
                </label>
              ))}
              <button
                type="submit"
                disabled={registerMutation.isPending}
                aria-busy={registerMutation.isPending}
                className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] px-6 font-bold text-white hover:bg-[#071a36] disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2"
              >
                {registerMutation.isPending ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Inscription en cours…
                  </>
                ) : (
                  'Devenir ambassadeur'
                )}
              </button>
            </form>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <>
            {registrationNotice && (
              <p role="status" className="mb-5 flex items-start gap-2 border-l-[3px] border-emerald-800 pl-3 text-sm font-semibold leading-6 text-emerald-900">{registrationNotice}</p>
            )}
            {!savedReferralCode ? (
              <div className="desk-sheet mx-auto max-w-xl p-5 sm:p-8">
                <h2 className="text-2xl font-semibold text-[#0a2b5c]">Ouvrir mon tableau de bord</h2>
                <form onSubmit={openWithCode} className="mt-4" data-testid="ambassador-code-form">
                  <label htmlFor="ambassador-code" className="text-sm font-semibold text-slate-800">Votre code de parrainage</label>
                  <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                    <input id="ambassador-code" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} maxLength={16} autoCapitalize="characters" autoComplete="off" className={FIELD_CLASS} />
                    <button type="submit" disabled={!codeInput.trim()} className="min-h-11 shrink-0 rounded-lg bg-[#0a2b5c] px-5 text-sm font-bold text-white hover:bg-[#071a36] disabled:opacity-60">Afficher</button>
                  </div>
                </form>
                <p className="mt-5 text-sm leading-6 text-slate-700">Pas encore de code ?{' '}
                  <button type="button" onClick={() => setActiveTab('join')} className="font-semibold text-[#0a2b5c] underline underline-offset-4">Rejoindre le programme</button>
                </p>
              </div>
            ) : statsQuery.isLoading ? (
              <div className="py-12 text-center text-slate-700" role="status">
                <div className="route-loader route-loader--on-light mx-auto mb-4 max-w-[12rem]" aria-hidden="true"></div>
                Chargement de vos statistiques…
              </div>
            ) : statsQuery.isError ? (
              <div className="field-note mx-auto max-w-xl p-5 text-sm leading-6" role="alert" data-testid="ambassador-stats-error">
                <p className="font-bold">Les chiffres du code {savedReferralCode} n’ont pas pu être chargés.</p>
                <p className="mt-1">{statsQuery.error?.message}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void statsQuery.refetch()} className="desk-line-action">Réessayer</button>
                  <button type="button" onClick={forgetCode} className="desk-line-action">Saisir un autre code</button>
                </div>
              </div>
            ) : (
              <>
                <dl className="tally tally--three tally--money" data-testid="ambassador-tally">
                  <div><dt>Parrainages</dt><dd className="tally__value">{statsQuery.data?.totalReferrals ?? 0}</dd><dd className="tally__hint">Dossiers rattachés à votre code</dd></div>
                  <div><dt>Dossiers payés</dt><dd className="tally__value">{statsQuery.data?.paidReferrals ?? 0}</dd><dd className="tally__hint">Paiements confirmés</dd></div>
                  <div className="col-span-2 lg:col-span-1"><dt>Commissions gagnées</dt><dd className="tally__value">{statsQuery.data ? `${statsQuery.data.totalCommissionXaf.toLocaleString('fr-FR')} XAF` : '—'}</dd><dd className="tally__hint">Taux de votre compte : {statsQuery.data ? `${statsQuery.data.commissionRateBps / 100} %` : '—'}</dd></div>
                </dl>
                <p className="mt-3 text-sm text-slate-700">
                  Statut du compte : <strong>{STATUS_LABELS[statsQuery.data?.status ?? ''] ?? '—'}</strong>
                </p>

                <section className="desk-sheet mt-6 p-5 sm:p-6" aria-labelledby="ambassador-code-title">
                  <h2 id="ambassador-code-title" className="text-xl font-semibold text-[#0a2b5c]">Votre code</h2>
                  <p className="mt-2 text-3xl font-semibold tracking-[0.12em] text-[#0a2b5c] [font-family:var(--font-display)] [font-variant-numeric:lining-nums]">{savedReferralCode}</p>
                  <p className="mt-2 break-all text-sm text-slate-700">{referralLink}</p>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <button type="button" onClick={copyReferralLink} disabled={!referralLink} className="desk-line-action justify-center" aria-label="Copier le lien complet de parrainage">
                      {copiedLink ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                      {copiedLink ? 'Lien copié' : 'Copier le lien complet'}
                    </button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(`${SHARE_MESSAGE} ${referralLink}`)}`} target="_blank" rel="noopener noreferrer" className="desk-line-action justify-center" data-testid="ambassador-whatsapp-share">
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />Partager sur WhatsApp
                    </a>
                  </div>
                  <button type="button" onClick={forgetCode} className="mt-3 min-h-11 text-sm font-semibold text-[#0a2b5c] underline underline-offset-4">Utiliser un autre code</button>
                </section>
              </>
            )}
          </>
        )}
        </div>

        <p className="mx-auto mt-10 max-w-2xl text-center text-xs leading-5 text-slate-500">{INTERNATIONAL_BRAND.disclaimer.fr}</p>
      </div>

      <div data-testid="ambassador-guide">
        <StepsSection title="Comment fonctionne le programme" introduction="De l’inscription au suivi de vos parrainages." steps={AMBASSADOR_HOW_STEPS} tone="white" testId="ambassador-steps" />
        <ChecklistSection title="Ce que vous pouvez dire" items={AMBASSADOR_YOU_CAN_SAY} tone="slate" testId="ambassador-can-say" />
        <ChecklistSection title="Ce qu’il ne faut jamais dire" introduction="Ces règles protègent les personnes que vous orientez, et votre propre compte ambassadeur." items={AMBASSADOR_NEVER_SAY} tone="blue" testId="ambassador-never-say" />
        <FaqSection title="Questions des ambassadeurs" items={AMBASSADOR_FAQ} tone="white" testId="ambassador-faq" />
      </div>
    </main>
  );
}
