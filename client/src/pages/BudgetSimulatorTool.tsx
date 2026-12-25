import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ServicePageShell } from "@/components/ServicePageShell";
import { PrintBrandedButton } from "@/components/PrintBrandedButton";
import { setPageSeo } from "@/lib/pageSeo";
import { trackEvent } from "@/lib/analytics";
import { useLanguage } from "@/contexts/LanguageContext";
import { BUDGET_CURRENCIES, BUDGET_LINES, computeBudget, formatAmountPlain, formatTotals, type BudgetEntry } from "@shared/budgetSimulator";

const NOTICE = "Ce simulateur ne propose aucun montant : vous saisissez les vôtres, relevés sur les sites officiels et sur vos devis. Il n'additionne que des montants de même devise et ne fait aucune conversion. Il ne garantit ni visa ni délai.";
const NOTICE_EN = "This simulator does not propose any amount: you enter your own, taken from official websites and your quotes. It only adds amounts in the same currency and never converts. It does not guarantee a visa or a timeline.";

const BUDGET_LINES_EN: Record<string, { label: string; help: string }> = {
  visa: { label: "Visa or permit fees", help: "Amount published by the country’s authority, to be taken from its official website." },
  dossier: { label: "File opening and processing fees", help: "Amount confirmed in writing by your adviser before any payment." },
  translation: { label: "Translations, legalisations, apostilles", help: "Depends on the number of documents and the country: ask for a quote." },
  medical: { label: "Medical exams and vaccines", help: "If the country or the project requires them." },
  language: { label: "Language test", help: "If the project requires it: fee of the examination centre." },
  insurance: { label: "Travel or health insurance", help: "Depends on duration and country." },
  ticket: { label: "Flight ticket", help: "One way or return, depending on your project." },
  housing: { label: "Housing on arrival (deposit, first weeks)", help: "Security deposit and first rents." },
  living: { label: "Living costs per month (rent, meals, transport)", help: "Multiplied by the number of months chosen below." },
  funds: { label: "Funds to document (proof of resources)", help: "Amount to present to the authority: it is not spent, but must be available." },
};

