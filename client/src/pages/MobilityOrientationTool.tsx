import { scrollBehavior } from "@/lib/motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Compass } from "lucide-react";
import {
  AGES,
  AGE_LABELS,
  AGE_LABELS_EN,
  DIPLOMAS,
  DIPLOMA_LABELS,
  DIPLOMA_LABELS_EN,
  FAMILIES,
  FAMILY_LABELS,
  FAMILY_LABELS_EN,
  FUNDS,
  FUNDS_LABELS,
  FUNDS_LABELS_EN,
  GOALS,
  GOAL_LABELS,
  GOAL_LABELS_EN,
  LANGUAGES,
  LANGUAGE_LABELS,
  LANGUAGE_LABELS_EN,
  READINESS_COPY,
  READINESS_COPY_EN,
  STATUSES,
  STATUS_LABELS,
  STATUS_LABELS_EN,
  TIMELINES,
  TIMELINE_LABELS,
  TIMELINE_LABELS_EN,
  orient,
  type Answers,
  type Goal,
} from "@shared/mobilityOrientation";
import { setPageSeo } from "@/lib/pageSeo";
import { trackEvent } from "@/lib/analytics";
import { ServicePageShell } from "@/components/ServicePageShell";
import { PrintBrandedButton } from "@/components/PrintBrandedButton";
import { useLanguage } from "@/contexts/LanguageContext";

type Draft = Partial<Answers>;

