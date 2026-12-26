import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, ShieldCheck, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  PROOF_COLLAPSED_COUNT,
  PROOF_PHOTOS,
  filterProofPhotos,
  neighbourIndex,
  proofCountryCounts,
  proofFilterCounts,
  proofsForCountries,
  proofText,
  type ProofCountryFilter,
  type ProofFilter,
  type ProofPhoto,
  proofCountryAnchor,
} from "@/data/proofPhotos";
import { PROOFS_PAGE_PATHS } from "@shared/proofsPage";

export type ProofGallerySectionProps = {
  /** Filtre initial (accueil = all). */
  initialFilter?: ProofFilter;
  /** Masque les puces de filtre (page contextuelle). */
  lockFilter?: boolean;
  collapsedCount?: number;
  titleFr?: string;
  titleEn?: string;
  leadFr?: string;
  leadEn?: string;
  className?: string;
  /** N’affiche rien si aucune preuve pour le filtre (après repli). */
  hideWhenEmpty?: boolean;
  /** Restreint la galerie aux preuves de ces pays (fiche pays, page Canada, page Schengen). */
  countries?: readonly string[];
  /** Numéro de rubrique affiché dans le repère de section (accueil). */
  kickerNo?: string;
};

/**
 * Charge l’image dès qu’elle entre dans (ou près de) le viewport.
 * Évite les spinners « Chargement de l’image » sur des lazy-load jamais démarrés.
 */
