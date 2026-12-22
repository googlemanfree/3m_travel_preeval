import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Phone, MapPin, Clock, Send, MessageSquare, Zap, AlertCircle, CheckCircle, Facebook, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ChatModal } from '@/components/ChatModal';
import OfficeContactPanel from '@/components/OfficeContactPanel';
import { PremiumCoverImage } from '@/components/PremiumCoverImage';
import ProofGallerySection from '@/components/ProofGallerySection';
import { getServiceVisual } from '@/data/premiumVisuals';
import { setPageSeo } from '@/lib/pageSeo';
import { trpc } from '@/lib/trpc';
import { COMPANY_FOUNDER, COMPANY_PROFILE, GROUP_LEGAL_NAME } from '@/lib/companyContacts';
import { officeMapEmbedUrl, officeMapsUrl } from '@/lib/officeContacts';
import DeferredMapFrame from '@/components/DeferredMapFrame';
import { INTERNATIONAL_BRAND } from '@/data/internationalBrand';
import { LegalSince } from "@/components/LegalSince";
import { BRAND_OWNERSHIP_FR } from "@shared/legalIdentity";
import {
  CONTACT_DRAFT_STORAGE_KEY,
  CONTACT_QUEUE_STORAGE_KEY,
  type ContactFormDraft,
  queueAction,
  readLocalDraft,
  readQueuedAction,
  removeLocalDraft,
  removeQueuedAction,
  writeLocalDraft,
} from '@/lib/offlineSync';

