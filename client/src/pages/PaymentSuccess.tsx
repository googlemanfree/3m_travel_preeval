import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import PaymentReceipt from "@/components/PaymentReceipt";
import { ArrowRight, Home, MessageCircle } from "lucide-react";
import { DEFAULT_OPENING_FEE_XAF } from "@shared/openingFee";

/** Vérifications automatiques tant que l'opérateur n'a pas confirmé : toutes les 10 s, 30 fois au plus (5 minutes), puis on s'arrête. */
const PENDING_REFRESH_MS = 10_000;
const PENDING_MAX_REFRESHES = 30;

type PaymentState = "paid" | "pending" | "failed" | "unknown";

/**
 * Page de retour après un paiement en ligne. Le prestataire renvoie ici que le paiement ait abouti ou non : la page n'annonce donc
 * « paiement reçu » qu'une fois le statut confirmé côté serveur (webhook ou validation de l'agence), jamais d'office.
 */
export default function PaymentSuccess() {
  const params = new URLSearchParams(window.location.search);
  const dossierNumber = params.get("dossier") ?? "";
  const isDemo = params.get("demo") === "true";

  const { data: application, isLoading } = trpc.application.getApplicationByDossierNumber.useQuery(
    { dossierNumber },
    {
      enabled: !!dossierNumber,
      retry: 1,
      refetchInterval: (query) => {
        const status = query.state.data?.paymentStatus;
        return status === "PENDING" && query.state.dataUpdateCount < PENDING_MAX_REFRESHES ? PENDING_REFRESH_MS : false;
      },
    }
  );

  const state: PaymentState = !application
    ? "unknown"
    : application.paymentStatus === "SUCCESS"
      ? "paid"
      : application.paymentStatus === "FAILED" || application.paymentStatus === "CANCELLED"
        ? "failed"
        : "pending";

  const whatsappMsg = encodeURIComponent(
    `Bonjour 3M TRAVEL AGENCY, je reviens de la page de paiement de mon dossier.\n\n` +
    `Numéro de dossier : ${dossierNumber || "(non affiché)"}\n` +
    (application?.fullName ? `Nom : ${application.fullName}\n` : "") +
    (application?.destination ? `Destination : ${application.destination}\n` : "") +
    `\nPouvez-vous confirmer la réception de mon paiement ?`
  );

  const copy: Record<PaymentState, { stamp: string; tone: string; title: string; lead: string }> = {
    paid: {
      stamp: "Reçu",
      tone: "paid",
      title: "Paiement reçu",
      lead: "Le règlement de vos frais d’ouverture est enregistré sur votre dossier. Votre reçu est ci-dessous.",
    },
    pending: {
      stamp: "En vérification",
      tone: "pending",
      title: "Paiement en cours de vérification",
      lead: "Nous attendons la confirmation de l’opérateur de paiement. Cette page se met à jour toute seule pendant quelques minutes. Si votre compte a été débité, vous n’avez rien à refaire : l’agence vous confirme la réception par e-mail.",
    },
    failed: {
      stamp: "Non abouti",
      tone: "failed",
      title: "Le paiement n’a pas abouti",
      lead: "L’opérateur a refusé ou annulé la transaction. Votre dossier est conservé : vous pouvez réessayer ou régler autrement.",
    },
    unknown: {
      stamp: "À confirmer",
      tone: "pending",
      title: "Retour de paiement",
      lead: dossierNumber
        ? "Nous n’arrivons pas à lire le statut de ce paiement pour le moment. Rien n’est perdu : écrivez-nous avec votre numéro de dossier, l’agence vérifie la réception."
        : "Aucune référence de dossier n’accompagne cette page. Retrouvez le statut de vos paiements dans votre espace candidat, ou écrivez-nous.",
    },
  };
  const current = isDemo && state !== "paid" ? { ...copy.pending, title: "Dossier créé", lead: "Votre dossier a été créé. Procédez au paiement avec un conseiller sur WhatsApp." } : copy[state];

  const nextSteps = state === "paid"
    ? [
        { label: "Vérification par l’agence", text: "Un conseiller rapproche le paiement de votre dossier et vous écrit pour la suite." },
        { label: "Liste des pièces", text: "Vous recevez la liste des documents à préparer (passeport, CV, diplômes selon le projet)." },
        { label: "Dépôt dans votre espace", text: "Vous déposez vos pièces dans votre espace candidat ; chacune est contrôlée." },
        { label: "Suivi", text: "Vous suivez l’avancement de votre dossier étape par étape." },
      ]
    : [
        { label: "Confirmation de l’opérateur", text: "Le statut passe à « reçu » dès que l’opérateur confirme la transaction." },
        { label: "E-mail de l’agence", text: "Vous recevez une confirmation et votre reçu par e-mail." },
        { label: "Liste des pièces", text: "Un conseiller vous indique ensuite les documents à préparer." },
      ];

  return (
    <main className="min-h-screen bg-3m-paper px-4 pb-16 pt-10 sm:pt-14" data-testid="payment-return" data-payment-state={state}>
      <div className="mx-auto max-w-2xl">
        {dossierNumber && isLoading ? (
          <div className="flex flex-col items-center gap-4 py-24 text-center" role="status">
            <div className="route-loader route-loader--on-light" aria-hidden="true" />
            <p className="text-sm text-slate-700">Lecture du statut de votre paiement…</p>
          </div>
        ) : (
          <>
            <header className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="section-kicker">Retour de paiement</p>
                <h1 className="mt-3 text-3xl text-slate-950 sm:text-4xl" data-testid="payment-return-title">{current.title}</h1>
              </div>
              {state !== "paid" && <span className="carnet-stamp mt-2" data-tone={current.tone} data-testid="payment-return-stamp">{current.stamp}</span>}
            </header>
            <p className="mt-4 text-base leading-7 text-slate-700" aria-live="polite">{current.lead}</p>
            {dossierNumber && (
              <p className="mt-3 text-sm text-slate-600">Dossier <strong className="font-mono text-slate-900">{dossierNumber}</strong></p>
            )}

            {state === "paid" && application && (
              <div className="mt-8">
                <PaymentReceipt
                  dossierNumber={dossierNumber}
                  candidateName={application.fullName}
                  email={application.email}
                  destination={application.destination}
                  amount={application.paymentAmount || DEFAULT_OPENING_FEE_XAF}
                  currency={application.paymentCurrency || "XAF"}
                  transactionId={application.paymentTransactionId || "—"}
                  paymentDate={application.paymentDate ? new Date(application.paymentDate) : new Date()}
                  paymentMethod={application.paymentMethod || "Paiement en ligne"}
                />
              </div>
            )}

            {state === "failed" && (
              <p className="field-note mt-6 p-4 text-sm leading-6 text-slate-800">
                Aucun montant n’est enregistré pour cette tentative. Si votre compte a quand même été débité, gardez le SMS de l’opérateur et écrivez-nous avec votre numéro de dossier.{" "}
                <Link href={`/payment-failed?dossier=${encodeURIComponent(dossierNumber)}`} className="carnet-link font-bold">Voir les autres moyens de paiement</Link>
              </p>
            )}

            {state !== "failed" ? (
              <section className="carnet-paper mt-8 p-5 sm:p-6" aria-labelledby="payment-next-title">
                <h2 id="payment-next-title" className="text-xl text-slate-950">La suite</h2>
                <ol className="itinerary mt-5">
                  {nextSteps.map((step, index) => (
                    <li key={step.label} data-state={index === 0 ? "current" : "todo"}>
                      <span className="itinerary__stop" aria-hidden="true">{index + 1}</span>
                      <p className="pt-1 text-sm font-bold text-slate-900">{step.label}</p>
                      <p className="mt-0.5 text-sm leading-6 text-slate-700">{step.text}</p>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link href="/mon-espace" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0a2b5c] px-5 py-3 text-sm font-black text-white hover:bg-[#061a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c] focus-visible:ring-offset-2">
                Mon espace candidat <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href={`https://wa.me/237694292843?text=${whatsappMsg}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-green-700 bg-white px-5 py-3 text-sm font-bold text-green-800 hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2">
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Écrire à l’agence sur WhatsApp
              </a>
              <Link href="/" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-slate-700 hover:text-slate-950 hover:underline">
                <Home className="h-4 w-4" aria-hidden="true" /> Accueil
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
