import React, { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ArrowRight, BookOpen, Plus, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { procedures107Complete, type CountryProcedureComplete } from "@/data/procedures107Complete";
import {
  CORRIDOR_COMPARISON_PACKS,
  FAVORITE_COUNTRIES_STORAGE_KEY,
  mergeCorridorIntoFavorites,
  type CorridorPack,
} from "@/data/corridorComparisonPacks";
import {
  DEFAULT_COMPARISON_PROFILE,
  SHARE_PARAM,
  VISA_TYPE_LABELS,
  documentCount,
  parseSharedIds,
  profileNotes,
  readComparisonProfile,
  readFavoriteIds,
  type ComparisonProfile,
} from "@/data/destinationComparison";
import { setPageSeo } from "@/lib/pageSeo";
import { toast } from "sonner";
import { procedurePagePath } from "@shared/procedurePageRedirects";
import "@/styles/carnetSerie41.css";

const PROFILE_KEY = "3m_candidate_profile";
const BY_ID = new Map(procedures107Complete.map((country) => [country.id, country]));
const KNOWN_IDS = new Set(BY_ID.keys());
const PACK_CODES: Record<CorridorPack["project"], string> = { travail: "TRV", etudes: "ÉTU", visiteur: "VIS" };
const optionLabel = (country: CountryProcedureComplete) => `${country.name} (${VISA_TYPE_LABELS[country.visaType].toLowerCase()})`;
const fieldClass = "mt-1.5 block min-h-11 w-full rounded-lg border border-[#10233f]/25 bg-white px-3 text-base text-slate-900 focus:border-[#0a2b5c] focus:outline-none focus:ring-2 focus:ring-[#0a2b5c]/25 sm:text-sm";

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Navigation privée : la comparaison reste affichée, sans être conservée.
  }
}

