import { useEffect } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Briefcase,
  CheckCircle,
  Clock,
  FileText,
  Globe2,
  MessageCircle,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PremiumCoverImage } from "@/components/PremiumCoverImage";
import { PremiumAtmosphere } from "@/components/PremiumAtmosphere";
import { IllustrativeDestinationStrip } from "@/components/IllustrativeDestinationStrip";
import ProofGallerySection from "@/components/ProofGallerySection";
import { getDestinationVisual, getServiceVisual } from "@/data/premiumVisuals";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";
import { setPageSeo } from "@/lib/pageSeo";
import { useLanguage } from "@/contexts/LanguageContext";

const DESTINATIONS = [
  {
    flag: "🇨🇦",
    country: "Canada",
    slug: "canada",
    href: "/canada",
    note: "Permis de travail, LMIA / offre d’emploi et voies vers la résidence permanente selon le profil.",
    platform: "Portail IRCC — vérifier chaque exigence avant dépôt",
  },
  {
    flag: "🇩🇪",
    country: "Allemagne",
    slug: "allemagne",
    href: "/procedures/allemagne-travail",
    note: "Emploi qualifié, métiers en tension et formations duales (Ausbildung) selon le parcours.",
    platform: "Make it in Germany / autorités allemandes",
  },
  {
    flag: "🇱🇺",
    country: "Luxembourg",
    slug: "luxembourg",
    href: "/procedures/luxembourg",
    note: "Autorisation de séjour salarié, déclaration ADEM et visa D pour les ressortissants de pays tiers.",
    platform: "Guichet.lu / ADEM",
  },
  {
    flag: "🇫🇷",
    country: "France",
    slug: "france",
    href: "/procedures/france-travail",
    note: "Salarié, talent et titres de séjour liés à un contrat ou à un projet professionnel.",
    platform: "France-Visas / préfecture selon le cas",
  },
  {
    flag: "🇳🇱",
    country: "Pays-Bas",
    slug: "pays-bas",
    href: "/procedures/pays-bas-travail",
    note: "Emploi qualifié et autorisations liées à un contrat néerlandais.",
    platform: "IND / autorités néerlandaises",
  },
  {
    flag: "🇦🇺",
    country: "Australie",
    slug: "australie",
    href: "/procedures/australie-travail",
    note: "Visas qualifiés et voies professionnelles selon le métier et le sponsor.",
    platform: "Home Affairs (AU)",
  },
  {
    flag: "🇶🇦",
    country: "Qatar",
    slug: "qatar",
    href: "/procedures/qatar-travail",
    note: "Contrats sponsorisés et formalités d’entrée liées à l’employeur.",
    platform: "Autorités qataries / employeur",
  },
  {
    flag: "🇬🇧",
    country: "Royaume-Uni",
    slug: "royaume-uni",
    href: "/procedures/royaume-uni-travail",
    note: "Skilled Worker et voies professionnelles sous conditions de sponsor et de salaire.",
    platform: "GOV.UK",
  },
] as const;

const STEPS = [
  {
    number: "1",
    title: "Évaluer votre profil",
    description:
      "Expérience, diplôme, langues et destination cible : nous identifions les parcours réalistes avant toute promesse.",
    icon: FileText,
  },
  {
    number: "2",
    title: "Cibler le bon cadre",
    description:
      "Offre d’emploi, formation duale, métier en tension ou voie permanente : chaque pays a ses règles.",
    icon: Briefcase,
  },
  {
    number: "3",
    title: "Constituer le dossier",
    description:
      "CV, preuves d’expérience, diplômes, contrat ou invitation : nous vérifions les pièces avant dépôt.",
    icon: CheckCircle,
  },
  {
    number: "4",
    title: "Suivre jusqu’à la décision",
    description:
      "Dépôt, biométrie, réponses aux autorités : suivi transparent — la décision reste institutionnelle.",
    icon: ShieldCheck,
  },
] as const;

const REQUIREMENTS = [
  "Passeport valide (souvent 6 mois minimum)",
  "CV et preuves d’expérience professionnelle",
  "Diplômes et relevés, légalisés si exigé",
  "Offre d’emploi, contrat ou invitation employeur",
  "Justificatifs de ressources selon le pays",
  "Assurances et pièces consulaires demandées",
] as const;

