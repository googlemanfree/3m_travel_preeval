import React, { type ReactNode } from "react";
import { AlertCircle, CheckCircle, Clock3, Loader } from "lucide-react";
import { Button } from "@/components/ui/button";
import "@/styles/carnetSerie27.css";
import "@/styles/carnetSerie36.css";

/** « unconfirmed » : CinetPay a accepté le paiement, notre serveur ne l'a pas encore confirmé. On propose de revérifier, jamais de repayer. */
/* « resume » : un paiement a été ouvert (page rechargée, guichet fermé) sans réponse connue. On vérifie avant de proposer de repayer. */
export type OnlinePaymentStatus = "idle" | "registering" | "opening" | "waiting" | "verifying" | "resume" | "unconfirmed" | "success" | "failed" | "error";

const BUSY_LABELS: Partial<Record<OnlinePaymentStatus, string>> = {
  registering: "Préparation du paiement…",
  opening: "Ouverture du guichet…",
  waiting: "En attente de votre paiement…",
  verifying: "Vérification du paiement…",
};

type Props = {
  title: string;
  referenceLabel: string;
  reference: string;
  /** Montant déjà formaté ; « À confirmer » tant qu'il n'est pas fixé. */
  amount: string;
  lines: Array<{ label: string; value: string }>;
  status: OnlinePaymentStatus;
  errorMessage: string | null;
  notice?: string | null;
  successMessage: string;
  payLabel: string;
  payDisabled?: boolean;
  onPay: () => void;
  onVerifyAgain: () => void;
  /** Résultat de la dernière vérification, affiché à la place de l'explication (ce n'est pas une erreur). */
  resumeMessage?: string | null;
  /** Le client dit avoir fermé le guichet sans réponse : on repasse à la vérification au lieu de rester bloqué en attente. */
  onLeaveWaiting?: () => void;
};

/** Bordereau de paiement en ligne, commun au dossier et au vol : talon bleu nuit, montant, lignes, puis un seul bouton. */
export function CinetPaySheet({ title, referenceLabel, reference, amount, lines, status, errorMessage, notice, successMessage, payLabel, payDisabled = false, onPay, onVerifyAgain, onLeaveWaiting, resumeMessage = null }: Props) {
  const busyLabel = BUSY_LABELS[status];
  return (
    <section className="trip-sheet" data-testid="online-payment-sheet" data-status={status}>
      <div className="trip-sheet__stub">
        <h1 className="text-2xl font-semibold text-white">{title}</h1>
        <p className="mt-2 text-sm text-slate-200">{referenceLabel} <span className="trip-sheet__ref ml-1">{reference}</span></p>
      </div>
      <div className="p-5 sm:p-7">
        <p className="text-sm text-slate-600 dark:text-slate-300">Montant à payer</p>
        <p className="mt-1 text-3xl font-bold tabular-nums text-[#0a2b5c] dark:text-slate-50">{amount}</p>
        <dl className="mt-4">
          {lines.map((line) => <div key={line.label} className="pay-line"><dt>{line.label}</dt><dd>{line.value}</dd></div>)}
        </dl>

        <div className="mt-4 space-y-3 empty:hidden">
          {errorMessage && status !== "resume" && (
            <p role="alert" className="flex gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{errorMessage}
            </p>
          )}
          {status === "idle" && notice && <p role="status" className="field-note rounded-lg p-4 text-sm font-medium">{notice}</p>}
          {status === "resume" && (
            <p role="status" className="field-note rounded-lg p-4 text-sm leading-6" data-testid="payment-resume">
              <strong>Un paiement a déjà été ouvert pour cette réservation.</strong> <span>{resumeMessage ?? "Si vous l’avez validé sur votre téléphone ou avec votre carte, vérifiez-le d’abord : une confirmation Mobile Money peut prendre quelques minutes."}</span>
            </p>
          )}
          {status === "unconfirmed" && (
            <p role="status" className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" data-testid="payment-unconfirmed">
              <Clock3 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>CinetPay a accepté votre paiement, mais nous ne l’avons pas encore confirmé. <strong>Ne payez pas une seconde fois</strong> : revérifiez dans un instant, ou <a href="/contact" className="underline">écrivez-nous</a> avec votre référence.</span>
            </p>
          )}
          {status === "success" && (
            <p role="status" className="flex gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-900">
              <CheckCircle className="h-5 w-5 shrink-0" aria-hidden="true" />{successMessage}
            </p>
          )}
        </div>

        {status === "resume" ? (
          <div className="mt-6 grid gap-2">
            <Button onClick={onVerifyAgain} className="h-12 w-full bg-[#0a2b5c] font-bold text-white hover:bg-[#071a36]" data-testid="payment-check">Vérifier mon paiement</Button>
            <Button onClick={onPay} disabled={payDisabled} variant="outline" className="h-12 w-full border-slate-300 font-bold" data-testid="payment-restart">Je n’ai rien payé, recommencer</Button>
          </div>
        ) : status === "unconfirmed" ? (
          <Button onClick={onVerifyAgain} className="mt-6 h-12 w-full bg-[#0a2b5c] font-bold text-white hover:bg-[#071a36]">Vérifier à nouveau</Button>
        ) : status !== "success" && (
          <Button onClick={onPay} disabled={payDisabled || Boolean(busyLabel)} aria-busy={Boolean(busyLabel)} className="mt-6 h-12 w-full bg-[#0a2b5c] font-bold text-white hover:bg-[#071a36]">
            {busyLabel ? <><Loader className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />{busyLabel}</> : status === "failed" || status === "error" ? "Réessayer le paiement" : payLabel}
          </Button>
        )}
        {status === "waiting" && onLeaveWaiting && <button type="button" onClick={onLeaveWaiting} className="mx-auto mt-3 flex min-h-11 items-center text-sm font-semibold text-[#0a2b5c] underline underline-offset-4 dark:text-slate-100" data-testid="payment-left">J’ai fermé le guichet</button>}
        {status !== "success" && status !== "unconfirmed" && status !== "resume" && <p className="mt-3 text-center text-xs text-slate-600 dark:text-slate-300">Le paiement s’ouvre dans le guichet sécurisé de CinetPay.</p>}
      </div>
    </section>
  );
}

/** Attente, lien incomplet, référence introuvable ou paiement déjà réglé : même feuille, un seul message. */
export function PaymentPageMessage({ title, children, loading = false }: { title: string; children?: ReactNode; loading?: boolean }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <div className="pay-sheet w-full max-w-md p-8 text-center" role={loading ? "status" : undefined}>
        {loading && <div className="route-loader route-loader--on-light mx-auto mb-5 w-40" aria-hidden="true" />}
        {loading ? <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</p> : <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">{title}</h1>}
        {children && <p className="mt-3 text-sm leading-6 text-slate-700 dark:text-slate-300">{children}</p>}
      </div>
    </main>
  );
}
