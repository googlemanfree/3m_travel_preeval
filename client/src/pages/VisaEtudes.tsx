import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { GraduationCap, CheckCircle, FileText, Users, Award, ArrowRight, AlertCircle, Globe, Clock, MessageCircle, Landmark } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion';
import { Link } from 'wouter';

import StudyAbroadIllustration from '@/components/illustrations/StudyAbroadIllustration';
import { PremiumCoverImage } from '@/components/PremiumCoverImage';
import { PremiumAtmosphere } from '@/components/PremiumAtmosphere';
import { IllustrativeDestinationStrip } from '@/components/IllustrativeDestinationStrip';
import ProofGallerySection from '@/components/ProofGallerySection';
import { getDestinationVisual, getServiceVisual } from '@/data/premiumVisuals';
import { INTERNATIONAL_BRAND } from '@/data/internationalBrand';
import { buildFreeEvaluationHref, EVALUATION_CTA_HINT } from '@/components/PublicEvaluationCTA';
import { setPageSeo } from '@/lib/pageSeo';
import { trpc } from '@/lib/trpc';
import { SimulatorRetryBoundary } from '@/components/SimulatorRetryBoundary';
import { useLanguage } from '@/contexts/LanguageContext';

const createStudyVisaEvaluationWidget = () => lazy(() => import('@/components/StudyVisaEvaluationWidget'));

