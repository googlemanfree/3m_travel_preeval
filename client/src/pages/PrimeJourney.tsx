import { useMemo, useRef, useState } from "react";
import { CommitmentsSection, FaqSection, StepsSection } from "@/components/PageEnrichment";
import { COMMITMENTS, PARCOURS_DELIVERABLES, PARCOURS_FAQ } from "@/data/pageEnrichment";

import { AnimatePresence, motion } from "framer-motion";
import { stepSlide } from "@/lib/motionTokens";
import "@/styles/carnetSerie35.css";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  ClipboardCheck,
  Clock3,
  FileCheck2,
  Globe2,
  MessageCircle,
  PhoneCall,
  Route,
  Send,
  ShieldCheck,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";
import { buildFreeEvaluationHref } from "@/components/PublicEvaluationCTA";

const journeyStages = [
  {
    number: "01",
    label: "Entrée",
    title: "Facebook ou WhatsApp",
    description: "Le lien de votre campagne conserve le contexte de votre demande.",
    icon: MessageCircle,
  },
  {
    number: "02",
    label: "Profil",
    title: "Évaluation mondiale",
    description: "Votre parcours est étudié pour plusieurs destinations possibles.",
    icon: ClipboardCheck,
  },
  {
    number: "03",
    label: "Orientation",
    title: "Rapport & choix",
    description: "Vous recevez une orientation expliquée et choisissez la suite.",
    icon: Globe2,
  },
  {
    number: "04",
    label: "Dossier",
    title: "Pièces sécurisées",
    description: "Vos documents sont centralisés et contrôlés avec vous.",
    icon: FileCheck2,
  },
  {
    number: "05",
    label: "Suivi",
    title: "Avancement partagé",
    description: "Vous et l’équipe voyez la prochaine action à réaliser.",
    icon: Route,
  },
] as const;

const destinationFamilies = [
  "Canada",
  "Europe & Schengen",
  "Luxembourg",
  "Amériques",
  "Asie",
  "Golfe & Moyen-Orient",
  "Afrique",
  "Océanie",
];

const trackingRows = [
  { label: "Évaluation reçue", detail: "Votre profil est enregistré", done: true },
  { label: "Analyse en cours", detail: "Comparaison des possibilités", done: true },
  { label: "Destination validée", detail: "Décision partagée avec vous", done: false },
  { label: "Dossier documentaire", detail: "Pièces contrôlées et complétées", done: false },
  { label: "Transmission partenaire", detail: "Suivi après votre accord", done: false },
];

function getSourceContext() {
  const params = new URLSearchParams(window.location.search);
  const source = params.get("source")?.toLowerCase();
  const campaign = params.get("campaign") || params.get("campagne");

  if (source === "whatsapp" || source === "wa") {
    return {
      key: "whatsapp",
      label: "WhatsApp Business",
      helper: "Votre conversation WhatsApp peut être poursuivie ici sans perdre le contexte.",
    };
  }

  if (source === "facebook" || source === "fb") {
    return {
      key: "facebook",
      label: "Facebook",
      helper: campaign
        ? `Campagne « ${campaign} » — votre demande est orientée vers le bon parcours.`
        : "Votre publication Facebook vous a dirigé vers le parcours d’évaluation.",
    };
  }

  return {
    key: "direct",
    label: "3M TRAVEL AGENCY",
    helper: "Vous pouvez commencer une évaluation mondiale ou parler à un conseiller.",
  };
}

