import { useEffect, useMemo, useState } from "react";
import { ArrowRight, MessageCircle } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { QuickActionsGrid } from "@/components/QuickActionsSection";
import { PremiumCoverImage } from "@/components/PremiumCoverImage";
import { HOW_IT_WORKS, SERVICE_POLES, SERVICES_FAQ, type ServicePoleId } from "@/data/serviceCatalog";
import { CheckCircle2 } from "lucide-react";
import { getServiceVisual, type VisualSources } from "@/data/premiumVisuals";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";
import { setPageSeo } from "@/lib/pageSeo";
import { trpc } from "@/lib/trpc";
import { useLanguage } from "@/contexts/LanguageContext";

const WHATSAPP_URL = `https://wa.me/237694292843?text=${encodeURIComponent("Bonjour, j’aimerais des informations sur vos services.")}`;
const WHATSAPP_URL_EN = `https://wa.me/237694292843?text=${encodeURIComponent("Hello, I would like information about your services.")}`;

const POLE_IDS: ServicePoleId[] = ["mobilite", "travel", "services"];

const POLE_EN: Record<ServicePoleId, { title: string; tagline: string; summary: string }> = {
  mobilite: {
    title: "International mobility",
    tagline: "The core international work: a traceable file, from the first conversation to filing with the authorities.",
    summary: "Every project starts with an assessment of your profile (background, destination, visa type). An adviser indicates the most realistic route, the documents to gather, third-party fees and the order of steps, then prepares and follows your file in a secure client space. Yaoundé–Ottawa corridor and verified partners: you move forward with a clear method. Visa, admission and work-authorisation decisions always belong to the authorities, institutions and employers concerned.",
  },
  travel: {
    title: "Travel",
    tagline: "What you need to prepare and secure a trip, from departure through arrival.",
    summary: "Every request goes through an adviser: you give your dates, budget and preferences, we check the information and confirm the conditions before any payment. Fares and availability are those of the airlines and providers at the time of confirmation.",
  },
  services: {
    title: "Services",
    tagline: "Administrative and digital procedures that 3M also handles, beyond travel.",
    summary: "These services cover procedures that 3M prepares with you: document list, filing and follow-up. Timelines and decisions depend on the administrations and providers concerned; your adviser tells you what is required before you travel or pay anything.",
  },
};

const SERVICE_EN: Record<string, { title: string; description: string; points: string[]; href?: string }> = {
  etudes: { title: "Study abroad", description: "Destination choice, admission file, financial evidence and study visa — structured with an adviser.", points: ["Compare destinations and programmes against your academic background", "Admission file: transcripts, diplomas, motivation letter, proof of funds", "Study-visa application, translations and follow-up until the authority decides", "Client space: documents, status and messages in one place"], href: "/en/etudes" },
  travail: { title: "Work abroad", description: "Preparation of an international professional project and the related steps (offer, authorisation, visa), with no promise of a job.", points: ["Review of your profile, sector and accessible destinations", "CV, passport photo, documents and steps linked to the offer or contract", "Partner corridor: verified agencies and employers, with your consent", "No job is promised: the offer and contract belong to the employer"], href: "/en/travail" },
  immigration: { title: "Canada immigration", description: "Immigration routes to Canada, with an indicative CRS simulator and guidance toward IRCC.", points: ["Main routes (work, study, residence) according to your profile", "CRS simulator to place your score, for guidance only", "Guidance toward official IRCC sources before each step", "Document preparation and human follow-up in your space"] },
  visas: { title: "Visas and procedures", description: "Visitor, study or work visas: country-by-visa checklist, filing and traceable follow-up.", points: ["Choose the suitable visa: visit, study, work or stay", "Document checklist, translations and formalities by destination", "Guided filing and step-by-step follow-up in the client space", "Procedures hub to compare corridors and requirements"], href: "/en/procedures" },
  famille: { title: "Family reunification", description: "Building the file to join a relative already living abroad, according to the country’s rules.", points: ["Check civil-status documents and family ties to be proven", "Build the file according to the destination country’s rules", "Translation and legalisation guidance when required", "Follow-up until the competent authority decides"], href: "/en/procedures" },
  vols: { title: "Flight tickets", description: "Flight search and booking request with 3M Booking.", points: ["Flight search and itinerary comparison with 3M Booking", "Booking request sent to an adviser for validation", "Several payment methods, including Mobile Money and payment at the agency"] },
  hotels: { title: "Hotels", description: "Quote request for accommodation suited to your stay.", points: ["Quote based on the city, dates and budget you indicate", "Proposal reviewed by an adviser before any booking", "Follow-up of your request until the property confirms"] },
  vehicules: { title: "Vehicle rental", description: "Quote request for a vehicle rental at destination.", points: ["Quote for the city and rental period", "Vehicle type chosen according to your needs", "Rental conditions stated by the provider before commitment"] },
  assurance: { title: "Travel insurance", description: "Preparation of your insurance request with validation by an adviser.", points: ["Request prepared with each traveller’s information", "Validation by an adviser before the next step", "Cover chosen according to destination and length of stay"] },
  cni: { title: "National ID and passport", description: "First application, renewal, loss or theft: file preparation and follow-up in Yaoundé.", points: ["First application, renewal, loss or theft", "List of documents to gather before you go to Yaoundé", "Follow-up of your file’s progress"] },
  evisa: { title: "Cameroon e-Visa", description: "Preparation and follow-up of your e-Visa requests, with a secure document circuit.", points: ["Check e-Visa conditions by destination and purpose of travel", "Document filing in a secure document circuit", "Follow-up of your request until the authority decides"], href: "/en/evisas" },
  technologies: { title: "Technology", description: "Digital services and documentary support with 3M Solutions.", points: ["Digital services: web, networks and documentary support", "Detailed request handled by the 3M Solutions team", "No automatic commercial commitment"] },
  formations: { title: "Training", description: "Training and guidance programmes presented for information.", points: ["Training and guidance programmes presented for information", "Advice to choose a pathway suited to your project", "Terms confirmed by the team before any enrolment"] },
  securite: { title: "Security solutions", description: "Security solutions presented by 3M Solutions; detailed request to the team.", points: ["Security solutions presented by 3M Solutions", "Need reviewed with you before any proposal", "Detailed request to send to the team"] },
};