const FAQS = [
  {
    question: "Faut-il déjà un employeur pour démarrer ?",
    answer:
      "Pas toujours. Certains parcours exigent une offre d’emploi (Canada LMIA, Skilled Worker UK, Golfe). D’autres s’ouvrent via formation duale, métiers en tension ou évaluation de profil. L’évaluation précise ce qui est réaliste pour vous.",
  },
  {
    question: "3M TRAVEL AGENCY garantit-elle un emploi ou un visa ?",
    answer:
      "Non. Nous préparons et structurons votre dossier. L’emploi, l’admission et le visa relèvent exclusivement de l’employeur et des autorités compétentes.",
  },
  {
    question: "Combien de temps prend une démarche travail ?",
    answer:
      "Les délais varient selon le pays, le type de permis et la période. Nous recommandons d’anticiper plusieurs mois et de confirmer les délais sur les portails officiels.",
  },
  {
    question: "Puis-je viser le Canada et l’Europe en parallèle ?",
    answer:
      "Oui, sous réserve de cohérence de profil et de charge documentaire. L’évaluation aide à prioriser sans disperser le dossier.",
  },
  {
    question: "Quelle est la différence avec le parcours études ?",
    answer:
      "Le parcours travail s’appuie sur l’employabilité et les autorisations de travailler. Les études passent par l’admission scolaire puis le visa étudiant. Les deux peuvent se relayer (études puis post-graduation), mais ce ne sont pas les mêmes pièces.",
  },
] as const;