function Choice<T extends string>({ name, legend, options, labels, value, onChange }: { name: string; legend: string; options: readonly T[]; labels: Record<T, string>; value: T | undefined; onChange: (value: T) => void }) {
  return (
    <fieldset className="mt-6">
      <legend className="text-base font-black text-slate-950">{legend}</legend>
      <div className="mt-2 grid gap-2">
        {options.map((option) => (
          <label key={option} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-base ${value === option ? "border-blue-600 bg-blue-50 font-semibold text-blue-950" : "border-slate-300 bg-white text-slate-800"}`}>
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="h-5 w-5 shrink-0" />
            <span>{labels[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Outil gratuit : cinq questions, une famille de parcours, les points d'attention et les premières étapes. Sans compte ni donnée envoyée. */
export default function MobilityOrientationTool() {
  const { language } = useLanguage();
  const en = language === "en";
  const [draft, setDraft] = useState<Draft>({});
  const resultRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setPageSeo({
      title: en ? "Which mobility pathway fits my profile? | 3M TRAVEL AGENCY" : "Quel parcours de mobilité pour mon profil ? | 3M TRAVEL AGENCY",
      description: en
        ? "Five questions to see which route matches your project (work, studies, stay, family, settlement), what to watch and where to start. Free, without an account."
        : "Cinq questions pour savoir quelle voie correspond à votre projet (travail, études, séjour, famille, installation), quels points surveiller et par quoi commencer. Gratuit, sans compte.",
    });
  }, [en]);

  const complete = draft.goal && draft.status && draft.language && draft.timeline && draft.funds ? (draft as Answers) : null;
  const result = useMemo(() => (complete ? orient(complete, en ? "en" : "fr") : null), [complete, en]);
  const readinessCopy = en ? READINESS_COPY_EN : READINESS_COPY;

  useEffect(() => {
    if (!complete) return;
    trackEvent("mobility_orientation_result", { goal: complete.goal });
    resultRef.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: "start" });
  }, [complete?.goal, complete?.status, complete?.language, complete?.timeline, complete?.funds]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Answers>(key: K, value: Answers[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const goal = draft.goal as Goal | undefined;

  return (
    <ServicePageShell
      lang={en ? "en" : "fr"}
      eyebrow={en ? "Free tool" : "Outil gratuit"}
      title={en ? "Which pathway fits my project?" : "Quel parcours pour mon projet ?"}
      introduction={en ? "Answer five questions: you see the family of routes that matches your situation, the points to watch and the first steps. Nothing is sent, and no account is required." : "Répondez à cinq questions : vous voyez la famille de parcours qui correspond à votre situation, les points à surveiller et les premières étapes. Rien n'est envoyé, aucun compte n'est demandé."}
      primaryHref="/#evaluation-multi"
      primaryLabel={en ? "Assess my profile" : "Évaluer mon profil"}
      secondaryHref="/pays"
      secondaryLabel={en ? "Country guides" : "Guides par pays"}
      notice={en ? "General indicative guidance. It does not guarantee a visa or a timeline: only the country’s authority decides. Your 3M TRAVEL AGENCY adviser confirms the route that fits your file." : "Orientation générale et indicative. Elle ne garantit ni l'obtention d'un visa ni un délai : seule l'autorité du pays décide. Votre conseiller 3M TRAVEL AGENCY confirme la voie adaptée à votre dossier."}
    >
      <section className="mx-auto max-w-2xl px-4 py-8 sm:px-6" aria-labelledby="orientation-title" data-testid="mobility-orientation">
        <h2 id="orientation-title" className="flex items-center gap-2 text-xl font-black text-slate-950"><Compass className="h-6 w-6 text-blue-700" aria-hidden="true" />{en ? "Your situation" : "Votre situation"}</h2>

        <Choice name="goal" legend={en ? "1. What is your goal?" : "1. Quel est votre objectif ?"} options={GOALS} labels={en ? GOAL_LABELS_EN : GOAL_LABELS} value={draft.goal} onChange={(value) => setDraft({ goal: value })} />
        {goal ? <Choice name="status" legend={en ? "2. Where are you now?" : "2. Où en êtes-vous ?"} options={STATUSES} labels={en ? STATUS_LABELS_EN[goal] : STATUS_LABELS[goal]} value={draft.status} onChange={(value) => set("status", value)} /> : null}
        {draft.status ? <Choice name="language" legend={en ? "3. Your level in the destination country’s language?" : "3. Votre niveau dans la langue du pays visé ?"} options={LANGUAGES} labels={en ? LANGUAGE_LABELS_EN : LANGUAGE_LABELS} value={draft.language} onChange={(value) => set("language", value)} /> : null}
        {draft.language ? <Choice name="timeline" legend={en ? "4. When do you want to leave?" : "4. Quand souhaitez-vous partir ?"} options={TIMELINES} labels={en ? TIMELINE_LABELS_EN : TIMELINE_LABELS} value={draft.timeline} onChange={(value) => set("timeline", value)} /> : null}
        {draft.timeline ? <Choice name="funds" legend={en ? "5. Your funds for the project?" : "5. Vos fonds pour le projet ?"} options={FUNDS} labels={en ? FUNDS_LABELS_EN : FUNDS_LABELS} value={draft.funds} onChange={(value) => set("funds", value)} /> : null}

        {complete ? (
          <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4" data-testid="orientation-refine">
            <summary className="min-h-11 cursor-pointer text-base font-black text-slate-950">{en ? "Refine my guidance (optional)" : "Affiner mon orientation (facultatif)"}</summary>
            <Choice name="age" legend={en ? "Your age band" : "Votre tranche d'âge"} options={AGES} labels={en ? AGE_LABELS_EN : AGE_LABELS} value={draft.age} onChange={(value) => set("age", value)} />
            <Choice name="diploma" legend={en ? "Your highest diploma" : "Votre plus haut diplôme"} options={DIPLOMAS} labels={en ? DIPLOMA_LABELS_EN : DIPLOMA_LABELS} value={draft.diploma} onChange={(value) => set("diploma", value)} />
            <Choice name="family" legend={en ? "Are you travelling alone?" : "Voyagez-vous seul(e) ?"} options={FAMILIES} labels={en ? FAMILY_LABELS_EN : FAMILY_LABELS} value={draft.family} onChange={(value) => set("family", value)} />
          </details>
        ) : null}

        {result && complete ? (
          <section ref={resultRef} className="mt-8 scroll-mt-24 rounded-2xl border border-blue-200 bg-blue-50/60 p-5" aria-live="polite" aria-labelledby="orientation-result-title" data-testid="orientation-result">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-800">{en ? "Your guidance" : "Votre orientation"}</p>
            <h3 id="orientation-result-title" className="mt-1 text-xl font-black text-slate-950">{result.route.title}</h3>
            <p className="mt-2 text-base leading-7 text-slate-800">{result.route.summary}</p>
            <p className="mt-3 rounded-lg bg-white p-3 text-sm font-semibold text-slate-800" data-testid="orientation-readiness">{readinessCopy[result.readiness]}</p>

            {result.attention.length > 0 ? (
              <div className="mt-4">
                <h4 className="text-base font-black text-slate-950">{en ? "Points to watch" : "Points d'attention"}</h4>
                <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-800">{result.attention.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
            ) : null}

            <div className="mt-4">
              <h4 className="text-base font-black text-slate-950">{en ? "Your first steps" : "Vos premières étapes"}</h4>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-800">{result.steps.map((line) => <li key={line}>{line}</li>)}</ol>
            </div>

            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <Link href="/#evaluation-multi" onClick={() => trackEvent("mobility_orientation_cta", { target: "evaluation" })} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-base font-bold text-white hover:bg-blue-800">{en ? "Assess my profile" : "Évaluer mon profil"}<ArrowRight className="h-5 w-5" aria-hidden="true" /></Link>
              <Link href={en ? "/en/outils/liste-de-pieces" : "/outils/liste-de-pieces"} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-blue-300 bg-white px-4 py-3 text-base font-bold text-blue-900 hover:bg-blue-50">{en ? "Documents to prepare" : "Liste des pièces à préparer"}</Link>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <PrintBrandedButton
                label={en ? "Print my guidance" : "Imprimer mon orientation"}
                build={() => ({
                  title: en ? "My mobility guidance" : "Mon orientation de mobilité",
                  sections: [
                    { title: result.route.title, paragraphs: [result.route.summary, readinessCopy[result.readiness]] },
                    ...(result.attention.length ? [{ title: en ? "Points to watch" : "Points d'attention", bullets: result.attention }] : []),
                    { title: en ? "My first steps" : "Mes premières étapes", steps: result.steps },
                  ],
                  note: en ? "General indicative guidance: it does not guarantee a visa or a timeline. Your adviser confirms the route that fits your file." : "Orientation générale et indicative : elle ne garantit ni l'obtention d'un visa ni un délai. Votre conseiller confirme la voie adaptée à votre dossier.",
                })}
              />
              <button type="button" onClick={() => setDraft({})} className="min-h-11 text-sm font-semibold text-blue-800 underline">{en ? "Start again" : "Recommencer"}</button>
            </div>
          </section>
        ) : null}
      </section>
    </ServicePageShell>
  );
}
