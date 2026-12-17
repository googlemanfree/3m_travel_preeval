import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  ExternalLink,
  GraduationCap,
  Landmark,
  ShieldCheck,
} from "lucide-react";
import { Link } from "wouter";
import { STUDY_DESTINATION_CODES, studyDestinationArticles } from "@/data/studyDestinationArticles";
import { SocialShareButtons } from "@/components/SocialShareButtons";

const resources = [
  {
    title: "Canada : comprendre les parcours de résidence permanente",
    description:
      "Repères sur Entrée express, les programmes provinciaux, les programmes régionaux, le parrainage familial et les voies québécoises. Les critères applicables doivent être confirmés auprès d’IRCC.",
    href: "/canada",
    label: "Lire le guide Canada",
    icon: Landmark,
    kind: "Guide 3M",
  },
  {
    title: "Schengen : préparer un séjour de courte durée",
    description:
      "Tourisme, affaires, visite familiale, soins, événement ou transit : le motif du voyage et le consulat compétent déterminent les pièces utiles.",
    href: "/schengen",
    label: "Lire le guide Schengen",
    icon: BookOpen,
    kind: "Guide 3M",
  },
  {
    title: "Règles générales du visa Schengen",
    description:
      "La Commission européenne présente les règles de court séjour, les entrées simples ou multiples et le transit aéroportuaire. Les séjours longs suivent une procédure nationale.",
    href: "https://home-affairs.ec.europa.eu/policies/schengen/visa-policy/applying-schengen-visa_en",
    label: "Consulter la source officielle",
    icon: ShieldCheck,
    kind: "Source officielle",
    external: true,
  },
  {
    title: "Programmes de résidence permanente au Canada",
    description:
      "IRCC maintient la liste des voies disponibles, suspendues ou fermées. Consultez la source officielle avant toute décision et avant de préparer un dossier.",
    href: "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada.html",
    label: "Consulter IRCC",
    icon: CalendarClock,
    kind: "Source officielle",
    external: true,
  },
];


/**
 * Centre d'information en carnet de voyage : bandeau bleu nuit à graticule (plus de photo plein cadre ni de dégradé bleu, une image
 * de moins à charger sur mobile), rubriques numérotées, ressources en fiches (guide 3M ou source officielle), destinations en billets.
 */
export default function Blog() {
  return (
    <main className="min-h-screen bg-3m-paper pb-16" data-testid="blog-page">
      <header className="bg-3m-chart px-4 pb-12 pt-12 text-white sm:px-6 sm:pt-16 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <p className="section-kicker on-dark">Ressources et actualités à vérifier</p>
            <h1 className="mt-4 text-4xl tracking-tight text-white sm:text-5xl">Le centre d’information 3M TRAVEL AGENCY</h1>
            <p className="mt-5 text-base leading-7 text-white/85">
              Des repères utiles pour préparer un projet de mobilité internationale. Les règles et disponibilités peuvent évoluer : les liens officiels restent la référence avant toute démarche.
            </p>
            <SocialShareButtons title="Le centre d’information 3M TRAVEL AGENCY" className="mt-6 text-white [&_h2]:text-white/80 [&_button]:border-white/30 [&_button]:bg-white/10 [&_button]:text-white [&_button]:hover:bg-white/20" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <section className="mt-12" aria-labelledby="blog-resources-title">
          <p className="section-kicker"><span data-kicker-no>01</span>Repères</p>
          <h2 id="blog-resources-title" className="mt-2 text-3xl tracking-tight text-slate-950">Guides 3M et sources officielles</h2>
          <ul className="mt-7 grid gap-4 md:grid-cols-2">
            {resources.map((resource) => {
              const Icon = resource.icon;
              const official = resource.kind === "Source officielle";
              const content = (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <span className={`carnet-chip ${official ? "carnet-chip--official" : ""}`}>{resource.kind}</span>
                    <Icon className="h-5 w-5 text-slate-500" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-950">{resource.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{resource.description}</p>
                  <span className="mt-auto inline-flex items-center gap-2 pt-5 text-sm font-black text-[#0a2b5c]">
                    {resource.label}
                    {resource.external ? <ExternalLink className="h-4 w-4" aria-hidden="true" /> : <><span className="route-dash" aria-hidden="true" /><ArrowUpRight className="-ml-1 h-4 w-4" aria-hidden="true" /></>}
                  </span>
                </>
              );
              const className = `resource-sheet ${official ? "resource-sheet--official" : ""}`;
              return (
                <li key={resource.title}>
                  {resource.external ? (
                    <a href={resource.href} target="_blank" rel="noopener noreferrer" className={className}>{content}</a>
                  ) : (
                    <Link href={resource.href} className={className}>{content}</Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="mt-16" aria-labelledby="blog-study-title">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="section-kicker"><span data-kicker-no>02</span>Guides destination</p>
              <h2 id="blog-study-title" className="mt-2 text-3xl tracking-tight text-slate-950">Étudier à l’étranger : 10 destinations</h2>
              <p className="mt-3 max-w-3xl text-base leading-7 text-slate-700">
                Chaque article présente le parcours à préparer, les documents à anticiper, les points de vigilance et une source officielle à consulter.
              </p>
            </div>
            <GraduationCap className="hidden h-9 w-9 text-slate-400 sm:block" aria-hidden="true" />
          </div>
          <ul className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {studyDestinationArticles.map((article) => (
              <li key={article.slug}>
                <Link href={`/blog/etudes/${article.slug}`} className="route-ticket group" data-testid={`blog-study-${article.slug}`}>
                  <div className="route-ticket__stub bg-[#0a2b5c]">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Guide études</p>
                      <h3 className="mt-1 text-xl font-extrabold tracking-tight text-white">{article.country}</h3>
                    </div>
                    <span className="route-ticket__code text-white/90" aria-hidden="true">{STUDY_DESTINATION_CODES[article.slug] ?? article.country.slice(0, 3).toUpperCase()}</span>
                  </div>
                  <p className="flex-1 px-5 pb-4 pt-4 text-[0.95rem] leading-6 text-slate-700">{article.description}</p>
                  <div className="route-ticket__perforation" aria-hidden="true" />
                  <span className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-black text-[#0a2b5c]">
                    Lire l’article <span className="route-dash" aria-hidden="true" /><ArrowUpRight className="-ml-1 h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-3m-chart mt-14 rounded-2xl p-7 text-white sm:p-9">
          <h2 className="text-2xl text-white">Vous avez besoin d’une orientation adaptée ?</h2>
          <p className="mt-3 max-w-2xl text-base leading-7 text-white/85">
            Commencez par une évaluation de votre profil afin de clarifier les informations à préparer et les voies à explorer selon votre situation.
          </p>
          <Link
            href="/?project=travail#evaluation-multi"
            className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-orange-700 px-5 py-3 text-sm font-black text-white hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#071a36]"
          >
            Faire évaluer mon profil
          </Link>
        </section>
      </div>
    </main>
  );
}
