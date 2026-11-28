import { CheckCircle2, Download, Hourglass } from "lucide-react";
import { Card } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

/** Évaluations que l'agence réalise pour le candidat : en préparation, en cours, ou remises (avec téléchargement). */
export default function ClientAgencyEvaluationsCard() {
  const query = trpc.candidateAgencyDeliverables.mine.useQuery(undefined, { staleTime: 60_000, retry: false });
  const items = query.data ?? [];
  if (items.length === 0) return null;
  return (
    <Card className="border-violet-200 bg-white p-5 shadow-sm" data-testid="client-agency-evaluations" role="region" aria-labelledby="client-evals-title">
      <p className="text-xs font-black uppercase tracking-[0.16em] text-violet-700">Réalisé par l'agence pour vous</p>
      <h2 id="client-evals-title" className="mt-1 text-lg font-black text-slate-950">Évaluations de votre dossier</h2>
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item.key} className={`rounded-xl border p-3 text-sm ${item.status === "delivered" ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`} data-status={item.status}>
            <p className="flex items-center gap-2 font-semibold text-slate-950">
              {item.status === "delivered" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Hourglass className="h-4 w-4 text-violet-600" aria-hidden="true" />}
              {item.label}
            </p>
            {item.status === "delivered" ? (
              <>
                <p className="mt-1 text-xs text-emerald-900">Remise le {item.deliveredAt ? new Date(item.deliveredAt).toLocaleDateString("fr-FR", { dateStyle: "long" }) : ""}{item.reference ? ` · réf. ${item.reference}` : ""}. Vous la retrouvez aussi dans l'onglet Documents.</p>
                {item.fileUrl ? <a href={item.fileUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"><Download className="h-3.5 w-3.5" aria-hidden="true" />Télécharger {item.fileName ?? "le document"}</a> : null}
              </>
            ) : (
              <p className="mt-1 text-xs text-slate-600">{item.status === "in_progress" ? "L'agence s'en occupe : vous serez prévenu dès que le document sera disponible." : "L'agence la réalisera à partir de vos pièces."} Pour la réaliser, il lui faut : {item.waitingFor?.join(", ")}.</p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
