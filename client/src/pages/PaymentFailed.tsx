import { Link } from "wouter";
import { Home, MessageCircle, RefreshCw } from "lucide-react";
import PaymentFallbackPanel from "@/components/PaymentFallbackPanel";

const CAUSES = [
  { label: "Solde", text: "Solde insuffisant sur le compte Mobile Money ou la carte." },
  { label: "Délai", text: "La confirmation sur le téléphone n’a pas été faite à temps (session expirée)." },
  { label: "Code", text: "Erreur de saisie du code de confirmation de l’opérateur." },
  { label: "Réseau", text: "Coupure temporaire de connexion pendant la transaction." },
];

/** Paiement en ligne non abouti : ton calme, dossier conservé, solutions concrètes (réessayer, payer autrement, écrire à l'agence). */
export default function PaymentFailed() {
  const params = new URLSearchParams(window.location.search);
  const dossierNumber = params.get("dossier") ?? "";

  const whatsappMsg = encodeURIComponent(
    `Bonjour 3M TRAVEL AGENCY, j'ai rencontré un problème lors du paiement de mon dossier.\n\n` +
    `Numéro de dossier : ${dossierNumber}\n\n` +
    `Pouvez-vous m'aider à finaliser le paiement ?`
  );

  return (
    <main className="min-h-screen bg-3m-paper px-4 pb-16 pt-10 sm:pt-14" data-testid="payment-failed">
      <div className="mx-auto max-w-2xl">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="section-kicker">Retour de paiement</p>
            <h1 className="mt-3 text-3xl text-slate-950 sm:text-4xl">Le paiement n’a pas abouti</h1>
          </div>
          <span className="carnet-stamp mt-2" data-tone="failed">Non abouti</span>
        </header>
        <p className="mt-4 text-base leading-7 text-slate-700">
          Votre paiement n’a pas pu être traité. Votre dossier est conservé : vous pouvez réessayer, ou régler autrement avec l’agence.
        </p>
        {dossierNumber && (
          <p className="mt-3 text-sm text-slate-600">Dossier <strong className="font-mono text-slate-900">{dossierNumber}</strong></p>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {/* Orange = l'action principale de la page (règle des boutons) : réessayer. */}
          <Link href="/open-dossier" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-orange-700 px-5 py-3 text-sm font-black text-white hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Réessayer le paiement
          </Link>
          <a href={`https://wa.me/237694292843?text=${whatsappMsg}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-green-700 bg-white px-5 py-3 text-sm font-bold text-green-800 hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2">
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> Aide sur WhatsApp
          </a>
        </div>

        <section className="carnet-paper mt-8 p-5 sm:p-6" aria-labelledby="payment-causes-title">
          <h2 id="payment-causes-title" className="text-xl text-slate-950">Causes les plus fréquentes</h2>
          <dl className="mt-4 text-sm">
            {CAUSES.map((cause) => (
              <div key={cause.label} className="carnet-bordereau__line grid grid-cols-[5.5rem_1fr] gap-3 py-2.5">
                <dt className="text-xs font-black uppercase tracking-[0.14em] text-[#8a5a12]">{cause.label}</dt>
                <dd className="leading-6 text-slate-700">{cause.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="mt-8 text-left">
          <PaymentFallbackPanel reason="failed" reference={dossierNumber} />
        </div>

        <Link href="/" className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700 hover:text-slate-950 hover:underline">
          <Home className="h-4 w-4" aria-hidden="true" /> Retour à l’accueil
        </Link>
      </div>
    </main>
  );
}