export default function VisaEtudes() {
  const { language, t } = useLanguage();
  const en = language === "en";
  const [showStudyEvaluation, setShowStudyEvaluation] = useState(false);
  const [studySimulatorAttempt, setStudySimulatorAttempt] = useState(0);
  const StudyVisaEvaluationWidget = useMemo(createStudyVisaEvaluationWidget, [studySimulatorAttempt]);
  const reportSimulatorFailure = trpc.simulatorDiagnostics.reportFailure.useMutation();
  // Informations factuelles sur les démarches propres à chaque destination.
  // Campus France, uni-assist, etc. sont des plateformes officielles réelles
  // gérées par les autorités de chaque pays — 3M TRAVEL AGENCY n'en est pas
  // partenaire, mais vous accompagne dans ces démarches.
  const destinations = en ? [
    { flag: '🇨🇦', country: 'Canada', slug: 'canada', note: 'Study permit through IRCC. Wide choice of college and university programmes.', platform: 'Application through the IRCC portal' },
    { flag: '🇫🇷', country: 'France', slug: 'france', note: 'Schengen student visa, recognised French-speaking campuses.', platform: 'Campus France is required for most applicants' },
    { flag: '🇧🇪', country: 'Belgium', slug: 'belgique', note: 'Schengen student visa, often more affordable tuition.', platform: 'Direct application to institutions' },
    { flag: '🇩🇪', country: 'Germany', slug: 'allemagne', note: 'Schengen student visa, many programmes taught in English.', platform: 'uni-assist application for many institutions' },
    { flag: '🇵🇱', country: 'Poland', slug: 'pologne', note: 'Schengen student visa, competitive cost of living.', platform: 'Direct application; some programmes through NAWA' },
    { flag: '🇦🇺', country: 'Australia', slug: 'australie', note: 'Study at Australian institutions, subject to the visa rules in force.', platform: 'Institution application, then the national procedure' },
    { flag: '🇬🇧', country: 'United Kingdom', slug: 'royaume-uni', note: 'University and professional programmes in English.', platform: 'Institution application, then Student visa' },
    { flag: '🇺🇸', country: 'United States', slug: 'etats-unis', note: 'University and specialised study with institution-specific procedures.', platform: 'Admission, institution documents and the applicable visa procedure' },
    { flag: '🇮🇪', country: 'Ireland', slug: 'irlande', note: 'English-taught programmes and international tracks.', platform: 'Direct application depending on the chosen institution' },
    { flag: '🇲🇦', country: 'Morocco', slug: 'maroc', note: 'Several French-speaking and international higher-education options.', platform: 'Institution application depending on the programme' },
  ] : [
    { flag: '🇨🇦', country: 'Canada', slug: 'canada', note: 'Permis d\'études via IRCC. Large choix de programmes collégiaux et universitaires.', platform: 'Demande via le portail IRCC' },
    { flag: '🇫🇷', country: 'France', slug: 'france', note: 'Visa étudiant Schengen, campus francophones reconnus.', platform: 'Passage obligatoire par Campus France pour la majorité des candidats' },
    { flag: '🇧🇪', country: 'Belgique', slug: 'belgique', note: 'Visa étudiant Schengen, frais de scolarité souvent abordables.', platform: 'Candidature directe auprès des établissements' },
    { flag: '🇩🇪', country: 'Allemagne', slug: 'allemagne', note: 'Visa étudiant Schengen, nombreux programmes en anglais.', platform: 'Candidature via uni-assist pour de nombreux établissements' },
    { flag: '🇵🇱', country: 'Pologne', slug: 'pologne', note: 'Visa étudiant Schengen, coût de la vie compétitif.', platform: 'Candidature directe, certains programmes via NAWA' },
    { flag: '🇦🇺', country: 'Australie', slug: 'australie', note: 'Études dans des établissements australiens, sous réserve des règles de visa en vigueur.', platform: 'Candidature auprès de l’établissement puis procédure nationale' },
    { flag: '🇬🇧', country: 'Royaume-Uni', slug: 'royaume-uni', note: 'Programmes universitaires et professionnels en anglais.', platform: 'Candidature auprès de l’établissement puis Student visa' },
    { flag: '🇺🇸', country: 'États-Unis', slug: 'etats-unis', note: 'Études universitaires et spécialisées avec procédures propres aux établissements.', platform: 'Admission, documents de l’établissement et procédure de visa applicable' },
    { flag: '🇮🇪', country: 'Irlande', slug: 'irlande', note: 'Programmes anglophones et filières internationales.', platform: 'Candidature directe selon l’établissement choisi' },
    { flag: '🇲🇦', country: 'Maroc', slug: 'maroc', note: 'Plusieurs options d’enseignement supérieur francophone et international.', platform: 'Candidature auprès de l’établissement selon la filière' },
  ];
  const heroVisual = getServiceVisual('visa-etudes');

  useEffect(() => {
    setPageSeo({
      title: t("Visa études à l’international | 3M TRAVEL AGENCY", "International study visa | 3M TRAVEL AGENCY"),
      description: t(
        "Évaluation, admission et préparation du visa étudiant : Campus France, IRCC, uni-assist et autres procédures officielles, accompagnées depuis Yaoundé et Ottawa.",
        "Assessment, admission and study-visa preparation: Campus France, IRCC, uni-assist and other official procedures, supported from Yaoundé and Ottawa.",
      ),
      image: heroVisual.desktop,
      imageAlt: heroVisual.alt,
    });
  }, [heroVisual.desktop, heroVisual.alt, t]);

  const steps = en ? [
    { number: '1', title: 'Free assessment of your profile', description: 'We review your academic background, budget and goals to identify the destinations and programmes that are most realistic for you.', icon: FileText },
    { number: '2', title: 'Choice of institution and programme', description: 'We guide you toward recognised institutions that match your profile and budget, taking admission deadlines into account.', icon: GraduationCap },
    { number: '3', title: 'Building the file', description: 'Diplomas, transcripts, motivation letter, proof of funds, insurance: we check each document before filing.', icon: CheckCircle },
    { number: '4', title: 'Filing the visa application', description: 'Consular appointment, interview preparation if needed, and follow-up until the decision.', icon: Award },
  ] : [
    { number: '1', title: 'Évaluation gratuite de votre profil', description: 'Nous étudions votre parcours académique, votre budget et vos objectifs pour identifier les destinations et filières les plus réalistes pour vous.', icon: FileText },
    { number: '2', title: 'Choix de l\'établissement et de la filière', description: 'Nous vous orientons vers des établissements reconnus correspondant à votre profil et à votre budget, en tenant compte des délais d\'admission.', icon: GraduationCap },
    { number: '3', title: 'Constitution du dossier', description: 'Diplômes, relevés de notes, lettre de motivation, preuve de ressources financières, assurance : nous vérifions chaque pièce avant le dépôt.', icon: CheckCircle },
    { number: '4', title: 'Dépôt de la demande de visa', description: 'Prise de rendez-vous consulaire, préparation à l\'entretien si nécessaire, suivi du dossier jusqu\'à la décision.', icon: Award },
  ];

  const requirements = en ? [
    'Legalised diplomas and transcripts',
    'Motivation letter suited to the target institution',
    'Proof of sufficient financial resources',
    'Health or travel insurance certificate',
    'Valid passport (at least 6 months of validity)',
    'Admission or pre-enrolment letter from the institution',
  ] : [
    'Diplômes et relevés de notes légalisés',
    'Lettre de motivation adaptée à l\'établissement visé',
    'Preuve de ressources financières suffisantes',
    'Attestation d\'assurance maladie/voyage',
    'Passeport valide (au moins 6 mois de validité)',
    'Lettre d\'admission ou de pré-inscription de l\'établissement',
  ];

  const faqs = en ? [
    { question: 'What study level is needed to study abroad?', answer: 'It depends on the destination and the programme: some programmes are open after the Baccalauréat, others require a Bachelor’s degree or equivalent. The free assessment clarifies the options that are actually open given your background.' },
    { question: 'What is Campus France, and do I have to go through it?', answer: 'Campus France is the official French application procedure for most international students who want to study in France. It is run by the French authorities, not by 3M TRAVEL AGENCY — we help you complete it correctly and on time.' },
    { question: 'Do I already need an admission before contacting you?', answer: 'No. We can support you from the institution search, or take over the file if you already have an admission letter.' },
    { question: 'How long does a student-visa application take?', answer: 'The timeline varies widely by country and time of year (the months before the academic year are often busier). We recommend starting several months before the intended start date.' },
    { question: 'Does a student visa allow work during studies?', answer: 'In several destinations (Canada, France, Belgium...), part-time work may be possible under conditions. The exact rules depend on the country and are confirmed with you case by case.' },
    { question: 'What happens if my visa application is refused?', answer: 'A refusal remains possible; the final decision always belongs to the destination country’s authorities. We review your file beforehand to limit avoidable risk and advise on possible next steps after a refusal.' },
  ] : [
    { question: 'Quel niveau d\'études faut-il pour partir étudier à l\'étranger ?', answer: 'Cela dépend de la destination et du programme visé : certains programmes sont accessibles après le Baccalauréat, d\'autres exigent une Licence ou un diplôme équivalent. Notre évaluation gratuite permet de clarifier les options réellement accessibles selon votre parcours.' },
    { question: 'Qu\'est-ce que Campus France, et dois-je forcément y passer ?', answer: 'Campus France est la procédure officielle française de candidature pour la majorité des étudiants internationaux souhaitant étudier en France. C\'est une démarche gérée par les autorités françaises, pas par 3M TRAVEL AGENCY — nous vous accompagnons pour la compléter correctement et dans les délais.' },
    { question: 'Dois-je déjà avoir une admission avant de vous contacter ?', answer: 'Non. Nous pouvons vous accompagner dès la phase de recherche d\'établissement, ou reprendre le dossier si vous avez déjà une lettre d\'admission.' },
    { question: 'Combien de temps prend une demande de visa étudiant ?', answer: 'Le délai varie fortement selon le pays et la période de l\'année (les mois précédant la rentrée académique sont souvent plus chargés). Nous recommandons de démarrer les démarches plusieurs mois avant la date de rentrée visée.' },
    { question: 'Le visa étudiant permet-il de travailler pendant les études ?', answer: 'Dans plusieurs destinations (Canada, France, Belgique...), un permis de travail à temps partiel est possible sous conditions. Les règles précises dépendent du pays et sont confirmées avec vous au cas par cas.' },
    { question: 'Que se passe-t-il si ma demande de visa est refusée ?', answer: 'Un refus reste possible, la décision finale appartenant toujours aux autorités du pays de destination. Nous vérifions votre dossier en amont pour limiter ce risque et vous orientons sur les suites possibles en cas de refus.' },
  ];

  return (
    <PremiumAtmosphere washVisual={heroVisual} washOpacity={14}>
    <main className="premium-page-shell min-h-screen">
      <section className="relative min-h-[68vh] overflow-hidden px-4 pb-16 pt-20 text-white sm:min-h-[74vh] sm:px-6 sm:pb-20 lg:px-8">
        <PremiumCoverImage
          visual={heroVisual}
          priority
          className="absolute inset-0"
          imgClassName="h-full w-full object-cover object-center opacity-95 brightness-105 saturate-110"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#041428]/94 via-[#0a3264]/72 to-[#0e5b9f]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#041428]/80 via-transparent to-[#041428]/35" />
        <div className="relative z-10 mx-auto flex min-h-[52vh] max-w-6xl flex-col justify-end sm:min-h-[58vh]">
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>
            <p className="font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200 sm:text-4xl lg:text-5xl">
              {INTERNATIONAL_BRAND.publicName}
            </p>
            <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">{en ? INTERNATIONAL_BRAND.corridorEn : INTERNATIONAL_BRAND.corridor}</p>
            <h1 className="carnet-title mt-4 max-w-3xl text-2xl tracking-tight text-white sm:text-3xl lg:text-4xl">
              {t("Étudier à l’étranger : un dossier solide, étape par étape", "Study abroad: a solid file, step by step")}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-blue-50/95 sm:text-lg">
              {t(
                "De l’admission au visa étudiant, un conseiller prépare avec vous chaque pièce — Campus France, IRCC, uni-assist et autres procédures officielles. Nous ne promettons ni admission ni visa : nous vous aidons à déposer le meilleur dossier possible.",
                "From admission to the student visa, an adviser prepares each document with you — Campus France, IRCC, uni-assist and other official procedures. We promise neither admission nor a visa: we help you file the strongest possible application.",
              )}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <span className="inline-flex flex-col items-stretch gap-1 sm:items-start">
                <Link
                  href={buildFreeEvaluationHref("etudes")}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-black text-blue-950 shadow-lg transition hover:bg-blue-50"
                >
                  {en ? INTERNATIONAL_BRAND.cta.evaluate.en : INTERNATIONAL_BRAND.cta.evaluate.fr}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <span className="max-w-sm text-center text-[11px] leading-4 text-blue-50/95 sm:text-left" data-testid="etudes-eval-hint">
                  {en ? EVALUATION_CTA_HINT.en : EVALUATION_CTA_HINT.fr}
                </span>
              </span>
              <Link
                href={en ? "/en/procedures" : "/procedures"}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-amber-300/60 bg-amber-400/15 px-5 py-3 text-sm font-black text-amber-100 transition hover:bg-amber-400/25"
              >
                {en ? INTERNATIONAL_BRAND.cta.procedures.en : INTERNATIONAL_BRAND.cta.procedures.fr}
              </Link>
              <Link
                href={en ? "/en/partner-universities" : "/universites-partenaires"}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/20"
                data-testid="etudes-university-partners-link"
              >
                {t("Universités partenaires", "Partner universities")}
              </Link>
              <Link
                href="/consultation"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/20"
              >
                {en ? INTERNATIONAL_BRAND.cta.advisor.en : INTERNATIONAL_BRAND.cta.advisor.fr}
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="section-pad-tight border-b border-slate-200/70 bg-white/70 px-4 sm:px-6 lg:px-8" aria-label="Illustration parcours études">
        <div className="mx-auto max-w-3xl">
          <StudyAbroadIllustration />
        </div>
      </section>

      <IllustrativeDestinationStrip
        title={t("Campus et villes en images", "Campuses and cities in pictures")}
        lead={t("Catalogue premium 3M — pour situer l’ambiance des destinations d’études les plus demandées.", "3M premium catalogue — to place the atmosphere of the most requested study destinations.")}
        destinations={[
          { slug: "canada", flag: "🇨🇦", label: "Canada", href: "/canada" },
          { slug: "france", flag: "🇫🇷", label: "France", href: "/etudes" },
          { slug: "allemagne", flag: "🇩🇪", label: "Allemagne", href: "/procedures/allemagne-formation" },
          { slug: "belgique", flag: "🇧🇪", label: "Belgique", href: "/procedures/belgique" },
          { slug: "royaume-uni", flag: "🇬🇧", label: "Royaume-Uni", href: "/procedures/royaume-uni-etudes" },
          { slug: "irlande", flag: "🇮🇪", label: "Irlande", href: "/procedures/irlande-travail" },
        ]}
        className="border-b border-slate-200/60 bg-white/50"
      />

      {/* Destinations */}
      <section className="section-pad px-4 sm:px-6 lg:px-8 bg-white/80">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-4 text-center">{t("Destinations d'études les plus demandées", "Most requested study destinations")}</h2>
          <p className="text-center text-gray-500 mb-12 max-w-2xl mx-auto">
            {t("Chaque destination a ses propres démarches officielles et délais — notre équipe vous guide à travers la bonne procédure selon le pays choisi.", "Each destination has its own official steps and timelines — our team guides you through the right procedure for the chosen country.")}
          </p>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {destinations.map((d) => {
              const visual = getDestinationVisual(d.slug) ?? getServiceVisual('visa-etudes');
              return (
                <Card key={d.country} className="overflow-hidden p-0 transition-shadow hover:shadow-lg">
                  <div className="relative aspect-[16/9]">
                    <PremiumCoverImage
                      visual={visual}
                      className="h-full w-full"
                      imgClassName="h-full w-full object-cover"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2 py-1 text-2xl leading-none shadow-sm" aria-hidden="true">
                      {d.flag}
                    </span>
                  </div>
                  <div className="p-6">
                    <h3 className="mb-1 text-lg font-bold text-gray-900">{d.country}</h3>
                    <p className="mb-3 text-sm text-gray-600">{d.note}</p>
                    <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-2">
                      <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                      <p className="text-xs text-blue-700">{d.platform}</p>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Process */}
      <section className="section-pad px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-12 text-center">{t("Comment ça marche", "How it works")}</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
            {steps.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.div key={step.number} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: index * 0.1 }} className="relative">
                  <div className="bg-white p-6 rounded-xl shadow-md h-full border border-gray-100">
                    <div className="flex items-center justify-center w-12 h-12 bg-blue-600 text-white rounded-full font-bold mb-4">{step.number}</div>
                    <Icon className="text-blue-600 mb-4" size={28} />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">{step.title}</h3>
                    <p className="text-gray-600 text-sm">{step.description}</p>
                  </div>
                  {index < steps.length - 1 && <div className="hidden lg:block absolute top-1/2 -right-4 w-8 h-1 bg-blue-300 transform -translate-y-1/2" />}
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Évaluation intégrée */}
      <section id="evaluation" className="section-pad px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-blue-50 to-white">
        <div className="max-w-3xl mx-auto text-center mb-10">
          <h2 className="text-3xl font-bold text-gray-900 mb-4">{t("Quelles sont vos chances aujourd'hui ?", "What are your chances today?")}</h2>
          <p className="text-gray-600">{t("Répondez à ces quelques questions pour obtenir une estimation immédiate, gratuite et sans engagement.", "Answer a few questions for an immediate, free estimate with no commitment.")}</p>
        </div>
        {showStudyEvaluation ? (
          <SimulatorRetryBoundary
            label="Le questionnaire Études"
            onRetry={() => setStudySimulatorAttempt((attempt) => attempt + 1)}
            onFailure={() => reportSimulatorFailure.mutate({ route: "/etudes", simulator: "study_evaluation" })}
          >
            <Suspense fallback={<div className="mx-auto max-w-2xl rounded-2xl border border-blue-200 bg-white p-6 text-center text-sm font-semibold text-blue-900" role="status">{t("Chargement du questionnaire études…", "Loading the study questionnaire…")}</div>}>
              <StudyVisaEvaluationWidget key={studySimulatorAttempt} />
            </Suspense>
          </SimulatorRetryBoundary>
        ) : (
          <div className="mx-auto max-w-2xl rounded-2xl border border-blue-200 bg-white p-6 text-center shadow-sm">
            <p className="text-sm leading-6 text-slate-700">{t("Ouvrez le questionnaire détaillé lorsque vous êtes prêt à renseigner votre projet d’études.", "Open the detailed questionnaire when you are ready to describe your study project.")}{en ? " The questionnaire currently follows the French form." : ""}</p>
            <button type="button" onClick={() => setShowStudyEvaluation(true)} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-black text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">{t("Ouvrir le questionnaire études", "Open the study questionnaire")}</button>
          </div>
        )}
      </section>

      {/* Requirements */}
      <section className="section-pad px-4 sm:px-6 lg:px-8 bg-blue-50">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-4 text-center">{t("Documents généralement demandés", "Documents usually requested")}</h2>
          <p className="text-center text-gray-600 mb-10">{t("La liste exacte varie selon la destination et l'établissement — elle vous est confirmée précisément lors de votre évaluation.", "The exact list varies by destination and institution — it is confirmed precisely during your assessment.")}</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {requirements.map((req) => (
              <div key={req} className="flex items-start gap-3 bg-white p-4 rounded-lg shadow-sm">
                <CheckCircle className="text-green-600 flex-shrink-0 mt-0.5" size={20} />
                <p className="text-gray-700 text-sm">{req}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="section-pad px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-12 text-center">{t("Pourquoi passer par 3M TRAVEL AGENCY", "Why go through 3M TRAVEL AGENCY")}</h2>
          <div className="grid sm:grid-cols-2 gap-8">
            <div className="flex gap-4"><Users className="text-blue-600 flex-shrink-0" size={32} /><div><h3 className="font-bold text-gray-900 mb-1">{t("Un conseiller dédié", "A dedicated adviser")}</h3><p className="text-gray-600 text-sm">{t("Un seul interlocuteur qui suit votre dossier du début à la fin, joignable par WhatsApp.", "One contact who follows your file from start to finish, reachable on WhatsApp.")}</p></div></div>
            <div className="flex gap-4"><Globe className="text-blue-600 flex-shrink-0" size={32} /><div><h3 className="font-bold text-gray-900 mb-1">{t("Plusieurs destinations", "Several destinations")}</h3><p className="text-gray-600 text-sm">{t("Canada, France, Belgique, Allemagne, Pologne et d'autres selon votre profil.", "Canada, France, Belgium, Germany, Poland and others depending on your profile.")}</p></div></div>
            <div className="flex gap-4"><Clock className="text-blue-600 flex-shrink-0" size={32} /><div><h3 className="font-bold text-gray-900 mb-1">{t("Suivi transparent", "Transparent follow-up")}</h3><p className="text-gray-600 text-sm">{t("Vous savez à tout moment où en est votre dossier et ce qu'il reste à faire.", "You know at all times where your file stands and what remains to be done.")}</p></div></div>
            <div className="flex gap-4"><AlertCircle className="text-blue-600 flex-shrink-0" size={32} /><div><h3 className="font-bold text-gray-900 mb-1">{t("Vérification avant dépôt", "Check before filing")}</h3><p className="text-gray-600 text-sm">{t("Chaque dossier est relu avant soumission pour limiter les risques de rejet évitables.", "Each file is reviewed before submission to limit avoidable refusal risk.")}</p></div></div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section-pad px-4 sm:px-6 lg:px-8 bg-gray-50">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl font-bold text-gray-900 mb-12 text-center">{t("Questions fréquentes", "Frequently asked questions")}</h2>
          <Accordion type="single" collapsible className="space-y-3">
            {faqs.map((faq, index) => (
              <AccordionItem key={index} value={`item-${index}`} className="bg-white border border-gray-200 rounded-lg px-4">
                <AccordionTrigger className="text-left font-semibold text-gray-900">{faq.question}</AccordionTrigger>
                <AccordionContent className="text-gray-600">{faq.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA */}
      <section className="section-pad px-4 sm:px-6 lg:px-8 bg-blue-50">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl font-bold text-gray-900 mb-6">{t("Prêt à démarrer votre projet d'études ?", "Ready to start your study project?")}</h2>
          <p className="text-lg text-gray-600 mb-2">{t("Une évaluation gratuite et sans engagement pour savoir où vous en êtes.", "A free assessment with no commitment, to see where you stand.")}</p>
          <p className="mb-8 text-sm text-slate-600">{en ? EVALUATION_CTA_HINT.en : EVALUATION_CTA_HINT.fr}</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href={buildFreeEvaluationHref("etudes")}>
              <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white font-bold rounded-full text-lg transition-all duration-300 shadow-lg hover:shadow-xl inline-flex items-center justify-center gap-2">
                {t("Faire mon évaluation gratuite", "Start my free assessment")}
                <ArrowRight size={20} />
              </motion.button>
            </Link>
            <a href={en ? "https://wa.me/237694292843?text=Hello%2C%20I%20have%20a%20question%20about%20the%20study%20visa." : "https://wa.me/237694292843?text=Bonjour%2C%20j%27ai%20une%20question%20sur%20le%20visa%20\u00e9tudes."} target="_blank" rel="noopener noreferrer">
              <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} className="w-full sm:w-auto px-8 py-4 bg-white border-2 border-green-600 text-green-700 font-bold rounded-full text-lg transition-all duration-300 hover:bg-green-50 inline-flex items-center justify-center gap-2">
                <MessageCircle size={20} />
                {t("Poser une question", "Ask a question")}
              </motion.button>
            </a>
          </div>
        </div>
      </section>

      <ProofGallerySection
        initialFilter="etudes"
        lockFilter
        collapsedCount={3}
        hideWhenEmpty
        className="bg-slate-50/70 px-4 py-16 sm:px-6"
        titleFr="Preuves de dossiers de mobilité"
        titleEn="Mobility file proofs"
        leadFr="Visas et autorisations obtenus par des candidats accompagnés — pour illustrer le sérieux du suivi, sans garantir un résultat scolaire ou consulaire."
        leadEn="Visas and authorisations obtained by accompanied candidates — to illustrate serious follow-up, without guaranteeing an academic or consular outcome."
      />
    </main>
    </PremiumAtmosphere>
  );
}
