import React from "react";
import { Link } from "wouter";
import { ExternalLink, ShieldCheck, Languages, GraduationCap, BriefcaseBusiness, Users, Repeat, Building2, Compass, TrendingUp, Sparkles, UsersRound } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { SimulatorRetryBoundary } from "@/components/SimulatorRetryBoundary";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

import CrsOfficialCalculator from "@/components/CrsOfficialCalculator";
import FswGridCalculator from "@/components/FswGridCalculator";
import { useLanguage } from "@/contexts/LanguageContext";

const IRCC_CALCULATOR_URL = "https://www.canada.ca/fr/immigration-refugies-citoyennete/services/immigrer-canada/entree-express/verifier-note.html#calculatrice";
const IRCC_CRS_CRITERIA_URL = "https://www.canada.ca/fr/immigration-refugies-citoyennete/services/immigrer-canada/entree-express/verifier-note/criteries-scg.html";

const crsFactors = [
  { icon: Users, title: "Facteurs liés au capital humain", titleEn: "Human capital factors", text: "Âge, niveau d’études, compétences linguistiques (première et, le cas échéant, seconde langue officielle) et expérience de travail qualifiée, avec ou sans époux(se)/conjoint(e) de fait inclus dans la demande.", textEn: "Age, education, language skills (first and, where relevant, second official language) and skilled work experience, with or without a spouse or common-law partner included in the application." },
  { icon: Languages, title: "Compétences linguistiques, par compétence", titleEn: "Language skills, one skill at a time", text: "Un test de langue reconnu (IELTS, CELPIP, TEF, TCF…) note séparément la compréhension écrite, l’expression écrite, la compréhension orale et l’expression orale. C’est souvent le facteur le plus rapide à améliorer.", textEn: "A recognised language test (IELTS, CELPIP, TEF, TCF…) scores reading, writing, listening and speaking separately. This is often the fastest factor to improve." },
  { icon: GraduationCap, title: "Études et équivalences", titleEn: "Education and equivalency", text: "Le niveau de diplôme compte, ainsi qu’une évaluation comparative des études (ECA) lorsque le diplôme a été obtenu hors du Canada.", textEn: "The diploma level counts, as does an Educational Credential Assessment (ECA) when the diploma was obtained outside Canada." },
  { icon: BriefcaseBusiness, title: "Expérience de travail et offre d’emploi", titleEn: "Work experience and job offer", text: "Depuis le 3 novembre 2026, l’expérience canadienne (durée + points pour une profession à salaire élevé) ou une offre d’emploi valide dans une profession à salaire élevé forme le « facteur d’intégration sur le marché du travail » : IRCC retient le plus avantageux, jamais les deux. L’expérience étrangère qualifiée (TEER 0, 1, 2 ou 3) compte pour la transférabilité.", textEn: "Since 3 November 2026, Canadian experience (duration plus points for a high-wage occupation) or a valid job offer in a high-wage occupation forms the “labour-market integration factor”: IRCC keeps the more advantageous of the two, never both. Skilled foreign experience (TEER 0, 1, 2 or 3) counts for skill transferability." },
  { icon: Repeat, title: "Transférabilité des compétences", titleEn: "Skill transferability", text: "La combinaison de plusieurs facteurs (ex. langue + études, ou langue + expérience canadienne) peut apporter des points supplémentaires, plafonnés par catégorie.", textEn: "Combining several factors (for example language + education, or language + Canadian experience) can add points, capped by category." },
  { icon: Building2, title: "Points supplémentaires", titleEn: "Additional points", text: "Une nomination provinciale (PNP), des études au Canada, des compétences en français ou un frère/une sœur citoyen(ne) ou résident(e) permanent(e) peuvent ajouter des points, jusqu’à 600 au total. La note maximale est de 1 270 points.", textEn: "A provincial nomination (PNP), studies in Canada, French skills, or a brother or sister who is a citizen or permanent resident can add points, up to 600 in total. The maximum score is 1,270 points." },
];

