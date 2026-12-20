import { PROOFS_PAGE_PATHS } from "@shared/proofsPage";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { BadgeCheck, Building2, FileCheck2, Quote, ShieldCheck, XCircle } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { getServiceVisual } from "@/data/premiumVisuals";
import { publishablePartners } from "@/data/verifiedPartners";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import { setPageSeo } from "@/lib/pageSeo";
import { trpc } from "@/lib/trpc";
import { LEGAL_IDENTITY, SINCE_SHORT_EN, SINCE_SHORT_FR } from "@shared/legalIdentity";
import {
  TRUST_METHOD_POINTS,
  TRUST_NEVER_POINTS,
  TRUST_PAGE_PATHS,
  TRUST_PAGE_SEO,
  TRUST_PARTNER_TYPE_LABELS,
  TRUST_RESULT_TYPE_LABELS,
  formatTrustMonth,
  type PublicTrustProof,
  type TrustPartnerType,
  type TrustResultType,
} from "@shared/trustProofs";

const COPY = {
  fr: {
    eyebrow: "Confiance · Partenaires et candidats",
    primaryLabel: "Devenir partenaire",
    primaryHref: "/partenaires",
    secondaryLabel: "Vérifier une agence avant de payer",
    secondaryHref: "/verifier-une-agence",
    notice: "Aucun résultat présenté ici ne vaut promesse : chaque décision appartient aux autorités, aux établissements et aux employeurs.",
    identityTitle: "Identité légale vérifiable",
    identityIntro: "Ces informations figurent sur nos documents légaux. Vous pouvez les contrôler auprès du registre officiel.",
    legalName: "Dénomination sociale",
    legalForm: "Forme juridique",
    rccm: "RCCM",
    niu: "NIU (identifiant fiscal)",
    registry: "Consulter le registre RCCM (OHADA)",
    offices: "Bureaux",
    since: SINCE_SHORT_FR,
    methodTitle: "Notre méthode de vérification",
    methodIntro: "Ce que 3M fait pour chaque dossier avant de le présenter à un partenaire.",
    neverTitle: "Ce que 3M ne fait jamais",
    resultsTitle: "Résultats publiés avec accord",
    resultsIntro: "Chaque résultat ci-dessous est réel, daté, et publié avec l'accord écrit du candidat concerné. Le nom n'apparaît jamais en entier.",
    resultsEmpty: "Les premiers résultats seront publiés ici, un par un, uniquement avec l'accord écrit de chaque candidat. Nous préférons un emplacement vide à un exemple inventé.",
    testimonialsTitle: "Témoignages de clients",
    testimonialsIntro: "Avis déposés par des clients qui ont accepté leur publication, relus par l'équipe avant mise en ligne.",
    testimonialsEmpty: "Aucun témoignage n'est encore publié. Les avis apparaissent ici après accord du client et relecture.",
    allReviews: "Voir tous les avis",
    partnersTitle: "Partenaires qui ont accepté d'être cités",
    partnersIntro: "Une organisation n'apparaît ici qu'avec son accord écrit ; son logo seulement si cet accord l'autorise expressément.",
    partnersEmpty: "Aucun partenaire n'est encore cité : cette liste sera complétée organisation par organisation, après accord écrit de chacune.",
    website: "Site officiel",
    originalQuote: "Propos d'origine",
    switchLabel: "English version of this page",
    switchHref: TRUST_PAGE_PATHS.en,
    switchLang: "en",
  },
  en: {
    eyebrow: "Trust · Partners and candidates",
    primaryLabel: "Become a partner",
    primaryHref: "/en/partners",
    secondaryLabel: "Check an agency before paying",
    secondaryHref: "/en/verify-an-agency",
    notice: "No result shown here is a promise: every decision belongs to authorities, institutions and employers.",
    identityTitle: "Verifiable legal identity",
    identityIntro: "These details appear on our legal documents. You can check them with the official registry.",
    legalName: "Registered name",
    legalForm: "Legal form",
    rccm: "Trade register (RCCM)",
    niu: "Tax ID (NIU)",
    registry: "Search the RCCM registry (OHADA)",
    offices: "Offices",
    since: SINCE_SHORT_EN,
    methodTitle: "How we check every file",
    methodIntro: "What 3M does for each file before presenting it to a partner.",
    neverTitle: "What 3M never does",
    resultsTitle: "Results published with consent",
    resultsIntro: "Each result below is real, dated, and published with the written consent of the candidate concerned. Full names are never shown.",
    resultsEmpty: "The first results will be published here, one at a time, only with each candidate's written consent. We would rather leave this space empty than show an invented example.",
    testimonialsTitle: "Client testimonials",
    testimonialsIntro: "Reviews left by clients who agreed to their publication, read by the team before going online.",
    testimonialsEmpty: "No testimonial has been published yet. Reviews appear here after the client's consent and a review by the team.",
    allReviews: "See all reviews",
    partnersTitle: "Partners who agreed to be named",
    partnersIntro: "An organisation only appears here with its written consent, and its logo only if that consent expressly allows it.",
    partnersEmpty: "No partner is named yet: this list will be completed organisation by organisation, after each one's written consent.",
    website: "Official website",
    originalQuote: "Original words",
    switchLabel: "Version française de cette page",
    switchHref: TRUST_PAGE_PATHS.fr,
    switchLang: "fr",
  },
} as const;

