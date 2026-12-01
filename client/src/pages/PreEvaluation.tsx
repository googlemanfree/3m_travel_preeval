import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { Button } from "@/components/ui/button";
import { setPageSeo } from "@/lib/pageSeo";
import { CANDIDATE_DESTINATION_OPTIONS } from "@shared/candidateDestinationOptions";
import { QUICK_PROJECTS, QUICK_PROJECT_LABEL, QUICK_SITUATIONS, QUICK_SITUATION_LABEL, quickOrientation, type QuickProject, type QuickSituation } from "@shared/quickOrientation";

const TITLE = "Pré-évaluation en 3 questions | 3M TRAVEL AGENCY";
const DESCRIPTION = "Trois questions, sans compte : destination, projet et situation. Vous obtenez des pistes à examiner, à confirmer avec un conseiller, sans promesse de résultat.";

export default function PreEvaluation() {
  useEffect(() => { setPageSeo({ title: TITLE, description: DESCRIPTION }); }, []);
  const [destination, setDestination] = useState("");
  const [project, setProject] = useState<QuickProject | "">("");
  const [situation, setSituation] = useState<QuickSituation | "">("");
  const [submitted, setSubmitted] = useState(false);
  const names = useMemo(() => CANDIDATE_DESTINATION_OPTIONS.map((option) => option.name).sort((a, b) => a.localeCompare(b, "fr")), []);
  const complete = Boolean(destination && project && situation);
  const result = submitted && complete ? quickOrientation({ destination, project: project as QuickProject, situation: situation as QuickSituation }) : null;
  const select = "h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900";
  return (
    <ServicePageShell eyebrow="Évaluation · Sans compte" title="Pré-évaluation en 3 questions" introduction="Répondez à trois questions pour voir des pistes à examiner. Rien n'est enregistré ni envoyé : le résultat s'affiche sur votre appareil. Pour une évaluation complète avec un conseiller, un compte gratuit est ensuite nécessaire."
      primaryHref="/register" primaryLabel="Créer mon compte gratuit" secondaryHref="/verifier-une-agence" secondaryLabel="Vérifier une agence avant de payer"
      notice="Ce sont des pistes, pas une décision : aucune promesse de visa, d'emploi, d'admission ou de délai.">
      <ServiceSection title="Vos trois réponses">
        <form onSubmit={(event) => { event.preventDefault(); if (complete) setSubmitted(true); }} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-3" data-testid="quick-form">
          <label className="grid gap-1 text-sm font-semibold text-slate-900">1. Pays visé
            <select className={select} value={destination} onChange={(event) => { setDestination(event.target.value); setSubmitted(false); }} data-testid="quick-destination" required>
              <option value="">Choisir…</option>
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold text-slate-900">2. Votre projet
            <select className={select} value={project} onChange={(event) => { setProject(event.target.value as QuickProject); setSubmitted(false); }} data-testid="quick-project" required>
              <option value="">Choisir…</option>
              {QUICK_PROJECTS.map((value) => <option key={value} value={value}>{QUICK_PROJECT_LABEL[value]}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold text-slate-900">3. Votre situation
            <select className={select} value={situation} onChange={(event) => { setSituation(event.target.value as QuickSituation); setSubmitted(false); }} data-testid="quick-situation" required>
              <option value="">Choisir…</option>
              {QUICK_SITUATIONS.map((value) => <option key={value} value={value}>{QUICK_SITUATION_LABEL[value]}</option>)}
            </select>
          </label>
          <div className="md:col-span-3"><Button type="submit" disabled={!complete} data-testid="quick-submit">Voir les pistes</Button></div>
        </form>
      </ServiceSection>
      {result && (
        <ServiceSection title={result.title}>
          <div className="grid gap-4 md:grid-cols-2" data-testid="quick-result">
            <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-5 text-sm leading-6 text-slate-800">
              <p className="font-black text-slate-950">Pistes à examiner</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">{result.leads.map((lead) => <li key={lead}>{lead}</li>)}</ul>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-800 shadow-sm">
              <p className="font-black text-slate-950">À préparer dès maintenant</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">{result.toPrepare.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950 md:col-span-2" data-testid="quick-caveat">{result.caveat}</p>
            <div className="md:col-span-2"><Button asChild data-testid="quick-account"><Link href={result.accountPath}>Créer mon compte gratuit pour l'évaluation complète</Link></Button></div>
          </div>
        </ServiceSection>
      )}
    </ServicePageShell>
  );
}
