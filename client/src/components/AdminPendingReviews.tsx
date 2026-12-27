import { useState } from "react";
import { Star } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Avis affichés d'emblée ; les suivants s'ouvrent d'un clic. */
const FIRST_REVIEWS = 3;

/**
 * Avis clients à valider, en tête du tableau de bord : le texte complet se lit sur place et un seul geste le publie.
 * Le geste reste réversible (« Annuler » remet l'avis en attente). Le bloc disparaît quand il n'y a plus rien à valider.
 */
export default function AdminPendingReviews({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const [showAll, setShowAll] = useState(false);
  const pending = trpc.customerReview.getPendingReviews.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, refetchInterval: 60_000 });
  const refresh = () => void utils.customerReview.invalidate();
  const undo = trpc.customerReview.returnToPending.useMutation({ onSuccess: () => toast.success("Avis remis en attente."), onError: (error) => toast.error(error.message), onSettled: refresh });
  const decided = (reviewId: number, message: string) => toast.success(message, { duration: 10_000, action: { label: "Annuler", onClick: () => undo.mutate({ sessionToken, reviewId }) } });
  const approve = trpc.customerReview.approveReview.useMutation({ onError: (error) => toast.error(error.message), onSettled: refresh });
  const reject = trpc.customerReview.rejectReview.useMutation({ onError: (error) => toast.error(error.message), onSettled: refresh });

  const reviews = pending.data ?? [];
  if (!reviews.length) return null;
  const busy = approve.isPending || reject.isPending || undo.isPending;
  const shown = showAll ? reviews : reviews.slice(0, FIRST_REVIEWS);

  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" aria-label="Avis clients à valider" data-testid="avis-a-valider">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-950">{reviews.length} avis client{reviews.length > 1 ? "s" : ""} à valider</h2>
        <Link href="/admin/customer-reviews" className="py-2 text-sm font-semibold text-blue-800 underline underline-offset-4">Tous les avis</Link>
      </div>
      <ul className="divide-y divide-slate-100">
        {shown.map((review) => (
          <li key={review.id} className="flex flex-col gap-3 py-4" data-testid={`avis-${review.id}`}>
            <div className="min-w-0 max-w-3xl space-y-1 text-sm">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-base font-semibold text-slate-950">{review.fullName}</span>
                <span className="flex gap-0.5" role="img" aria-label={`${review.rating} étoiles sur 5`}>{[1, 2, 3, 4, 5].map((value) => <Star key={value} className={`h-4 w-4 ${value <= review.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} aria-hidden="true" />)}</span>
              </p>
              <p className="text-slate-600">{[review.destinationCountry, review.serviceType, new Date(review.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Douala" })].filter(Boolean).join(" · ")}</p>
              <p className="whitespace-pre-line break-words text-base leading-relaxed text-slate-800">{review.reviewText}</p>
            </div>
            {/* Boutons sous le texte, à gauche : l'étiquette de la messagerie flotte à droite. */}
            <div className="flex gap-2">
              <Button type="button" className="min-h-11 flex-1 bg-emerald-700 text-white hover:bg-emerald-800 sm:flex-none" disabled={busy} onClick={() => approve.mutate({ sessionToken, reviewId: review.id }, { onSuccess: () => decided(review.id, "Avis publié sur le site.") })} aria-label={`Approuver et publier l'avis de ${review.fullName}`}>Approuver</Button>
              <Button type="button" variant="outline" className="min-h-11 flex-1 sm:flex-none" disabled={busy} onClick={() => reject.mutate({ sessionToken, reviewId: review.id }, { onSuccess: () => decided(review.id, "Avis écarté, il ne sera pas publié.") })} aria-label={`Ne pas publier l'avis de ${review.fullName}`}>Ne pas publier</Button>
            </div>
          </li>
        ))}
      </ul>
      {reviews.length > FIRST_REVIEWS ? <Button type="button" variant="ghost" size="sm" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>{showAll ? "Réduire la liste" : `Voir les ${reviews.length - FIRST_REVIEWS} autres`}</Button> : null}
    </section>
  );
}
