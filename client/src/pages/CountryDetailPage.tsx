import React from 'react';
import { useRoute } from 'wouter';
import { motion } from 'framer-motion';
import { MapPin, Clock, DollarSign, Download, ArrowLeft, CheckCircle2, FileText, Briefcase, Globe, Award, Compass, ExternalLink, ShieldCheck, AlertTriangle, CalendarDays, HelpCircle, MessageCircle, Facebook, Quote, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { getGuideLastUpdatedAt, getPublicDestinationDetail, isDestinationRecentlyUpdated, PUBLIC_DESTINATION_DETAILS } from '@/lib/publicDestinationCatalog';
import { evisasDatabaseComplete } from '@/data/evisasDatabaseComplete';
import { DestinationCallbackDialog } from '@/components/DestinationCallbackDialog';
import { DestinationComparisonDialog } from '@/components/DestinationComparisonDialog';
import { PublicProcedurePdfButton } from '@/components/PublicProcedurePdfButton';
import { useLanguage } from '@/contexts/LanguageContext';
import { getLocalizedPdfUrl } from '@shared/pdfResources';
import { getProcedureDisplayTitle, getProcedureFaqItems, getProcedureSeoDescription } from '@shared/procedureSeo';
import { getProcedureRegionBadges, getProcedureVisualSources } from '@/data/procedureVisuals';
import { getInstitutionalProcedureSource } from '@/data/institutionalProcedureSources';
import { getVerifiedProcedureFee } from '@/data/verifiedProcedureFees';
import { getEnglishContentByEnSlug } from '@/data/procedures107English';
import { getEnglishProcedureByEnSlug, getEnglishProcedureByFrId } from '@/lib/englishProcedures';
import { englishAssessmentHref } from '@shared/englishProcedurePages';
import { getCountryDetailLabels } from './CountryDetailPage.i18n';
import { trpc } from '@/lib/trpc';
import { DestinationVisualSheet } from '@/components/DestinationVisualSheet';
import { PublishedGuideSummaryPanel } from '@/components/PublishedGuideSummaryPanel';
import ProofGallerySection from '@/components/ProofGallerySection';
import { ProcedureBlueprint } from '@/components/ProcedureBlueprint';
import { EVALUATION_CTA_HINT } from '@/components/PublicEvaluationCTA';
import { proofFilterForProcedure } from '@/data/destinationGallery';
import { setPageSeo } from '@/lib/pageSeo';
import { resolvePublishedGuideSummary } from '@shared/publishedGuideSummaries';
import { mergedFormationSlugForProcedure, procedurePagePath } from '@shared/procedurePageRedirects';
import { getDestination20 } from '@/data/destinations20';
import { DESTINATION_OFFICIAL_SOURCES } from '@/data/destinationOfficialSources';
import { getFormationFaqItems } from '@/data/formationFaq';
import { FormationTravailHighlights } from '@/components/FormationTravailHighlights';

import { useState, useEffect } from 'react';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { usePageReviewed } from "@/hooks/usePageReview";
import { photoSrcSet } from "@/lib/responsivePhoto";
import { trackCountryVisit } from "@/lib/countryVisit";

/** Avis clients déposés en français affichés sur une page anglaise : on marque leur langue pour les lecteurs d'écran (WCAG 3.1.2). */
const looksFrench = (text?: string | null) => /[àâçéèêëîïôûùüÿœ]|\b(je|j'|le|la|les|des|pour|avec|mon|ma|nous|vous|est|une)\b/i.test(text ?? "");

export default function CountryDetailPage() {
  // Une date de vérification n'est affichée que si la page est marquée relue dans le registre de relecture (admin).
  const pageReviewed = usePageReviewed();
  const [, procedureParams] = useRoute<{ countryId: string }>('/procedures/:countryId');
  const [, destinationParams] = useRoute<{ countryId: string }>('/destinations/:countryId');
  const [, enProcedureParams] = useRoute<{ countryId: string }>('/en/procedures/:countryId');
  const [, enDestinationParams] = useRoute<{ countryId: string }>('/en/destinations/:countryId');
  const enSlug = enProcedureParams?.countryId ?? enDestinationParams?.countryId;
  const locale: 'fr' | 'en' = enSlug ? 'en' : 'fr';
  const englishContent = enSlug ? getEnglishContentByEnSlug(enSlug) : undefined;
  // Version anglaise : texte rédigé en anglais quand il existe, sinon fiche française traduite par le dictionnaire du site.
  const englishEntry = enSlug ? getEnglishProcedureByEnSlug(enSlug) : undefined;
  const countryId = procedureParams?.countryId ?? destinationParams?.countryId ?? englishContent?.frId ?? englishEntry?.frId;
  const L = getCountryDetailLabels(locale);

  const destinationDetail = getPublicDestinationDetail(countryId);
  const baseCountry = destinationDetail?.procedure;
  const publishedSummary = baseCountry
    ? resolvePublishedGuideSummary(baseCountry.name, baseCountry.visaType)
    : null;
  const country = baseCountry && englishContent
    ? {
        ...baseCountry,
        name: englishContent.name,
        region: englishContent.regionLabel,
        difficulty: baseCountry.difficulty, // clé technique conservée pour getDifficultyColor
        description: englishContent.description,
        detailedDescription: englishContent.detailedDescription,
        highlights: englishContent.highlights,
        steps: englishContent.steps,
        requiredDocuments: englishContent.requiredDocuments,
      }
    : baseCountry && englishEntry
      ? { ...baseCountry, name: englishEntry.name }
      : baseCountry;
  const { language } = useLanguage();
  const { data: destinationMedia } = trpc.destinationMedia.getByDestination.useQuery(
    { destinationId: countryId ?? "unknown" },
    { enabled: Boolean(countryId), staleTime: 5 * 60 * 1000 }
  );
  const { data: publicPortal } = trpc.consularRegistry.getPublicPortal.useQuery(
    { countryCode: destinationDetail?.consular.countryCode ?? "unknown" },
    { enabled: Boolean(destinationDetail?.consular.countryCode), staleTime: 60 * 1000 },
  );
  const { data: approvedReviews } = trpc.customerReview.listApproved.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const normalizeForMatch = (value: string) =>
    value.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const matchingReviews = (country
    ? (approvedReviews ?? []).filter((review) =>
        review.destinationCountry && normalizeForMatch(review.destinationCountry).includes(normalizeForMatch(country.name))
      )
    : []
  ).slice(0, 3);

  const [isFavorite, setIsFavorite] = useState(false);

  useEffect(() => {
    if (!country) return;
    const displayTitle = getProcedureDisplayTitle(country, locale);
    const procedureVisual = getProcedureVisualSources(country);
    const seoImage = destinationMedia?.imageUrl ?? procedureVisual.desktop;
    const verifiedFee = getVerifiedProcedureFee(country.id);
    if (locale === 'en') {
      document.documentElement.lang = 'en';
      setPageSeo({
        // Même titre que le prérendu serveur (publicPrerender.ts) : il ne change plus après le chargement.
        title: `${displayTitle} | 3M TRAVEL AGENCY`,
        // Même description que le prérendu serveur : source unique dans shared/procedureSeo.ts.
        description: getProcedureSeoDescription({ name: country.name, visaType: country.visaType }, 'en', verifiedFee),
        image: seoImage,
        imageAlt: `International mobility illustration for ${country.name}`,
      });
    } else {
      document.documentElement.lang = 'fr';
      setPageSeo({
        title: `${displayTitle} | 3M TRAVEL AGENCY`,
        description: getProcedureSeoDescription({ name: country.name, visaType: country.visaType }, 'fr', verifiedFee),
        image: seoImage,
        imageAlt: `Illustration mobilité internationale pour ${country.name}`,
      });
    }
  }, [country, locale, destinationMedia?.imageUrl]);

  // Compteur anonyme des ouvertures de fiche (nom français du pays, quelle que soit la langue de la page).
  useEffect(() => {
    if (baseCountry?.name) trackCountryVisit(baseCountry.name);
  }, [baseCountry?.name]);

  useEffect(() => {
    if (countryId) {
      try {
        const favs = JSON.parse(localStorage.getItem('3m_favorite_countries') || '[]');
        setIsFavorite(favs.includes(countryId));
      } catch (e) {}
    }
  }, [countryId]);

  const toggleFavorite = () => {
    if (!countryId) return;
    try {
      const favs = JSON.parse(localStorage.getItem('3m_favorite_countries') || '[]');
      let updated = [];
      if (isFavorite) {
        updated = favs.filter((id: string) => id !== countryId);
        setIsFavorite(false);
        toast.success("Destination retirée de vos favoris");
      } else {
        updated = [...favs, countryId];
        setIsFavorite(true);
        toast.success("Destination enregistrée dans vos favoris !");
      }
      localStorage.setItem('3m_favorite_countries', JSON.stringify(updated));
    } catch (e) {
      toast.error("Erreur lors de la mise à jour des favoris");
    }
  };

  if (!country) {
    return (
      <main className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        <h2 className="text-3xl font-bold text-slate-900 mb-2">{L.notFoundTitle}</h2>
        <p className="text-slate-600 mb-6">{L.notFoundBody}</p>
        <a href={locale === 'en' ? '/en' : '/procedures'}>
          <Button className="bg-blue-700 hover:bg-blue-800 text-white font-bold px-6 py-3 rounded-xl">
            <ArrowLeft className="w-4 h-4 mr-2" /> {L.notFoundCta}
          </Button>
        </a>
      </main>
    );
  }

  const portal = publicPortal?.hasOverride
    ? publicPortal
    : destinationDetail?.consular;
  const institutionalSource = getInstitutionalProcedureSource(country.id);
  const verifiedFee = getVerifiedProcedureFee(country.id);
  const officialVerifiedAt = pageReviewed ? portal?.officialVerifiedAt : undefined;
  const sourceVerifiedAt = pageReviewed && institutionalSource
    ? new Date(`${institutionalSource.consultedOn}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : null;
  const evaluationProject =
    country.visaType === "etudes" ? "etudes"
      : country.visaType === "visiteur" || String(country.visaType) === "tourisme" ? "tourisme"
        : "travail"; // visiteur → tourisme (formulaire visiteurs distinct)
  const evaluationUrl = locale === 'en'
    ? englishAssessmentHref(evaluationProject, country.id)
    : `/?project=${encodeURIComponent(evaluationProject)}&destination=${encodeURIComponent(country.id)}#evaluation-multi`;
  // Lien vers l'autre langue de la même fiche (balise hreflang côté serveur, lien visible ici).
  const alternateLanguageHref = locale === 'en'
    ? englishEntry?.frPath ?? (englishContent ? procedurePagePath(englishContent.frId) : undefined)
    : getEnglishProcedureByFrId(country.id)?.enPath;
  const pageUpdatedAt = publicPortal?.updatedAt
    ? new Date(publicPortal.updatedAt).toLocaleDateString("fr-FR")
    : destinationDetail?.lastUpdatedAt;
  // Autres procédures publiées pour le même pays : liens réels vers les fiches qui existent (français uniquement).
  const siblingKey = (value: string) => value.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  const siblingTypeLabel: Record<string, string> = { travail: 'Travail', etudes: 'Études', visiteur: 'Visite / court séjour' };
  const procedureSiblings = locale === 'fr'
    ? [
        ...PUBLIC_DESTINATION_DETAILS
          .filter((detail) => siblingKey(detail.procedure.name) === siblingKey(country.name) && detail.procedure.id !== country.id)
          .map((detail) => ({ href: procedurePagePath(detail.procedure.id), label: `${siblingTypeLabel[detail.procedure.visaType] ?? detail.procedure.visaType} — ${detail.procedure.name}` })),
        ...evisasDatabaseComplete
          .filter((entry) => siblingKey(entry.country) === siblingKey(country.name))
          .map((entry) => ({ href: `/evisa/${entry.id}`, label: `e-Visa — ${entry.country}` })),
      ]
    : [];
  // Ancienne fiche « formation & travail » fusionnée dans cette fiche travail (/procedures/france → /procedures/france-travail).
  const mergedFormationSlug = locale === 'fr' ? mergedFormationSlugForProcedure(country.id) : undefined;
  const formationDestination = mergedFormationSlug ? getDestination20(mergedFormationSlug) : undefined;
  const formationFaqItems = formationDestination ? getFormationFaqItems(formationDestination, DESTINATION_OFFICIAL_SOURCES[formationDestination.slug] ?? []) : [];
  const displayCost = verifiedFee?.costLabel ?? country.cost;
  const displayDelay = verifiedFee?.delayLabel ?? country.processingTime;

  const getDifficultyColor = (diff: string) => {
    switch (diff) {
      case 'facile': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'moyen': return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'difficile': return 'bg-rose-100 text-rose-800 border-rose-200';
      default: return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  const procedureVisual = getProcedureVisualSources(country);
  const procedureImage = destinationMedia?.imageUrl ?? procedureVisual.desktop;
  const procedureMobileImage = destinationMedia?.imageUrl ? undefined : procedureVisual.mobile;
  const [regionBadge, regionLabel] = getProcedureRegionBadges(country);

  return (
    <main className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        
        {/* Fil d'Ariane + partage */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <nav aria-label={locale === 'en' ? 'Breadcrumb' : "Fil d'Ariane"} className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
            <a href={locale === 'en' ? '/en' : '/'} className="font-semibold text-blue-700 hover:text-blue-800">{L.breadcrumbHome}</a>
            <span aria-hidden="true">/</span>
            <a href={locale === 'en' ? '/en/procedures' : '/procedures'} className="font-semibold text-blue-700 hover:text-blue-800">{L.breadcrumbProcedures}</a>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-700">{getProcedureDisplayTitle(country, locale)}</span>
          </nav>
          <div className="flex items-center gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${getProcedureDisplayTitle(country, locale)}${locale === 'en' ? ' from Yaoundé' : ' à Yaoundé'} — ${typeof window !== 'undefined' ? window.location.href : ''}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-600 hover:bg-emerald-50"
              aria-label={L.shareWhatsapp}
              title={L.shareWhatsapp}
            >
              <MessageCircle className="h-4 w-4" />
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(typeof window !== 'undefined' ? window.location.href : '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-600 hover:bg-blue-50"
              aria-label={L.shareFacebook}
              title={L.shareFacebook}
            >
              <Facebook className="h-4 w-4" />
            </a>
          </div>
        </div>

        {/* En-tête du Pays */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#071a36] rounded-3xl p-8 sm:p-10 text-white shadow-xl relative overflow-hidden"
        >
          <picture className="absolute inset-0 block">
            {procedureMobileImage && (
              <source
                media="(max-width: 767px)"
                srcSet={photoSrcSet(procedureMobileImage) ?? procedureMobileImage}
                sizes={photoSrcSet(procedureMobileImage) ? "100vw" : undefined}
                type={photoSrcSet(procedureMobileImage) ? undefined : "image/webp"}
              />
            )}
            <img
              src={procedureImage}
              srcSet={photoSrcSet(procedureImage)}
              sizes="(max-width: 1024px) 100vw, 1024px"
              alt={locale === 'en' ? `International mobility illustration for ${country.name}` : `Illustration mobilité internationale pour ${country.name}`}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="absolute inset-0 h-full w-full object-cover object-center opacity-25"
            />
          </picture>
          <div className="absolute inset-0 bg-gradient-to-r from-[#071a36]/95 via-[#071a36]/80 to-[#071a36]/50" />
          <div className="absolute -right-10 -top-8 text-[9rem] leading-none opacity-[0.08] grayscale pointer-events-none">{regionBadge}</div>
            <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6 min-w-0 w-full md:w-auto md:flex-1">
              <span className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl bg-white/10 p-3 text-6xl shadow-inner backdrop-blur-md sm:h-28 sm:w-28 sm:text-7xl">
                {destinationMedia?.flagUrl ? (
                  <img src={destinationMedia.flagUrl} alt={`Drapeau de ${country.name}`} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                ) : country.flag}
              </span>
              <div className="min-w-0 w-full">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-2">
                  <Badge className="bg-white/10 text-amber-100 border border-amber-200/35 uppercase tracking-wider text-xs max-w-full whitespace-normal">
                    {country.region}
                  </Badge>
                  <Badge className={`text-xs ${getDifficultyColor(country.difficulty)} font-bold max-w-full whitespace-normal`}>
                    {L.levelLabel} : {englishContent?.difficultyLabel ?? country.difficulty}
                  </Badge>
                  <Badge className="bg-white/10 text-white border border-white/20 text-xs font-semibold">
                    {regionBadge} {regionLabel}
                  </Badge>
                  {destinationDetail && isDestinationRecentlyUpdated(destinationDetail) && (
                    <Badge className="border border-emerald-300/40 bg-emerald-400/20 text-emerald-100 text-xs font-bold">{L.updatedBadge}</Badge>
                  )}
                  {sourceVerifiedAt && (
                    <Badge
                      className="border border-emerald-300/40 bg-emerald-400/20 text-emerald-50 text-xs font-bold"
                      role="status"
                      aria-label={`${L.verifiedOn} ${sourceVerifiedAt}`}
                    >
                      <ShieldCheck className="mr-1 h-3.5 w-3.5" /> {L.verifiedOn} {sourceVerifiedAt}
                    </Badge>
                  )}
                </div>
                <h1 className="text-3xl sm:text-4xl font-black !text-white tracking-tight">{getProcedureDisplayTitle(country, locale)}</h1>
                <p className="text-blue-100 text-sm mt-1 flex items-center gap-2">
                  <Globe className="w-4 h-4" /> {L.procedureSheet}
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-blue-200">
                  <CalendarDays className="w-3.5 h-3.5" /> {L.lastUpdated} : {pageUpdatedAt}
                </p>
              </div>
            </div>

            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 md:w-64 md:shrink-0 md:grid-cols-1 lg:w-72">
              <Button
                onClick={toggleFavorite}
                variant="outline"
                className={`w-full sm:w-auto font-bold px-4 py-3 rounded-xl border transition-all flex items-center justify-center gap-2 ${
                  isFavorite 
                    ? 'bg-rose-500 text-white border-rose-500 hover:bg-rose-600' 
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
              >
                <Heart className={`w-5 h-5 ${isFavorite ? 'fill-current text-white' : ''}`} />
                {isFavorite ? L.favoriteRemove : L.favoriteAdd}
              </Button>

              <div className="w-full sm:w-auto flex-1 md:flex-initial">
                <a href={evaluationUrl} className="block">
                  <Button className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold px-6 py-3 rounded-xl shadow-lg transition-all hover:scale-105">
                    {L.startProcedure}
                  </Button>
                </a>
                <p className="mt-1.5 text-center text-[11px] leading-4 text-blue-100/90" data-testid="procedure-eval-hint">
                  {locale === 'en' ? EVALUATION_CTA_HINT.en : EVALUATION_CTA_HINT.fr}
                </p>
              </div>
              {country.pdfUrl && locale === 'fr' && (
                <a href={getLocalizedPdfUrl(country, language)} target="_blank" rel="noopener noreferrer" className="w-full sm:w-auto flex-1 md:flex-initial">
                  <Button variant="outline" className="w-full bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold px-6 py-3 rounded-xl">
                    <Download className="w-4 h-4 mr-2" /> {L.pdfGuide}
                  </Button>
                </a>
              )}
              {locale === 'fr' && (
                <PublicProcedurePdfButton destination={destinationDetail} updatedAt={pageUpdatedAt} portal={portal} language={language} />
              )}
            </div>
          </div>
        </motion.div>

        <nav
          aria-label={locale === 'en' ? 'Related pages' : 'Pages liées'}
          className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm"
          data-testid="procedure-internal-links"
        >
          <a href={locale === 'en' ? '/en/procedures' : '/procedures'} className="font-semibold text-blue-700 underline-offset-2 hover:underline">
            {locale === 'en' ? 'Procedures directory' : 'Annuaire des procédures'}
          </a>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <a href="/sources-officielles" className="font-semibold text-blue-700 underline-offset-2 hover:underline">
            {locale === 'en' ? 'Official sources' : 'Sources officielles'}
          </a>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <a href={evaluationUrl} className="font-semibold text-blue-700 underline-offset-2 hover:underline">
            {locale === 'en' ? 'Free assessment' : 'Évaluation gratuite'}
          </a>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <a href={locale === 'en' ? '/en/pricing' : '/tarifs'} className="font-semibold text-blue-700 underline-offset-2 hover:underline">
            {locale === 'en' ? 'Fees' : 'Tarifs'}
          </a>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <a href={locale === 'en' ? '/en/contact' : '/contact'} className="font-semibold text-blue-700 underline-offset-2 hover:underline">
            Contact
          </a>
          {alternateLanguageHref && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <a href={alternateLanguageHref} hrefLang={locale === 'en' ? 'fr' : 'en'} className="font-semibold text-blue-700 underline-offset-2 hover:underline" data-testid="procedure-language-switch">
                {locale === 'en' ? 'Version française' : 'English version'}
              </a>
            </>
          )}
        </nav>

        {(verifiedFee || country.cost || country.processingTime) && (
          <Card className="space-y-2 border-slate-200 bg-white p-5 shadow-sm sm:p-6" data-testid="procedure-fee-summary">
            <h2 className="text-lg font-black text-slate-950">
              {locale === 'en' ? 'Fees and timelines' : 'Frais et délais'}
            </h2>
            <dl className="grid gap-3 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-slate-500">{locale === 'en' ? 'Indicative fee' : 'Frais indicatifs'}</dt>
                <dd className="font-bold text-slate-900">{displayCost}</dd>
              </div>
              <div>
                <dt className="text-slate-500">{locale === 'en' ? 'Indicative timeline' : 'Délai indicatif'}</dt>
                <dd className="font-bold text-slate-900">{displayDelay}</dd>
              </div>
            </dl>
            {verifiedFee ? (
              <p className="text-xs leading-5 text-slate-600">
                {verifiedFee.note}{' '}
                <a
                  href={verifiedFee.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-blue-700 underline-offset-2 hover:underline"
                >
                  {locale === 'en' ? 'Open the official portal' : 'Ouvrir le portail officiel'}
                </a>
              </p>
            ) : (
              <p className="text-xs leading-5 text-amber-800">
                {locale === 'en'
                  ? 'Figures not recently re-verified here — confirm amounts and timelines on the official portal before any application.'
                  : 'Chiffres non revérifiés ici récemment — confirmez montants et délais sur le portail officiel avant toute demande.'}
              </p>
            )}
            <p
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600"
              data-testid="procedure-fee-control-stamp"
              role="status"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                {sourceVerifiedAt || officialVerifiedAt
                  ? `${L.sourceVerifiedOn} ${sourceVerifiedAt || officialVerifiedAt}`
                  : locale === 'en'
                    ? 'Official control date to confirm'
                    : 'Date de contrôle officiel à confirmer'}
              </span>
              {(verifiedFee?.officialUrl || portal?.officialPortalUrl) && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <a
                    href={verifiedFee?.officialUrl || portal?.officialPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-blue-700 underline-offset-2 hover:underline"
                  >
                    {locale === 'en' ? 'Official source' : 'Lien officiel'}
                  </a>
                </>
              )}
            </p>
          </Card>
        )}

        <DestinationVisualSheet
          slugOrId={country.id}
          countryName={country.name}
          className="rounded-3xl"
        />

        {/* Indicateurs clés */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="p-5 border-slate-200 shadow-sm bg-white rounded-2xl">
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8a5a12]">{L.processingSteps}</p>
            <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-5 h-5 shrink-0 text-[#0a2b5c]" aria-hidden="true" /> {L.processingStepsValue}
            </p>
          </Card>
          <Card className="p-5 border-slate-200 shadow-sm bg-white rounded-2xl">
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8a5a12]">{L.officialFees}</p>
            <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <DollarSign className="w-5 h-5 shrink-0 text-[#0a2b5c]" aria-hidden="true" /> {L.officialFeesValue}
            </p>
          </Card>
          <Card className="p-5 border-slate-200 shadow-sm bg-white rounded-2xl">
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8a5a12]">{L.projectConditions}</p>
            <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Briefcase className="w-5 h-5 shrink-0 text-[#0a2b5c]" aria-hidden="true" /> {L.projectConditionsValue}
            </p>
          </Card>
          <Card className="p-5 border-slate-200 shadow-sm bg-white rounded-2xl">
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8a5a12]">{L.support3M}</p>
            <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Compass className="w-5 h-5 shrink-0 text-[#0a2b5c]" aria-hidden="true" /> {L.support3MValue}
            </p>
          </Card>
        </div>

        {/* Contenu principal : Description, Culture & Travail */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          <div className="lg:col-span-2 space-y-8">
            {/* Description détaillée */}
            <Card className="p-8 border-slate-200 shadow-sm bg-white rounded-3xl space-y-4">
              <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-6 h-6 text-[#8a5a12]" aria-hidden="true" /> {L.overviewTitle}
              </h2>
              <p className="text-slate-700 leading-relaxed text-base">{country.description}</p>
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-6 text-slate-700 leading-relaxed text-sm">
                <h3 className="font-bold text-slate-900 mb-2 flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-600" /> {L.whyChoose} {country.name}?
                </h3>
                <p>{country.detailedDescription}</p>
              </div>

              <h3 className="text-lg font-bold text-slate-900 pt-4">{L.highlightsTitle}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {country.highlights.map((highlight, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 bg-blue-50/50 border border-blue-100 p-3.5 rounded-xl">
                    <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                    <span className="text-sm font-medium text-slate-800">{highlight}</span>
                  </div>
                ))}
              </div>
            </Card>

            {locale === 'fr' && publishedSummary ? (
              <PublishedGuideSummaryPanel
                tone="public"
                testId="country-published-guide-summary"
                headline={publishedSummary.headline}
                overview={publishedSummary.overview}
                stepHighlights={publishedSummary.stepHighlights}
                programLabel={publishedSummary.visaLabel}
                pdfUrl={publishedSummary.pdfUrl || country.pdfUrl}
                pdfTitle={publishedSummary.pdfTitle}
                officialPortalUrl={publishedSummary.officialPortalUrl}
                officialPortalLabel={publishedSummary.officialPortalLabel}
              />
            ) : null}

            {/* Procédure étape par étape */}
            <Card className="p-8 border-slate-200 shadow-sm bg-white rounded-3xl space-y-6">
              <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-6 h-6 text-[#8a5a12]" aria-hidden="true" /> {L.stepsTitle} {country.name}
              </h2>
              <p
                className="field-note flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs text-slate-700"
                data-testid="procedure-steps-control-stamp"
                role="status"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#8a5a12]" aria-hidden="true" />
                <span>
                  {sourceVerifiedAt || officialVerifiedAt
                    ? `${L.sourceVerifiedOn} ${sourceVerifiedAt || officialVerifiedAt}`
                    : locale === 'en'
                      ? 'Confirm each step on the official portal'
                      : 'Confirmez chaque étape sur le portail officiel'}
                </span>
                {(institutionalSource?.officialUrl || portal?.officialPortalUrl) && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <a
                      href={institutionalSource?.officialUrl || portal?.officialPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-blue-700 underline-offset-2 hover:underline"
                    >
                      {locale === 'en' ? 'Official source' : 'Lien officiel'}
                    </a>
                  </>
                )}
              </p>
              {institutionalSource && locale === 'fr' && institutionalSource.preparationPoints.length > 0 ? (
                <div
                  className="field-note p-5 space-y-3"
                  data-testid="procedure-official-prep-main"
                >
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
                    <div>
                      <h3 className="font-bold text-slate-900">{L.institutionalGuidance}</h3>
                      <p className="mt-1 text-sm text-slate-600">
                        D’après « {institutionalSource.sourceTitle} » — à confirmer sur la source exacte avant toute démarche.
                      </p>
                    </div>
                  </div>
                  <ul className="space-y-2" aria-label="Points de préparation issus de la source officielle">
                    {institutionalSource.preparationPoints.map((point) => (
                      <li key={point} className="flex gap-2 text-sm leading-relaxed text-slate-800">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                  <a
                    href={institutionalSource.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-800 underline-offset-2 hover:underline"
                    data-testid="procedure-official-source-link-main"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    {L.consultSource} {institutionalSource.sourceTitle}
                  </a>
                  <p className="break-all text-xs font-medium text-sky-900">{institutionalSource.officialUrl}</p>
                </div>
              ) : null}
              {/* Itinéraire : une escale numérotée par étape, reliées par un trajet pointillé (carnet de voyage). */}
              <ol className="itinerary" aria-label={`${L.stepsTitle} ${country.name}`} data-testid="procedure-steps-itinerary">
                {country.steps.map((step, idx) => (
                  <li key={idx} data-state="todo">
                    <span className="itinerary__stop" aria-hidden="true">{idx + 1}</span>
                    <h4 className="pt-1 text-sm font-bold text-slate-900">{L.stepLabel} {idx + 1}</h4>
                    <p className="mt-0.5 text-sm leading-6 text-slate-700">{step}</p>
                  </li>
                ))}
              </ol>
            </Card>

            {formationDestination ? <FormationTravailHighlights destination={formationDestination} /> : null}

            {/* Parcours complet : étapes, pièces, coûts, délais, erreurs, après-décision, rôle de 3M */}
            <ProcedureBlueprint
              countryName={country.name}
              visaType={country.visaType}
              slug={country.id}
              locale={locale}
              evaluationUrl={evaluationUrl}
              officialUrl={institutionalSource?.officialUrl || portal?.officialPortalUrl || null}
              siblings={procedureSiblings}
            />

            {/* FAQ */}
            <Card className="p-8 border-slate-200 shadow-sm bg-white rounded-3xl">
              <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-2">
                <HelpCircle className="w-6 h-6 text-[#8a5a12]" aria-hidden="true" /> {L.faqTitle}
              </h2>
              <Accordion type="single" collapsible className="mt-2">
                {[...getProcedureFaqItems(country, locale), ...formationFaqItems].map((item, idx) => (
                  <AccordionItem key={idx} value={`faq-${idx}`}>
                    <AccordionTrigger className="text-left font-semibold text-slate-900">{item.question}</AccordionTrigger>
                    <AccordionContent className="text-slate-600 leading-relaxed">{item.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </Card>

            {/* Avis vérifiés pour cette destination */}
            {matchingReviews.length > 0 && (
              <Card className="p-8 border-slate-200 shadow-sm bg-white rounded-3xl space-y-4">
                <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Star className="w-6 h-6 text-amber-500" /> {L.reviewsTitle} {country.name}
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {matchingReviews.map((review, idx) => (
                    <div key={review.id ?? idx} className="rounded-2xl border border-slate-100 bg-slate-50 p-5">
                      <Quote className="w-6 h-6 text-amber-500 opacity-60 mb-2" />
                      <div className="flex gap-0.5 mb-2" role="img" aria-label={`${review.rating ?? 0} / 5`}>
                        {Array.from({ length: 5 }).map((_, starIdx) => (
                          <Star key={starIdx} className={`w-3.5 h-3.5 ${starIdx < (review.rating ?? 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                        ))}
                      </div>
                      <p lang={locale === 'en' && looksFrench(review.reviewText) ? 'fr' : undefined} className="text-sm text-slate-700 leading-relaxed line-clamp-4">"{review.reviewText}"</p>
                      <p className="mt-3 text-xs font-semibold text-slate-500">{review.displayName}</p>
                    </div>
                  ))}
                </div>
                <a href="/avis" className="inline-block text-sm font-bold text-blue-700 hover:text-blue-900">{L.seeAllReviews}</a>
              </Card>
            )}
          </div>

          {/* Colonne latérale : Documents requis & Appel à l'action */}
          <div className="space-y-6">
            <Card className="p-6 border-slate-200 shadow-sm bg-white rounded-3xl space-y-6">
              <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#8a5a12]" aria-hidden="true" /> {L.requiredDocuments}
              </h3>
              <p
                className="rounded-xl border border-amber-100 bg-amber-50/80 px-3 py-2 text-xs leading-5 text-amber-950"
                data-testid="procedure-documents-context-note"
              >
                Liste indicative. Les pièces exactes dépendent du type de séjour ({country.visaType}), de votre
                nationalité et de votre situation. Vérifiez toujours la source officielle affichée sur cette fiche.
              </p>
              <p
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600"
                data-testid="procedure-documents-control-stamp"
                role="status"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  {sourceVerifiedAt || officialVerifiedAt
                    ? `${L.sourceVerifiedOn} ${sourceVerifiedAt || officialVerifiedAt}`
                    : locale === 'en'
                      ? 'Official control date to confirm'
                      : 'Date de contrôle officiel à confirmer'}
                </span>
                {(institutionalSource?.officialUrl || portal?.officialPortalUrl) && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <a
                      href={institutionalSource?.officialUrl || portal?.officialPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-blue-700 underline-offset-2 hover:underline"
                    >
                      {locale === 'en' ? 'Official source' : 'Lien officiel'}
                    </a>
                  </>
                )}
              </p>
              <div className="space-y-5">
                {country.requiredDocuments.map((cat, idx) => (
                  <div key={idx} className="space-y-2">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-blue-900 bg-blue-50 px-3 py-1.5 rounded-lg">
                      {cat.category}
                    </h4>
                    <ul className="space-y-2 pl-2">
                      {cat.documents.map((doc, dIdx) => (
                        <li key={dIdx} className="text-sm text-slate-700 flex items-start gap-2">
                          <span className="text-blue-600 font-bold">•</span> {doc}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t">
                <a href={evaluationUrl}>
                  <Button className="w-full bg-[#0a2b5c] hover:bg-[#061a36] text-white font-bold py-3.5 rounded-xl shadow-md">
                    {L.startMyFile}
                  </Button>
                </a>
              </div>
            </Card>

            <Card className="p-6 bg-3m-chart text-white rounded-3xl shadow-lg space-y-4">
              <h4 className="font-bold text-lg">{L.needHelp} {country.name}?</h4>
              <p className="text-blue-200 text-sm">{L.needHelpBody}</p>
              <a href="https://wa.me/237698104832" target="_blank" rel="noopener noreferrer" className="block">
                <Button className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-3 rounded-xl shadow">
                  {L.chatWhatsapp}
                </Button>
              </a>
              {locale === 'fr' && <DestinationCallbackDialog destination={country.name} procedure={country.visaType} />}
            </Card>

            {locale === 'fr' && (
              <Card className="p-6 border-slate-200 shadow-sm bg-white rounded-3xl">
                <DestinationComparisonDialog current={destinationDetail} />
              </Card>
            )}

            {institutionalSource && locale === 'fr' ? (
              <Card className="p-6 border-sky-100 bg-sky-50/40 shadow-sm rounded-3xl space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-6 h-6 text-sky-700 shrink-0" />
                  <div>
                    <h3 className="font-bold text-slate-900">{L.institutionalGuidance}</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {L.institutionalGuidanceBody}
                    </p>
                  </div>
                </div>
                {institutionalSource.preparationPoints.length ? (
                  <ul className="space-y-2" aria-label="Points de préparation à confirmer">
                    {institutionalSource.preparationPoints.map((point) => (
                      <li key={point} className="flex gap-2 text-sm leading-relaxed text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="rounded-xl border border-sky-100 bg-white/80 p-3 text-xs leading-relaxed text-slate-600">
                  {institutionalSource.caveat}
                </p>
                <a
                  href={institutionalSource.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block"
                  data-testid="procedure-official-source-link"
                >
                  {/* Titre de source long : retour à la ligne dans le bouton au lieu de déborder de la colonne. */}
                  <Button variant="outline" className="h-auto min-h-10 w-full justify-start whitespace-normal border-sky-200 bg-white py-2.5 text-left leading-snug text-sky-800 hover:bg-sky-50 font-bold">
                    <ExternalLink className="mr-2 h-4 w-4 shrink-0" /> <span className="min-w-0 break-words">{L.consultSource} {institutionalSource.sourceTitle}</span>
                  </Button>
                </a>
                <p className="break-all text-xs font-medium text-sky-900" data-testid="procedure-official-source-url">
                  Source exacte : {institutionalSource.officialUrl}
                </p>
                <p className="text-xs text-slate-500" role="status" data-testid="procedure-source-verified-at">
                  {L.sourceVerifiedOn} {sourceVerifiedAt}.
                </p>
              </Card>
            ) : null}

            <Card className="p-6 border-slate-200 shadow-sm bg-white rounded-3xl space-y-4">
              <div className="flex items-start gap-3">
                {portal?.officialPortalUrl && portal.verificationStatus === "verifie" ? (
                  <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
                )}
                <div>
                  <h3 className="font-bold text-slate-900">{L.officialPortal}</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    {portal?.officialPortalUrl && portal.verificationStatus === "verifie"
                      ? L.officialPortalVerified
                      : L.officialPortalPending}
                  </p>
                </div>
              </div>
              {portal?.officialPortalUrl ? (
                <a href={portal.officialPortalUrl} target="_blank" rel="noopener noreferrer" className="block">
                  <Button variant="outline" className="w-full border-blue-200 text-blue-800 hover:bg-blue-50 font-bold">
                    <ExternalLink className="w-4 h-4 mr-2" /> {locale === 'en' ? L.consultOfficialPortal : (portal.officialPortalLabel || L.consultOfficialPortal)}
                  </Button>
                </a>
              ) : (
                <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
                  {L.officialPortalWarning}
                </p>
              )}
              {officialVerifiedAt && <p className="text-xs text-slate-500">{L.portalVerifiedOn} {officialVerifiedAt}</p>}
            </Card>

            {destinationDetail?.sources.length && locale === 'fr' ? (
              <Card className="p-6 border-slate-200 shadow-sm bg-white rounded-3xl space-y-4">
                <div>
                  <h3 className="font-bold text-slate-900">Guides 3M associés</h3>
                  <p className="text-sm text-slate-600 mt-1">{destinationDetail.consular.sourceSummary}</p>
                </div>
                <div className="space-y-2">
                  {destinationDetail.sources.map((resource) => (
                    <a key={resource.id} href={getLocalizedPdfUrl(resource, language)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50">
                      <FileText className="w-4 h-4 shrink-0 text-blue-700" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{resource.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-normal text-slate-500">
                          {getGuideLastUpdatedAt(resource)}
                          {destinationDetail && isDestinationRecentlyUpdated(destinationDetail) && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">Mis à jour</span>}
                        </span>
                      </span>
                      <Download className="w-4 h-4 shrink-0 text-slate-400" />
                    </a>
                  ))}
                </div>
              </Card>
            ) : null}
          </div>

        </div>

        <ProofGallerySection
          initialFilter={proofFilterForProcedure(country.visaType)}
          lockFilter
          collapsedCount={3}
          hideWhenEmpty
          // Uniquement les preuves de CE pays : aucune lettre IRCC sur une fiche Allemagne ou Australie.
          countries={[baseCountry?.name ?? country.name]}
          className="rounded-3xl border border-slate-200 bg-white px-4 py-10 shadow-sm"
          titleFr={`Résultats vérifiables — ${baseCountry?.name ?? country.name}`}
          titleEn={`Verifiable results — ${country.name}`}
          leadFr="Extraits anonymisés de dossiers réellement traités — pour situer le niveau d’exigence, sans promesse de résultat."
          leadEn="Redacted excerpts from files actually handled — to illustrate requirements, without promising an outcome."
        />

      </div>
    </main>
  );
}
