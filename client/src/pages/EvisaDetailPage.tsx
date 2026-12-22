import { useRoute } from 'wouter';
import { MapPin, Clock, DollarSign, Download, ArrowLeft, CheckCircle2, FileText, Briefcase, Globe, Award, Heart, ExternalLink, ShieldCheck, Laptop, Compass, ListOrdered, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SocialShareButtons } from '@/components/SocialShareButtons';
import { evisasDatabaseComplete, EvisaDestination } from '@/data/evisasDatabaseComplete';
import { getCountryPhotos } from '@/data/countryPhotos';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { setPageSeo } from '@/lib/pageSeo';
import { ChecklistSection, FaqSection, StepsSection } from '@/components/PageEnrichment';
import { buildEvisaCountryFaq, EVISA_COUNTRY_CHECKS, EVISA_COUNTRY_ERRORS, EVISA_COUNTRY_REFUSAL_STEPS } from '@/data/contentCampaignEvisa';
import { photoSrcSet } from "@/lib/responsivePhoto";
import "@/styles/carnetSerie35.css";

export default function EvisaDetailPage() {
  const [, params] = useRoute<{ evisaId: string }>('/evisa/:evisaId');
  const evisaId = params?.evisaId;

  const destination = evisasDatabaseComplete.find(e => e.id === evisaId);

  const [isFavorite, setIsFavorite] = useState(false);

  useEffect(() => {
    if (evisaId) {
      try {
        const favs = JSON.parse(localStorage.getItem('3m_favorite_evisas') || '[]');
        setIsFavorite(favs.includes(evisaId));
      } catch (e) {}
    }
  }, [evisaId]);

  useEffect(() => {
    if (!destination) return;
    setPageSeo({
      title: `e-Visa ${destination.country} : démarche, documents, délai indicatif | 3M TRAVEL AGENCY`,
      description: `Fiche e-Visa ${destination.country} : étapes de la démarche en ligne, documents à préparer, erreurs fréquentes et lien vers le portail officiel. Délais et frais indicatifs, à confirmer sur le portail.`,
    });
  }, [destination]);

  const toggleFavorite = () => {
    if (!evisaId) return;
    try {
      const favs = JSON.parse(localStorage.getItem('3m_favorite_evisas') || '[]');
      let updated = [];
      if (isFavorite) {
        updated = favs.filter((id: string) => id !== evisaId);
        setIsFavorite(false);
        toast.success("Destination retirée de vos favoris e-Visa");
      } else {
        updated = [...favs, evisaId];
        setIsFavorite(true);
        toast.success("Destination e-Visa enregistrée dans vos favoris !");
      }
      localStorage.setItem('3m_favorite_evisas', JSON.stringify(updated));
    } catch (e) {
      toast.error("Erreur lors de la mise à jour des favoris");
    }
  };

  if (!destination) {
    return (
      <main className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        <h2 className="text-3xl font-bold text-slate-900 mb-2">Destination e-Visa non trouvée</h2>
        <p className="text-slate-600 mb-6">Le pays demandé n'est pas répertorié dans notre portail e-Visa officiel.</p>
        <a href="/evisas">
          <Button className="bg-[#0a2b5c] hover:bg-[#071a36] text-white font-bold px-6 py-3 rounded-xl">
            <ArrowLeft className="w-4 h-4 mr-2" /> Retour aux e-Visas
          </Button>
        </a>
      </main>
    );
  }

  // Photo de ville libre de droits (Wikimedia Commons) : prioritaire sur l'image du catalogue, avec son crédit obligatoire.
  const cityPhoto = getCountryPhotos(destination.id)[0];
  const heroImage = cityPhoto?.src ?? destination.image;

  return (
    <main className="premium-page-shell min-h-screen py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Navigation retour */}
        <div className="flex items-center justify-between">
          <a href="/evisas">
            <Button variant="outline" className="border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl">
              <ArrowLeft className="w-4 h-4 mr-2" /> Retour à l'annuaire e-Visa
            </Button>
          </a>
          <Button
            onClick={toggleFavorite}
            variant="outline"
            className={`rounded-xl gap-2 ${isFavorite ? 'border-rose-300 bg-rose-50 text-rose-600' : 'border-slate-200 text-slate-700'}`}
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-600' : ''}`} />
            {isFavorite ? 'Enregistré en favori' : 'Ajouter aux favoris'}
          </Button>
        </div>
        <SocialShareButtons title={`${destination.country} e‑Visa | 3M TRAVEL AGENCY`} />

        {/* Hero Section */}
        <div
          className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-200 border-b-[3px] border-b-[#b8892c] bg-[#071a36] text-white"
          data-testid="evisa-detail-hero"
        >
          <div className="absolute inset-0 z-0">
            {heroImage ? <img
              src={heroImage}
              srcSet={photoSrcSet(heroImage)}
              sizes="(max-width: 1024px) 100vw, 1024px"
              alt={cityPhoto?.alt ?? destination.country}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="w-full h-full object-cover opacity-35 filter brightness-90"
            /> : <div className="flex h-full w-full items-center justify-center bg-3m-chart text-[11rem] opacity-55" aria-hidden="true">{destination.flag}</div>}
            <div className="absolute inset-0 bg-gradient-to-t from-[#041022] via-[#071a36]/80 to-transparent" />
          </div>

          <div className="relative z-10 p-8 sm:p-12 lg:p-16 space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-5xl sm:text-6xl p-3 bg-[#041022]/60 rounded-2xl border border-[#e2c27a]/40 shadow-lg">
                {destination.flag}
              </span>
                <div className="space-y-1">
                  <span className="evisa-seal">
                    {destination.region} · {destination.type}
                  </span>
                  <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">
                    {destination.country}
                  </h1>
                  <p className="text-sm font-semibold text-slate-200 flex items-center gap-1.5 pt-1">
                    <MapPin className="w-4 h-4 text-[#e2c27a]" /> Capitale / Pôle : <span className="text-white font-bold">{destination.capital}</span>
                  </p>
                </div>
            </div>

            <p className="text-slate-200 text-base sm:text-lg max-w-3xl leading-relaxed font-light">
              {destination.culture}
            </p>
            {cityPhoto && (
              <p className="text-[11px] leading-5 text-slate-300" data-testid="evisa-photo-credit">
                Photo d’illustration : {cityPhoto.place},{" "}
                <a href={cityPhoto.fileUrl} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{cityPhoto.author}</a>{" "}
                (<a href={cityPhoto.licenseUrl} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{cityPhoto.license}</a>) — via Wikimedia Commons.
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/10">
              <div className="evisa-figure p-4">
                <p className="text-xs text-slate-300 font-semibold uppercase flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#e2c27a]" /> Délai indicatif
                </p>
                <p className="text-lg font-black text-white mt-1">{destination.delay}</p>
              </div>

              <div className="evisa-figure p-4">
                <p className="text-xs text-slate-300 font-semibold uppercase flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-[#e2c27a]" /> Frais indicatifs
                </p>
                <p className="text-lg font-black text-white mt-1">{destination.fee}</p>
              </div>

              <div className="evisa-figure p-4">
                <p className="text-xs text-slate-300 font-semibold uppercase flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#e2c27a]" /> Durée de séjour
                </p>
                <p className="text-lg font-black text-white mt-1">{destination.duration}</p>
              </div>

              <div className="evisa-figure p-4">
                <p className="text-xs text-slate-300 font-semibold uppercase flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-[#e2c27a]" /> Format
                </p>
                <p className="text-lg font-black text-white mt-1">Démarche en ligne</p>
              </div>
            </div>
            <p className="text-xs text-slate-300" data-testid="evisa-indicative-note">
              Délai et frais sont indicatifs : ils sont fixés par le portail officiel et peuvent changer. {destination.officialVerifiedAt ? `Portail vérifié le ${destination.officialVerifiedAt}.` : "Cette fiche n’a pas été vérifiée récemment sur le portail officiel : consultez-le avant de déposer."}
            </p>
          </div>
        </div>

        {/* Grille de contenu */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Colonne gauche (2/3) : Atouts, Procédure et Documents */}
          <div className="lg:col-span-2 space-y-8">
            
            {/* Atouts & Emblèmes */}
            <Card className="p-8 bg-white border-slate-200 rounded-3xl shadow-sm space-y-6">
              <div className="flex items-center gap-3">
                <span className="stamp-badge h-10 w-10" aria-hidden="true">
                  <Compass className="h-5 w-5" />
                </span>
                <h2 className="text-2xl font-black text-slate-900">Pourquoi choisir {destination.country} ?</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {destination.highlights.map((h, i) => (
                  <div key={i} className="journey-card flex items-start gap-3 p-4">
                    <span className="journey-card__no leading-5" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <span className="text-sm font-semibold text-slate-800">{h}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2">
                <p className="text-xs font-bold text-slate-500 uppercase mb-2">Emblèmes nationaux & Culture :</p>
                <div className="flex flex-wrap gap-2">
                  {destination.emblems.map((emb, i) => (
                    <span key={i} className="journey-tag">
                      {emb}
                    </span>
                  ))}
                </div>
              </div>
            </Card>

            {/* Étapes de la procédure e-Visa */}
            <Card className="p-8 bg-white border-slate-200 rounded-3xl shadow-sm space-y-6">
              <div className="flex items-center gap-3">
                <span className="stamp-badge h-10 w-10" aria-hidden="true">
                  <ListOrdered className="h-5 w-5" />
                </span>
                <h2 className="text-2xl font-black text-slate-900">Procédure e-Visa étape par étape</h2>
              </div>
              <ol className="itinerary" data-testid="evisa-detail-steps">
                {destination.steps.map((step, idx) => (
                  <li key={idx} data-state="todo">
                    <span className="itinerary__stop" aria-hidden="true">{idx + 1}</span>
                    <h3 className="pt-1 text-sm font-bold text-slate-900">Étape {idx + 1}</h3>
                    <p className="text-sm text-slate-600 mt-0.5">{step}</p>
                  </li>
                ))}
              </ol>
            </Card>

            {/* Traitement professionnel */}
            <section className="bg-3m-chart space-y-4 rounded-3xl border border-[#b8892c]/40 p-8 text-white shadow-lg">
              <div className="flex items-center gap-3">
                <span className="stamp-badge h-10 w-10" aria-hidden="true">
                  <Briefcase className="h-5 w-5" />
                </span>
                <h3 className="text-xl font-bold text-white">Opportunités professionnelles & Contexte</h3>
              </div>
              <p className="text-slate-300 text-sm leading-relaxed">
                {destination.workInfo}
              </p>
              <div className="rounded-r-2xl border border-white/10 border-l-[3px] border-l-[#b8892c] bg-[#041022]/60 p-4 text-xs text-slate-100">
                <span className="font-bold text-amber-300">Note consulaire :</span> {destination.note}
              </div>
            </section>

          </div>

          {/* Colonne droite (1/3) : Documents requis et CTA Lancer la procédure */}
          <div className="space-y-6">
            <Card className="p-6 sm:p-8 bg-white border-slate-200 border-t-[3px] border-t-[#b8892c] rounded-3xl shadow-lg space-y-6 sticky top-8">
              <div className="space-y-2 border-b border-slate-100 pb-4">
                <span className="feature-sheet__rubric">Dossier requis</span>
                <h3 className="text-xl font-black text-slate-900">Documents nécessaires</h3>
              </div>

              <div className="space-y-3">
                {destination.docs.split(', ').map((doc, idx) => (
                  <div key={idx} className="flex items-start gap-3 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-[#0a2b5c] shrink-0 mt-0.5" />
                    <span className="font-medium">{doc}</span>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-4">
                {destination.officialPortalUrl && (
                  <div className="field-note p-4 text-xs text-slate-800">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#8a6417]" />
                      <div>
                        <p className="font-bold">Portail consulaire officiel</p>
                        <p className="mt-1">{destination.officialPortalLabel} · vérifié le {destination.officialVerifiedAt}</p>
                        <a href={destination.officialPortalUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-bold text-[#0a2b5c] underline underline-offset-2">
                          Ouvrir le portail officiel <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                )}
                <div className="field-note p-4 text-xs text-slate-800 space-y-1">
                  <p className="font-bold">Contrôle 3M TRAVEL AGENCY :</p>
                  <p>Validation par nos experts avant soumission officielle sur le portail consulaire.</p>
                </div>

                <a href={`/evisas/request?countryCode=${destination.id}&countryName=${encodeURIComponent(destination.country)}`}>
                  <Button className="w-full bg-orange-700 hover:bg-orange-800 text-white font-black py-4 px-6 rounded-2xl shadow-lg transition-colors text-base">
                    Lancer la procédure e-Visa <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                  </Button>
                </a>

                <a href={`/evisas/request?countryCode=${destination.id}&countryName=${encodeURIComponent(destination.country)}`}>
                  <Button variant="outline" className="w-full border-slate-200 text-slate-700 hover:bg-slate-100 font-bold py-3 px-6 rounded-2xl">
                    Soumettre mes documents en ligne
                  </Button>
                </a>
              </div>
            </Card>
          </div>

        </div>

      </div>

      <div className="mt-10" data-testid="evisa-country-guide">
        <ChecklistSection title={`Avant de déposer votre demande pour ${destination.country}`} items={EVISA_COUNTRY_CHECKS} tone="white" testId="evisa-country-checks" />
        <ChecklistSection title="Les erreurs qui font perdre une demande" items={EVISA_COUNTRY_ERRORS} tone="blue" testId="evisa-country-errors" />
        <StepsSection title="Si la demande est refusée" steps={EVISA_COUNTRY_REFUSAL_STEPS} tone="slate" testId="evisa-country-refusal" />
        <FaqSection title={`Questions sur l’e-Visa ${destination.country}`} items={buildEvisaCountryFaq(destination)} tone="white" testId="evisa-country-faq" />
      </div>
    </main>
  );
}