function ProofImage({ photo, priority = false }: { photo: (typeof PROOF_PHOTOS)[number]; priority?: boolean }) {
  const { language } = useLanguage();
  const alt = proofText(photo, language === "en" ? "en" : "fr").alt;
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [inView, setInView] = useState(priority);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (priority) {
      setInView(true);
      return;
    }
    const node = frameRef.current;
    if (!node) {
      setInView(true);
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px 0px", threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [priority, photo.src]);

  useEffect(() => {
    if (!inView) return;
    setLoading(true);
    setFailed(false);

    const syncFromImg = () => {
      const img = imgRef.current;
      if (!img) return false;
      if (img.complete) {
        if (img.naturalWidth > 0) {
          setLoading(false);
          setFailed(false);
        } else {
          setLoading(false);
          setFailed(true);
        }
        return true;
      }
      return false;
    };

    // Le ref peut n’être posé qu’après le paint qui monte le <img>.
    const raf = window.requestAnimationFrame(() => {
      syncFromImg();
    });

    // Filet de sécurité : si onLoad ne part pas, re-vérifier puis échouer.
    const timer = window.setTimeout(() => {
      if (syncFromImg()) return;
      setLoading((current) => {
        if (!current) return current;
        const img = imgRef.current;
        if (img?.complete && img.naturalWidth > 0) return false;
        setFailed(true);
        return false;
      });
    }, 10_000);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [inView, photo.src]);

  return (
    <div ref={frameRef} className="relative aspect-[4/3] overflow-hidden bg-slate-100" data-testid="proof-image-frame">
      {(!inView || (loading && !failed)) && (
        <span
          className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100/90 text-blue-700"
          data-testid="proof-image-loading"
          aria-label={inView ? "Chargement de l’image" : "Image en attente d’affichage"}
          aria-hidden={!inView}
        >
          {inView ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> : <span className="h-6 w-6 rounded-full bg-slate-200" aria-hidden="true" />}
        </span>
      )}
      {failed ? (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs font-semibold text-slate-500" role="img" aria-label={alt}>
          Image temporairement indisponible
        </div>
      ) : inView ? (
        <img
          ref={imgRef}
          src={photo.src}
          alt={alt}
          loading="eager"
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          onLoad={() => {
            setLoading(false);
            setFailed(false);
          }}
          onError={() => {
            setLoading(false);
            setFailed(true);
          }}
          className={`h-full w-full object-cover transition-opacity duration-300 ease-out motion-reduce:transition-none ${loading ? "opacity-0" : "opacity-100"}`}
        />
      ) : null}
    </div>
  );
}

/** Si études/placements sont vides, on montre les visas (preuves de mobilité). */
function resolveFilter(filter: ProofFilter, pool: readonly ProofPhoto[]): ProofFilter {
  const direct = filterProofPhotos(pool, filter);
  if (direct.length > 0 || filter === "all") return filter;
  if (filter === "etudes" || filter === "placements") return "visas";
  return filter;
}

export default function ProofGallerySection({
  initialFilter = "all",
  lockFilter = false,
  collapsedCount = PROOF_COLLAPSED_COUNT,
  titleFr,
  titleEn,
  leadFr,
  leadEn,
  className = "py-14 px-4 bg-white",
  hideWhenEmpty = false,
  countries,
  kickerNo,
}: ProofGallerySectionProps = {}) {
  const { language, t } = useLanguage();
  const lang = language === "en" ? "en" : "fr";
  const countriesKey = countries?.join("|") ?? "";
  const pool = countries ? proofsForCountries(PROOF_PHOTOS, countries) : PROOF_PHOTOS;
  const [filter, setFilter] = useState<ProofFilter>(() => resolveFilter(initialFilter, pool));
  const [country, setCountry] = useState<ProofCountryFilter>("all");
  const [expanded, setExpanded] = useState(false);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [sectionInView, setSectionInView] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const lastFocused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setFilter(resolveFilter(initialFilter, pool));
    setCountry("all");
    setExpanded(false);
    setOpenIndex(null);
  }, [initialFilter, countriesKey]);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setSectionInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setSectionInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "320px 0px", threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Les effectifs d'un axe tiennent compte du choix fait sur l'autre (procédure × pays).
  const filters = proofFilterCounts(filterProofPhotos(pool, "all", country), lang);
  const countryFilters = proofCountryCounts(filterProofPhotos(pool, filter), lang);
  const filtered = filterProofPhotos(pool, filter, country);
  const visible = expanded ? filtered : filtered.slice(0, collapsedCount);
  const hiddenCount = filtered.length - visible.length;
  const open = openIndex !== null ? filtered[openIndex] : null;

  useEffect(() => {
    if (openIndex === null) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenIndex(null);
      else if (event.key === "ArrowRight") setOpenIndex((current) => (current === null ? null : neighbourIndex(current, filtered.length, 1)));
      else if (event.key === "ArrowLeft") setOpenIndex((current) => (current === null ? null : neighbourIndex(current, filtered.length, -1)));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      lastFocused.current?.focus();
    };
  }, [openIndex === null, filtered.length]);

  const choose = (next: ProofFilter) => {
    setFilter(next);
    setExpanded(false);
    setOpenIndex(null);
  };
  const chooseCountry = (next: ProofCountryFilter) => {
    setCountry(next);
    setExpanded(false);
    setOpenIndex(null);
  };
  const chipClass = (active: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
      active ? "border-[#0a2b5c] bg-[#0a2b5c] text-white" : "border-slate-200 bg-white text-slate-700 hover:border-[#0a2b5c]/40 hover:bg-[#faf8f3]"
    }`;
  const formatObtained = (iso?: string) =>
    iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

  if (hideWhenEmpty && filtered.length === 0) return null;
  // Aucun cas ne remplit les conditions de publication (daté + consentement prouvé) : message honnête, pas de galerie vide ni de faux exemples.
  if (PROOF_PHOTOS.length === 0) {
    return (
      <section id="preuves-dossiers" aria-labelledby="proof-gallery-title" className={className} data-testid="proof-gallery-empty">
        <div className="mx-auto max-w-3xl text-center">
          <h2 id="proof-gallery-title" className="premium-section-title text-2xl md:text-3xl">{t("Exemples de dossiers", "Examples of files")}</h2>
          <p className="premium-section-lead mx-auto mt-3 text-center">
            {t(
              "Nous ne publions un exemple de dossier qu’avec l’accord écrit et daté du client. Aucun exemple n’est publié pour le moment ; ils seront ajoutés au fil des accords reçus, chacun avec sa date.",
              "We only publish an example file with the client’s written and dated consent. No example is published for now; they will be added as consents are received, each with its date.",
            )}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      id="preuves-dossiers"
      aria-labelledby="proof-gallery-title"
      className={className}
      data-testid="proof-gallery-section"
      data-section-ready={sectionInView ? "true" : "false"}
    >
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 text-center">
          <p className="section-kicker">
            {kickerNo && <span data-kicker-no>{kickerNo}</span>}
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t("Preuves et contextes documentaires", "Documentary proofs and context")}
          </p>
          <h2 id="proof-gallery-title" className="premium-section-title mt-4 text-2xl md:text-3xl">
            {t(
              titleFr ?? "Ils ont avancé avec 3M — voici les preuves",
              titleEn ?? "They moved forward with 3M — here is the evidence",
            )}
          </h2>
          <p className="premium-section-lead mx-auto text-center">
            {t(
              leadFr ??
                "Extraits de dossiers traités par 3M TRAVEL AGENCY, classés par procédure. Noms, numéros, lignes MRZ, QR codes et photos sont masqués avant publication. Chaque publication repose sur un consentement écrit du client.",
              leadEn ??
                "Excerpts from files handled by 3M TRAVEL AGENCY, sorted by procedure. Names, numbers, MRZ lines, QR codes and photos are redacted before publication. Each publication rests on the client’s written consent.",
            )}
          </p>
          <p className="mx-auto mt-2 max-w-2xl text-center text-xs font-semibold text-slate-500" data-testid="proof-brand-note">
            {t(
              "Marque publique : 3M TRAVEL AGENCY — raison sociale 3M GROUP SARL (tout filigrane « Travel & Services » sur d’anciens extraits désigne la même agence).",
              "Public brand: 3M TRAVEL AGENCY — legal name 3M GROUP SARL (any legacy “Travel & Services” watermark refers to the same agency).",
            )}
          </p>
          {!lockFilter && (
            <p className="mt-3 text-sm font-bold text-[#0a2b5c]" data-testid="proof-count" aria-live="polite">
              {pool.length} {t("preuves publiées", "published proofs")}
            </p>
          )}
          {pool.length > 0 && (
            <p className="mt-2 text-sm">
              <a
                href={`${PROOFS_PAGE_PATHS[lang]}${countries && countries.length === 1 ? `#${proofCountryAnchor(countries[0])}` : ""}`}
                className="inline-flex min-h-11 items-center font-bold text-blue-700 underline"
                data-testid="proof-all-link"
              >
                {t("Voir toutes nos preuves, classées par pays", "See all our proofs, sorted by country")}
              </a>
            </p>
          )}
        </div>

        {!lockFilter && (
          <div className="mb-6 space-y-2">
            <div role="group" aria-label={t("Filtrer les preuves par type de procédure", "Filter proofs by procedure type")} className="flex flex-wrap justify-center gap-2" data-testid="proof-filter-procedure">
              {filters.map((entry) => (
                <button key={entry.filter} type="button" aria-pressed={filter === entry.filter} onClick={() => choose(entry.filter)} className={chipClass(filter === entry.filter)}>
                  {entry.label} <span className={filter === entry.filter ? "text-white/70" : "text-slate-500"}>({entry.count})</span>
                </button>
              ))}
            </div>
            {countryFilters.length > 1 && (
              <div role="group" aria-label={t("Filtrer les preuves par pays", "Filter proofs by country")} className="flex flex-wrap justify-center gap-2" data-testid="proof-filter-country">
                {countryFilters.map((entry) => (
                  <button key={entry.country} type="button" aria-pressed={country === entry.country} onClick={() => chooseCountry(entry.country)} className={chipClass(country === entry.country)}>
                    {entry.label} <span className={country === entry.country ? "text-white/70" : "text-slate-500"}>({entry.count})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
          {visible.map((photo, index) => (
            <button
              key={photo.src}
              type="button"
              onClick={(event) => {
                lastFocused.current = event.currentTarget;
                setOpenIndex(index);
              }}
              data-testid="proof-card"
              className="proof-card group min-w-0 overflow-hidden flex flex-col rounded-xl border border-slate-200 bg-white text-left shadow-sm transition-[border-color,box-shadow,transform] duration-200 ease-out hover:border-[#0a2b5c]/40 hover:shadow-md motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {/* Vignettes affichées : chargement immédiat (pas de lazy) pour éviter les spinners bloqués. */}
              <ProofImage photo={photo} priority />
              <span className="proof-perforation mt-0" aria-hidden="true" />
              <span className="flex flex-1 flex-col gap-2 p-2.5 sm:p-3">
                {photo.kind === "context" ? (
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                    {t("Illustration contextuelle", "Context illustration")}
                  </span>
                ) : (photo.country || photo.obtainedOn) ? (
                  // Tampon : pays + date d'obtention, lus sur le document publié.
                  <span className="proof-stamp self-start" data-testid="proof-card-meta">
                    {photo.country && <span data-stamp-main>{photo.country}</span>}
                    {photo.obtainedOn && <span>{t("Obtenu", "Obtained")} · {formatObtained(photo.obtainedOn)}</span>}
                  </span>
                ) : null}
                <span className="text-[11px] font-semibold leading-5 text-slate-700 sm:text-xs">{proofText(photo, lang).caption}</span>
              </span>
            </button>
          ))}
        </div>

        {(hiddenCount > 0 || expanded) && filtered.length > collapsedCount && (
          <div className="mt-6 text-center">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((current) => !current)}
              className="rounded-lg border border-[#0a2b5c]/25 bg-white px-5 py-2.5 text-sm font-bold text-[#0a2b5c] hover:bg-[#faf8f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {expanded ? t("Réduire la galerie", "Collapse gallery") : t(`Voir les ${hiddenCount} autres preuves`, `See ${hiddenCount} more proofs`)}
            </button>
          </div>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={proofText(open, language === "en" ? "en" : "fr").caption}
          onClick={() => setOpenIndex(null)}
        >
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpenIndex(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label="Fermer"
          >
            <X className="h-6 w-6" />
          </button>
          {filtered.length > 1 && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenIndex(neighbourIndex(openIndex as number, filtered.length, -1));
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Preuve précédente"
              >
                <ChevronLeft className="h-7 w-7" />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenIndex(neighbourIndex(openIndex as number, filtered.length, 1));
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Preuve suivante"
              >
                <ChevronRight className="h-7 w-7" />
              </button>
            </>
          )}
          <figure className="flex max-h-[90vh] max-w-full flex-col items-center" onClick={(event) => event.stopPropagation()}>
            <img src={open.src} alt={proofText(open, language === "en" ? "en" : "fr").alt} className="max-h-[80vh] max-w-full rounded-lg object-contain" />
            <figcaption className="mt-3 max-w-xl text-center text-sm text-white">
              {(open.country || open.obtainedOn) && (
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200">
                  {[open.country, open.obtainedOn ? `${t("Obtenu", "Obtained")} ${formatObtained(open.obtainedOn)}` : ""].filter(Boolean).join(" · ")}
                </span>
              )}
              {proofText(open, language === "en" ? "en" : "fr").caption}{" "}
              <span className="text-white/60">
                ({(openIndex as number) + 1}/{filtered.length})
              </span>
            </figcaption>
          </figure>
        </div>
      )}
    </section>
  );
}
