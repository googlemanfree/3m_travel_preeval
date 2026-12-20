import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { ShieldCheck, X } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import {
  PROOF_CATEGORY_LABELS,
  PROOF_PHOTOS,
  proofCountryLabel,
  proofDocumentCount,
  proofText,
  proofsByCountry,
  type ProofPhoto,
} from "@/data/proofPhotos";
import { PROOFS_PAGE_NOTICE, PROOFS_PAGE_PATHS, PROOFS_PAGE_SEO } from "@shared/proofsPage";
import { DESTINATION_DETAILS, DESTINATIONS_SECTION_ID, MULTI_DESTINATION_POSTERS, type DestinationPoster } from "@shared/destinationPosters";
import { procedurePagePath } from "@shared/procedurePageRedirects";
import { englishProcedureSlug } from "@shared/englishProcedurePages";

function procedureHref(id: string, lang: "fr" | "en"): string {
  if (lang === "en") {
    const slug = englishProcedureSlug(id);
    if (slug) return `/en/procedures/${slug}`;
  }
  return procedurePagePath(id);
}

function PosterImage({ poster, lang }: { poster: DestinationPoster; lang: "fr" | "en" }) {
  return (
    <a href={poster.src} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl border border-slate-200 bg-[#071d3f] shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
      <img src={poster.src} alt={poster.alt[lang]} width={poster.width} height={poster.height} loading="lazy" decoding="async" className="h-auto w-full" />
    </a>
  );
}

const COPY = {
  fr: {
    eyebrow: "Preuves · Visas obtenus",
    primaryLabel: "Évaluer mon profil gratuitement",
    primaryHref: "/#evaluation-multi",
    secondaryLabel: "Preuves et confiance",
    secondaryHref: "/preuves-et-confiance",
    summaryTitle: "En chiffres, sans arrondi",
    summaryIntro: "Les compteurs sont calculés à partir des seules preuves publiées ci-dessous : une photo de groupe compte chacun des visas visibles.",
    documents: "documents publiés",
    photos: "photos",
    countries: "pays",
    byCountry: "Aller au pays",
    obtained: "Obtenu",
    latest: "Dernière preuve",
    destTitle: "Nos destinations en affiche",
    destIntro: "Les procédures que nous accompagnons pour ces pays, en détail. Les affiches sont libres de partage ; elles n'affichent aucun taux ni délai, car la décision appartient aux autorités du pays.",
    work: "Visa travail",
    visit: "Visa visiteur",
    seeProcedure: "Voir la fiche procédure",
    multiTitle: "Affiches à partager (réseaux sociaux)",
    howTitle: "Comment nous publions une preuve",
    how: [
      "Le client donne son accord écrit avant toute publication ; l'accord est daté et conservé par l'agence.",
      "Noms, photos, numéros de passeport et de visa, lignes MRZ, codes QR, numéros perforés et signataires sont recouverts par le logo 3M.",
      "Une image que l'on ne peut pas masquer proprement (texte trop petit, visages nombreux, marque d'une autre agence) n'est pas publiée.",
      "La légende indique seulement ce qui se lit sur le document : pays, type de visa, lieu et date de délivrance.",
    ],
    open: "Agrandir",
    close: "Fermer",
    switchLabel: "English version",
  },
  en: {
    eyebrow: "Proofs · Visas obtained",
    primaryLabel: "Get a free assessment",
    primaryHref: "/en/free-assessment",
    secondaryLabel: "Proof and trust",
    secondaryHref: "/en/proof-and-trust",
    summaryTitle: "In figures, unrounded",
    summaryIntro: "Counters are computed only from the proofs published below: a group photo counts each visible visa.",
    documents: "published documents",
    photos: "photos",
    countries: "countries",
    byCountry: "Go to country",
    obtained: "Obtained",
    latest: "Latest proof",
    destTitle: "Our destinations in posters",
    destIntro: "The procedures we support for these countries, in detail. Posters are free to share; they show no rate or timeline, because the decision belongs to the country's authorities.",
    work: "Work visa",
    visit: "Visitor visa",
    seeProcedure: "See the procedure page",
    multiTitle: "Posters to share (social media)",
    howTitle: "How we publish a proof",
    how: [
      "The client gives written consent before any publication; the consent is dated and kept by the agency.",
      "Names, photos, passport and visa numbers, MRZ lines, QR codes, perforated numbers and signatories are covered by the 3M logo.",
      "An image that cannot be cleanly redacted (text too small, many faces, another agency's mark) is not published.",
      "The caption only states what can be read on the document: country, visa type, place and date of issue.",
    ],
    open: "Enlarge",
    close: "Close",
    switchLabel: "Version française",
  },
} as const;

const formatMonth = (iso: string, lang: "fr" | "en") =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }) : "";

