import { ArrowRight, Briefcase, GraduationCap, Plane } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { buildFreeEvaluationHref } from "@/components/PublicEvaluationCTA";

const PRIMARY_PATHS = [
  {
    id: "etudes",
    icon: GraduationCap,
    title: { fr: "Études", en: "Studies" },
    lead: {
      fr: "Admission, fonds et visa d’études — dossier structuré avec un conseiller.",
      en: "Admission, funds and study visa — a structured file with an advisor.",
    },
    href: "/etudes",
    cta: { fr: "Voir le parcours études", en: "See the studies path" },
    evalHref: buildFreeEvaluationHref("etudes"),
    code: "ÉTU",
    stubColor: "bg-[#0a2b5c]",
  },
  {
    id: "travail",
    icon: Briefcase,
    title: { fr: "Travail", en: "Work" },
    lead: {
      fr: "Profil, partenaires autorisés et autorisations — sans promesse d’emploi.",
      en: "Profile, authorised partners and permits — no job promise.",
    },
    href: "/travail",
    cta: { fr: "Voir le parcours travail", en: "See the work path" },
    evalHref: buildFreeEvaluationHref("travail"),
    code: "TRV",
    stubColor: "bg-[#14532d]",
  },
  {
    id: "voyage-visa",
    icon: Plane,
    title: { fr: "Voyage / visa", en: "Travel / visa" },
    lead: {
      fr: "Visite, e-Visa ou court séjour : checklist, dépôt guidé et vols si besoin.",
      en: "Visit, e-Visa or short stay: checklist, guided filing and flights if needed.",
    },
    href: "/procedures",
    cta: { fr: "Explorer visas & destinations", en: "Browse visas & destinations" },
    evalHref: buildFreeEvaluationHref("tourisme"),
    code: "VIS",
    stubColor: "bg-[#7c2d12]",
  },
] as const;

/** Trois choix prioritaires en tête d’accueil — vols, assurance et CNI sont sur /services. */
export default function HomePrimaryPathsSection() {
  const { language, t } = useLanguage();
  const lang = language === "en" ? "en" : "fr";

  return (
    <section
      aria-labelledby="home-primary-paths-title"
      className="bg-3m-paper pb-6 pt-10 md:pt-14"
      data-testid="home-primary-paths"
    >
      <div className="mx-auto max-w-6xl px-4">
        <div className="mb-6 flex flex-col gap-2 md:mb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="section-kicker"><span data-kicker-no>01</span>{t("Votre parcours", "Your path")}</p>
            <h2 id="home-primary-paths-title" className="mt-2 text-3xl text-slate-950 md:text-4xl">
              {t("Par où commencer ?", "Where do you start?")}
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-slate-600 md:text-right md:text-base">
            {t(
              "Trois parcours clairs. Choisissez le vôtre. Vols, assurance, CNI et les autres services sont sur la page Services.",
              "Three clear paths. Pick yours. Flights, insurance, ID and the other services are on the Services page.",
            )}{" "}
            <a href="/services" className="font-bold text-[#0a2b5c] underline-offset-2 hover:underline">
              {t("Voir les services", "See the services")}
            </a>
          </p>
        </div>
        <ul className="grid gap-4 md:grid-cols-3">
          {PRIMARY_PATHS.map((path, index) => (
            <li key={path.id}>
              {/* Billet de parcours : talon coloré avec un code à trois lettres, perforation, puis les deux actions. */}
              <article className="route-ticket" data-testid={`home-path-${path.id}`}>
                <div className={`route-ticket__stub ${path.stubColor}`}>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">
                      {t("Parcours", "Path")} {String(index + 1).padStart(2, "0")}
                    </p>
                    <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-white">{path.title[lang]}</h3>
                  </div>
                  <span className="route-ticket__code text-white/90" aria-hidden="true">{path.code}</span>
                </div>
                <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
                  <p className="flex items-start gap-2 text-sm leading-6 text-slate-700">
                    <path.icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>{path.lead[lang]}</span>
                  </p>
                </div>
                <div className="route-ticket__perforation" aria-hidden="true" />
                <div className="flex flex-col gap-2 p-4">
                  <a
                    href={path.href}
                    className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl bg-[#0a2b5c] px-4 py-3 text-sm font-black text-white transition-colors hover:bg-[#061a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                  >
                    {path.cta[lang]}
                    <span className="route-dash" aria-hidden="true" />
                    <ArrowRight className="-ml-1.5 h-4 w-4" aria-hidden="true" />
                  </a>
                  <a
                    href={path.evalHref}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:border-[#0a2b5c]/40 hover:bg-[#faf8f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {t("Évaluer mon projet — gratuit", "Assess my project — free")}
                  </a>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