export default function PrimeJourney() {
  const source = useMemo(getSourceContext, []);
  const [activeStage, setActiveStage] = useState(0);
  // Sens du changement d'étape : la suivante arrive de la droite, la précédente de la gauche (stepSlide).
  const directionRef = useRef(1);
  const currentStage = journeyStages[activeStage];
  const CurrentIcon = currentStage.icon;
  const progress = ((activeStage + 1) / journeyStages.length) * 100;

  const selectStage = (index: number) => {
    directionRef.current = index >= activeStage ? 1 : -1;
    setActiveStage(index);
  };

  const evaluationHref =
    source.key === "direct"
      ? buildFreeEvaluationHref("travail")
      : `/?project=travail&source=${encodeURIComponent(source.key)}#evaluation-multi`;

  const firstPendingRow = trackingRows.findIndex((row) => !row.done);

  return (
    <div className="premium-page-shell min-h-screen text-slate-950">
      <main>
        <section className="relative overflow-hidden border-b border-blue-900/30 bg-3m-chart text-white">
          <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-20">
            <div className="flex flex-col justify-center">
              <p className="font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200 sm:text-4xl">
                {INTERNATIONAL_BRAND.publicName}
              </p>
              <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">{INTERNATIONAL_BRAND.corridor}</p>

              <h1 className="mt-5 max-w-3xl text-3xl font-black leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">
                Du premier message à un dossier international structuré
              </h1>
              <p className="mt-6 max-w-2xl text-base leading-7 text-blue-50 sm:text-lg">
                {INTERNATIONAL_BRAND.pageLead.fr}
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a href={evaluationHref} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-orange-700 px-5 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  {INTERNATIONAL_BRAND.cta.evaluate.fr}
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </a>
                <a href="https://wa.me/237694292843?text=Bonjour%203M%20TRAVEL%20AGENCY%2C%20je%20souhaite%20%C3%AAtre%20orient%C3%A9" target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/30 bg-transparent px-5 py-3 text-sm font-extrabold text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200">
                  <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  {INTERNATIONAL_BRAND.cta.advisor.fr}
                </a>
              </div>

              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-blue-100">
                <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-amber-200" aria-hidden="true" /> Données protégées</span>
                <span className="inline-flex items-center gap-2"><Clock3 className="h-4 w-4 text-amber-200" aria-hidden="true" /> Délai confirmé par l’équipe</span>
                <span className="inline-flex items-center gap-2"><Globe2 className="h-4 w-4 text-amber-200" aria-hidden="true" /> Orientation internationale</span>
              </div>
            </div>

            <div className="entry-sheet relative p-5 text-white shadow-2xl shadow-blue-950/30 sm:p-7" data-testid="parcours-entry-sheet">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200">Votre point d’entrée</p>
                  <h2 className="mt-2 text-2xl font-black">{source.label}</h2>
                </div>
                <span className="stamp-badge h-11 w-11" aria-hidden="true">
                  {source.key === "whatsapp" ? <MessageCircle className="h-5 w-5" /> : source.key === "facebook" ? <Send className="h-5 w-5" /> : <CircleUserRound className="h-5 w-5" />}
                </span>
              </div>
              <p className="mt-4 text-sm leading-6 text-blue-100">{source.helper}</p>
              <div className="mt-7 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center justify-between text-xs font-bold text-blue-100">
                  <span>Progression du parcours</span>
                  <span className="font-[family-name:var(--font-display)] text-sm text-amber-200">{activeStage + 1}/{journeyStages.length}</span>
                </div>
                <div className="route-meter mt-3" role="progressbar" aria-label="Progression du parcours" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
                  <span className="route-meter__fill" style={{ width: `${progress}%` }} />
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <span className="stamp-badge h-10 w-10" aria-hidden="true">
                    <CurrentIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-amber-200">Étape {currentStage.number} · {currentStage.label}</p>
                    <p className="mt-0.5 text-sm font-bold text-white">{currentStage.title}</p>
                  </div>
                </div>
              </div>
              <p className="mt-5 text-xs leading-5 text-blue-100">Aucune destination n’est imposée avant l’analyse de votre profil et votre accord. Aucun visa ni emploi n’est promis.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr]">
            <div>
              <p className="section-kicker"><span data-kicker-no>01</span> Un parcours lisible</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Chaque étape a un objectif précis</h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">Vous savez où vous en êtes, ce que 3M TRAVEL AGENCY attend de vous et quelle action vient ensuite. Sélectionnez une étape pour voir le détail.</p>

              <ol className="journey-escales mt-8" role="tablist" aria-label="Étapes du parcours utilisateur" data-testid="parcours-escales">
                {journeyStages.map((stage, index) => {
                  const isActive = activeStage === index;
                  const state = index < activeStage ? "done" : isActive ? "current" : "todo";
                  return (
                    <li key={stage.number} data-state={state} role="presentation">
                      <button
                        type="button"
                        id={`journey-tab-${index}`}
                        role="tab"
                        aria-selected={isActive}
                        aria-controls={`journey-panel-${index}`}
                        onClick={() => selectStage(index)}
                        className="journey-escale"
                      >
                        <span className="journey-escale__stop" aria-hidden="true">{stage.number}</span>
                        <span className="min-w-0 flex-1">
                          <span className="journey-escale__label">{stage.label}</span>
                          <span className="mt-0.5 block truncate text-sm font-bold text-slate-900">{stage.title}</span>
                        </span>
                        <ChevronRight className="journey-escale__arrow h-4 w-4 shrink-0" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            <AnimatePresence mode="wait" initial={false} custom={directionRef.current}>
              <motion.div key={activeStage} custom={directionRef.current} variants={stepSlide} initial="enter" animate="center" exit="exit">
                <Card id={`journey-panel-${activeStage}`} role="tabpanel" aria-labelledby={`journey-tab-${activeStage}`} className="overflow-hidden border-slate-200 bg-white p-0 shadow-xl shadow-blue-950/5">
                  <div className="journey-panel-head bg-3m-chart p-6 text-white sm:p-8">
                    <span className="journey-panel-head__no" aria-hidden="true">{currentStage.number}</span>
                    <div className="relative flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="stamp-badge" aria-hidden="true"><CurrentIcon className="h-6 w-6" /></span>
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200">Écran {currentStage.number}</p>
                          <h3 className="mt-1 text-2xl font-black">{currentStage.title}</h3>
                        </div>
                      </div>
                      <span className="rounded-md border border-amber-200/50 px-3 py-1.5 text-xs font-bold text-amber-100">Étape {activeStage + 1} sur {journeyStages.length}</span>
                    </div>
                    <p className="relative mt-5 max-w-2xl text-sm leading-6 text-blue-50">{currentStage.description}</p>
                  </div>

                  <div className="p-6 sm:p-8">
                    {activeStage === 0 && (
                      <div className="space-y-6">
                        <div className="grid gap-4 sm:grid-cols-3">
                          {[
                            ["01", "Le contexte", "Votre campagne ou votre conversation est identifiée."],
                            ["02", "Le besoin", "Vous précisez votre projet de mobilité."],
                            ["03", "Le prochain pas", "Vous êtes dirigé vers l’évaluation adaptée."],
                          ].map(([number, title, description]) => (
                            <div key={number} className="journey-card p-4">
                              <span className="journey-card__no">{number}</span>
                              <h4 className="mt-2 text-sm font-black text-slate-900">{title}</h4>
                              <p className="mt-2 text-sm leading-5 text-slate-600">{description}</p>
                            </div>
                          ))}
                        </div>
                        <div className="field-note flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                          <div><p className="font-bold text-slate-950">Vous venez de WhatsApp ou Facebook ?</p><p className="mt-1 text-sm text-slate-600">Commencez avec le même lien : votre conseiller pourra retrouver le contexte.</p></div>
                          <a href={evaluationHref} className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2">Accéder à l’évaluation <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></a>
                        </div>
                      </div>
                    )}

                    {activeStage === 1 && (
                      <div className="space-y-6">
                        <div className="field-note p-5"><p className="font-black text-slate-950">Un seul profil, plusieurs possibilités.</p><p className="mt-2 text-sm leading-6 text-slate-700">Le formulaire recueille les informations qui permettent de comparer votre parcours avec des procédures de travail, d’études, de mobilité, de visite ou de recrutement selon le pays.</p></div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {["Identité & situation", "Formation & compétences", "Expérience & langues", "Projet & destination"].map((label, index) => <div key={label} className="journey-card flex items-center gap-3 p-4"><span className="journey-card__no w-8">0{index + 1}</span><span className="text-sm font-bold text-slate-800">{label}</span></div>)}
                        </div>
                        <a href={evaluationHref} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2">Remplir mon profil mondial <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></a>
                      </div>
                    )}

                    {activeStage === 2 && (
                      <div className="space-y-6">
                        <div className="field-note flex items-start gap-3 p-5"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#8a6417]" aria-hidden="true" /><div><p className="font-black text-slate-950">Une orientation expliquée, jamais une promesse automatique.</p><p className="mt-2 text-sm leading-6 text-slate-700">Le rapport présente les compatibilités, les points à confirmer et les documents à préparer. Vous validez ensuite la destination qui correspond à votre projet.</p></div></div>
                        <div><p className="text-sm font-black text-slate-900">Familles de destinations couvertes</p><div className="mt-3 flex flex-wrap gap-2">{destinationFamilies.map((destination) => <span key={destination} className="journey-tag">{destination}</span>)}</div></div>
                        <a href="/mon-espace" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#0a2b5c]/30 bg-white px-4 py-2.5 text-sm font-bold text-[#0a2b5c] transition hover:bg-[#fffdf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">Voir mon espace après réception du rapport <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></a>
                      </div>
                    )}

                    {activeStage === 3 && (
                      <div className="space-y-6">
                        <div className="grid gap-4 sm:grid-cols-3">
                          {[["Déposer", "Ajoutez une pièce depuis votre téléphone ou ordinateur."], ["Contrôler", "L’équipe vérifie la lisibilité et le type du document."], ["Corriger", "Vous recevez une demande précise si une pièce doit être remplacée."]].map(([title, description], index) => <div key={title} className="journey-card p-4"><span className="journey-card__no">0{index + 1}</span><h4 className="mt-2 flex items-center gap-2 text-sm font-black text-slate-950"><FileCheck2 className="h-4 w-4 text-[#0a2b5c]" aria-hidden="true" />{title}</h4><p className="mt-2 text-sm leading-5 text-slate-600">{description}</p></div>)}
                        </div>
                        <div className="field-note flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"><div><p className="font-black text-slate-900">Le centre documentaire est synchronisé.</p><p className="mt-1 text-sm text-slate-600">Les documents ajoutés par vous ou par l’agence apparaissent dans le même dossier.</p></div><a href="/submit-documents" className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[#0a2b5c] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#071a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c] focus-visible:ring-offset-2">Ouvrir le dépôt sécurisé <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></a></div>
                      </div>
                    )}

                    {activeStage === 4 && (
                      <div className="space-y-5">
                        <div className="field-note p-5"><p className="font-black text-slate-950">Une timeline commune pour vous et l’équipe.</p><p className="mt-2 text-sm leading-6 text-slate-700">Chaque changement de statut est daté et visible dans votre espace, avec la prochaine action attendue.</p></div>
                        <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Exemple de suivi</p>
                        <ol className="itinerary" data-testid="parcours-suivi-exemple">
                          {trackingRows.map((row, index) => {
                            const state = row.done ? "done" : index === firstPendingRow ? "current" : "todo";
                            return (
                              <li key={row.label} data-state={state}>
                                <span className="itinerary__stop" aria-hidden="true">{row.done ? <CheckCircle2 className="h-4 w-4" /> : index + 1}</span>
                                <p className="text-sm font-black text-slate-900">{row.label}</p>
                                <p className="mt-0.5 text-sm text-slate-500">{row.detail}</p>
                              </li>
                            );
                          })}
                        </ol>
                        <a href="/mon-espace" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#0a2b5c] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#071a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c] focus-visible:ring-offset-2">Accéder à mon suivi de dossier <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></a>
                      </div>
                    )}
                  </div>
                </Card>
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        <StepsSection
          title="Ce que vous recevez à chaque étape"
          introduction="Pas de zone d’ombre : voici ce que contient concrètement chacune des cinq étapes du parcours."
          steps={PARCOURS_DELIVERABLES}
          tone="slate"
          testId="parcours-deliverables"
        />
        <CommitmentsSection title="Nos engagements" introduction="Cinq règles que 3M applique à chaque dossier, quelle que soit la destination." items={COMMITMENTS} />
        <FaqSection introduction="Les réponses aux questions que l’on nous pose avant de commencer le parcours." items={PARCOURS_FAQ} tone="slate" testId="parcours-faq" />

        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div><p className="text-sm font-black text-slate-900">Besoin d’une réponse humaine ?</p><p className="mt-1 text-sm text-slate-600">Un conseiller peut reprendre votre contexte et vous guider vers la bonne étape.</p></div>
            <div className="flex flex-col gap-3 sm:flex-row"><a href="/contact" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]"><PhoneCall className="mr-2 h-4 w-4" aria-hidden="true" /> Contacter l’agence</a><a href={evaluationHref} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2">Démarrer maintenant <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></a></div>
          </div>
        </section>
      </main>
    </div>
  );
}
