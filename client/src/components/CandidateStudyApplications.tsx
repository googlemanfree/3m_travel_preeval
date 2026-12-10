import { GraduationCap, Inbox } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";
import { MyStudyApplicationsList } from "@/components/StudyOpportunities";

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "");

/**
 * Espace candidat : « Mes candidatures études », toujours visible dès qu'il y a une candidature ou une demande d'admission.
 * Avant, la liste n'apparaissait que dans le panneau « Opportunités » d'un projet d'études vers un pays dont le guide est
 * publié : un candidat qui postulait depuis la page Universités partenaires ne retrouvait pas son suivi dans son espace.
 * Les demandes envoyées SANS compte avec la même adresse e-mail apparaissent aussi, en attendant que le conseiller les suive.
 */
export function CandidateStudyApplications({ enabled }: { enabled: boolean }) {
  const utils = trpc.useUtils();
  const mine = trpc.studyCatalog.myApplications.useQuery(undefined, { enabled, retry: false });
  const requests = trpc.studyCatalog.myAdmissionRequests.useQuery(undefined, { enabled, retry: false });
  const withdraw = trpc.studyCatalog.withdraw.useMutation({
    onSuccess: () => { toast.success("Candidature retirée"); void utils.studyCatalog.myApplications.invalidate(); },
    onError: (error) => toast.error("Retrait impossible", { description: error.message }),
  });
  if (!enabled) return null;
  const applications = mine.data ?? [];
  const pending = requests.data?.requests ?? [];
  const hidden = requests.data && "hiddenCount" in requests.data ? Number(requests.data.hiddenCount ?? 0) : 0;
  if (applications.length === 0 && pending.length === 0 && hidden === 0) return null;

  return (
    <Card className="border border-indigo-200 bg-white p-5 shadow-sm" role="region" aria-labelledby="candidate-study-applications-title" data-testid="candidate-study-applications">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-indigo-100 p-3 text-indigo-800"><GraduationCap className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-800">Études · Admission</p>
          <h3 id="candidate-study-applications-title" className="mt-1 text-lg font-black text-slate-950">Mes candidatures études</h3>
          <p className="mt-1 text-sm text-slate-600">Chaque étape est mise à jour par votre conseiller ; vous êtes prévenu ici et par e-mail. La décision d'admission appartient à l'établissement.</p>
          {applications.length > 0 ? <MyStudyApplicationsList applications={applications} onWithdraw={(applicationId) => withdraw.mutate({ applicationId })} withdrawing={withdraw.isPending} /> : null}
          {pending.length > 0 ? (
            <section className="mt-4" aria-label="Demandes d'admission envoyées sans compte" data-testid="candidate-admission-requests">
              <h4 className="text-sm font-black text-slate-950">Demandes envoyées sans compte</h4>
              <ul className="mt-2 space-y-2">
                {pending.map((item) => (
                  <li key={item.evaluationId} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0"><p className="font-semibold text-slate-900">{item.target}</p><p className="text-xs text-slate-600">Envoyée le {day(item.createdAt)}{item.dossierCode ? ` · référence ${item.dossierCode}` : ""}</p></div>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-700">Reçue par l'agence</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">Votre conseiller examine votre demande puis l'ajoute à vos candidatures suivies : vous verrez alors chaque étape ici.</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {hidden > 0 ? (
            <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" data-testid="candidate-admission-requests-verify">
              <Inbox className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Une demande d'admission envoyée avec votre adresse e-mail attend : confirmez votre adresse e-mail (lien reçu à l'inscription) pour la voir ici.
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
