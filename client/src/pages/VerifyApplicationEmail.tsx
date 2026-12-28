/**
 * Vérification de l'e-mail d'un dossier : le candidat saisit le code à 6 chiffres reçu par e-mail, puis passe au paiement.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AlertCircle, ArrowRight, Loader2, RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { digitalWhatsAppUrl } from "@/lib/companyContacts";
import { OFFICIAL_MAIL_SENDER } from "@/lib/emailDeliveryHelp";
import "@/styles/carnetSerie25.css";
import "@/styles/carnetSerie41.css";

const CODE_LIFETIME_MS = 15 * 60 * 1000;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export default function VerifyApplicationEmail() {
  const [, navigate] = useLocation();
  const [dossierNumber, setDossierNumber] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  /** Heure limite affichée : le serveur reste seul juge de la validité du code. */
  const [deadline, setDeadline] = useState<number | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [resentAt, setResentAt] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const verifyOtp = trpc.application.verifyApplicationOtp.useMutation();
  const resendOtp = trpc.application.resendApplicationOtp.useMutation();

  useEffect(() => {
    const dossier = new URLSearchParams(window.location.search).get("dossier");
    if (!dossier) {
      navigate("/");
      return;
    }
    setDossierNumber(dossier);
    setDeadline(Date.now() + CODE_LIFETIME_MS);
  }, [navigate]);

  // Un seul réveil à l'heure limite, au lieu d'un compte à rebours qui presse le candidat chaque seconde.
  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setTimeout(() => setIsExpired(true), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline]);

  const verify = async (code: string) => {
    if (verifyOtp.isPending) return;
    if (!dossierNumber || code.length !== 6) {
      setError("Entrez les 6 chiffres du code.");
      return;
    }
    setError("");
    try {
      const result = await verifyOtp.mutateAsync({ dossierNumber, otp: code });
      if (result.paymentUrl) window.location.href = result.paymentUrl;
      else navigate(`/payment-success?dossier=${encodeURIComponent(dossierNumber)}&demo=1`);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "La vérification n’a pas abouti. Réessayez.");
      setOtp("");
      inputRef.current?.focus();
    }
  };

  const handleChange = (value: string) => {
    const code = value.replace(/\D/g, "").slice(0, 6);
    setOtp(code);
    setError("");
    // Le sixième chiffre (ou un code collé) lance la vérification.
    if (code.length === 6 && !isExpired) void verify(code);
  };

  const handleResend = async () => {
    if (!dossierNumber) return;
    setError("");
    try {
      await resendOtp.mutateAsync({ dossierNumber });
      const now = Date.now();
      setOtp("");
      setResentAt(now);
      setDeadline(now + CODE_LIFETIME_MS);
      setIsExpired(false);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Le nouveau code n’a pas pu être demandé. Réessayez.");
    }
  };

  const messageId = "otp-message";
  return (
    <main className="paper-ground px-4 py-10 sm:py-14">
      <div className="boarding-pass mx-auto max-w-md" data-testid="application-code-pass">
        <div className="boarding-pass__stub">
          <p className="boarding-pass__code">{dossierNumber || "Dossier"}</p>
          <h1 className="boarding-pass__title">Entrez le code reçu par e-mail</h1>
          <p className="boarding-pass__lead">Il confirme votre adresse avant le règlement de votre dossier.</p>
        </div>

        <form className="px-5 py-6 sm:px-8" onSubmit={(event) => { event.preventDefault(); void verify(otp); }} noValidate>
          <label htmlFor="application-otp" className="block text-center text-sm font-semibold text-slate-800">Code à 6 chiffres</label>
          <input
            ref={inputRef}
            id="application-otp"
            className="code-slots mt-4"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(event) => handleChange(event.target.value)}
            disabled={isExpired}
            readOnly={verifyOtp.isPending}
            aria-invalid={Boolean(error)}
            aria-describedby={messageId}
          />
          <div id={messageId} className="mt-4 min-h-12 text-center text-sm leading-6" aria-live="polite">
            {error ? (
              <p className="flex items-start justify-center gap-2 font-semibold text-red-800"><AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{error}</p>
            ) : isExpired ? (
              <p className="font-semibold text-amber-900">Ce code n’est plus valable. Demandez-en un nouveau.</p>
            ) : (
              <p className="text-slate-700">
                {resentAt ? <><span>Nouveau code demandé à</span> {clock(resentAt)}. <span>Utilisez le dernier e-mail reçu.</span><br /></> : null}
                {deadline ? <><span>Valable au plus tard jusqu’à</span> {clock(deadline)}.</> : null}
              </p>
            )}
          </div>
          <button type="submit" disabled={otp.length !== 6 || isExpired || verifyOtp.isPending} aria-busy={verifyOtp.isPending} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] px-4 text-base font-bold text-white hover:bg-[#071a36] disabled:cursor-not-allowed disabled:opacity-60">
            {verifyOtp.isPending ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Vérification…</> : <>Vérifier et continuer<ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
          </button>
        </form>

        <div className="boarding-pass__perforation" aria-hidden="true" />

        <div className="px-5 py-6 text-sm leading-6 text-slate-700 sm:px-8">
          <p><strong className="text-slate-900">Rien reçu ?</strong> Cherchez un message de {OFFICIAL_MAIL_SENDER}, aussi dans les spams et les promotions.</p>
          <div className="mt-4 grid gap-2">
            <button type="button" onClick={handleResend} disabled={resendOtp.isPending || !dossierNumber} className="desk-line-action justify-center">
              {resendOtp.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              {resendOtp.isPending ? "Demande en cours…" : "Demander un nouveau code"}
            </button>
            <a href={digitalWhatsAppUrl(`Bonjour, je ne reçois pas le code de vérification de mon dossier ${dossierNumber}.`)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center font-semibold text-[#0a2b5c] underline underline-offset-4">Écrire au support sur WhatsApp</a>
          </div>
          <p className="mt-4 text-xs text-slate-600">Ne communiquez ce code à personne. 3M TRAVEL AGENCY ne vous le demandera jamais.</p>
        </div>
      </div>
    </main>
  );
}