const crsFaq = [
  { question: "Le score calculé ici est-il exactement celui d’IRCC ?", questionEn: "Is the score calculated here exactly IRCC’s score?", answer: "Cette calculatrice donne une estimation indicative basée sur le barème public du Système de classement global (SCG/CRS). Le calcul officiel dépend de justificatifs précis (résultats de test, diplômes, preuves d’expérience) qu’IRCC seul peut valider au moment du dépôt du profil.", answerEn: "This calculator gives an indicative estimate based on the public Comprehensive Ranking System (CRS) scale. The official calculation depends on precise supporting documents (test results, diplomas, proof of experience) that only IRCC can validate when the profile is filed." },
  { question: "Pourquoi dois-je renseigner chaque compétence linguistique séparément ?", questionEn: "Why must I enter each language skill separately?", answer: "IRCC note la compréhension écrite, l’expression écrite, la compréhension orale et l’expression orale indépendamment, puis combine les quatre résultats. Un score global ne reflète pas toujours cette répartition : c’est pourquoi la calculatrice reprend le même détail que l’outil officiel.", answerEn: "IRCC scores reading, writing, listening and speaking independently, then combines the four results. An overall score does not always reflect that split, which is why the calculator uses the same detail as the official tool." },
  { question: "Mon score est sous le seuil d’une ronde récente, dois-je abandonner mon projet ?", questionEn: "My score is below a recent round cut-off. Should I give up?", answer: "Non. Les seuils varient à chaque ronde selon la taille du bassin de candidats et le programme ciblé (Entrée express général, Candidats des provinces, Catégorie de l’expérience canadienne, tirages catégoriels). Améliorer un résultat de langue, obtenir une évaluation comparative des études, cumuler de l’expérience qualifiée ou explorer une nomination provinciale peut faire évoluer votre classement.", answerEn: "No. Cut-offs change at each round according to the size of the candidate pool and the targeted programme (general Express Entry, Provincial Nominee, Canadian Experience Class, category-based draws). Improving a language result, obtaining an ECA, adding skilled experience or exploring a provincial nomination can change your ranking." },
  { question: "Puis-je garder une trace de ma simulation ?", questionEn: "Can I keep a record of my simulation?", answer: "Oui : la calculatrice mémorise vos réponses sur cet appareil, vous permet de copier le résultat et de l’envoyer à un conseiller 3M TRAVEL AGENCY par WhatsApp. Pour un suivi complet de votre dossier, faites évaluer votre profil Canada.", answerEn: "Yes: the calculator stores your answers on this device, lets you copy the result and send it to a 3M TRAVEL AGENCY adviser on WhatsApp. For full follow-up of your file, have your Canada profile assessed." },
  { question: "Quelle différence entre la note CRS et les 67 points sur 100 ?", questionEn: "What is the difference between the CRS score and the 67 points out of 100?", answer: "Les deux notes sont distinctes. La grille de sélection de 67 points sur 100 (langues, études, expérience, âge, emploi réservé, adaptabilité) sert à savoir si vous pouvez entrer dans le bassin Entrée express par le Programme des travailleurs qualifiés (fédéral) : sous 67 points, vous n’êtes pas admissible à ce programme. La note CRS sur 1 270 sert ensuite à classer les profils du bassin pour les rondes d’invitations. Avoir 67 points ne garantit ni une invitation ni l’admissibilité finale : les exigences minimales (langue CLB 7, un an d’expérience qualifiée, évaluation des diplômes étrangers) s’y ajoutent.", answerEn: "The two scores are distinct. The 67-points-out-of-100 selection grid (languages, education, experience, age, arranged employment, adaptability) shows whether you can enter the Express Entry pool through the Federal Skilled Worker Program: below 67 points, you are not eligible for that programme. The CRS score out of 1,270 then ranks profiles in the pool for invitation rounds. Having 67 points guarantees neither an invitation nor final eligibility: minimum requirements (CLB 7 language, one year of skilled experience, foreign credential assessment) still apply." },
  { question: "À quoi sert « Comparer deux scénarios » ?", questionEn: "What is “Compare two scenarios” for?", answer: "Une fois votre note calculée, ce mode garde votre profil de départ (scénario A) et vous laisse changer seulement quelques réponses dans un scénario B : par exemple la note d’expression orale de votre TCF Canada. Vous voyez le nouveau total, l’écart en points et les rubriques qui changent. C’est une simulation avec la même grille : elle ne prédit aucune note de ronde d’invitations, ne garantit rien et ne confirme ni votre admissibilité à Entrée express ni une invitation.", answerEn: "Once your score is calculated, this mode keeps your starting profile (scenario A) and lets you change only a few answers in scenario B, for example the speaking score of your TCF Canada. You see the new total, the point gap and the sections that change. It is a simulation with the same grid: it predicts no invitation-round cut-off, guarantees nothing, and confirms neither Express Entry eligibility nor an invitation." },
  { question: "Qu’est-ce qui a changé dans le calcul le 3 novembre 2026 ?", questionEn: "What changed in the calculation on 3 November 2026?", answer: "IRCC a remplacé les points d’expérience canadienne par le « facteur d’intégration sur le marché du travail » : durée de l’expérience canadienne plus points pour les professions à salaire élevé, ou, à la place, une offre d’emploi valide dans une profession à salaire élevé (50, 70 ou 100 points). IRCC retient le plus avantageux des deux. Aucune EIMT n’est plus exigée pour l’offre d’emploi, et la note maximale passe à 1 270 points. IRCC recalcule les profils existants, ce qui peut prendre jusqu’à deux semaines.", answerEn: "IRCC replaced Canadian-experience points with the “labour-market integration factor”: duration of Canadian experience plus points for high-wage occupations, or instead a valid job offer in a high-wage occupation (50, 70 or 100 points). IRCC keeps the more advantageous of the two. No LMIA is required for the job offer, and the maximum score is now 1,270 points. IRCC recalculates existing profiles, which can take up to two weeks." },
];