export default function VisaTravail() {
  const { language, t } = useLanguage();
  const en = language === "en";
  const heroVisual = getServiceVisual("travail");

  useEffect(() => {
    setPageSeo({
      title: t("Visa travail & mobilité professionnelle | 3M TRAVEL AGENCY", "Work visa & professional mobility | 3M TRAVEL AGENCY"),
      description: t(
        "Corridor Afrique → Canada, Europe et Golfe : évaluation, dossier employeur et préparation des autorisations de travail — sans promesse d’emploi ou de visa.",
        "Africa → Canada, Europe and Gulf corridor: assessment, employer file and work-authorisation preparation — with no promise of a job or visa.",
      ),
      image: heroVisual.desktop,
      imageAlt: t("3M TRAVEL AGENCY — mobilité professionnelle internationale", "3M TRAVEL AGENCY — international professional mobility"),
    });
  }, [heroVisual.desktop, t]);

  const destinations = en ? DESTINATIONS.map((destination) => ({
    ...destination,
    country: ({ canada: "Canada", allemagne: "Germany", luxembourg: "Luxembourg", france: "France", "pays-bas": "Netherlands", australie: "Australia", qatar: "Qatar", "royaume-uni": "United Kingdom" } as Record<string, string>)[destination.slug] ?? destination.country,
    note: ({
      canada: "Work permit, LMIA / job offer and pathways toward permanent residence depending on the profile.",
      allemagne: "Skilled employment, shortage occupations and dual training (Ausbildung) depending on the background.",
      luxembourg: "Salaried residence authorisation, ADEM declaration and D visa for third-country nationals.",
      france: "Employee, talent and residence titles linked to a contract or a professional project.",
      "pays-bas": "Skilled employment and authorisations linked to a Dutch contract.",
      australie: "Skilled visas and professional pathways depending on occupation and sponsor.",
      qatar: "Sponsored contracts and entry formalities linked to the employer.",
      "royaume-uni": "Skilled Worker and professional routes subject to sponsor and salary conditions.",
    } as Record<string, string>)[destination.slug] ?? destination.note,
    platform: ({
      canada: "IRCC portal — check each requirement before filing",
      allemagne: "Make it in Germany / German authorities",
      luxembourg: "Guichet.lu / ADEM",
      france: "France-Visas / prefecture depending on the case",
      "pays-bas": "IND / Dutch authorities",
      australie: "Home Affairs (AU)",
      qatar: "Qatari authorities / employer",
      "royaume-uni": "GOV.UK",
    } as Record<string, string>)[destination.slug] ?? destination.platform,
  })) : DESTINATIONS;

  const steps = en ? [
    { number: "1", title: "Assess your profile", description: "Experience, diploma, languages and target destination: we identify realistic pathways before any promise.", icon: FileText },
    { number: "2", title: "Target the right framework", description: "Job offer, dual training, shortage occupation or permanent route: each country has its own rules.", icon: Briefcase },
    { number: "3", title: "Build the file", description: "CV, proof of experience, diplomas, contract or invitation: we check the documents before filing.", icon: CheckCircle },
    { number: "4", title: "Follow through to the decision", description: "Filing, biometrics, replies to the authorities: transparent follow-up — the decision remains institutional.", icon: ShieldCheck },
  ] : STEPS;

  const requirements = en ? [
    "Valid passport (often 6 months minimum)",
    "CV and proof of professional experience",
    "Diplomas and transcripts, legalised if required",
    "Job offer, contract or employer invitation",
    "Proof of funds depending on the country",
    "Insurance and consular documents requested",
  ] : REQUIREMENTS;

  const faqs = en ? [
    { question: "Do I already need an employer to start?", answer: "Not always. Some pathways require a job offer (Canada LMIA, UK Skilled Worker, Gulf). Others open through dual training, shortage occupations or a profile assessment. The assessment clarifies what is realistic for you." },
    { question: "Does 3M TRAVEL AGENCY guarantee a job or a visa?", answer: "No. We prepare and structure your file. Employment, admission and the visa belong exclusively to the employer and the competent authorities." },
    { question: "How long does a work procedure take?", answer: "Timelines vary by country, permit type and period. We recommend planning several months ahead and confirming timelines on official portals." },
    { question: "Can I aim for Canada and Europe at the same time?", answer: "Yes, provided the profile is consistent and the document load is manageable. The assessment helps prioritise without scattering the file." },
    { question: "How is this different from the study pathway?", answer: "The work pathway relies on employability and work authorisations. Studies go through school admission, then the student visa. The two can follow each other (studies then post-graduation), but they are not the same documents." },
  ] : FAQS;

  return (
    <PremiumAtmosphere washVisual={heroVisual} washOpacity={16}>
    <main className="min-h-screen text-slate-900">
      <section className="relative min-h-[72vh] overflow-hidden px-4 pb-16 pt-20 text-white sm:min-h-[78vh] sm:px-6 sm:pb-20 lg:px-8">
        <PremiumCoverImage
          visual={{ ...heroVisual, alt: "3M TRAVEL AGENCY — travailler à l’international" }}
          priority
          className="absolute inset-0"
          imgClassName="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#041428]/94 via-[#0a3264]/72 to-[#0e5b9f]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#041428]/80 via-transparent to-[#041428]/35" />
        <div className="relative z-10 mx-auto flex min-h-[56vh] max-w-6xl flex-col justify-end sm:min-h-[62vh]">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className="font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200 sm:text-4xl lg:text-5xl">
              {INTERNATIONAL_BRAND.publicName}
            </p>
            <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">{en ? INTERNATIONAL_BRAND.corridorEn : INTERNATIONAL_BRAND.corridor}</p>
            <h1 className="carnet-title mt-4 max-w-3xl text-2xl tracking-tight text-white sm:text-3xl lg:text-4xl">
              {t("Travailler à l’étranger : un projet préparé, des démarches claires", "Work abroad: a prepared project, clear steps")}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-blue-50/95 sm:text-lg">
              {t(
                "Canada, Europe et Golfe : nous évaluons votre profil, préparons les pièces demandées par l’employeur et vous guidons dans les autorisations. Chaque exigence reste à confirmer auprès des autorités compétentes, et aucun emploi n’est promis.",
                "Canada, Europe and the Gulf: we assess your profile, prepare the documents requested by the employer and guide you through the authorisations. Each requirement still needs confirmation with the competent authorities, and no job is promised.",
              )}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/?project=travail#evaluation-multi"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-black text-blue-950 shadow-lg transition hover:bg-blue-50"
                data-testid="travail-eval-cta"
              >
                {en ? INTERNATIONAL_BRAND.cta.evaluate.en : INTERNATIONAL_BRAND.cta.evaluate.fr}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="#destinations-travail"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-amber-300/60 bg-amber-400/15 px-5 py-3 text-sm font-black text-amber-100 transition hover:bg-amber-400/25"
              >
                {en ? INTERNATIONAL_BRAND.cta.destinations.en : INTERNATIONAL_BRAND.cta.destinations.fr}
              </a>
              <Link
                href="/ressources"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/20"
              >
                {t("Bibliothèque PDF pays", "Country PDF library")}
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <IllustrativeDestinationStrip
        title={t("Corridors travail en images", "Work corridors in pictures")}
        lead={t("Catalogue premium 3M — Europe, Canada et Golfe pour situer l’ambiance de chaque marché.", "3M premium catalogue — Europe, Canada and the Gulf to place the atmosphere of each market.")}
        destinations={[
          { slug: "canada", flag: "🇨🇦", label: "Canada", href: "/canada" },
          { slug: "allemagne", flag: "🇩🇪", label: en ? "Germany" : "Allemagne", href: "/procedures/allemagne-formation" },
          { slug: "luxembourg", flag: "🇱🇺", label: "Luxembourg", href: "/procedures/luxembourg" },
          { slug: "emirats", flag: "🇦🇪", label: en ? "Emirates" : "Émirats", href: "/ressources/emirats" },
          { slug: "qatar", flag: "🇶🇦", label: "Qatar", href: "/procedures/qatar-travail" },
          { slug: "france", flag: "🇫🇷", label: "France", href: en ? "/en/etudes" : "/etudes" },
        ]}
        className="border-b border-slate-200/60 bg-white/45"
      />

      <div className="mx-auto max-w-6xl space-y-16 px-4 py-14 sm:px-6 lg:px-8">
        <section id="destinations-travail" aria-labelledby="destinations-travail-title">
          <h2 id="destinations-travail-title" className="text-2xl font-black text-slate-950 sm:text-3xl">
            {t("Destinations travail prioritaires", "Priority work destinations")}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            {t("Huit corridors fréquemment demandés depuis Yaoundé — ouvrez la fiche procédure ou le guide Canada.", "Eight corridors frequently requested from Yaoundé — open the procedure sheet or the Canada guide.")}
          </p>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {destinations.map((destination, index) => {
              const visual = getDestinationVisual(destination.slug) ?? heroVisual;
              return (
                <motion.div
                  key={destination.slug}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-30px" }}
                  transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.28) }}
                >
                  <Link
                    href={destination.href}
                    className="group photo-rule relative flex min-h-[260px] flex-col justify-end overflow-hidden text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    data-testid={`travail-destination-${destination.slug}`}
                  >
                    <PremiumCoverImage
                      visual={{ ...visual, alt: `3M TRAVEL AGENCY — travail ${destination.country}` }}
                      className="absolute inset-0"
                      imgClassName="h-full w-full object-cover photo-develop"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#041428]/95 via-[#0a3264]/40 to-transparent" />
                    <div className="relative z-10 p-4">
                      <p className="text-2xl leading-none" aria-hidden="true">{destination.flag}</p>
                      <h3 className="mt-2 text-lg font-black tracking-tight">{destination.country}</h3>
                      <p className="mt-1 text-xs leading-5 text-blue-100">{destination.note}</p>
                      <p className="mt-2 text-[11px] font-semibold text-amber-200">{destination.platform}</p>
                      <span className="mt-3 inline-flex items-center gap-1 text-xs font-black uppercase tracking-[0.12em] text-amber-100">
                        {t("Ouvrir", "Open")} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="etapes-travail-title">
          <h2 id="etapes-travail-title" className="text-2xl font-black text-slate-950 sm:text-3xl">
            {t("Comment ça marche", "How it works")}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            {t("Quatre étapes claires — sans promesse d’emploi, d’admission ou de visa.", "Four clear steps — with no promise of a job, admission or visa.")}
          </p>
          <ol className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.li
                  key={step.number}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.08 }}
                  className="border-b border-slate-200/80 pb-5"
                >
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-800">{t("Étape", "Step")} {step.number}</p>
                  <Icon className="mt-3 h-7 w-7 text-blue-800" aria-hidden="true" />
                  <h3 className="mt-3 text-base font-black text-slate-950">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{step.description}</p>
                </motion.li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="pieces-travail-title" className="border-t border-slate-200/80 pt-12">
          <h2 id="pieces-travail-title" className="text-2xl font-black text-slate-950 sm:text-3xl">
            {t("Pièces souvent demandées", "Documents often requested")}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            {t("La liste exacte dépend du pays et du type de permis — elle est confirmée après évaluation.", "The exact list depends on the country and permit type — it is confirmed after assessment.")}
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {requirements.map((item) => (
              <li key={item} className="flex items-start gap-3 border-b border-slate-200/70 py-3 text-sm text-slate-700">
                <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="pourquoi-travail-title" className="border-t border-slate-200/80 pt-12">
          <h2 id="pourquoi-travail-title" className="text-2xl font-black text-slate-950 sm:text-3xl">
            {t("Pourquoi 3M TRAVEL AGENCY", "Why 3M TRAVEL AGENCY")}
          </h2>
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            <div className="flex gap-3">
              <Users className="h-8 w-8 shrink-0 text-blue-800" aria-hidden="true" />
              <div>
                <h3 className="font-black text-slate-950">{t("Conseiller dédié", "Dedicated adviser")}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{t("Un interlocuteur pour le suivi, joignable aussi par WhatsApp.", "One contact for follow-up, also reachable on WhatsApp.")}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <Globe2 className="h-8 w-8 shrink-0 text-blue-800" aria-hidden="true" />
              <div>
                <h3 className="font-black text-slate-950">{t("Corridor international", "International corridor")}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{t("Canada, Schengen, Golfe et partenaires B2B pour les profils sélectionnables.", "Canada, Schengen, the Gulf and B2B partners for selectable profiles.")}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <Clock className="h-8 w-8 shrink-0 text-blue-800" aria-hidden="true" />
              <div>
                <h3 className="font-black text-slate-950">{t("Suivi transparent", "Transparent follow-up")}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{t("Vous voyez l’étape en cours — même logique admin et espace candidat.", "You see the current step — the same logic in admin and the candidate space.")}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <ShieldCheck className="h-8 w-8 shrink-0 text-blue-800" aria-hidden="true" />
              <div>
                <h3 className="font-black text-slate-950">{t("Vérification avant dépôt", "Check before filing")}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{t("Relecture des pièces pour limiter les refus évitables — sans garantie de résultat.", "Document review to limit avoidable refusals — with no guarantee of outcome.")}</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="faq-travail-title" className="border-t border-slate-200/80 pt-12">
          <h2 id="faq-travail-title" className="text-2xl font-black text-slate-950 sm:text-3xl">
            {t("Questions fréquentes", "Frequently asked questions")}
          </h2>
          <Accordion type="single" collapsible className="mt-6 space-y-2">
            {faqs.map((faq, index) => (
              <AccordionItem key={faq.question} value={`faq-${index}`} className="border-b border-slate-200 px-0">
                <AccordionTrigger className="text-left text-sm font-bold text-slate-900 hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-sm leading-6 text-slate-600">{faq.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        <section className="border-t border-slate-200/80 pt-12 text-center">
          <h2 className="text-2xl font-black text-slate-950">{t("Prêt à cadrer votre projet travail ?", "Ready to frame your work project?")}</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">
            {t("Évaluation gratuite, sans engagement — orientation selon votre profil réel.", "Free assessment, no commitment — guidance based on your actual profile.")}
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/?project=travail#evaluation-multi"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-800 px-5 py-3 text-sm font-black text-white transition hover:bg-blue-900"
            >
              {t("Faire mon évaluation", "Start my assessment")}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a
              href={en ? "https://wa.me/237694292843?text=Hello%2C%20I%20have%20a%20question%20about%20the%20work%20visa." : "https://wa.me/237694292843?text=Bonjour%2C%20j%27ai%20une%20question%20sur%20le%20visa%20travail."}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-5 py-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {t("Poser une question", "Ask a question")}
            </a>
          </div>
        </section>
      </div>

      <ProofGallerySection
        initialFilter="immigration"
        lockFilter
        collapsedCount={3}
        hideWhenEmpty
        className="section-pad bg-slate-50/70 px-4 sm:px-6"
        titleFr="Preuves de dossiers de mobilité"
        titleEn="Mobility file proofs"
        leadFr="Autorisations et visas obtenus par des candidats accompagnés — pour illustrer le suivi, sans garantir un emploi ou un visa."
        leadEn="Authorisations and visas obtained by accompanied candidates — to illustrate follow-up, without guaranteeing a job or visa."
      />
    </main>
    </PremiumAtmosphere>
  );
}
