import "@/styles/carnetSerie36.css";
import { useState } from "react";
import { toast } from "sonner";
import { Check, CreditCard, Download, MessageCircle, Search } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import FlightTravelersForm from "@/components/FlightTravelersForm";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import FlightNotices from "@/components/FlightNotices";
import { BaggageRows, FlightItinerary } from "@/components/FlightItinerary";
import { mergeBaggage } from "@shared/flightItinerary";
import { flightPaymentHref } from "@/lib/flightPaymentLink";
import { downloadPdf } from "@/lib/downloadPdf";
import { trpc } from "@/lib/trpc";
import { flightStatusTone } from "@shared/flightRequestStatus";

const office = COMPANY_PROFILE.offices.cameroon;

/**
 * Suivi d'une réservation de vol SANS compte : référence (reçue par e-mail) + adresse e-mail de la demande. L'e-mail est envoyé
 * en POST, jamais dans l'adresse de la page. Le suivi montre l'état, la prochaine étape, le lien de paiement et le formulaire des passeports.
 */
export default function SuiviVol() {
  const initialRef = typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("ref") ?? "").slice(0, 40);
  const [requestRef, setRequestRef] = useState(initialRef);
  const [email, setEmail] = useState("");
  const [showForm, setShowForm] = useState(false);
  const track = trpc.flightFollowUp.track.useMutation();
  const submitTravelers = trpc.flightFollowUp.trackSubmitTravelers.useMutation({
    onSuccess: (result) => {
      setShowForm(false);
      toast.success(result.warnings.length ? `Passeports enregistrés — à vérifier : ${result.warnings[0]}` : "Passeports enregistrés. L’agence les contrôle avant l’émission.");
      track.mutate({ requestRef: requestRef.trim(), email: email.trim() });
    },
    onError: (error) => toast.error(error.message),
  });
  const travelCard = trpc.flightFollowUp.trackTravelCard.useMutation({
    onSuccess: (card) => { downloadPdf(card.filename, card.pdfBase64); toast.success("Carte de voyage téléchargée."); },
    onError: (error) => toast.error(error.message),
  });
  const result = track.data;
  const whatsappHref = `https://wa.me/${office.whatsappNumber}?text=${encodeURIComponent(`Bonjour 3M TRAVEL AGENCY, je souhaite des nouvelles de ma réservation de vol ${requestRef.trim()}.`)}`;

  return (
    <ServicePageShell
      eyebrow="Vols"
      title="Suivre ma réservation de vol"
      introduction="Sans compte : entrez la référence reçue par e-mail et l’adresse e-mail de votre demande pour voir où en est votre réservation et ce qu’il reste à faire."
      primaryHref="/flights"
      primaryLabel="Rechercher un vol"
      notice="Aucun tarif ni aucune place ne sont garantis avant la confirmation de l’agence, et le billet n’est émis qu’après réception du paiement."
    >
      <ServiceSection title="Retrouver ma demande">
        <form className="grid max-w-xl gap-3" data-testid="track-form" onSubmit={(event) => { event.preventDefault(); setShowForm(false); track.mutate({ requestRef: requestRef.trim(), email: email.trim() }); }}>
          <label className="text-sm font-bold text-slate-800" htmlFor="track-ref">Référence de la demande</label>
          <input id="track-ref" value={requestRef} onChange={(event) => setRequestRef(event.target.value)} placeholder="3M-FL-…" autoComplete="off" maxLength={40} className="h-12 rounded-xl border border-slate-300 px-3 font-mono text-base uppercase" />
          <label className="text-sm font-bold text-slate-800" htmlFor="track-email">Adresse e-mail de la demande</label>
          <input id="track-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={320} className="h-12 rounded-xl border border-slate-300 px-3 text-base" />
          <button type="submit" disabled={track.isPending || requestRef.trim().length < 6 || !email.includes("@")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-black text-white hover:bg-blue-800 disabled:opacity-50" data-testid="track-submit"><Search className="h-4 w-4" aria-hidden="true" />{track.isPending ? "Recherche…" : "Voir ma réservation"}</button>
        </form>
        {track.error && <p role="alert" className="mt-4 max-w-xl rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" data-testid="track-error">{track.error.message}</p>}

        {result && (
          <div className="trip-sheet mt-8 max-w-2xl" data-testid="track-result">
            <div className="trip-sheet__stub">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="trip-sheet__ref">{result.requestRef}</p>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${flightStatusTone(result.status)}`} data-testid="track-status">{result.statusLabel}</span>
            </div>
            <p className="trip-sheet__route">{result.route.split(" → ").map((place, index) => <span key={`${place}-${index}`}>{index > 0 && <span className="font-sans"> → </span>}{place}</span>)}</p>
            {!result.outbound && <p className="mt-1 text-sm text-white/80">{result.departureDate ? `Départ le ${result.departureDate}` : "Date à confirmer"}{result.returnDate ? ` · retour le ${result.returnDate}` : ""}</p>}
            </div>
            <div className="p-5">
            <FlightNotices updates={result.flightUpdates} className="mb-5" />
            {result.outbound && <div className="grid gap-3 text-sm sm:grid-cols-2" data-testid="track-legs">
              {[["Vol aller", result.outbound], ...(result.inbound ? [["Vol retour", result.inbound]] : [])].map(([title, leg]) => {
                const info = leg as NonNullable<typeof result.outbound>;
                return (
                  <div key={String(title)} className="border-dashed border-slate-300 [&+&]:border-t-2 [&+&]:pt-3 sm:[&+&]:border-t-0 sm:[&+&]:pt-0">
                    <p className="text-xs font-black uppercase tracking-wide text-[#8a5a12]">{String(title)}</p>
                    <p className="font-semibold text-slate-900">{info.route}</p>
                    <p className="text-slate-800">{info.when}</p>
                    <p className="text-xs text-slate-600">{info.carrier} · {info.details}</p>
                  </div>
                );
              })}
            </div>}
            {(result.itinerary?.outbound?.segments?.length ?? 0) > 0 && (
              <details className="leg-details" data-testid="track-itinerary">
                <summary>Voir le détail des vols et des bagages</summary>
                <div className="grid gap-5 pt-2 sm:grid-cols-2">
                  <FlightItinerary leg={result.itinerary.outbound!} />
                  {result.itinerary.inbound && <FlightItinerary leg={result.itinerary.inbound} />}
                </div>
                <div className="mt-4"><BaggageRows baggage={mergeBaggage(result.itinerary.outbound?.baggage, result.itinerary.inbound?.baggage, Boolean(result.itinerary.inbound))} /></div>
              </details>
            )}
            {result.timeline && (
              <ol className="itinerary mt-6" aria-label="Avancement de la réservation" data-testid="track-timeline">
                {result.timeline.map((step, index) => (
                  <li key={step.key} className="min-h-8 pt-1.5 text-sm" aria-current={step.state === "current" ? "step" : undefined} data-state={step.state}>
                    <span className="itinerary__stop">{step.state === "done" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}</span>
                    <span className={step.state === "todo" ? "text-slate-600" : "font-semibold text-slate-900"}>{step.label}</span>
                  </li>
                ))}
              </ol>
            )}
            {result.pnrReference && (
              <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950" data-testid="track-pnr">Référence de réservation (PNR) : <span className="font-mono text-base font-black">{result.pnrReference}</span></p>
            )}
            <p className="field-note mt-5 p-4 text-sm leading-6 text-slate-800" data-testid="track-next-step">{result.nextStep}</p>

            {result.cardAvailable && (
              <button type="button" disabled={travelCard.isPending} onClick={() => travelCard.mutate({ requestRef: requestRef.trim(), email: email.trim() })} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] px-4 text-sm font-black text-white hover:bg-[#071a36] disabled:opacity-60 sm:w-auto" data-testid="track-travel-card"><Download className="h-4 w-4" aria-hidden="true" />{travelCard.isPending ? "Préparation…" : "Télécharger ma carte de voyage (PDF)"}</button>
            )}

            {result.payUrl && (
              <div className="mt-5" data-testid="track-payment">
                {result.amountDue && (
                  <div className="border-t-2 border-dashed border-slate-300 pt-4 dark:border-slate-600">
                    <p className="text-sm text-slate-600 dark:text-slate-300">Montant à régler, confirmé par un conseiller</p>
                    <p className="mt-1 text-3xl font-bold tabular-nums text-[#0a2b5c] dark:text-slate-50" data-testid="track-amount">{result.amountDue.toLocaleString("fr-FR")} FCFA</p>
                    {result.quotedTotal && Math.abs(result.amountDue - result.quotedTotal) >= 5 && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300"><span>Tarif relevé à votre demande :</span> {result.quotedTotal.toLocaleString("fr-FR")} FCFA</p>}
                  </div>
                )}
                {result.onlinePaymentStatus === "SUCCESS" ? (
                  <p className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-900" data-testid="track-paid">Votre paiement en ligne est reçu. L’agence prépare l’émission du billet.</p>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {result.onlinePaymentRequestId && (
                      <button type="button" onClick={() => { window.location.href = flightPaymentHref(result.onlinePaymentRequestId!, email); }} className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-orange-700 px-5 text-sm font-black text-white hover:bg-orange-800" data-testid="track-pay-online"><CreditCard className="h-4 w-4" aria-hidden="true" />{result.onlinePaymentStatus === "PENDING" ? "Reprendre ou vérifier mon paiement" : "Payer en ligne"}</button>
                    )}
                    <a href={result.payUrl} className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#0a2b5c]/30 px-4 text-sm font-bold text-[#0a2b5c] hover:bg-[#f4f0e6] dark:border-slate-500 dark:text-slate-100 dark:hover:bg-white/10" data-testid="track-pay">Comment payer autrement</a>
                  </div>
                )}
              </div>
            )}

            {result.travelers.editable && (
              <div className="mt-4 rounded-xl border border-slate-200 p-3" data-testid="track-travelers">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">{result.travelers.complete ? "Passeports renseignés" : `Passeports à renseigner (${result.travelers.provided}/${result.travelers.expected})`}</p>
                  <button type="button" onClick={() => setShowForm((current) => !current)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-black text-slate-800 hover:bg-slate-100" data-testid="track-toggle-travelers">{showForm ? "Fermer" : result.travelers.complete ? "Modifier" : "Renseigner"}</button>
                </div>
                {showForm && <div className="mt-3"><FlightTravelersForm expected={result.travelers.expected} lastTravelDate={result.lastTravelDate} pending={submitTravelers.isPending} onSubmit={(travelers) => submitTravelers.mutate({ requestRef: requestRef.trim(), email: email.trim(), travelers })} /></div>}
              </div>
            )}

            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-emerald-700 underline"><MessageCircle className="h-4 w-4" aria-hidden="true" />Écrire à l’agence sur WhatsApp ({office.whatsappDisplay})</a>
            </div>
          </div>
        )}
      </ServiceSection>
    </ServicePageShell>
  );
}