export default function CanadaCrsPage() {
  const { language } = useLanguage();
  const en = language === "en";
  return (
    <ServicePageShell
      lang={en ? "en" : "fr"}
      eyebrow={en ? "Canada · Express Entry · CRS" : "Canada · Entrée express · SCG / CRS"}
      title={en ? "Canada CRS calculator — dedicated pathway" : "Calculatrice CRS Canada — parcours dédié"}
      introduction={en ? "This page is reserved for Canada and the Express Entry Comprehensive Ranking System. Enter your answers as in IRCC’s official calculator to get an indicative, detailed and consistent result. The calculator questions currently follow the French IRCC form." : "Cette page est réservée au Canada et au Système de classement global d’Entrée express. Saisissez vos réponses comme dans la calculatrice officielle d’IRCC pour obtenir un résultat indicatif, détaillé et cohérent."}
      primaryHref="#calculatrice-crs"
      primaryLabel={en ? "Start the CRS calculator" : "Commencer la calculatrice CRS"}
      officialHref={en ? "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score.html" : IRCC_CALCULATOR_URL}
      officialLabel={en ? "Open the IRCC calculator" : "Ouvrir la calculatrice IRCC"}
      notice={en ? "Indicative result only: the Express Entry system and IRCC’s official instructions always take precedence. IRCC scale in force since 3 November 2026: score out of 1,270 and labour-market integration factor." : "Résultat indicatif uniquement : le système Entrée express et les instructions officielles d’IRCC ont toujours préséance. Barème IRCC en vigueur depuis le 3 novembre 2026 : note sur 1 270 et facteur d’intégration sur le marché du travail."}
    >
      <section className="relative isolate overflow-hidden bg-[#071d39] px-4 py-14 text-white sm:px-6 lg:px-8">
        <img src="/photos-services/canada-hero-original-1280.webp" srcSet="/photos-services/canada-hero-original-800.webp 800w, /photos-services/canada-hero-original-1280.webp 1280w" sizes="100vw" alt="Ville canadienne au bord de l’eau" loading="lazy" decoding="async" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-35" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#061a36] via-[#0a3264]/90 to-[#0a3264]/55" aria-hidden="true" />
        <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1.2fr_.8fr] lg:items-end">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">{en ? "Canada only" : "Canada à part"}</p>
            <h2 className="mt-3 max-w-3xl text-3xl font-black leading-tight sm:text-5xl">{en ? "A readable CRS result, with the four language skills." : "Un résultat CRS lisible, avec les quatre compétences linguistiques."}</h2>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-blue-50 sm:text-base">{en ? "Age, education, first and second official language, Canadian experience, spouse, transferability and additional points are grouped in a clear report. The calculation does not mix scales from other countries." : "Âge, études, langue officielle première et seconde, expérience canadienne, conjoint, transférabilité et points additionnels sont regroupés dans un rapport clair. Le calcul ne mélange pas les barèmes des autres pays."}</p>
          </div>
          <div className="rounded-2xl border border-white/20 bg-white/10 p-5 backdrop-blur-sm"><ShieldCheck className="h-8 w-8 text-amber-300" /><p className="mt-3 text-sm font-bold">{en ? "Official reference" : "Référence officielle"}</p><p className="mt-2 text-xs leading-5 text-blue-100">{en ? "The 3M TRAVEL AGENCY calculator is for preparing a discussion and does not replace the result generated by the Express Entry profile." : "La calculatrice 3M TRAVEL AGENCY sert à préparer une discussion et ne remplace pas le résultat généré par le profil Entrée express."}</p><a href={en ? "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score.html" : IRCC_CALCULATOR_URL} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-amber-200 underline underline-offset-4"><ExternalLink className="h-4 w-4" /> {en ? "See the IRCC source" : "Voir la source IRCC"}</a></div>
        </div>
      </section>

      <div id="calculatrice-crs" className="scroll-mt-24">
        <ServiceSection tone="blue" title={en ? "Canada CRS calculator" : "Calculatrice CRS Canada"} introduction={en ? "The questions, their order and the presentation of the result follow IRCC’s official “Check your score” tool. Enter each language skill separately: the result details the points obtained and what could increase them, and you can compare two scenarios. The calculator questions currently follow the French IRCC form." : "Les questions, leur ordre et la présentation du résultat sont ceux de l’outil officiel d’IRCC « Vérifiez votre note ». Renseignez chaque compétence linguistique séparément : le résultat détaille les points obtenus, ce qui pourrait les augmenter, et vous pouvez comparer deux scénarios."}>
          <SimulatorRetryBoundary label={en ? "The Canada CRS calculator" : "La calculatrice CRS Canada"} onRetry={() => window.location.reload()} onFailure={() => undefined}>
            <CrsOfficialCalculator />
          </SimulatorRetryBoundary>
        </ServiceSection>
      </div>

      <div id="grille-67-points" className="scroll-mt-24">
        <ServiceSection tone="slate" title={en ? "Are you eligible? The 67-point grid" : "Êtes-vous admissible ? La grille des 67 points"} introduction={en ? "Before being ranked with the CRS score, you must enter the Express Entry pool: for the Federal Skilled Worker Program, IRCC requires at least 67 points out of 100 on its selection grid, in addition to the minimum requirements (language, experience, education). The grid questions currently follow the French IRCC form." : "Avant d’être classé avec la note CRS, il faut entrer dans le bassin Entrée express : pour le Programme des travailleurs qualifiés (fédéral), IRCC exige au moins 67 points sur 100 à sa grille de sélection, en plus des exigences minimales (langue, expérience, études)."}>
          <SimulatorRetryBoundary label={en ? "The 67-point grid" : "La grille des 67 points"} onRetry={() => window.location.reload()} onFailure={() => undefined}>
            <FswGridCalculator />
          </SimulatorRetryBoundary>
        </ServiceSection>
      </div>

      <ServiceSection
        title={en ? "How does the CRS scale work?" : "Comment fonctionne le barème CRS ?"}
        introduction={en ? "The Comprehensive Ranking System assesses several families of factors. The precise scale (points by age band, language level, etc.) is set by IRCC and can change: always consult the official page before drawing a final conclusion." : "Le Système de classement global évalue plusieurs familles de facteurs. Le barème précis (points par tranche d’âge, niveau de langue, etc.) est fixé par IRCC et peut évoluer : consultez toujours la page officielle avant de tirer une conclusion définitive."}
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {crsFactors.map((factor) => {
            const Icon = factor.icon;
            return (
              <article key={factor.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <Icon className="h-7 w-7 text-blue-700" aria-hidden="true" />
                <h3 className="mt-4 text-lg font-black text-slate-950">{en ? factor.titleEn : factor.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{en ? factor.textEn : factor.text}</p>
              </article>
            );
          })}
        </div>
        <div className="mt-6">
          <a href={en ? "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score/crs-criteria.html" : IRCC_CRS_CRITERIA_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 underline underline-offset-4 hover:text-blue-800">
            <ExternalLink className="h-4 w-4" aria-hidden="true" />{en ? "See the criteria detail on Canada.ca" : "Voir le détail des critères sur Canada.ca"}
          </a>
        </div>
      </ServiceSection>

      <ServiceSection
        tone="slate"
        title={en ? "Score below the cut-off: the most common levers" : "Score sous le seuil : les leviers les plus courants"}
        introduction={en ? "The calculator offers personalised recommendations according to your profile. These are generally the most decisive levers." : "La calculatrice propose des recommandations personnalisées selon votre profil. Voici les leviers généralement les plus déterminants."}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex gap-3 rounded-xl border border-blue-100 bg-white p-5">
            <TrendingUp className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
            <p className="text-sm leading-6 text-slate-700">{en ? "Improving a language-test result (French and/or English), skill by skill, is often the fastest way to gain points, including for bilingualism." : "Améliorer un résultat de test de langue (français et/ou anglais), compétence par compétence, est souvent le moyen le plus rapide de gagner des points, y compris pour le bilinguisme."}</p>
          </div>
          <div className="flex gap-3 rounded-xl border border-blue-100 bg-white p-5">
            <Compass className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
            <p className="text-sm leading-6 text-slate-700">{en ? "Exploring a provincial nomination (PNP) suited to your profile and sector can open a route distinct from general Express Entry." : "Explorer une nomination provinciale (PNP) adaptée à votre profil et à votre secteur peut ouvrir une voie distincte de l’Entrée express générale."}</p>
          </div>
        </div>
        <div className="mt-8">
          <Link
            href="/canada#voies-canada"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white transition hover:bg-blue-800"
          >
            {en ? "Explore the detailed Canada pathways" : "Explorer les parcours détaillés Canada"}
          </Link>
        </div>
      </ServiceSection>

      <ServiceSection
        tone="blue"
        title={en ? "Frequently asked questions about the CRS score" : "Questions fréquentes sur le score CRS"}
      >
        <Accordion type="single" collapsible className="mx-auto max-w-4xl divide-y divide-blue-100 rounded-2xl border border-blue-100 bg-white px-5 shadow-sm">
          {crsFaq.map((item, index) => (
            <AccordionItem key={item.question} value={`faq-${index}`} className="border-blue-100">
              <AccordionTrigger className="py-5 text-left text-base font-black text-slate-950 hover:no-underline focus-visible:ring-2 focus-visible:ring-amber-500 [&>svg]:text-blue-700">{en ? item.questionEn : item.question}</AccordionTrigger>
              <AccordionContent className="pb-5 text-sm leading-7 text-slate-700">{en ? item.answerEn : item.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </ServiceSection>

      <ServiceSection
        title={en ? "Prepare your next action" : "Préparer votre prochaine action"}
        introduction={en ? "A full assessment checks your whole file, beyond the indicative score alone." : "Une évaluation complète permet de vérifier l’ensemble de votre dossier, au-delà du seul score indicatif."}
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/evaluation?destination=canada"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white transition hover:bg-blue-800"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />{en ? "Assess my Canada profile" : "Évaluer mon profil Canada"}
          </Link>
          <Link
            href={en ? "/en/contact" : "/contact"}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
          >
            <UsersRound className="h-4 w-4" aria-hidden="true" />{en ? "Contact 3M TRAVEL AGENCY" : "Contacter 3M TRAVEL AGENCY"}
          </Link>
        </div>
      </ServiceSection>
    </ServicePageShell>
  );
}
