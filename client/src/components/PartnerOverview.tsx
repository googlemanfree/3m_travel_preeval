import { AlertCircle, BriefcaseBusiness, CalendarClock, ClipboardList, Loader2, RefreshCw, ShieldCheck, UsersRound } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import type { PartnerOverview as Overview } from "@shared/partnerDashboard";

type Target = "profiles" | "needs" | "tracking";

const Tile = ({ label, value, hint, tone, testId }: { label: string; value: string | number; hint?: string; tone?: "action" | "good"; testId?: string }) => (
  <div data-testid={testId} className={`rounded-xl border p-3 ${tone === "action" ? "border-amber-300 bg-amber-50" : tone === "good" ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white"}`}>
    <p className={`text-2xl font-black ${tone === "action" ? "text-amber-900" : tone === "good" ? "text-emerald-800" : "text-slate-900"}`}>{value}</p>
    <p className="text-xs font-semibold text-slate-700">{label}</p>
    {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
  </div>
);

/**
 * Tableau de bord de l'organisation (employeur ou agence de placement) : besoins, profils présentés, décisions attendues, entretiens.
 * Les profils restent anonymes (code profil) : aucune coordonnée de candidat n'est jamais affichée ici.
 */
export function PartnerOverview({ sessionToken, onOpen }: { sessionToken: string; onOpen?: (target: Target) => void }) {
  const { t, language } = useLanguage();
  const query = trpc.partnerDashboard.employerOverview.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, refetchInterval: 5 * 60_000 });
  const data = query.data as (Overview & { organizationType: "placement_partner" | "employer" }) | undefined;
  const label = (value: { fr: string; en: string }) => (language === "en" ? value.en : value.fr);
  const days = (value: number | null) => (value === null ? "—" : `${value.toLocaleString(language === "en" ? "en-GB" : "fr-FR", { maximumFractionDigits: 1 })} ${t("j", "d")}`);
  const dateTime = (value: string | null) => (value ? new Date(value).toLocaleString(language === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—");

  if (query.isLoading) return <p className="flex items-center gap-2 py-4 text-sm text-slate-600" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t("Chargement du tableau de bord…", "Loading dashboard…")}</p>;
  if (query.error || !data) return <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{query.error?.message ?? t("Tableau de bord indisponible.", "Dashboard unavailable.")}</p>;

  const awaiting = data.actions.profilesAwaitingDecision;
  return (
    <div className="space-y-4" data-testid="partner-overview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-black text-slate-950">{t("Tableau de bord de votre organisation", "Your organisation dashboard")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => void query.refetch()} disabled={query.isFetching} aria-label={t("Actualiser", "Refresh")}><RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} aria-hidden="true" /></Button>
      </div>

      {(awaiting > 0 || data.actions.needsAwaitingInfo > 0) && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" data-testid="partner-overview-actions">
          <p className="flex items-center gap-2 font-black"><AlertCircle className="h-4 w-4" aria-hidden="true" />{t("À faire maintenant", "To do now")}</p>
          <ul className="mt-2 space-y-1">
            {awaiting > 0 && <li className="flex flex-wrap items-center gap-2">{t(`${awaiting} profil(s) attendent votre décision.`, `${awaiting} profile(s) awaiting your decision.`)}{onOpen && <button type="button" className="font-bold underline" onClick={() => onOpen(data.submissions.awaitingDecision > 0 ? "profiles" : "needs")}>{t("Voir les profils", "View profiles")}</button>}</li>}
            {data.actions.needsAwaitingInfo > 0 && <li className="flex flex-wrap items-center gap-2">{t(`${data.actions.needsAwaitingInfo} besoin(s) : 3M vous demande des informations complémentaires.`, `${data.actions.needsAwaitingInfo} need(s): 3M is asking for more information.`)}{onOpen && <button type="button" className="font-bold underline" onClick={() => onOpen("needs")}>{t("Ouvrir les besoins", "Open needs")}</button>}</li>}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile testId="partner-overview-needs-open" label={t("Besoins en cours", "Open needs")} value={data.needs.open} hint={t(`${data.needs.total} déposé(s) au total`, `${data.needs.total} submitted in total`)} />
        <Tile testId="partner-overview-presented" label={t("Profils présentés", "Profiles presented")} value={data.submissions.total + data.presentedViaNeeds.presented} hint={data.presentedViaNeeds.preparing > 0 ? t(`${data.presentedViaNeeds.preparing} en préparation par 3M`, `${data.presentedViaNeeds.preparing} being prepared by 3M`) : undefined} />
        <Tile testId="partner-overview-awaiting" label={t("Décisions attendues de vous", "Decisions awaiting you")} value={awaiting} tone={awaiting > 0 ? "action" : undefined} />
        <Tile testId="partner-overview-selected" label={t("Profils retenus", "Profiles selected")} value={data.submissions.selected + data.presentedViaNeeds.selected} tone={data.submissions.selected + data.presentedViaNeeds.selected > 0 ? "good" : undefined} hint={data.submissions.shortlisted ? t(`${data.submissions.shortlisted} présélectionné(s)`, `${data.submissions.shortlisted} shortlisted`) : undefined} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="partner-overview-needs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-black text-slate-950"><ClipboardList className="h-4 w-4 text-indigo-700" aria-hidden="true" />{t("Suivi de vos besoins", "Your needs")}</h3>
          {onOpen && <Button type="button" size="sm" variant="outline" onClick={() => onOpen("needs")}>{t("Déposer ou gérer un besoin", "Submit or manage a need")}</Button>}
        </div>
        {data.needs.rows.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">{t("Aucun besoin déposé pour le moment. Décrivez le poste à pourvoir : 3M l’examine puis vous présente des profils vérifiés.", "No need submitted yet. Describe the position: 3M reviews it, then presents verified profiles.")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3 font-bold">{t("Poste", "Position")}</th>
                <th className="py-2 pr-3 font-bold">{t("Statut", "Status")}</th>
                <th className="py-2 pr-3 font-bold">{t("En préparation", "Being prepared")}</th>
                <th className="py-2 pr-3 font-bold">{t("Présentés", "Presented")}</th>
                <th className="py-2 pr-3 font-bold">{t("À décider", "To decide")}</th>
                <th className="py-2 font-bold">{t("Retenus", "Selected")}</th>
              </tr></thead>
              <tbody>
                {data.needs.rows.map((row) => (
                  <tr key={row.id} className="border-b border-slate-100 last:border-0" data-testid={`partner-overview-need-${row.id}`}>
                    <td className="py-2 pr-3"><p className="font-semibold text-slate-900">{row.title}</p><p className="text-xs text-slate-500">{row.country}</p></td>
                    <td className="py-2 pr-3 text-xs">{label(row.statusLabel)}</td>
                    <td className="py-2 pr-3">{row.preparing}</td>
                    <td className="py-2 pr-3">{row.presented}</td>
                    <td className="py-2 pr-3">{row.awaitingDecision > 0 ? <strong className="text-amber-800">{row.awaitingDecision}</strong> : 0}</td>
                    <td className="py-2">{row.selected}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="partner-overview-submissions">
          <h3 className="flex items-center gap-2 font-black text-slate-950"><UsersRound className="h-4 w-4 text-indigo-700" aria-hidden="true" />{t("Profils transmis par 3M", "Profiles sent by 3M")}</h3>
          {data.submissions.byStatus.length === 0 ? <p className="mt-2 text-sm text-slate-600">{t("Aucun profil transmis pour le moment.", "No profile sent yet.")}</p> : (
            <ul className="mt-2 space-y-1 text-sm">{data.submissions.byStatus.map((row) => <li key={row.status} className="flex justify-between gap-3"><span className="text-slate-700">{label(row.label)}</span><strong>{row.count}</strong></li>)}</ul>
          )}
          <p className="mt-3 text-xs text-slate-500">{t("Votre délai de retour médian", "Your median response time")} : <strong className="text-slate-800">{days(data.submissions.medianResponseDays)}</strong></p>
          {onOpen && data.submissions.total > 0 && <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => onOpen("profiles")}><BriefcaseBusiness className="mr-1 h-4 w-4" aria-hidden="true" />{t("Ouvrir les profils", "Open profiles")}</Button>}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="partner-overview-interviews">
          <h3 className="flex items-center gap-2 font-black text-slate-950"><CalendarClock className="h-4 w-4 text-indigo-700" aria-hidden="true" />{t("Entretiens", "Interviews")}</h3>
          <ul className="mt-2 space-y-1 text-sm">
            <li className="flex justify-between gap-3"><span className="text-slate-700">{t("Demandes en cours de traitement par 3M", "Requests being handled by 3M")}</span><strong>{data.interviews.pending}</strong></li>
            <li className="flex justify-between gap-3"><span className="text-slate-700">{t("Entretiens programmés à venir", "Upcoming scheduled interviews")}</span><strong>{data.interviews.upcoming}</strong></li>
            <li className="flex justify-between gap-3"><span className="text-slate-700">{t("Entretiens réalisés", "Interviews completed")}</span><strong>{data.interviews.done}</strong></li>
          </ul>
          {data.interviews.nextAt && <p className="mt-3 text-xs text-slate-600">{t("Prochain entretien", "Next interview")} : <strong>{dateTime(data.interviews.nextAt)}</strong></p>}
          {onOpen && <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => onOpen("tracking")}>{t("Voir le suivi détaillé", "See detailed follow-up")}</Button>}
        </section>
      </div>

      <p className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{t("Les profils restent anonymes : 3M ne communique jamais le téléphone ni l’e-mail des candidats. Tout contact passe par l’équipe 3M.", "Profiles stay anonymous: 3M never shares candidates’ phone numbers or email addresses. All contact goes through the 3M team.")}</p>
    </div>
  );
}