export default function Contact() {
  const heroVisual = getServiceVisual('services');
  const cameroon = COMPANY_PROFILE.offices.cameroon;
  const ottawa = COMPANY_PROFILE.offices.ottawa;

  useEffect(() => {
    setPageSeo({
      title: 'Nous contacter | 3M TRAVEL AGENCY',
      description:
        'Contactez 3M TRAVEL AGENCY — accompagnement à distance pour projets africains, bureaux Yaoundé et Ottawa : études, travail, visas, e-Visas, légalisations, traductions et assurances voyage.',
      image: heroVisual.desktop,
      imageAlt: heroVisual.alt,
    });
  }, [heroVisual.desktop, heroVisual.alt]);
  // Piège à robots (jamais enregistré dans le brouillon) : un visiteur ne voit ni ne remplit ce champ.
  const [honeypot, setHoneypot] = useState('');
  const [formData, setFormData] = useState<ContactFormDraft>({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
  });

  const [submitted, setSubmitted] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [offlineQueued, setOfflineQueued] = useState(false);
  const draftReadyRef = useRef(false);
  const syncInFlightRef = useRef(false);

  const sendContactEmailMutation = trpc.contact.sendContactEmail.useMutation();

  useEffect(() => {
    const savedDraft = readLocalDraft<ContactFormDraft>(CONTACT_DRAFT_STORAGE_KEY);
    const queuedAction = readQueuedAction<ContactFormDraft>(CONTACT_QUEUE_STORAGE_KEY);
    if (savedDraft) setFormData(savedDraft);
    setOfflineQueued(Boolean(queuedAction));
    draftReadyRef.current = true;
  }, []);

  useEffect(() => {
    if (!draftReadyRef.current) return;
    const hasContent = Object.values(formData).some(value => value.trim());
    if (hasContent) writeLocalDraft(CONTACT_DRAFT_STORAGE_KEY, formData);
    else removeLocalDraft(CONTACT_DRAFT_STORAGE_KEY);
  }, [formData]);

  const contactInfo = [
    {
      icon: MapPin,
      title: 'Adresse',
      details: [cameroon.addressLines.join(', '), `${ottawa.addressLines.join(', ')} (coordination sur RDV)`],
      color: 'text-[#0a2b5c]',
    },
    {
      icon: Phone,
      title: 'Canaux Yaoundé',
      details: [
        `${COMPANY_PROFILE.contactRoles.yaoundeWhatsapp} : ${cameroon.whatsappDisplay}`,
        `${COMPANY_PROFILE.contactRoles.yaoundePhone} : ${cameroon.phoneDisplay}`,
      ],
      color: 'text-[#0a2b5c]',
      link: false,
    },
    {
      icon: Mail,
      title: 'Email',
      details: [COMPANY_PROFILE.publicEmail],
      color: 'text-[#0a2b5c]',
      link: true,
    },
    {
      icon: Clock,
      title: 'Horaires',
      details: [
        `Yaoundé — ${cameroon.openingHours.join(' · ')}`,
        `Ottawa — ${ottawa.openingHours.join(' · ')}`,
      ],
      color: 'text-[#0a2b5c]',
    },
  ];

  const faqs = [
    {
      question: 'Quel est le délai de réponse ?',
      answer: `Objectif annoncé : ${COMPANY_PROFILE.responseSla.label}. ${COMPANY_PROFILE.responseSla.definition}`,
    },
    {
      question: 'Quel numéro utiliser : WhatsApp ou fixe ?',
      answer: `${COMPANY_PROFILE.contactRoles.yaoundeWhatsapp} (${cameroon.whatsappDisplay}). ${COMPANY_PROFILE.contactRoles.yaoundePhone} (${cameroon.phoneDisplay}). ${COMPANY_PROFILE.contactRoles.ottawaWhatsapp} (${ottawa.whatsappDisplay}).`,
    },
    {
      question: 'Proposez-vous des consultations en ligne ?',
      answer: 'Oui — WhatsApp, e-mail et espace client. Le bureau d’Ottawa est une coordination Canada sur rendez-vous, sans horaires d’accueil walk-in publiés.',
    },
    {
      question: 'Comment suivre mon dossier ?',
      answer: 'Connectez-vous à votre espace client pour un suivi en temps réel.',
    },
  ];

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setError(null);
  };

  const fieldErrors = {
    name: formData.name.trim().length < 2 ? 'Indiquez votre nom complet (au moins 2 caractères).' : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim()) ? 'Saisissez une adresse e-mail valide, par exemple nom@domaine.com.' : '',
    subject: formData.subject.trim().length < 3 ? 'Précisez brièvement le sujet de votre demande.' : '',
    message: formData.message.trim().length < 10 ? 'Votre message doit contenir au moins 10 caractères.' : '',
  };
  const hasFieldErrors = Object.values(fieldErrors).some(Boolean);

  const syncQueuedContact = async () => {
    if (syncInFlightRef.current || typeof navigator === 'undefined' || !navigator.onLine) return;
    const queuedAction = readQueuedAction<ContactFormDraft>(CONTACT_QUEUE_STORAGE_KEY);
    if (!queuedAction) {
      setOfflineQueued(false);
      return;
    }
    syncInFlightRef.current = true;
    setIsLoading(true);
    try {
      await sendContactEmailMutation.mutateAsync(queuedAction.payload);
      removeQueuedAction(CONTACT_QUEUE_STORAGE_KEY);
      removeLocalDraft(CONTACT_DRAFT_STORAGE_KEY);
      setOfflineQueued(false);
      setSubmitted(true);
      setFormData({ name: '', email: '', phone: '', subject: '', message: '' });
      window.setTimeout(() => setSubmitted(false), 4000);
    } catch {
      // La file reste intacte : le prochain événement online retentera l’envoi.
    } finally {
      syncInFlightRef.current = false;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    window.addEventListener('online', syncQueuedContact);
    if (navigator.onLine) void syncQueuedContact();
    return () => window.removeEventListener('online', syncQueuedContact);
  }, [sendContactEmailMutation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);
    setError(null);
    if (hasFieldErrors) {
      setError('Vérifiez les champs signalés avant d’envoyer votre message.');
      return;
    }
    if (!navigator.onLine) {
      queueAction(CONTACT_QUEUE_STORAGE_KEY, formData);
      setOfflineQueued(true);
      setError('Votre message est enregistré sur cet appareil et sera envoyé automatiquement dès le retour de la connexion.');
      return;
    }
    setIsLoading(true);

    try {
      await sendContactEmailMutation.mutateAsync({ ...formData, website: honeypot });
      setSubmitted(true);
      removeLocalDraft(CONTACT_DRAFT_STORAGE_KEY);
      removeQueuedAction(CONTACT_QUEUE_STORAGE_KEY);
      setOfflineQueued(false);
      setFormData({ name: '', email: '', phone: '', subject: '', message: '' });
      setTimeout(() => {
        setSubmitted(false);
      }, 3000);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Une erreur est survenue';
      if (/fetch|network|connexion|offline/i.test(errorMessage) || !navigator.onLine) {
        queueAction(CONTACT_QUEUE_STORAGE_KEY, formData);
        setOfflineQueued(true);
        setError('Connexion indisponible : votre message est conservé et sera envoyé automatiquement dès la reconnexion.');
      } else if (/erreur interne|internal|r[ée]essayer/i.test(errorMessage)) {
        // Échec côté serveur (e-mail indisponible…) : on propose tout de suite le canal qui fonctionne.
        setError(`${errorMessage} Vous pouvez aussi nous écrire sur WhatsApp au ${cameroon.whatsappDisplay}.`);
      } else {
        setError(errorMessage);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="premium-page-shell min-h-screen">

      <section className="page-hero-pad relative overflow-hidden px-4 text-white sm:px-6 lg:px-8">
        <PremiumCoverImage
          visual={heroVisual}
          priority
          className="absolute inset-0"
          imgClassName="h-full w-full object-cover object-center opacity-90 brightness-105 saturate-110"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#061a36]/94 via-[#0a3264]/82 to-[#0e5b9f]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#061a36]/70 via-transparent to-[#061a36]/30" />
        <div className="relative z-10 mx-auto max-w-6xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center"
          >
            <p className="font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200 sm:text-4xl">
              {INTERNATIONAL_BRAND.publicName}
            </p>
            <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">
              {INTERNATIONAL_BRAND.corridor}
            </p>
            <h1 className="premium-section-title mt-5 mb-5 text-3xl !text-white sm:text-4xl lg:text-5xl">
              Nous contacter
            </h1>

            <p className="mx-auto mb-8 max-w-2xl text-center text-lg leading-8 text-blue-50 sm:text-xl">
              Une question sur un visa, un e-Visa, une légalisation, une traduction ou une assurance voyage ? L’équipe vous répond à distance (WhatsApp, espace client) avec appuis Yaoundé et Ottawa — sans promesse de résultat.
            </p>

            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row" data-floating-avoid>
              <a
                href="/consultation"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-6 py-3 font-black text-blue-950 transition-colors hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Prendre rendez-vous
              </a>
              <span className="inline-flex flex-col items-center gap-1">
                <a
                  href="/?project=travail#evaluation-multi"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-amber-400 px-6 py-3 font-black text-slate-950 shadow-lg shadow-amber-900/20 transition-colors hover:bg-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  data-testid="contact-eval-cta"
                >
                  {INTERNATIONAL_BRAND.cta.evaluate.fr}
                </a>
                <span className="max-w-xs text-center text-[11px] leading-4 text-amber-50/90" data-testid="contact-eval-hint">
                  {INTERNATIONAL_BRAND.cta.evaluateHint.fr}
                </span>
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-12 pt-8 sm:px-6 sm:pt-10 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <OfficeContactPanel />
          <aside
            className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 text-sm leading-6 text-slate-800 sm:px-6"
            aria-label="Numéros Yaoundé : WhatsApp et fixe"
            data-testid="contact-yaounde-numbers"
          >
            <p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-800">Numéros Yaoundé : WhatsApp et fixe</p>
            <ul className="mt-2 space-y-1.5">
              <li>
                <strong>WhatsApp {cameroon.whatsappDisplay}</strong> — canal principal pour messages, dossiers et urgences
                {" "}(
                <a
                  href={`https://wa.me/${cameroon.whatsappNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-emerald-900 underline-offset-2 hover:underline"
                >
                  ouvrir WhatsApp
                </a>
                ).
              </li>
              <li>
                <strong>Fixe {cameroon.phoneDisplay}</strong> — appels vocaux uniquement (pas WhatsApp)
                {" "}(
                <a href={`tel:${cameroon.phoneDisplay?.replace(/\s/g, "")}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline">
                  appeler
                </a>
                ).
              </li>
              <li>
                <strong>Ottawa {ottawa.whatsappDisplay}</strong> — WhatsApp secondaire, coordination Canada sur rendez-vous.
              </li>
            </ul>
          </aside>
          <aside
            className="mt-8 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm leading-6 text-slate-700 sm:px-6"
            aria-label="Identification de l’agence"
            data-testid="contact-founder-identity"
          >
            <p className="mb-2 font-semibold text-slate-950" data-testid="contact-ownership">{BRAND_OWNERSHIP_FR}</p>
            <p>
              <strong className="text-slate-950">{COMPANY_PROFILE.legalDisplayName}</strong>
              {" — "}
              fondateur et PDG{" "}
              <a href="/about#aureol-donfack" className="font-semibold text-blue-800 underline-offset-2 hover:underline">
                {COMPANY_FOUNDER.name}
              </a>
              {" "}
              ({GROUP_LEGAL_NAME}). RCCM {COMPANY_PROFILE.legalIdentifiers.registration}
              {COMPANY_PROFILE.legalIdentifiers.taxpayerId ? ` · NIU ${COMPANY_PROFILE.legalIdentifiers.taxpayerId}` : ""}.
            </p>
            <p className="mt-2 text-slate-600">{COMPANY_PROFILE.groupRole}</p>
            <LegalSince language="fr" className="mt-2 text-sm text-slate-600" />
            <p className="mt-2">
              <a href="/mentions-legales" className="standalone-link font-semibold text-blue-800 underline-offset-2 hover:underline">
                Mentions légales
              </a>
              {" · "}
              <a href="/verifier-une-agence" className="standalone-link font-semibold text-blue-800 underline-offset-2 hover:underline">
                Comment nous vérifions
              </a>
            </p>
          </aside>
        </div>
      </section>

      {/* Google Maps Section */}
      <section id="carte-yaounde" className="section-pad px-4 sm:px-6 lg:px-8 bg-gray-50">
        <div className="max-w-6xl mx-auto">
          <h2 className="premium-section-title mb-8 text-center text-3xl">
            Nos localisations
          </h2>
          <div className="grid md:grid-cols-2 gap-8">
            {/* Carte du bureau principal */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="rounded-lg overflow-hidden shadow-lg"
            >
              <div className="bg-white p-4">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">Bureau principal</p>
                <h3 className="mt-1 text-lg font-bold text-gray-900 mb-2">Carte interactive — {cameroon.shortLabel}</h3>
                <p className="premium-copy mb-4 text-sm">{cameroon.label}</p>
              </div>
              <DeferredMapFrame src={officeMapEmbedUrl({ id: "cameroon", ...cameroon })} title={`Carte interactive du ${cameroon.label}`} address={cameroon.label} />
              <div className="bg-white px-4 pb-4">
                <a href={officeMapsUrl({ id: "cameroon", ...cameroon })} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2">Ouvrir l’itinéraire vers Yaoundé</a>
              </div>
            </motion.div>

            {/* Carte du bureau Ottawa */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="rounded-lg overflow-hidden shadow-lg"
            >
              <div className="bg-white p-4">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Coordination Canada</p>
                <h3 className="mt-1 text-lg font-bold text-gray-900 mb-2">{ottawa.shortLabel}</h3>
                <p className="text-sm text-gray-600 mb-2">{ottawa.label}</p>
                <p className="text-xs leading-5 text-slate-600">{ottawa.openingHours.join(" · ")}</p>
              </div>
              <DeferredMapFrame src={officeMapEmbedUrl({ id: "ottawa", ...ottawa })} title={`Carte interactive du ${ottawa.label}`} address={ottawa.label} />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Contact Info Cards */}
      <section className="section-pad px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {contactInfo.map((info, index) => {
              const Icon = info.icon;
              return (
                <motion.div
                  key={info.title}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                >
                  <div className="carnet-channel" data-contact-sheet={index + 1}>
                    <p className="carnet-channel__code">
                      <span className="inline-flex items-center gap-2">
                        <Icon className={info.color} size={16} aria-hidden="true" />
                        Fiche {String(index + 1).padStart(2, "0")}
                      </span>
                    </p>
                    <h3 className="text-lg font-bold text-gray-900">
                      {info.title}
                    </h3>
                    <div className="space-y-2">
                      {info.details.map((detail, idx) => (
                        <div key={idx}>
                          {info.link && info.title === 'Téléphone' ? (
                            <a
                              href={`tel:${detail.replace(/\s/g, '')}`}
                              className="standalone-link text-gray-600 hover:text-blue-600 transition-colors"
                            >
                              {detail}
                            </a>
                          ) : info.link && info.title === 'Email' ? (
                            <a
                              href={`mailto:${detail}`}
                              className="standalone-link text-gray-600 hover:text-blue-600 transition-colors"
                            >
                              {detail}
                            </a>
                          ) : (
                            <p className="text-gray-600">{detail}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Contact Form Section */}
      <section className="section-pad px-4 sm:px-6 lg:px-8 bg-gray-50">
        <div className="max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            transition={{ duration: 0.6 }}
          >
            <h2 className="text-3xl font-bold text-gray-900 mb-3 text-center">
              Message par e-mail à l’agence
            </h2>
            <p className="mx-auto mb-10 max-w-2xl text-center text-sm leading-6 text-slate-600">
              Ce formulaire est distinct du message WhatsApp ci-dessus. Votre message est transmis à{" "}
              <strong>{COMPANY_PROFILE.publicEmail}</strong>. Après envoi, vous recevez un accusé et une réponse sous 24 heures ouvrées.
            </p>

            <Card className="p-8" data-testid="contact-email-form">
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex gap-3"
                >
                  <AlertCircle className="text-red-600 flex-shrink-0" size={20} />
                  <p className="text-red-800">{error}</p>
                </motion.div>
              )}

              {submitted && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg flex gap-3"
                >
                  <CheckCircle className="text-green-600 flex-shrink-0" size={20} />
                  <div>
                    <p className="text-green-800 font-semibold">Message envoyé avec succès!</p>
                    <p className="text-green-700 text-sm">Objectif : réponse sous 24 heures ouvrées (jours ouvrés Yaoundé).</p>
                  </div>
                </motion.div>
              )}

              {offlineQueued && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-6 flex gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4"
                  role="status"
                  aria-live="polite"
                >
                  <Zap className="flex-shrink-0 text-blue-700" size={20} />
                  <p className="text-sm leading-6 text-blue-900">
                    Brouillon enregistré sur cet appareil. L’envoi sera synchronisé automatiquement dès que la connexion sera rétablie.
                  </p>
                </motion.div>
              )}

              <form onSubmit={handleSubmit} className="space-y-6">
                <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }} data-testid="contact-honeypot">
                  <label>Ne pas remplir ce champ
                    <input type="text" name="website" aria-label="Ne pas remplir ce champ" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
                  </label>
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Nom complet *
                    </label>
                    <Input
                      type="text"
                      name="name"
                      autoComplete="name"
                      aria-label="Nom complet"
                      aria-invalid={Boolean(hasAttemptedSubmit && fieldErrors.name)}
                      aria-describedby="contact-name-help"
                      value={formData.name}
                      onChange={handleInputChange}
                      placeholder="Votre nom"
                      required
                      disabled={isLoading}
                      className="w-full"
                      maxLength={200}
                    />
                    <p id="contact-name-help" className={`mt-1 text-xs ${hasAttemptedSubmit && fieldErrors.name ? 'text-red-700' : 'text-slate-500'}`}>
                      {hasAttemptedSubmit && fieldErrors.name ? fieldErrors.name : 'Votre nom et prénom.'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Email *
                    </label>
                    <Input
                      type="email"
                      name="email"
                      autoComplete="email"
                      inputMode="email"
                      aria-label="E-mail"
                      aria-invalid={Boolean(hasAttemptedSubmit && fieldErrors.email)}
                      aria-describedby="contact-email-help"
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder="votre@email.com"
                      required
                      disabled={isLoading}
                      className="w-full"
                      maxLength={320}
                    />
                    <p id="contact-email-help" className={`mt-1 text-xs ${hasAttemptedSubmit && fieldErrors.email ? 'text-red-700' : 'text-slate-500'}`}>
                      {hasAttemptedSubmit && fieldErrors.email ? fieldErrors.email : 'Nous vous répondrons à cette adresse.'}
                    </p>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Téléphone
                    </label>
                    <Input
                      type="tel"
                      name="phone"
                      autoComplete="tel"
                      inputMode="tel"
                      aria-label="Téléphone"
                      value={formData.phone}
                      onChange={handleInputChange}
                      placeholder="+237 6XX XXX XXX"
                      disabled={isLoading}
                      className="w-full"
                      maxLength={30}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Sujet *
                    </label>
                    <Input
                      type="text"
                      name="subject"
                      aria-label="Sujet"
                      aria-invalid={Boolean(hasAttemptedSubmit && fieldErrors.subject)}
                      aria-describedby="contact-subject-help"
                      value={formData.subject}
                      onChange={handleInputChange}
                      placeholder="Sujet de votre message"
                      required
                      disabled={isLoading}
                      className="w-full"
                      maxLength={300}
                    />
                    <p id="contact-subject-help" className={`mt-1 text-xs ${hasAttemptedSubmit && fieldErrors.subject ? 'text-red-700' : 'text-slate-500'}`}>
                      {hasAttemptedSubmit && fieldErrors.subject ? fieldErrors.subject : 'Ex. Demande d’information sur un visa.'}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Message *
                  </label>
                  <textarea
                    name="message"
                    aria-label="Message"
                    aria-invalid={Boolean(hasAttemptedSubmit && fieldErrors.message)}
                    aria-describedby="contact-message-help"
                    value={formData.message}
                    onChange={handleInputChange}
                    placeholder="Décrivez votre demande..."
                    required
                    disabled={isLoading}
                    rows={6}
                    maxLength={5000}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none disabled:bg-gray-100"
                  />
                  <p id="contact-message-help" className={`mt-1 text-xs ${hasAttemptedSubmit && fieldErrors.message ? 'text-red-700' : 'text-slate-500'}`}>
                    {hasAttemptedSubmit && fieldErrors.message ? fieldErrors.message : `${formData.message.length}/5000 caractères`}
                  </p>
                </div>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={submitted || isLoading}
                  className="w-full bg-gradient-to-r from-blue-600 to-blue-500 text-white font-bold py-3 rounded-lg hover:shadow-lg transition-all duration-300 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {submitted ? (
                    <>
                      <CheckCircle size={20} />
                      <span>Message envoyé</span>
                    </>
                  ) : isLoading ? (
                    <>
                      <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                      <span>Envoi en cours...</span>
                    </>
                  ) : (
                    <>
                      <Send size={20} />
                      <span>Envoyer le message par e-mail</span>
                    </>
                  )}
                </motion.button>
                <p className="text-center text-xs leading-5 text-slate-500">
                  Besoin d’une réponse immédiate ? Utilisez plutôt le parcours WhatsApp en haut de page — le message s’ouvre dans WhatsApp, pas dans cette boîte mail.
                </p>
              </form>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Quick Contact Options */}
      <section className="section-pad px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-12 text-center">
            Autres moyens de nous contacter
          </h2>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Facebook Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: 0 }}
            >
              <div className="carnet-channel" data-contact-channel="facebook">
                <p className="carnet-channel__code">Réseau <span data-code>FB</span></p>
                <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Facebook className="text-[#0a2b5c]" size={18} aria-hidden="true" />Page Facebook</h3>
                <p className="flex-1 text-sm text-gray-600">Suivez notre actualité et nos offres</p>
                <a
                  href="https://www.facebook.com/3mtravelcm"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0b2f6b] px-5 py-2 text-sm font-semibold !text-white transition-colors hover:bg-[#08244f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b2f6b]"
                >
                  Visiter Facebook
                </a>
              </div>
            </motion.div>

            {/* WhatsApp Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: 0 }}
            >
              <div className="carnet-channel" data-contact-channel="whatsapp">
                <p className="carnet-channel__code">Canal principal <span data-code>WA</span></p>
                <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900"><MessageSquare className="text-[#0f6b46]" size={18} aria-hidden="true" />WhatsApp Yaoundé</h3>
                <p className="text-sm text-gray-600">Canal principal — messages et dossiers</p>
                <p className="carnet-channel__number flex-1 text-sm">{cameroon.whatsappDisplay}</p>
                <a
                  href={`https://wa.me/${cameroon.whatsappNumber}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY,")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0f6b46] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0b5538] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b46]"
                >
                  Ouvrir WhatsApp
                </a>
              </div>
            </motion.div>

            {/* Phone Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
            >
              <div className="carnet-channel" data-contact-channel="fixe">
                <p className="carnet-channel__code">Appels vocaux <span data-code>TÉL</span></p>
                <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Phone className="text-[#0a2b5c]" size={18} aria-hidden="true" />Ligne fixe Yaoundé</h3>
                <p className="text-sm text-gray-600">Appels vocaux uniquement — distinct du WhatsApp</p>
                <p className="carnet-channel__number flex-1 text-sm">{cameroon.phoneDisplay}</p>
                <a
                  href={`tel:${cameroon.phoneDisplay?.replace(/\s/g, "")}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0b2f6b] px-5 py-2 text-sm font-semibold !text-white transition-colors hover:bg-[#08244f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b2f6b]"
                >
                  {cameroon.phoneDisplay}
                </a>
              </div>
            </motion.div>

            {/* Chat Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <div className="carnet-channel" data-contact-channel="chat">
                <p className="carnet-channel__code">Sur le site <span data-code>CHAT</span></p>
                <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Zap className="text-[#0a2b5c]" size={18} aria-hidden="true" />Chat en Ligne</h3>
                <p className="flex-1 text-sm text-gray-600">Démarrer une conversation</p>
                <button
                  type="button"
                  onClick={() => setIsChatOpen(true)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#0a2b5c] bg-white px-5 py-2 text-sm font-semibold text-[#0a2b5c] transition-colors hover:bg-[#0a2b5c] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a2b5c]"
                >
                  Démarrer le chat
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <ProofGallerySection
        initialFilter="visas"
        lockFilter
        collapsedCount={3}
        hideWhenEmpty
        className="bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
        titleFr="Des dossiers déjà accompagnés"
        titleEn="Cases already supported"
        leadFr="Extraits anonymisés de visas obtenus avec l’accompagnement 3M depuis Yaoundé."
        leadEn="Redacted excerpts of visas obtained with 3M support from Yaoundé."
      />

      {/* FAQ Section */}
      <section className="section-pad px-4 sm:px-6 lg:px-8 bg-gray-50">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-8 text-center">
            Questions fréquentes
          </h2>

          <dl className="carnet-qa">
            {faqs.map((faq, index) => (
              <div key={index}>
                <dt className="text-lg">{faq.question}</dt>
                <dd>{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Chat Modal */}
      <ChatModal isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
    </main>
  );
}