const HOW_IT_WORKS_EN = [
  { title: "You describe your project", text: "Assessment form, WhatsApp or the Yaoundé / Ottawa office: a few details frame destination, visa type and urgency." },
  { title: "We structure your file", text: "An adviser lists the documents, possible third-party fees, the order of steps and the official sources — before any financial commitment." },
  { title: "You move forward with clarity", text: "Your client space centralises status, documents, clarifications and messages. Final decisions remain with the competent authorities." },
] as const;

const SERVICES_FAQ_EN = [
  { question: "Do I need to come to the agency to start?", answer: "No. You can start remotely, through the assessment form, WhatsApp or by booking an appointment. The Yaoundé office remains available to hand in originals or pay at the agency." },
  { question: "What does the support cost?", answer: "The file-opening fee depends on your profile; it is confirmed in writing before any payment. For a work visa, these fees cover opening, collection, processing and translation of your file, then submission to placement agencies and direct employers. Fees paid to third parties (authorities, visa centres, insurers) are separate: your adviser indicates them once the file is structured." },
  { question: "Can 3M guarantee that a visa will be granted?", answer: "No, and nobody can: only the authorities decide. 3M prepares a complete, consistent file, guides you toward official sources and follows each step. Be wary of any promise of an assured result or any request for money in exchange for a visa or a job." },
  { question: "How long does it take?", answer: "Timelines depend on the destination, the type of request and the administration concerned, and no timeline is promised in advance. Your adviser indicates the usual timelines published by the authorities and updates you at each step." },
  { question: "How do I follow my file?", answer: "Your client space centralises status, requested documents and messages with the 3M team. You see changes as they happen." },
] as const;

function resolvePoleFromHash(): ServicePoleId {
  if (typeof window === "undefined") return "mobilite";
  const hash = window.location.hash.replace("#", "");
  return POLE_IDS.includes(hash as ServicePoleId) ? (hash as ServicePoleId) : "mobilite";
}

function withOverride(base: VisualSources, imageUrl?: string | null, alt?: string | null): VisualSources {
  if (!imageUrl) return base;
  return { ...base, desktop: imageUrl, mobile: imageUrl, alt: alt || base.alt };
}