/** Critères lus tels quels dans les fiches ; une information absente est dite absente. */
const ROWS: { key: string; label: string; onlyFor?: CountryProcedureComplete["visaType"]; value: (country: CountryProcedureComplete) => React.ReactNode }[] = [
  { key: "type", label: "Type de séjour", value: (country) => VISA_TYPE_LABELS[country.visaType] },
  { key: "delay", label: "Délai indiqué", value: (country) => country.processingTime },
  { key: "cost", label: "Frais indiqués", value: (country) => country.cost },
  { key: "salary", label: "Salaire repère", onlyFor: "travail", value: (country) => (country.visaType === "travail" ? country.minSalary ?? "Non renseigné" : "Sans objet") },
  { key: "documents", label: "Pièces listées", value: (country) => <>{documentCount(country)} <span>pièces</span>, {country.steps.length} <span>étapes</span></> },
  { key: "highlights", label: "Atouts du pays", value: (country) => <ul className="carnet-bullets space-y-1">{country.highlights.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul> },
];

export default function CountryComparisonPage() {
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [profile, setProfile] = useState<ComparisonProfile>(DEFAULT_COMPARISON_PROFILE);
  // Téléphone : deux destinations à la fois, au choix. Sur grand écran, toutes les colonnes sont visibles.
  const [pair, setPair] = useState<[string, string]>(["", ""]);

  useEffect(() => {
    setPageSeo({
      title: "Comparateur de destinations | 3M TRAVEL AGENCY",
      description: "Comparez les délais, les frais et les pièces de plusieurs destinations, côte à côte. Informations indicatives, sans promesse d’admission ou de visa.",
    });
    // Un lien partagé affiche sa sélection sans remplacer les favoris tant que le visiteur ne modifie rien.
    const shared = parseSharedIds(window.location.search, KNOWN_IDS);
    let stored: string | null = null;
    let storedProfile: string | null = null;
    try {
      stored = localStorage.getItem(FAVORITE_COUNTRIES_STORAGE_KEY);
      storedProfile = localStorage.getItem(PROFILE_KEY);
    } catch {
      // Stockage indisponible : on part d'une sélection vide.
    }
    setFavoriteIds(shared.length ? shared : readFavoriteIds(stored));
    setProfile(readComparisonProfile(storedProfile));
  }, []);

  const countries = useMemo(() => favoriteIds.map((id) => BY_ID.get(id)).filter((country): country is CountryProcedureComplete => Boolean(country)), [favoriteIds]);
  const left = countries.find((country) => country.id === pair[0])?.id ?? countries[0]?.id ?? "";
  const right = countries.find((country) => country.id === pair[1] && country.id !== left)?.id ?? countries.find((country) => country.id !== left)?.id ?? "";
  const rows = ROWS.filter((row) => !row.onlyFor || countries.some((country) => country.visaType === row.onlyFor));

  const updateFavorites = (ids: string[]) => {
    setFavoriteIds(ids);
    save(FAVORITE_COUNTRIES_STORAGE_KEY, ids);
  };

  const applyCorridorPack = (pack: CorridorPack) => {
    updateFavorites(mergeCorridorIntoFavorites(favoriteIds, pack));
    if (pack.project !== "visiteur") changeProfile("targetVisa", pack.project);
    window.scrollTo({ top: 0 });
  };

  const changeProfile = <K extends keyof ComparisonProfile>(key: K, value: ComparisonProfile[K]) => {
    const updated = { ...profile, [key]: value };
    setProfile(updated);
    save(PROFILE_KEY, updated);
  };

  const removeFavorite = (country: CountryProcedureComplete) => {
    const previous = favoriteIds;
    updateFavorites(favoriteIds.filter((id) => id !== country.id));
    toast(`${optionLabel(country)} retiré de la comparaison`, { action: { label: "Annuler", onClick: () => updateFavorites(previous) } });
  };

  const share = async () => {
    const url = `${window.location.origin}/procedures/comparaison?${SHARE_PARAM}=${countries.map((country) => country.id).join(",")}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Comparaison de destinations, 3M TRAVEL AGENCY", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Lien de la comparaison copié");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Partage impossible", { description: "Copiez cette adresse : " + url });
    }
  };

  /** Sur téléphone, seules les deux destinations choisies restent affichées, dans l'ordre des deux listes. */
  const columnProps = (id: string) => ({ "data-pair": id === left ? "a" : id === right ? "b" : "off" });

  return (
    <main className="paper-ground px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/procedures" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#0a2b5c] underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux procédures
        </Link>
        <div className="mt-2 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-semibold tracking-tight text-[#0a2b5c] sm:text-4xl">Comparateur de destinations</h1>
            <p className="mt-3 text-base leading-7 text-slate-700">
              Délais, frais et pièces de plusieurs pays, côte à côte. Ces informations viennent de nos fiches : elles sont indicatives et ne disent rien de vos chances d’obtenir un visa, un emploi ou une admission.
            </p>
          </div>
          {countries.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <Link href="/procedures" className="desk-line-action"><Plus className="h-4 w-4" aria-hidden="true" />Ajouter un pays</Link>
              <button type="button" onClick={share} className="desk-line-action" data-testid="comparison-share"><Share2 className="h-4 w-4" aria-hidden="true" />Partager</button>
            </div>
          ) : null}
        </div>

        {countries.length === 0 ? (
          <section className="mt-10" aria-labelledby="corridor-empty-title" data-testid="corridor-comparer-empty">
            <h2 id="corridor-empty-title" className="text-2xl font-semibold text-[#0a2b5c]">Partez d’une sélection</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">Trois comparaisons prêtes. Vous pourrez ensuite ajouter ou retirer des pays avec le cœur de chaque fiche.</p>
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {CORRIDOR_COMPARISON_PACKS.map((pack) => (
                <article key={pack.id} className="compare-pack" data-testid={`corridor-pack-${pack.id}`}>
                  <p className="compare-pack__code" aria-hidden="true">{PACK_CODES[pack.project]}</p>
                  <h3 className="mt-2 text-lg font-bold text-slate-950">{pack.title}</h3>
                  <p className="mt-1 flex-1 text-sm leading-6 text-slate-700">{pack.subtitle}</p>
                  <Button type="button" onClick={() => applyCorridorPack(pack)} className="mt-5 min-h-11 rounded-lg bg-[#0a2b5c] font-bold text-white hover:bg-[#071a36]" data-testid={`corridor-pack-apply-${pack.id}`}>
                    Comparer ces pays
                    <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Link href={pack.hubHref} className="mt-2 inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[#0a2b5c] underline underline-offset-4">
                    {pack.project === "etudes" ? "Tout sur les études" : "Tout sur le travail"}
                  </Link>
                </article>
              ))}
            </div>
            <div className="mt-8 flex flex-col gap-3 border-t border-dashed border-[#10233f]/25 pt-6 sm:flex-row sm:flex-wrap">
              <Link href="/?project=travail#evaluation-multi" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 text-sm font-bold text-white hover:bg-orange-800">
                Évaluer mon profil <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/procedures" className="desk-line-action justify-center">Explorer le catalogue</Link>
              <Link href="/ressources" className="desk-line-action justify-center"><BookOpen className="h-4 w-4" aria-hidden="true" />Guides par pays</Link>
            </div>
          </section>
        ) : (
          <>
            {countries.length > 2 ? (
              <div className="mt-8 grid grid-cols-2 gap-3 md:hidden" data-testid="comparison-pair">
                <label className="text-sm font-semibold text-slate-800">Première
                  <select className={fieldClass} value={left} onChange={(event) => setPair([event.target.value, event.target.value === right ? left : right])}>
                    {countries.map((country) => <option key={country.id} value={country.id}>{country.name} ({VISA_TYPE_LABELS[country.visaType].toLowerCase()})</option>)}
                  </select>
                </label>
                <label className="text-sm font-semibold text-slate-800">Deuxième
                  <select className={fieldClass} value={right} onChange={(event) => setPair([event.target.value === left ? right : left, event.target.value])}>
                    {countries.map((country) => <option key={country.id} value={country.id}>{country.name} ({VISA_TYPE_LABELS[country.visaType].toLowerCase()})</option>)}
                  </select>
                </label>
              </div>
            ) : null}

            <div className="compare-sheet mt-6" tabIndex={0} role="region" aria-label="Tableau de comparaison">
              <table data-testid="comparison-table">
                <thead>
                  <tr>
                    <th scope="col" className="compare-sheet__corner"><span className="sr-only">Critère</span></th>
                    {countries.map((country) => (
                      <th key={country.id} scope="col" {...columnProps(country.id)}>
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="compare-sheet__country">{country.name}</span>
                            <span className="block text-xs font-semibold text-slate-600">{country.region}</span>
                          </span>
                          <button type="button" onClick={() => removeFavorite(country)} aria-label={`Retirer ${optionLabel(country)}`} className="compare-sheet__remove">
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      {countries.map((country) => <td key={country.id} {...columnProps(country.id)}>{row.value(country)}</td>)}
                    </tr>
                  ))}
                  <tr data-testid="comparison-profile-row">
                    <th scope="row">À préparer selon votre profil</th>
                    {countries.map((country) => (
                      <td key={country.id} {...columnProps(country.id)}>
                        <ul className="compare-notes">
                          {profileNotes(profile, country).map((note) => <li key={note.text} data-tone={note.tone}>{note.text}</li>)}
                        </ul>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row"><span className="sr-only">Suite</span></th>
                    {countries.map((country) => (
                      <td key={country.id} {...columnProps(country.id)}>
                        <div className="flex flex-col gap-2">
                          <a href={`/?destination=${country.id}#evaluation-multi`} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-orange-700 px-3 text-center text-sm font-bold text-white hover:bg-orange-800">Évaluer mon profil</a>
                          <a href={procedurePagePath(country.id)} className="desk-line-action justify-center">Voir la fiche</a>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <section className="mt-8" aria-labelledby="comparison-profile-title">
              <h2 id="comparison-profile-title" className="text-xl font-semibold text-[#0a2b5c]">Votre profil</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">Il ajuste la ligne « À préparer selon votre profil ». Il reste sur cet appareil.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="text-sm font-semibold text-slate-800">Type de séjour cherché
                  <select className={fieldClass} value={profile.targetVisa} onChange={(event) => changeProfile("targetVisa", event.target.value as ComparisonProfile["targetVisa"])}>
                    <option value="tous">Tous</option>
                    <option value="travail">Travail</option>
                    <option value="etudes">Études</option>
                    <option value="visiteur">Visite, tourisme</option>
                  </select>
                </label>
                <label className="text-sm font-semibold text-slate-800">Niveau d’études
                  <select className={fieldClass} value={profile.education} onChange={(event) => changeProfile("education", event.target.value as ComparisonProfile["education"])}>
                    <option value="">Non précisé</option>
                    <option value="bac">Baccalauréat</option>
                    <option value="bac_plus_2">Bac +2, BTS, DUT</option>
                    <option value="bac_plus_3">Bac +3, licence</option>
                    <option value="master_phd">Master, doctorat</option>
                  </select>
                </label>
                <label className="text-sm font-semibold text-slate-800">Expérience professionnelle
                  <select className={fieldClass} value={profile.experience} onChange={(event) => changeProfile("experience", event.target.value as ComparisonProfile["experience"])}>
                    <option value="">Non précisée</option>
                    <option value="0_1_ans">Moins d’un an</option>
                    <option value="1_3_ans">1 à 3 ans</option>
                    <option value="3_5_ans">3 à 5 ans</option>
                    <option value="plus_5_ans">Plus de 5 ans</option>
                  </select>
                </label>
              </div>
            </section>

            <p className="mt-8 border-t border-dashed border-[#10233f]/25 pt-5 text-sm leading-6 text-slate-700">
              Pour aller plus loin : <Link href="/travail">travail</Link>, <Link href="/etudes">études</Link>, <Link href="/ressources">guides par pays</Link>.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
