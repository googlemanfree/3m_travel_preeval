import { useEffect } from "react";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import { Link, useParams } from "wouter";
import { STUDY_DESTINATION_CODES, getStudyDestinationArticle } from "@/data/studyDestinationArticles";
import { SocialShareButtons } from "@/components/SocialShareButtons";
import { CountryPhotoGallery } from "@/components/CountryPhotoGallery";
import { CountryFactsPanel } from "@/components/CountryFactsPanel";
import { getCountryPhotos } from "@/data/countryPhotos";
import { getCountryFacts } from "@/data/countryFacts";

/**
 * Article « Étudier à… » en carnet de voyage : photo sous un voile bleu nuit uni (plus de halo bleu ciel), rubriques numérotées,
 * étapes en escales (.itinerary), documents en liste à cocher, budget en note de terrain, encart d'action en billet.
 */
export default function StudyDestinationArticle() {
  const { slug = "" } = useParams<{ slug: string }>();
  const article = getStudyDestinationArticle(slug);
  const photos = getCountryPhotos(slug);
  const facts = getCountryFacts(slug);
  const heroPhoto = photos[0];

  useEffect(() => {
    if (!article) return;
    document.title = `${article.seoTitle} | 3M TRAVEL AGENCY`;
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute("content", article.description);
  }, [article]);

  if (!article) {
    return (
      <main className="min-h-screen bg-3m-paper px-4 py-24 text-center">
        <h1 className="text-3xl text-slate-950">Article introuvable</h1>
        <p className="mx-auto mt-4 max-w-xl text-slate-700">Cette destination n’est pas encore disponible dans notre centre de ressources.</p>
        <Link href="/blog" className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0a2b5c] px-5 py-3 text-sm font-black text-white hover:bg-[#061a36]"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Retour au Blog</Link>
      </main>
    );
  }

  const code = STUDY_DESTINATION_CODES[article.slug] ?? article.country.slice(0, 3).toUpperCase();
  const evaluationHref = `/evaluation?project=etudes&destination=${encodeURIComponent(article.country)}`;

  return (
    <main className="min-h-screen bg-3m-paper text-slate-900">
      <section className="relative overflow-hidden bg-[#071a36] px-4 pb-14 pt-14 text-white sm:px-6 lg:px-8">
        {heroPhoto && (
          <>
            <img src={heroPhoto.src} alt="" aria-hidden="true" width={heroPhoto.width} height={heroPhoto.height} decoding="async" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-[#071a36]/85 lg:bg-gradient-to-r lg:from-[#071a36]/95 lg:via-[#071a36]/85 lg:to-[#071a36]/55" aria-hidden="true" />
          </>
        )}
        <div className="relative mx-auto max-w-5xl">
          <Link href="/blog" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-white/80 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Toutes les ressources</Link>
          <div className="mt-8 flex items-center gap-4">
            <span className="place-code text-[#efd38a]" aria-hidden="true">{code}</span>
            <span className="h-0 w-10 border-t-2 border-dashed border-[#efd38a]/60" aria-hidden="true" />
            <p className="section-kicker on-dark">Guide études · {article.country}</p>
          </div>
          <h1 className="mt-4 max-w-4xl text-4xl tracking-tight text-white sm:text-5xl">{article.title}</h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-white/85">{article.description}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href={evaluationHref} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-orange-700 px-5 py-3 text-sm font-black text-white hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#071a36]">Évaluer mon projet d’études<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            <SocialShareButtons title={article.title} className="text-white [&_h2]:text-white/80 [&_button]:border-white/30 [&_button]:bg-white/10 [&_button]:text-white [&_button]:hover:bg-white/20" />
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_320px] lg:px-8">
        <article className="carnet-rubrics min-w-0 rounded-2xl border border-[rgba(16,35,63,0.12)] bg-white p-6 sm:p-10">
          <p className="text-lg leading-8 text-slate-700">{article.overview}</p>
          {photos.length > 1 && <CountryPhotoGallery photos={photos} country={article.country} />}
          {facts && <CountryFactsPanel country={article.country} facts={facts} />}

          <section className="mt-10">
            <span className="carnet-rubric-no" aria-hidden="true" />
            <h2 className="text-2xl text-slate-950">Le point de départ du projet</h2>
            <p className="mt-4 text-base leading-7 text-slate-700">{article.focus}</p>
          </section>

          <section className="mt-10">
            <span className="carnet-rubric-no" aria-hidden="true" />
            <h2 className="text-2xl text-slate-950">Ce qu’il faut retenir</h2>
            <ul className="mt-5 space-y-3">
              {article.highlights.map((item) => (
                <li key={item} className="field-note p-4 text-sm leading-6 text-slate-800">{item}</li>
              ))}
            </ul>
          </section>

          <section className="mt-10">
            <span className="carnet-rubric-no" aria-hidden="true" />
            <h2 className="text-2xl text-slate-950">Les étapes de préparation</h2>
            <ol className="itinerary mt-6">
              {article.steps.map((step, index) => (
                <li key={step} data-state="todo">
                  <span className="itinerary__stop" aria-hidden="true">{index + 1}</span>
                  <p className="pt-1 text-sm leading-6 text-slate-800">{step}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-10">
            <span className="carnet-rubric-no" aria-hidden="true" />
            <h2 className="text-2xl text-slate-950">Documents à anticiper</h2>
            <ul className="carnet-checklist mt-5 grid gap-x-6 md:grid-cols-2">
              {article.documents.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>

          <section className="field-note mt-10 p-6">
            <h2 className="text-xl text-slate-950">Budget et vérification</h2>
            <p className="mt-3 text-sm leading-6 text-slate-800">{article.budget}</p>
          </section>

          <footer className="mt-10 border-t border-dashed border-[rgba(16,35,63,0.2)] pt-6">
            <p className="text-xs font-bold uppercase tracking-[.14em] text-[#8a5a12]">Source officielle à consulter</p>
            <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer" className="carnet-link mt-3 inline-flex items-center gap-2 text-sm font-black">{article.sourceLabel}<ExternalLink className="h-4 w-4" aria-hidden="true" /></a>
            {facts && facts.extraSources.length > 0 && (
              <div className="mt-5" data-testid="country-extra-sources">
                <p className="text-xs font-bold uppercase tracking-[.14em] text-[#8a5a12]">Autres portails officiels</p>
                <ul className="mt-3 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
                  {facts.extraSources.map((source) => (
                    <li key={source.href}><a href={source.href} target="_blank" rel="noopener noreferrer" className="carnet-link inline-flex items-center gap-2 text-sm font-black">{source.label}<ExternalLink className="h-4 w-4" aria-hidden="true" /></a></li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-3 text-xs leading-5 text-slate-600">Les règles d’admission, de visa, de séjour et de financement peuvent évoluer. Ce guide est informatif et ne remplace pas les instructions de l’établissement ou de l’autorité compétente.</p>
          </footer>
        </article>

        <aside className="h-fit space-y-5 lg:sticky lg:top-24">
          <div className="route-ticket">
            <div className="route-ticket__stub bg-[#071a36]">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Parcours 3M</p>
                <p className="carnet-title mt-1 text-xl text-white">Études · {article.country}</p>
              </div>
              <span className="route-ticket__code text-white/90" aria-hidden="true">{code}</span>
            </div>
            <p className="px-5 pb-4 pt-4 text-sm leading-6 text-slate-700">Clarifiez votre destination, vos documents et les prochaines étapes avant de lancer une démarche.</p>
            <div className="route-ticket__perforation" aria-hidden="true" />
            <div className="p-4">
              <Link href={evaluationHref} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-orange-700 px-4 py-3 text-sm font-black text-white hover:bg-orange-800">Démarrer l’évaluation</Link>
            </div>
          </div>
          <div className="carnet-paper p-6">
            <h2 className="text-lg text-slate-950">Voir les autres destinations</h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">Comparez les repères disponibles pour préparer une orientation cohérente.</p>
            <Link href="/blog" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-black text-[#0a2b5c]">Retour aux articles<span className="route-dash" aria-hidden="true" /><ArrowRight className="-ml-1 h-4 w-4" aria-hidden="true" /></Link>
          </div>
        </aside>
      </div>
    </main>
  );
}
