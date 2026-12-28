import React, { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { PrintBrandedButton } from "@/components/PrintBrandedButton";
import { digitalWhatsAppUrl } from "@/lib/companyContacts";
import "@/styles/carnetSerie25.css";
import "@/styles/carnetSerie41.css";

interface DossierConfirmationData {
  dossierNumber?: string;
  candidateName?: string;
  email?: string;
  destination?: string;
  formula?: string;
}

const STORAGE_KEY = "dossierConfirmation";
const FORMULA_LABELS: Record<string, string> = { integral: "Intégrale", echelonne: "Échelonnée" };
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const NEXT_STEPS = [
  { title: "Confirmez votre e-mail", text: "Ouvrez le message reçu et suivez ses indications." },
  { title: "Échangez avec un conseiller", text: "Il vous écrit sur WhatsApp, en général sous 24 h ouvrées." },
  { title: "Réglez l’ouverture du dossier", text: "Uniquement par le guichet sécurisé du site ou en agence, contre reçu." },
];

/** Lit la confirmation puis la déplace dans l'onglet : actualiser la page ne la perd plus, et rien ne reste sur un appareil partagé. */
function readConfirmation(): DossierConfirmationData | null {
  try {
    const fresh = localStorage.getItem(STORAGE_KEY);
    if (fresh) {
      sessionStorage.setItem(STORAGE_KEY, fresh);
      localStorage.removeItem(STORAGE_KEY);
    }
    const parsed: unknown = JSON.parse(fresh ?? sessionStorage.getItem(STORAGE_KEY) ?? "null");
    return parsed && typeof parsed === "object" && (parsed as DossierConfirmationData).dossierNumber ? (parsed as DossierConfirmationData) : null;
  } catch {
    return null;
  }
}

export default function DossierConfirmation() {
  const [state, setState] = useState<{ ready: boolean; data: DossierConfirmationData | null }>({ ready: false, data: null });
  useEffect(() => setState({ ready: true, data: readConfirmation() }), []);
  const { ready, data } = state;

  if (!ready) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center paper-ground px-4">
        <div className="text-center">
          <div className="route-loader route-loader--on-light mx-auto mb-4 max-w-[12rem]" role="progressbar" aria-label="Chargement en cours"></div>
          <p className="text-slate-700">Chargement…</p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="paper-ground px-4 py-14">
        <div className="mx-auto max-w-lg" data-testid="dossier-confirmation-missing">
          <h1 className="text-3xl font-semibold text-[#0a2b5c]">Aucune confirmation à afficher ici</h1>
          <p className="mt-3 text-base leading-7 text-slate-700">Cette page s’affiche juste après l’ouverture d’un dossier, sur le même appareil. Votre dossier et votre numéro se retrouvent dans votre espace.</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href="/mon-espace?section=dossier" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] px-5 text-sm font-bold text-white hover:bg-[#071a36]">Ouvrir mon espace<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            <Link href="/contact" className="desk-line-action justify-center">Nous contacter</Link>
          </div>
        </div>
      </main>
    );
  }

  const number = data.dossierNumber ?? "";
  const summary = [
    { label: "Candidat", value: data.candidateName },
    { label: "E-mail", value: data.email },
    { label: "Destination", value: data.destination ? capitalize(data.destination) : undefined },
    { label: "Formule", value: data.formula ? FORMULA_LABELS[data.formula] ?? "Selon votre protocole signé" : undefined },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value));

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(number);
      toast.success("Numéro de dossier copié");
    } catch {
      toast.error("Copie impossible", { description: "Sélectionnez le numéro et copiez-le à la main." });
    }
  };

  return (
    <main className="paper-ground px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <div className="boarding-pass" data-testid="dossier-confirmation-pass">
          <div className="boarding-pass__stub">
            <p className="boarding-pass__kicker !mt-0">Numéro de dossier</p>
            <p className="mt-1 whitespace-nowrap text-[clamp(1.6rem,8.5vw,2.75rem)] font-semibold leading-tight tracking-wide text-white [font-family:var(--font-display)] [font-variant-numeric:lining-nums_tabular-nums]" data-testid="dossier-confirmation-number">{number}</p>
            <h1 className="mt-4 text-lg font-semibold !text-white">Votre dossier est enregistré</h1>
            <p className="boarding-pass__lead">Gardez ce numéro : il sert à suivre votre dossier et à nous écrire.</p>
          </div>
          <div className="boarding-pass__perforation" aria-hidden="true" />
          <div className="px-5 py-6 sm:px-8">
            <dl className="divide-y divide-dashed divide-[#10233f]/20 text-sm">
              {summary.map((row) => (
                <div key={row.label} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-slate-600">{row.label}</dt>
                  <dd className="min-w-0 break-words text-right font-semibold text-slate-900">{row.value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={copyNumber} className="desk-line-action"><Copy className="h-4 w-4" aria-hidden="true" />Copier le numéro</button>
              <PrintBrandedButton
                label="Imprimer ou enregistrer en PDF"
                className="desk-line-action"
                build={() => ({
                  title: "Confirmation d’ouverture de dossier",
                  reference: number,
                  sections: [
                    { rows: [{ label: "Numéro de dossier", value: number, strong: true }, ...summary] },
                    { title: "La suite", steps: NEXT_STEPS.map((step) => `${step.title}. ${step.text}`) },
                  ],
                  note: "Ce document confirme l’enregistrement du dossier. Il ne vaut ni reçu de paiement, ni décision de visa.",
                })}
              />
            </div>
          </div>
        </div>

        <h2 className="mt-10 text-2xl font-semibold text-[#0a2b5c]">La suite</h2>
        <ol className="itinerary mt-5">
          {NEXT_STEPS.map((step, index) => (
            <li key={step.title} data-state={index === 0 ? "current" : "todo"}>
              <span className="itinerary__stop" aria-hidden="true">{index + 1}</span>
              <h3 className="font-bold text-slate-950">{step.title}</h3>
              <p className="text-sm leading-6 text-slate-700">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/mon-espace?section=dossier" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] px-5 text-sm font-bold text-white hover:bg-[#071a36]">Suivre mon dossier<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          <a href={digitalWhatsAppUrl(`Bonjour, je confirme l'ouverture de mon dossier ${number}.`)} target="_blank" rel="noopener noreferrer" className="desk-line-action justify-center"><MessageCircle className="h-4 w-4" aria-hidden="true" />Écrire sur WhatsApp</a>
        </div>
      </div>
    </main>
  );
}
