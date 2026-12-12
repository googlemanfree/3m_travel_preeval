import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, ArrowUpDown, Filter, Quote, Share2, Star } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useLanguage } from "@/contexts/LanguageContext";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";

const REVIEWS_PAGE_SIZE = 6;
/** Hauteur réservée pendant le chargement : proche de la section réelle (≈ 2 560 px sur téléphone, ≈ 1 850 px sur écran large), pour que la page ne saute pas quand les avis arrivent. */
const REVIEWS_RESERVED_HEIGHT = { "--deferred-min-mobile": "2500px", "--deferred-min": "1800px" } as React.CSSProperties;
/** Sur téléphone, 3 avis d’abord (la grille de 6 faisait plus de 2 000 px) ; « Voir plus » en ajoute. */
const initialVisibleReviews = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 767px)").matches ? 3 : REVIEWS_PAGE_SIZE;

interface Review {
  id?: number;
  displayName?: string;
  destinationCountry?: string;
  serviceType?: string;
  rating?: number;
  reviewText?: string;
  createdAt?: string | Date;
}

type DestinationFilter = "all" | "canada" | "schengen" | "chine" | "other";
type SortOption = "rating-desc" | "rating-asc" | "date-desc" | "date-asc";

async function shareReview(review: Review) {
  const text = `Témoignage 3M TRAVEL AGENCY de ${review.displayName ?? "un client"}${review.destinationCountry ? ` (${review.destinationCountry})` : ""} : “${review.reviewText ?? ""}”`;
  const url = window.location.href.split("#")[0] + "#avis-clients";
  if (navigator.share) {
    await navigator.share({ title: "Avis client 3M TRAVEL AGENCY", text, url }).catch(() => undefined);
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener,noreferrer");
}

function reviewTimestamp(value: Review["createdAt"]) {
  if (!value) return 0;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function sortReviews(reviews: Review[], sortBy: SortOption) {
  const sorted = [...reviews];
  switch (sortBy) {
    case "rating-asc":
      return sorted.sort((a, b) => (a.rating ?? 0) - (b.rating ?? 0));
    case "date-desc":
      return sorted.sort((a, b) => reviewTimestamp(b.createdAt) - reviewTimestamp(a.createdAt));
    case "date-asc":
      return sorted.sort((a, b) => reviewTimestamp(a.createdAt) - reviewTimestamp(b.createdAt));
    case "rating-desc":
    default:
      return sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  }
}

const SCHENGEN_DESTINATIONS = [
  "allemagne",
  "autriche",
  "belgique",
  "danemark",
  "espagne",
  "estonie",
  "finlande",
  "france",
  "grece",
  "grèce",
  "hongrie",
  "italie",
  "lettonie",
  "liechtenstein",
  "lituanie",
  "luxembourg",
  "malte",
  "norvege",
  "norvège",
  "pays-bas",
  "pays bas",
  "pologne",
  "portugal",
  "republique tcheque",
  "république tchèque",
  "slovaquie",
  "slovenie",
  "slovénie",
  "suede",
  "suède",
  "suisse",
  "islande",
  "schengen",
  "europe",
];

function isCanadaReview(review: Review) {
  return (review.destinationCountry ?? "").toLocaleLowerCase("fr-FR").includes("canada");
}

function isSchengenReview(review: Review) {
  const destination = (review.destinationCountry ?? "").toLocaleLowerCase("fr-FR");
  return SCHENGEN_DESTINATIONS.some((country) => destination.includes(country));
}

function isChineReview(review: Review) {
  const destination = (review.destinationCountry ?? "").toLocaleLowerCase("fr-FR");
  return destination.includes("chine") || destination.includes("china") || destination.includes("中国");
}

function formatReviewDate(value: Review["createdAt"], language: "fr" | "en") {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(language === "en" ? "en-GB" : "fr-FR");
}

function reviewContentKey(review: Review) {
  const name = (review.displayName ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
  const text = (review.reviewText ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
  return `${name}::${text}`;
}

/** Un même texte publié deux fois (saisie admin) ne doit apparaître qu’une fois. */
function dedupeReviews(reviews: Review[]) {
  const seen = new Set<string>();
  const unique: Review[] = [];
  for (const review of reviews) {
    const key = reviewContentKey(review);
    if (key === "::" || seen.has(key)) continue;
    seen.add(key);
    unique.push(review);
  }
  return unique;
}

const REVIEWS_LOAD_TIMEOUT_MS = 2_500;

export default function ApprovedReviewsSection() {
  const { language } = useLanguage();
  const { data: reviews, isLoading, isError, isFetched, isFetching } = trpc.customerReview.listApproved.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const { data: stats } = trpc.customerReview.getStats.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const translateReview = trpc.customerReview.translateApproved.useMutation();
  const [destinationFilter, setDestinationFilter] = useState<DestinationFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [translationPending, setTranslationPending] = useState<Record<string, boolean>>({});
  const [showOriginal, setShowOriginal] = useState<Record<number, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(initialVisibleReviews);
  const [sortBy, setSortBy] = useState<SortOption>("rating-desc");
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  const approvedReviews = useMemo(() => dedupeReviews((reviews ?? []) as Review[]), [reviews]);
  // Skeleton court uniquement ; dès timeout / erreur / données reçues → avis ou état vide transparent.
  const showLoadingSkeleton = isLoading && !isError && !isFetched && !loadTimedOut;

  useEffect(() => {
    if (!isLoading || isFetched || isError) {
      setLoadTimedOut(false);
      return;
    }
    // Ne jamais laisser le skeleton indéfiniment (API lente / réseau coupé).
    const timer = window.setTimeout(() => setLoadTimedOut(true), REVIEWS_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [isLoading, isFetched, isError]);

  useEffect(() => {
    // Revenir à la première page de résultats lorsque le filtre, la recherche ou le tri change.
    setVisibleCount(initialVisibleReviews());
  }, [destinationFilter, searchQuery, sortBy]);

  const filteredReviews = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase("fr-FR");
    const filtered = approvedReviews.filter((review) => {
      const matchesDestination =
        destinationFilter === "all" ||
        (destinationFilter === "canada" && isCanadaReview(review)) ||
        (destinationFilter === "schengen" && isSchengenReview(review)) ||
        (destinationFilter === "chine" && isChineReview(review)) ||
        (destinationFilter === "other" && !isCanadaReview(review) && !isSchengenReview(review) && !isChineReview(review));

      if (!matchesDestination) return false;
      if (!normalizedQuery) return true;

      const searchableText = [
        review.displayName,
        review.destinationCountry,
        review.serviceType,
        review.reviewText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("fr-FR");

      return searchableText.includes(normalizedQuery);
    });

    return sortReviews(filtered, sortBy);
  }, [approvedReviews, destinationFilter, searchQuery, sortBy]);

  const displayedReviews = useMemo(
    () => filteredReviews.slice(0, visibleCount),
    [filteredReviews, visibleCount],
  );
  const hasMoreReviews = visibleCount < filteredReviews.length;

  useEffect(() => {
    if (approvedReviews.length < 2) return;
    const timer = window.setInterval(() => setCarouselIndex((current) => (current + 1) % approvedReviews.length), 5000);
    return () => window.clearInterval(timer);
  }, [approvedReviews.length]);

  useEffect(() => {
    // Les témoignages approuvés sont soumis majoritairement en français. Pour
    // l’interface anglaise, la traduction est déclenchée automatiquement mais
    // le texte original reste toujours accessible par le lecteur.
    if (language !== "en" || displayedReviews.length === 0) return;

    const reviewsToTranslate = displayedReviews.filter((review) => {
      if (!review.id) return false;
      const key = `${review.id}-${language}`;
      return !translations[key] && !translationPending[key];
    });

    if (reviewsToTranslate.length === 0) return;

    setTranslationPending((current) => ({
      ...current,
      ...Object.fromEntries(reviewsToTranslate.map((review) => [`${review.id}-${language}`, true])),
    }));

    void Promise.all(
      reviewsToTranslate.map(async (review) => {
        const key = `${review.id}-${language}`;
        try {
          const result = await translateReview.mutateAsync({
            reviewId: review.id!,
            targetLanguage: language,
          });
          setTranslations((current) => ({ ...current, [key]: result.translatedText }));
        } catch {
          // En cas d’indisponibilité temporaire, l’avis original reste affiché.
        } finally {
          setTranslationPending((current) => ({ ...current, [key]: false }));
        }
      }),
    );
  }, [displayedReviews, language, translateReview, translationPending, translations]);

  const labels = language === "en"
    ? {
        loading: "Loading approved reviews...",
        title: "What our clients say",
        subtitle: "Discover real experiences shared by our approved clients.",
        average: "Average rating",
        verified: "Approved reviews",
        all: "All destinations",
        canada: "Canada",
        schengen: "Schengen Area",
        chine: "China",
        other: "Other destinations",
        searchPlaceholder: "Search a country, service or keyword...",
        searchLabel: "Search testimonials",
        clearSearch: "Clear search",
        results: "approved reviews shown",
        empty: "No approved review matches your search.",
        share: "You can also share your experience.",
        leave: "Leave a review",
        translated: "Automatic translation",
        original: "Show original",
        translatedView: "Show translation",
        translating: "Translating…",
        originalText: "Original review",
        showMore: "Show more reviews",
        sortLabel: "Sort reviews",
        sortRatingDesc: "Highest rated",
        sortRatingAsc: "Lowest rated",
        sortDateDesc: "Most recent",
        sortDateAsc: "Oldest",
        noReviewsYetTitle: "Be the first to share your experience",
        noReviewsYetBody: "No review has been approved yet. If you are a real client of 3M TRAVEL AGENCY, we invite you to leave a verified testimonial — every review is checked before publishing. We never invent reviews.",
        noReviewsYetCta: "Leave a verified review",
      }
    : {
        loading: "Chargement des avis approuvés...",
        title: "Ils nous ont fait confiance",
        subtitle: "Avis vérifiés par l’équipe 3M avant publication — des retours réels, jamais inventés.",
        average: "Note moyenne",
        verified: "Avis approuvés",
        all: "Toutes les destinations",
        canada: "Canada",
        schengen: "Espace Schengen",
        chine: "Chine",
        other: "Autres destinations",
        searchPlaceholder: "Rechercher un pays, un service ou un mot-clé...",
        searchLabel: "Rechercher dans les témoignages",
        clearSearch: "Effacer la recherche",
        results: "avis approuvés affichés",
        empty: "Aucun avis approuvé ne correspond à votre recherche.",
        share: "Vous aussi, partagez votre expérience.",
        leave: "Laisser un avis",
        translated: "Traduction automatique",
        original: "Voir le texte original",
        translatedView: "Voir la traduction",
        translating: "Traduction en cours…",
        originalText: "Avis original",
        showMore: "Voir plus d'avis",
        sortLabel: "Trier les avis",
        sortRatingDesc: "Note la plus haute",
        sortRatingAsc: "Note la plus basse",
        sortDateDesc: "Les plus récents",
        sortDateAsc: "Les plus anciens",
        noReviewsYetTitle: "Soyez le premier à partager votre expérience",
        noReviewsYetBody: "Aucun avis n’est encore approuvé sur le site — état transparent, préférable à des témoignages non vérifiés. Si vous êtes un client réel de 3M TRAVEL AGENCY, témoignez aussi sur Google ou Facebook ; chaque avis publié ici est vérifié, daté et contrôlé. Nous n’inventons jamais de témoignages.",
        noReviewsYetCta: "Laisser un avis vérifié",
      };

  if (showLoadingSkeleton) {
    return (
      <div id="approved-reviews-title" className="deferred-section-reserve scroll-mt-24 py-16 px-4 bg-gradient-to-b from-white to-slate-50" style={REVIEWS_RESERVED_HEIGHT} aria-busy="true" aria-label={labels.loading} data-testid="approved-reviews-loading">
        <div className="max-w-6xl mx-auto">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <Skeleton className="mx-auto h-8 w-64" />
            <Skeleton className="mx-auto mt-4 h-4 w-80" />
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="rounded-lg bg-white p-6 shadow-md">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="mt-3 flex gap-1">
                  {Array.from({ length: 5 }).map((__, starIndex) => (
                    <Skeleton key={starIndex} className="h-4 w-4 rounded-sm" />
                  ))}
                </div>
                <Skeleton className="mt-4 h-3 w-full" />
                <Skeleton className="mt-2 h-3 w-5/6" />
                <Skeleton className="mt-2 h-3 w-2/3" />
                <div className="mt-4 border-t pt-4">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="mt-2 h-3 w-20" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (approvedReviews.length === 0) {
    return (
      <section
        id="approved-reviews-title"
        className="scroll-mt-24 py-16 px-4 bg-gradient-to-b from-white to-slate-50"
        aria-labelledby="no-reviews-yet-title"
        data-testid="approved-reviews-empty"
        data-reviews-resolved="true"
      >
        <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center">
          <Quote className="mx-auto h-8 w-8 text-orange-400 opacity-70" aria-hidden="true" />
          <h2 id="no-reviews-yet-title" className="mt-4 text-xl font-bold text-slate-900">{labels.noReviewsYetTitle}</h2>
          <p className="premium-copy mt-3 text-[0.95rem]">{labels.noReviewsYetBody}</p>
          {isFetching && !isError ? (
            <p className="mt-3 text-xs font-semibold text-slate-400" aria-live="polite">
              {language === "en" ? "Checking for newly approved reviews…" : "Vérification des avis récemment approuvés…"}
            </p>
          ) : null}
          <a
            href="/avis#deposer-un-avis"
            className="mt-6 inline-block bg-orange-700 hover:bg-orange-800 text-white font-semibold py-3 px-8 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2"
          >
            {labels.noReviewsYetCta}
          </a>
        </div>
      </section>
    );
  }

  const filterOptions: Array<{ value: DestinationFilter; label: string; flag?: string }> = [
    { value: "all", label: labels.all },
    { value: "canada", label: labels.canada, flag: "🇨🇦" },
    { value: "schengen", label: labels.schengen, flag: "🇪🇺" },
    { value: "chine", label: labels.chine, flag: "🇨🇳" },
    { value: "other", label: labels.other, flag: "🌍" },
  ];

  return (
    <section className="py-16 px-4 bg-gradient-to-b from-white to-slate-50" aria-labelledby="approved-reviews-title" data-testid="approved-reviews-list" data-reviews-resolved="true">
      <div className="max-w-6xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-12"
        >
          <h2 id="approved-reviews-title" className="text-3xl md:text-4xl font-bold text-slate-900 mb-4">
            ⭐ {labels.title}
          </h2>
          <p className="premium-section-lead mb-6 text-lg">{labels.subtitle}</p>

          {stats && (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-8 mb-8">
              <div className="text-center">
                <p className="text-3xl font-bold text-orange-500">{stats.averageRating}</p>
                <div className="flex justify-center gap-1 mt-2" role="img" aria-label={`${stats.averageRating} / 5`}>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Star
                      key={index}
                      aria-hidden="true"
                      className={`w-4 h-4 ${
                        index < Math.round(stats.averageRating)
                          ? "fill-yellow-400 text-yellow-400"
                          : "text-gray-300"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-sm text-slate-600 mt-2">{labels.average}</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-blue-600">{stats.approvedReviews}</p>
                <p className="text-sm text-slate-600 mt-2">{labels.verified}</p>
              </div>
            </div>
          )}

          <div className="mx-auto mb-4 max-w-xl">
            <label htmlFor="approved-reviews-search" className="sr-only">{labels.searchLabel}</label>
            <div className="relative">
              <input
                id="approved-reviews-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={labels.searchPlaceholder}
                maxLength={200}
                className="w-full rounded-full border border-slate-200 bg-white px-5 py-3 pr-24 text-sm text-slate-800 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  aria-label={labels.clearSearch}
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2 mt-4" role="group" aria-label={language === "en" ? "Filter reviews by destination" : "Filtrer les avis par destination"}>
            {filterOptions.map((option) => {
              const isActive = destinationFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setDestinationFilter(option.value)}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
                    isActive
                      ? option.value === "canada"
                        ? "bg-red-600 text-white shadow-md shadow-red-500/25"
                        : option.value === "schengen"
                          ? "bg-blue-800 text-white shadow-md shadow-blue-900/25"
                          : option.value === "chine"
                            ? "bg-amber-700 text-white shadow-md shadow-amber-800/25"
                            : "bg-blue-600 text-white shadow-md shadow-blue-500/25"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {option.value === "all" ? <Filter className="w-3.5 h-3.5" aria-hidden="true" /> : <span aria-hidden="true">{option.flag}</span>}
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-center gap-2">
            <label htmlFor="approved-reviews-sort" className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" /> {labels.sortLabel}
            </label>
            <select
              id="approved-reviews-sort"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortOption)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="rating-desc">{labels.sortRatingDesc}</option>
              <option value="rating-asc">{labels.sortRatingAsc}</option>
              <option value="date-desc">{labels.sortDateDesc}</option>
              <option value="date-asc">{labels.sortDateAsc}</option>
            </select>
          </div>

          <p className="mt-3 text-xs text-slate-500" aria-live="polite">
            {displayedReviews.length} {labels.results}
          </p>
        </motion.div>

        {approvedReviews.length > 0 && (
          <div className="mb-10 rounded-3xl bg-gradient-to-br from-[#0b1f4d] to-[#173d84] p-6 text-white shadow-xl md:p-8" aria-roledescription="carrousel" aria-label="Témoignages approuvés">
            {(() => {
              const review = approvedReviews[carouselIndex % approvedReviews.length];
              return <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="max-w-3xl"><Quote className="h-9 w-9 text-amber-300" aria-hidden="true" /><p className="mt-4 text-lg font-semibold leading-8 md:text-2xl">“{review.reviewText}”</p><div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-blue-100"><span className="font-black text-white">{review.displayName}</span>{review.destinationCountry && <span>· {review.destinationCountry}</span>}<span className="flex gap-0.5" role="img" aria-label={`${review.rating ?? 0} / 5`}>{Array.from({ length: 5 }).map((_, index) => <Star key={index} className={`h-4 w-4 ${index < (review.rating ?? 0) ? "fill-amber-300 text-amber-300" : "text-white/30"}`} aria-hidden="true" />)}</span></div></div>
                <div className="flex shrink-0 items-center gap-2"><button type="button" onClick={() => setCarouselIndex((current) => (current - 1 + approvedReviews.length) % approvedReviews.length)} aria-label="Témoignage précédent" className="rounded-full border border-white/30 p-3 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowLeft className="h-5 w-5" /></button><span className="min-w-16 text-center text-xs font-bold tabular-nums" aria-live="polite"><span className="sr-only">{language === "en" ? "Testimonial " : "Témoignage "}</span>{carouselIndex + 1} {language === "en" ? "of" : "sur"} {approvedReviews.length}</span><button type="button" onClick={() => setCarouselIndex((current) => (current + 1) % approvedReviews.length)} aria-label="Témoignage suivant" className="rounded-full border border-white/30 p-3 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowRight className="h-5 w-5" /></button></div>
              </div>;
            })()}
          </div>
        )}

        {displayedReviews.length > 0 ? (
          <div id="approved-reviews-grid" className="grid md:grid-cols-3 gap-6 mb-8">
            <AnimatePresence mode="popLayout">
            {displayedReviews.map((review, index) => (
              <motion.div
                key={review.id ?? `${review.displayName}-${index}`}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.25, delay: (index % REVIEWS_PAGE_SIZE) * 0.04 }}
                className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow"
              >
                <Quote className="w-8 h-8 text-orange-500 mb-4 opacity-50" aria-hidden="true" />
                <div className="flex gap-1 mb-3" role="img" aria-label={`${review.rating ?? 0} / 5`}>
                  {Array.from({ length: 5 }).map((_, starIndex) => (
                    <Star
                      key={starIndex}
                      aria-hidden="true"
                      className={`w-4 h-4 ${
                        starIndex < (review.rating ?? 0)
                          ? "fill-yellow-400 text-yellow-400"
                          : "text-gray-300"
                      }`}
                    />
                  ))}
                </div>
                {(() => {
                  const translationKey = `${review.id}-${language}`;
                  const translatedText = review.id ? translations[translationKey] : undefined;
                  const isTranslationPending = review.id ? translationPending[translationKey] : false;
                  const displayOriginal = review.id ? showOriginal[review.id] : false;
                  const displayedText = language === "en" && translatedText && !displayOriginal
                    ? translatedText
                    : review.reviewText;

                  return (
                    <>
                      <p className="text-slate-700 text-sm mb-3 line-clamp-4">“{displayedText}”</p>
                      {language === "en" && (
                        <div className="mb-4 flex min-h-6 items-center gap-2">
                          {isTranslationPending ? (
                            <span className="text-[10px] font-semibold text-slate-400">{labels.translating}</span>
                          ) : translatedText ? (
                            <>
                              <span className="rounded-full bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-700">{labels.translated}</span>
                              <button
                                type="button"
                                onClick={() => setShowOriginal((current) => ({ ...current, [review.id!]: !displayOriginal }))}
                                className="text-[10px] font-bold text-blue-700 underline underline-offset-2 hover:text-blue-900"
                              >
                                {displayOriginal ? labels.translatedView : labels.original}
                              </button>
                            </>
                          ) : null}
                        </div>
                      )}
                    </>
                  );
                })()}
                <div className="border-t pt-4">
                  <p className="font-semibold text-slate-900">{review.displayName}</p>
                  <p className="text-xs text-slate-500">
                    {review.destinationCountry}
                    {review.destinationCountry && review.serviceType ? " • " : ""}
                    {review.serviceType}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-400">{formatReviewDate(review.createdAt, language)}</p>
                    <button
                      type="button"
                      onClick={() => void shareReview(review)}
                      aria-label={`Partager le témoignage de ${review.displayName ?? "ce client"}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Partager
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
            </AnimatePresence>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center mb-8">
            <p className="text-slate-600">{labels.empty}</p>
          </div>
        )}

        {hasMoreReviews && (
          <div className="text-center mb-8">
            <button
              type="button"
              onClick={() => setVisibleCount((current) => current + REVIEWS_PAGE_SIZE)}
              aria-label={labels.showMore}
              aria-controls="approved-reviews-grid"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-6 py-3 text-sm font-bold text-slate-700 shadow-sm hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {labels.showMore}
            </button>
          </div>
        )}

        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          className="text-center"
        >
          <p className="text-slate-600 mb-4">{labels.share}</p>
          <a
            href="/avis#deposer-un-avis"
            className="inline-block bg-orange-700 hover:bg-orange-800 text-white font-semibold py-3 px-8 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2"
          >
            {labels.leave}
          </a>
        </motion.div>
      </div>
    </section>
  );
}