const looksFrench = (text: string) => /[àâçéèêëîïôûùüÿœ]|\b(je|j'|le|la|les|des|pour|avec|mon|ma|nous|vous|est|une)\b/i.test(text);

function ResultCard({ item, lang }: { item: PublicTrustProof; lang: "fr" | "en" }) {
  const label = TRUST_RESULT_TYPE_LABELS[item.category as TrustResultType]?.[lang] ?? TRUST_RESULT_TYPE_LABELS.other[lang];
  const detail = lang === "en" ? item.detail.en : item.detail.fr;
  const quote = lang === "en" ? item.quote.en ?? item.quote.fr : item.quote.fr ?? item.quote.en;
  const quoteLang = quote && lang === "en" && !item.quote.en && looksFrench(quote) ? "fr" : undefined;
  return (
    <li className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid="trust-result">
      <div className="flex items-start justify-between gap-3 p-5 pb-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#14532d]"><BadgeCheck className="h-4 w-4" aria-hidden="true" />{label}</p>
          <p className="mt-2 text-base font-black text-slate-950" data-no-translate>{item.displayName}</p>
        </div>
        {/* Tampon : destination + mois du résultat, comme sur la galerie de preuves de l'accueil. */}
        {(item.destination || item.month) && (
          <span className="proof-stamp mt-1 shrink-0" data-testid="trust-result-stamp">
            {item.destination && <span data-stamp-main data-no-translate>{item.destination}</span>}
            {item.month && <span>{formatTrustMonth(item.month, lang)}</span>}
          </span>
        )}
      </div>
      <div className="proof-perforation" aria-hidden="true" />
      <div className="p-5 pt-3">
      {detail && <p className="text-sm leading-6 text-slate-700" data-no-translate>{detail}</p>}
      {quote && (
        <blockquote className="mt-3 border-l-2 border-[#b8892c] pl-3 font-[family-name:var(--font-display)] text-[0.95rem] italic leading-6 text-slate-800" lang={quoteLang} data-no-translate>
          <Quote className="mb-1 h-4 w-4 text-[#b8892c]" aria-hidden="true" />
          {quote}
        </blockquote>
      )}
      </div>
    </li>
  );
}

function PartnerCard({ item, lang, websiteLabel }: { item: PublicTrustProof; lang: "fr" | "en"; websiteLabel: string }) {
  const label = TRUST_PARTNER_TYPE_LABELS[item.category as TrustPartnerType]?.[lang] ?? TRUST_PARTNER_TYPE_LABELS.other[lang];
  const detail = lang === "en" ? item.detail.en : item.detail.fr;
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm" data-testid="trust-partner">
      {item.logoUrl && <img src={item.logoUrl} alt="" className="mb-3 h-10 w-auto" loading="lazy" referrerPolicy="no-referrer" />}
      <p className="font-black text-slate-950" data-no-translate>{item.displayName}</p>
      <p className="text-slate-600">{[label, item.destination].filter(Boolean).join(" · ")}</p>
      {detail && <p className="mt-2 leading-6 text-slate-700" data-no-translate>{detail}</p>}
      {item.website && <a href={item.website} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-block font-bold text-blue-700 underline">{websiteLabel}</a>}
    </li>
  );
}

export default function TrustProof() {
  const [location] = useLocation();
  const lang: "fr" | "en" = location.startsWith(TRUST_PAGE_PATHS.en) ? "en" : "fr";
  const copy = COPY[lang];
  const seo = TRUST_PAGE_SEO[lang];

  useEffect(() => {
    setPageSeo({ title: seo.title, description: seo.description });
    document.documentElement.lang = lang;
  }, [lang, seo.title, seo.description]);

  const { data: proofs } = trpc.trustProofs.listPublished.useQuery({ lang }, { staleTime: 5 * 60 * 1000 });
  const { data: reviews } = trpc.customerReview.listApproved.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const results = (proofs ?? []).filter((item) => item.kind === "result");
  const partners = (proofs ?? []).filter((item) => item.kind === "partner");
  const staticPartners = publishablePartners();
  const testimonials = (reviews ?? []).slice(0, 6);
  const offices = [COMPANY_PROFILE.offices.cameroon, COMPANY_PROFILE.offices.ottawa];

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
      notice={copy.notice}
      heroVisual={getServiceVisual("mobilite")}
    >
      <ServiceSection title={copy.identityTitle} introduction={copy.identityIntro}>
        <div className="grid gap-4 md:grid-cols-2" data-testid="trust-identity">
          <dl className="field-note p-5 text-sm shadow-sm">
            <dt className="font-bold text-slate-500">{copy.legalName}</dt><dd className="mb-2 font-black text-slate-950" data-no-translate>{LEGAL_IDENTITY.legalName} · {LEGAL_IDENTITY.brandName}</dd>
            <dt className="font-bold text-slate-500">{copy.legalForm}</dt><dd className="mb-2 text-slate-800">{lang === "en" ? "Single-member limited company (SARL unipersonnelle), Cameroon" : `${LEGAL_IDENTITY.legalForm}, ${LEGAL_IDENTITY.country}`}</dd>
            <dt className="font-bold text-slate-500">{copy.rccm}</dt><dd className="mb-2 font-mono text-slate-900" data-no-translate>{LEGAL_IDENTITY.rccm}</dd>
            <dt className="font-bold text-slate-500">{copy.niu}</dt><dd className="mb-2 font-mono text-slate-900" data-no-translate>{LEGAL_IDENTITY.niu}</dd>
            {copy.since && <dd className="mt-2 text-slate-700">{copy.since}</dd>}
            <dd className="mt-3"><a href={COMPANY_PROFILE.legalIdentifiers.registryPortalUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-700 underline">{copy.registry}</a></dd>
          </dl>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <p className="flex items-center gap-2 font-bold text-slate-500"><Building2 className="h-4 w-4" aria-hidden="true" />{copy.offices}</p>
            <ul className="mt-2 space-y-2 text-slate-800">
              {offices.map((office) => (
                <li key={office.addressLines.join("|")}>{((lang === "en" ? (office as { addressLinesEn?: readonly string[] }).addressLinesEn : undefined) ?? office.addressLines).join(", ")}</li>
              ))}
            </ul>
          </div>
        </div>
      </ServiceSection>

      <ServiceSection title={copy.methodTitle} introduction={copy.methodIntro}>
        <ul className="grid gap-4 md:grid-cols-2" data-testid="trust-method">
          {TRUST_METHOD_POINTS[lang].map((point, index) => (
            <li key={point.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="flex items-center gap-2.5 font-black text-slate-950"><span className="carnet-title text-lg text-[#8a5a12] [font-variant-numeric:lining-nums_tabular-nums]" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><FileCheck2 className="h-5 w-5 text-[#0a2b5c]" aria-hidden="true" />{point.title}</p>
              <p className="mt-2 text-sm leading-6 text-slate-700">{point.text}</p>
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-2xl border border-rose-200 border-l-[3px] border-l-rose-700 bg-white p-5">
          <p className="flex items-center gap-2 font-black text-rose-900"><ShieldCheck className="h-5 w-5" aria-hidden="true" />{copy.neverTitle}</p>
          <ul className="mt-3 space-y-2 text-sm text-rose-950">
            {TRUST_NEVER_POINTS[lang].map((point) => <li key={point} className="flex gap-2"><XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{point}</li>)}
          </ul>
        </div>
      </ServiceSection>

      <ServiceSection title={copy.resultsTitle} introduction={copy.resultsIntro}>
        {results.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-700" data-testid="trust-results-empty">{copy.resultsEmpty}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="trust-results">
            {results.map((item) => <ResultCard key={item.id} item={item} lang={lang} />)}
          </ul>
        )}
      </ServiceSection>

      <ServiceSection title={copy.testimonialsTitle} introduction={copy.testimonialsIntro}>
        {testimonials.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-700" data-testid="trust-testimonials-empty">{copy.testimonialsEmpty}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="trust-testimonials">
            {testimonials.map((review) => (
              <li key={review.id} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
                <p className="font-black text-slate-950" data-no-translate>{review.displayName}</p>
                <p className="text-slate-600">{[review.destinationCountry, `${review.rating}/5`].filter(Boolean).join(" · ")}</p>
                <blockquote className="mt-2 leading-6 text-slate-700" lang={lang === "en" && looksFrench(review.reviewText) ? "fr" : undefined} data-no-translate>{review.reviewText}</blockquote>
                {lang === "en" && looksFrench(review.reviewText) && <p className="mt-1 text-xs text-slate-500">{copy.originalQuote}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm"><a href="/avis" className="font-bold text-blue-700 underline">{copy.allReviews}</a> · <a href={PROOFS_PAGE_PATHS[lang]} className="font-bold text-blue-700 underline" data-testid="trust-proofs-link">{lang === "en" ? "Visas obtained, by country" : "Visas obtenus, par pays"}</a></p>
      </ServiceSection>

      <ServiceSection title={copy.partnersTitle} introduction={copy.partnersIntro}>
        {partners.length === 0 && staticPartners.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-700" data-testid="trust-partners-empty">{copy.partnersEmpty}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="trust-partners">
            {partners.map((item) => <PartnerCard key={item.id} item={item} lang={lang} websiteLabel={copy.website} />)}
            {staticPartners.map((partner) => (
              <li key={partner.name} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
                {partner.logoUrl && <img src={partner.logoUrl} alt="" className="mb-3 h-10 w-auto" loading="lazy" />}
                <p className="font-black text-slate-950" data-no-translate>{partner.name}</p>
                <p className="text-slate-600">{partner.kind} · {partner.country}</p>
              </li>
            ))}
          </ul>
        )}
      </ServiceSection>

      <p className="mt-6 text-sm text-slate-700" data-testid="trust-language-switch">
        <a className="font-bold text-blue-800 underline" href={copy.switchHref} hrefLang={copy.switchLang}>{copy.switchLabel}</a>
      </p>
    </ServicePageShell>
  );
}