export default function Services() {
  const { language, t } = useLanguage();
  const en = language === "en";
  const [activePole, setActivePole] = useState<ServicePoleId>(() => resolvePoleFromHash());
  const mediaQuery = trpc.destinationMedia.listPublic.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const mediaById = useMemo(() => {
    const map = new Map<string, { imageUrl?: string | null; imageAlt?: string | null }>();
    for (const item of mediaQuery.data ?? []) {
      if (item.destinationId) map.set(item.destinationId, item);
    }
    return map;
  }, [mediaQuery.data]);

  useEffect(() => {
    const sync = () => setActivePole(resolvePoleFromHash());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    const visual = getServiceVisual(activePole);
    const override = mediaById.get(activePole);
    setPageSeo({
      title: t("Tous nos services | 3M TRAVEL AGENCY", "All our services | 3M TRAVEL AGENCY"),
      description: t(
        "Études, travail, immigration, visas, billets, assurance, CNI, passeport et e-Visa : les services internationaux de 3M TRAVEL AGENCY depuis Yaoundé et Ottawa.",
        "Studies, work, immigration, visas, tickets, insurance, national ID, passport and e-Visa: the international services of 3M TRAVEL AGENCY from Yaoundé and Ottawa.",
      ),
      image: override?.imageUrl ?? visual.desktop,
      imageAlt: override?.imageAlt ?? visual.alt,
    });
  }, [activePole, mediaById, t]);

  const heroVisual = withOverride(getServiceVisual(activePole), mediaById.get(activePole)?.imageUrl, mediaById.get(activePole)?.imageAlt);
  const howSteps = en ? HOW_IT_WORKS_EN : HOW_IT_WORKS;
  const faqItems = en ? SERVICES_FAQ_EN : SERVICES_FAQ;

  return (
    <ServicePageShell
      lang={en ? "en" : "fr"}
      eyebrow={`${INTERNATIONAL_BRAND.publicName} · ${en ? INTERNATIONAL_BRAND.corridorEn : INTERNATIONAL_BRAND.corridor}`}
      title={t("Services internationaux : un interlocuteur, un dossier traçable", "International services: one contact, one traceable file")}
      introduction={en ? INTERNATIONAL_BRAND.pageLead.en : INTERNATIONAL_BRAND.pageLead.fr}
      primaryHref="/consultation"
      primaryLabel={en ? INTERNATIONAL_BRAND.cta.advisor.en : INTERNATIONAL_BRAND.cta.advisor.fr}
      secondaryHref="/?project=travail#evaluation-multi"
      secondaryLabel={en ? INTERNATIONAL_BRAND.cta.evaluate.en : INTERNATIONAL_BRAND.cta.evaluate.fr}
      notice={en ? INTERNATIONAL_BRAND.disclaimer.en : INTERNATIONAL_BRAND.disclaimer.fr}
      heroVisual={heroVisual}
    >
      <nav aria-label={t("Pôles de services", "Service areas")} className="border-b border-slate-200/80 bg-white/90 px-4 py-4 backdrop-blur-sm sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap gap-2">
          {SERVICE_POLES.map((pole) => (
            <a
              key={pole.id}
              href={`#${pole.id}`}
              onClick={() => setActivePole(pole.id)}
              className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activePole === pole.id
                  ? "bg-[#0a2b5c] text-white shadow-md"
                  : "bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-900"
              }`}
              aria-current={activePole === pole.id ? "true" : undefined}
            >
              {en ? POLE_EN[pole.id].title : pole.title}
            </a>
          ))}
        </div>
      </nav>

      <ServiceSection
        title={t("Que voulez-vous accomplir ?", "What do you want to achieve?")}
        introduction={t(
          "Partez de votre intention : chaque entrée mène à la bonne démarche, avec un suivi jusqu’au dépôt auprès des autorités ou prestataires concernés.",
          "Start from your intention: each entry leads to the right procedure, with follow-up through filing with the authorities or providers concerned.",
        )}
        tone="slate"
      >
        {en ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <li><a href="/en/etudes" className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-blue-900">Study abroad</a></li>
            <li><a href="/en/travail" className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-blue-900">Work abroad</a></li>
            <li><a href="/en/evisas" className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-blue-900">Prepare an e-Visa</a></li>
            <li><a href="/en/procedures" className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-blue-900">Browse procedures</a></li>
            <li><a href="/?project=travail#evaluation-multi" className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-blue-900">Free assessment</a></li>
            <li><a href="/consultation" className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-blue-900">Talk to an adviser</a></li>
          </ul>
        ) : (
          <QuickActionsGrid />
        )}
      </ServiceSection>

      {SERVICE_POLES.map((pole, index) => (
        <ServiceSection key={pole.id} title={en ? POLE_EN[pole.id].title : pole.title} introduction={en ? POLE_EN[pole.id].tagline : pole.tagline} tone={index % 2 === 0 ? "white" : "blue"}>
          <p className="mb-6 max-w-3xl text-base leading-7 text-slate-600" data-testid={`pole-summary-${pole.id}`}>{en ? POLE_EN[pole.id].summary : pole.summary}</p>
          <ul id={pole.id} className="grid scroll-mt-24 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid={`pole-${pole.id}`}>
            {pole.services.map((service) => {
              const override = mediaById.get(service.id);
              const visual = withOverride(getServiceVisual(service.id), override?.imageUrl, override?.imageAlt);
              const copy = en ? SERVICE_EN[service.id] : null;
              return (
                <li key={service.id}>
                  <a
                    href={copy?.href ?? service.href}
                    className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                    data-testid={`service-card-${service.id}`}
                  >
                    <PremiumCoverImage
                      visual={visual}
                      className="aspect-[16/9]"
                      imgClassName="h-full w-full object-cover photo-develop"
                    />
                    <span className="flex flex-1 flex-col p-5">
                      <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${pole.accent}`} aria-hidden="true">
                        <service.icon className="h-5 w-5" />
                      </span>
                      <span className="mt-4 text-base font-black text-slate-950">{copy?.title ?? service.title}</span>
                      <span className="mt-1.5 text-sm leading-6 text-slate-600">{copy?.description ?? service.description}</span>
                      <span className="mt-3 flex flex-1 flex-col gap-1.5" data-testid={`service-points-${service.id}`}>
                        {(copy?.points ?? service.points).map((point) => (
                          <span key={point} className="flex items-start gap-2 text-sm leading-5 text-slate-700">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-700" aria-hidden="true" />
                            <span>{point}</span>
                          </span>
                        ))}
                      </span>
                      <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700">
                        {t("En savoir plus", "Learn more")} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </ServiceSection>
      ))}

      <ServiceSection title={t("Comment ça marche", "How it works")} introduction={t("La même méthode internationale pour toutes les demandes, du premier contact au suivi dans l’espace client.", "The same international method for every request, from the first contact to follow-up in the client space.")}>
        <ol className="grid gap-4 md:grid-cols-3">
          {howSteps.map((step, index) => (
            <li key={step.title} className="premium-surface rounded-2xl border border-slate-200/80 p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0a2b5c] text-sm font-black text-white" aria-hidden="true">{index + 1}</span>
              <h3 className="mt-3 text-base font-black text-slate-950">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">{step.text}</p>
            </li>
          ))}
        </ol>
      </ServiceSection>

      <ServiceSection title={t("Pourquoi une méthode internationale", "Why an international method")} introduction={t("Quatre piliers qui encadrent chaque dossier — sans promesse de résultat.", "Four pillars that frame every file — with no promise of a result.")} tone="slate">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {INTERNATIONAL_BRAND.trustPillars.map((pillar) => (
            <li key={pillar.title.fr} className="rounded-2xl border border-slate-200/80 bg-white/90 p-5">
              <div className="premium-gold-rule" aria-hidden="true" />
              <h3 className="mt-3 text-base font-black text-slate-950">{en ? pillar.title.en : pillar.title.fr}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{en ? pillar.text.en : pillar.text.fr}</p>
            </li>
          ))}
        </ul>
      </ServiceSection>

      <ServiceSection title={t("Questions fréquentes", "Frequently asked questions")} introduction={t("Les réponses aux questions que l’on nous pose le plus souvent avant de démarrer.", "Answers to the questions we are asked most often before starting.")}>
        <div className="mx-auto max-w-3xl divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid="services-faq">
          {faqItems.map((item) => (
            <details key={item.question} className="group px-5 py-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-left text-base font-black text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                <span>{item.question}</span>
                <span className="text-xl font-black text-blue-700 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.answer}</p>
            </details>
          ))}
        </div>
      </ServiceSection>

      <ServiceSection title={t("Une question avant de commencer ?", "A question before you start?")} tone="blue">
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href="/consultation" className="premium-action inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-black text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
            {en ? INTERNATIONAL_BRAND.cta.advisor.en : INTERNATIONAL_BRAND.cta.advisor.fr} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
          <a href={en ? WHATSAPP_URL_EN : WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-5 py-3 text-sm font-bold text-blue-900 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> {t("Écrire sur WhatsApp", "Write on WhatsApp")}
          </a>
        </div>
      </ServiceSection>
    </ServicePageShell>
  );
}