/** Simulateur de budget de mobilité : calcul sur l'appareil, rien n'est enregistré ni envoyé. */
export default function BudgetSimulatorTool() {
  const { language } = useLanguage();
  const en = language === "en";
  const [entries, setEntries] = useState<Record<string, BudgetEntry | undefined>>({});
  const [months, setMonths] = useState(3);
  useEffect(() => {
    setPageSeo({
      title: en ? "Mobility budget simulator | 3M TRAVEL AGENCY" : "Simulateur de budget de mobilité | 3M TRAVEL AGENCY",
      description: en
        ? "Estimate the budget of your mobility project with your own amounts: visa, file, translations, ticket, housing, living costs and funds to document. Free, without an account."
        : "Estimez le budget de votre projet de mobilité avec vos propres montants : visa, dossier, traductions, billet, logement, frais de vie et fonds à justifier. Gratuit, sans compte.",
    });
  }, [en]);
  const totals = useMemo(() => computeBudget({ entries, months }), [entries, months]);
  const set = (id: string, patch: Partial<BudgetEntry>) => setEntries((current) => ({ ...current, [id]: { amount: current[id]?.amount ?? 0, currency: current[id]?.currency ?? "XAF", ...patch } }));
  const filled = BUDGET_LINES.filter((line) => Number(entries[line.id]?.amount) > 0);
  const lineCopy = (id: string, fallback: { label: string; help: string }) => (en ? BUDGET_LINES_EN[id] ?? fallback : fallback);

  return (
    <ServicePageShell
      lang={en ? "en" : "fr"}
      eyebrow={en ? "Free tool" : "Outil gratuit"}
      title={en ? "Mobility budget simulator" : "Simulateur de budget de mobilité"}
      introduction={en ? "Enter your own amounts, line by line. The total is calculated on your device: nothing is saved or sent." : "Renseignez vos propres montants, ligne par ligne. Le total se calcule sur votre appareil : rien n'est enregistré ni envoyé."}
      primaryHref="/#evaluation-multi"
      primaryLabel={en ? "Assess my profile" : "Évaluer mon profil"}
      secondaryHref={en ? "/en/outils/liste-de-pieces" : "/outils/liste-de-pieces"}
      secondaryLabel={en ? "Document checklist" : "Liste des pièces"}
      notice={en ? NOTICE_EN : NOTICE}
    >
      <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6" aria-labelledby="budget-title" data-testid="budget-tool">
        <h2 id="budget-title" className="sr-only">{en ? "Your budget" : "Votre budget"}</h2>
        <ul className="space-y-4">
          {BUDGET_LINES.map((line) => {
            const copy = lineCopy(line.id, line);
            return (
            <li key={line.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <label className="block text-sm font-bold text-slate-900" htmlFor={`budget-${line.id}`}>{copy.label}</label>
              <p className="mt-1 text-xs text-slate-600">{copy.help}</p>
              <div className="mt-2 grid grid-cols-[1fr_6.5rem] gap-2">
                <input id={`budget-${line.id}`} type="number" inputMode="decimal" min={0} className="h-12 w-full rounded-lg border border-slate-300 px-3 text-base" value={entries[line.id]?.amount ? String(entries[line.id]?.amount) : ""} onChange={(event) => set(line.id, { amount: Number(event.target.value) })} placeholder={en ? "Amount" : "Montant"} data-testid={`budget-amount-${line.id}`} />
                <select aria-label={`${en ? "Currency" : "Devise"} : ${copy.label}`} className="h-12 rounded-lg border border-slate-300 bg-white px-2 text-base" value={entries[line.id]?.currency ?? "XAF"} onChange={(event) => set(line.id, { currency: event.target.value })}>
                  {BUDGET_CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                </select>
              </div>
              {line.kind === "monthly" && (
                <label className="mt-3 flex items-center gap-3 text-sm text-slate-800">{en ? "Number of months" : "Nombre de mois"}
                  <input type="number" inputMode="numeric" min={1} max={60} className="h-11 w-24 rounded-lg border border-slate-300 px-3" value={months} onChange={(event) => setMonths(Number(event.target.value) || 1)} data-testid="budget-months" />
                </label>
              )}
            </li>
            );
          })}
        </ul>

        <section className="mt-8 rounded-2xl border border-blue-200 bg-blue-50/60 p-5" aria-live="polite" data-testid="budget-result">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-800">{en ? "Your budget" : "Votre budget"}</p>
          <p className="mt-2 text-lg font-black text-slate-950">{en ? "To spend:" : "À dépenser :"} <span data-testid="budget-spend">{formatTotals(totals.spend)}</span></p>
          <p className="mt-1 text-base font-bold text-slate-900">{en ? "To document (not spent):" : "À justifier (non dépensé) :"} <span data-testid="budget-proof">{formatTotals(totals.proof)}</span></p>
          <p className="mt-2 text-xs text-slate-600">{en ? "Currencies are never converted: one total per currency." : "Les devises ne sont jamais converties : un total par devise."}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <PrintBrandedButton
              label={en ? "Print my budget" : "Imprimer mon budget"}
              onPrint={() => trackEvent("budget_simulator_print", { lines: filled.length })}
              build={() => ({
                title: en ? "My mobility budget" : "Mon budget de mobilité",
                intro: en ? "Summary based on the amounts you entered." : "Récapitulatif établi à partir des montants que vous avez saisis.",
                sections: [
                  { title: en ? "Entered items" : "Postes saisis", rows: filled.map((line) => ({ label: `${lineCopy(line.id, line).label}${line.kind === "monthly" ? ` (× ${months} ${en ? "months" : "mois"})` : ""}`, value: formatAmountPlain((entries[line.id]!.amount) * (line.kind === "monthly" ? months : 1), entries[line.id]!.currency) })) },
                  { title: en ? "Totals" : "Totaux", rows: [{ label: en ? "To spend" : "À dépenser", value: formatTotals(totals.spend), strong: true }, { label: en ? "To document (not spent)" : "À justifier (non dépensé)", value: formatTotals(totals.proof), strong: true }] },
                ],
                note: en ? NOTICE_EN : NOTICE,
              })}
            />
            <button type="button" onClick={() => { setEntries({}); setMonths(3); }} className="min-h-11 text-sm font-semibold text-blue-800 underline">{en ? "Clear all" : "Tout effacer"}</button>
          </div>
          <p className="mt-4 text-sm text-slate-700">{en ? <>To confirm the fees for your file, <Link href="/en/contact" className="font-semibold text-blue-800 underline">contact an adviser</Link>: they confirm the amount in writing before any payment.</> : <>Pour confirmer le montant des frais de votre dossier, <Link href="/contact" className="font-semibold text-blue-800 underline">contactez un conseiller</Link> : il vous le confirme par écrit avant tout paiement.</>}</p>
        </section>
      </section>
    </ServicePageShell>
  );
}