export default function OurProofs() {
  const [location] = useLocation();
  const lang: "fr" | "en" = location.startsWith(PROOFS_PAGE_PATHS.en) ? "en" : "fr";
  const copy = COPY[lang];
  const seo = PROOFS_PAGE_SEO[lang];
  const groups = proofsByCountry(PROOF_PHOTOS);
  const totalDocuments = proofDocumentCount(PROOF_PHOTOS);
  const [open, setOpen] = useState<ProofPhoto | null>(null);

  useEffect(() => {
    setPageSeo({ title: seo.title, description: seo.description });
    document.documentElement.lang = lang;
  }, [lang, seo.title, seo.description]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <ServicePageShell
      lang={lang}
      eyebrow={copy.eyebrow}
      title={seo.heading}
      introduction={seo.lead}
      primaryHref={copy.primaryHref}
      primaryLabel={copy.primaryLabel}
      secondaryHref={copy.secondaryHref}
      secondaryLabel={copy.secondaryLabel}
      notice={PROOFS_PAGE_NOTICE[lang]}
      heroVisual={getServiceVisual("mobilite")}
    >
      <ServiceSection title={copy.summaryTitle} introduction={copy.summaryIntro}>
        <div data-testid="proofs-summary">
          <p className="text-lg font-black text-[#0a2b5c]">
            <span data-testid="proofs-total-documents">{totalDocuments}</span> {copy.documents} · {PROOF_PHOTOS.length} {copy.photos} · {groups.length} {copy.countries}
          </p>
          <nav aria-label={copy.byCountry} className="mt-5">
            <ul className="flex flex-wrap gap-2" data-testid="proofs-country-index">
              {groups.map((group) => (
                <li key={group.anchor}>
                  <a
                    href={`#${group.anchor}`}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm font-bold text-slate-800 hover:border-[#0a2b5c]/40 hover:bg-[#faf8f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {proofCountryLabel(group.country, lang)} <span className="text-slate-500">({group.documents})</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </ServiceSection>

      {groups.map((group, index) => (
        <section
          key={group.anchor}
          id={group.anchor}
          aria-labelledby={`proofs-${group.anchor}-title`}
          className={`${index % 2 === 0 ? "bg-slate-50/70" : "bg-white/80"} scroll-mt-24 px-4 py-12 sm:px-6 lg:px-8`}
          data-testid="proofs-country"
        >
          <div className="mx-auto max-w-7xl">
            <h2 id={`proofs-${group.anchor}-title`} className="premium-section-title text-2xl sm:text-3xl">
              {lang === "en" ? `${proofCountryLabel(group.country, lang)}: visas obtained` : `${group.country} : visas obtenus`}
            </h2>
            <p className="mt-2 text-sm font-semibold text-slate-600">
              {group.documents} {copy.documents} · {copy.latest} : {formatMonth(group.latest, lang)} ·{" "}
              {Array.from(new Set(group.photos.map((photo) => PROOF_CATEGORY_LABELS[photo.category][lang]))).join(", ")}
            </p>
            <ul className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {group.photos.map((photo) => {
                const text = proofText(photo, lang);
                return (
                  <li key={photo.src}>
                    <figure className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" data-testid="proofs-figure">
                      <button
                        type="button"
                        onClick={() => setOpen(photo)}
                        className="block aspect-[4/3] overflow-hidden bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        aria-label={`${copy.open} : ${text.caption}`}
                      >
                        <img src={photo.src} alt={text.alt} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      </button>
                      <span className="proof-perforation mt-0" aria-hidden="true" />
                      <figcaption className="flex flex-1 flex-col gap-2 p-3">
                        {photo.obtainedOn && (
                          <span className="proof-stamp self-start">
                            <span data-stamp-main>{proofCountryLabel(group.country, lang)}</span>
                            <span>
                              {copy.obtained} · {formatMonth(photo.obtainedOn, lang)}
                            </span>
                          </span>
                        )}
                        <span className="text-sm font-semibold leading-6 text-slate-700">{text.caption}</span>
                      </figcaption>
                    </figure>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ))}

      <section id={DESTINATIONS_SECTION_ID} aria-labelledby="proofs-destinations-title" className="scroll-mt-24 bg-white/80 px-4 py-12 sm:px-6 lg:px-8" data-testid="proofs-destinations">
        <div className="mx-auto max-w-7xl">
          <h2 id="proofs-destinations-title" className="premium-section-title text-2xl sm:text-3xl">{copy.destTitle}</h2>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-slate-600">{copy.destIntro}</p>
          <ul className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {DESTINATION_DETAILS.map((destination) => (
              <li key={destination.key} id={`destination-${destination.key}`} className="flex flex-col gap-3" data-testid="proofs-destination">
                <PosterImage poster={destination.posters[0]} lang={lang} />
                <h3 className="text-xl font-black text-[#0a2b5c]">{destination.name[lang]}</h3>
                <p className="text-sm leading-6 text-slate-700"><strong>{copy.work} : </strong>{destination.work[lang]}</p>
                <p className="text-sm leading-6 text-slate-700"><strong>{copy.visit} : </strong>{destination.visit[lang]}</p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {destination.procedureIds.map((id) => (
                    <a key={id} href={procedureHref(id, lang)} className="font-bold text-blue-700 underline">
                      {copy.seeProcedure} {id.endsWith("-travail") ? copy.work.toLowerCase() : copy.visit.toLowerCase()}
                    </a>
                  ))}
                </p>
              </li>
            ))}
          </ul>
          <h3 className="mt-12 text-lg font-black text-[#0a2b5c]">{copy.multiTitle}</h3>
          <ul className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {[...MULTI_DESTINATION_POSTERS, ...DESTINATION_DETAILS.flatMap((destination) => destination.posters.slice(1))].map((poster) => (
              <li key={poster.src}><PosterImage poster={poster} lang={lang} /></li>
            ))}
          </ul>
        </div>
      </section>

      <ServiceSection title={copy.howTitle} tone="blue">
        <ul className="grid gap-3 md:grid-cols-2" data-testid="proofs-method">
          {copy.how.map((point) => (
            <li key={point} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800 shadow-sm">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#14532d]" aria-hidden="true" />
              {point}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm">
          <a href={lang === "en" ? PROOFS_PAGE_PATHS.fr : PROOFS_PAGE_PATHS.en} hrefLang={lang === "en" ? "fr" : "en"} className="font-bold text-blue-700 underline">
            {copy.switchLabel}
          </a>
        </p>
      </ServiceSection>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label={proofText(open, lang).caption} onClick={() => setOpen(null)}>
          <button type="button" onClick={() => setOpen(null)} className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" aria-label={copy.close}>
            <X className="h-6 w-6" />
          </button>
          <figure className="flex max-h-[90vh] max-w-full flex-col items-center" onClick={(event) => event.stopPropagation()}>
            <img src={open.src} alt={proofText(open, lang).alt} className="max-h-[80vh] max-w-full rounded-lg object-contain" />
            <figcaption className="mt-3 max-w-xl text-center text-sm text-white">{proofText(open, lang).caption}</figcaption>
          </figure>
        </div>
      )}
    </ServicePageShell>
  );
}
