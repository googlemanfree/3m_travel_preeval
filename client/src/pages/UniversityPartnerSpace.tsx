import { useMemo } from "react";
import { Building2, GraduationCap, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useLanguage } from "@/contexts/LanguageContext";

/**
 * Espace de suivi d'un établissement partenaire (lien privé remis par 3M) : état de la demande de partenariat, programmes et rentrées,
 * candidatures déposées par 3M et réponses enregistrées. Les profils sont anonymisés (« prénom + initiale », nationalité) :
 * ni téléphone, ni e-mail, ni adresse. Une candidature encore en vérification chez 3M n'est qu'un compteur.
 */
export default function UniversityPartnerSpace() {
  const { t, language } = useLanguage();
  const token = useMemo(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("token") ?? ""), []);
  const space = trpc.partnerDashboard.universityOverview.useQuery({ token }, { enabled: token.length >= 20, retry: false, refetchOnWindowFocus: false });
  const data = space.data;
  const locale = language === "en" ? "en-GB" : "fr-FR";
  const label = (value: { fr: string; en: string }) => (language === "en" ? value.en : value.fr);
  const day = (value: string | null) => (value ? new Date(value).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) : "—");
  const invalid = token.length < 20 || space.isError;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12" data-testid="university-partner-space">
      <div className="mx-auto max-w-5xl space-y-5">
        <h1 className="flex items-center gap-2 text-2xl font-black text-slate-950"><GraduationCap className="h-6 w-6 text-indigo-700" aria-hidden="true" />{t("Suivi partenaire — établissement", "Partner tracking — institution")}</h1>

        {space.isLoading && token.length >= 20 ? (
          <p className="flex items-center gap-2 text-sm text-slate-600" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t("Chargement…", "Loading…")}</p>
        ) : invalid || !data ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-950" role="alert" data-testid="university-space-invalid">
            <p className="flex items-center gap-2 font-black"><ShieldAlert className="h-5 w-5" aria-hidden="true" />{t("Lien non valable", "Link not valid")}</p>
            <p className="mt-1 text-sm">{space.error?.message ?? t("Ce lien n’est pas valable. Demandez-en un nouveau à 3M TRAVEL AGENCY.", "This link is not valid. Ask 3M TRAVEL AGENCY for a new one.")}</p>
          </div>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5" data-testid="university-space-request">
              <p className="flex items-center gap-2 text-lg font-black text-slate-950"><Building2 className="h-5 w-5 text-indigo-700" aria-hidden="true" />{data.institution?.name ?? data.request.institutionName}</p>
              <p className="text-sm text-slate-600">{data.request.countryName} · {t("demande", "request")} {data.request.reference} · {t("reçue le", "received on")} {day(data.request.createdAt)}</p>
              <p className="mt-2 text-sm"><span className="text-slate-600">{t("Statut de la collaboration", "Partnership status")} : </span><strong className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-indigo-900">{label(data.request.statusLabel)}</strong></p>
              {data.institution && <p className="mt-1 text-xs text-slate-600">{data.institution.published ? (data.institution.partner ? t("Votre établissement est présenté aux candidats comme partenaire.", "Your institution is shown to candidates as a partner.") : t("Votre établissement est publié dans le catalogue (référencé).", "Your institution is published in the catalogue (listed).")) : t("La fiche de votre établissement est en préparation par 3M : elle n’est pas encore visible des candidats.", "Your institution page is being prepared by 3M: candidates cannot see it yet.")}</p>}
              <p className="mt-1 text-xs text-slate-500">{t("Lien valable jusqu’au", "Link valid until")} {day(data.linkExpiresAt)}</p>
            </section>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="university-space-kpis">
              {[
                [t("En vérification chez 3M", "Being verified by 3M"), data.overview.inVerification],
                [t("Déposées auprès de vous", "Filed with you"), data.overview.totals.filed],
                [t("Décision attendue", "Awaiting your decision"), data.overview.totals.awaitingDecision],
                [t("Admissions", "Offers"), data.overview.totals.admitted],
                [t("Délai moyen de décision", "Average decision time"), data.overview.averageDecisionDays === null ? "—" : `${data.overview.averageDecisionDays.toLocaleString(locale, { maximumFractionDigits: 1 })} ${t("j", "d")}`],
              ].map(([name, value]) => (
                <div key={String(name)} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-2xl font-black text-slate-900">{value}</p><p className="text-xs font-semibold text-slate-700">{name}</p></div>
              ))}
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-5" data-testid="university-space-applications">
              <h2 className="font-black text-slate-950">{t("Candidatures déposées par 3M", "Applications filed by 3M")}</h2>
              <p className="text-xs text-slate-500">{t("3M vérifie chaque dossier avant de le déposer. Les profils sont anonymisés ; pour toute question sur un candidat, rappelez sa référence 3M à l’équipe.", "3M verifies each file before filing it. Profiles are anonymised; for any question about a candidate, quote the 3M reference to our team.")}</p>
              {data.overview.applications.length === 0 ? (
                <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{t("Aucune candidature déposée pour le moment.", "No application filed yet.")}</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-bold">{t("Référence 3M", "3M reference")}</th>
                      <th className="py-2 pr-3 font-bold">{t("Candidat", "Candidate")}</th>
                      <th className="py-2 pr-3 font-bold">{t("Programme · rentrée", "Programme · intake")}</th>
                      <th className="py-2 pr-3 font-bold">{t("Statut", "Status")}</th>
                      <th className="py-2 pr-3 font-bold">{t("Déposée le", "Filed on")}</th>
                      <th className="py-2 font-bold">{t("Votre référence", "Your reference")}</th>
                    </tr></thead>
                    <tbody>
                      {data.overview.applications.map((row) => (
                        <tr key={row.code} className="border-b border-slate-100 last:border-0" data-testid={`university-application-${row.code}`}>
                          <td className="py-2 pr-3 font-mono text-xs">{row.code}</td>
                          <td className="py-2 pr-3"><p className="font-semibold">{row.identity}</p>{row.nationality && <p className="text-xs text-slate-500">{row.nationality}</p>}</td>
                          <td className="py-2 pr-3"><p>{row.programName}</p><p className="text-xs text-slate-500">{row.intakeLabel}</p></td>
                          <td className="py-2 pr-3 text-xs font-semibold">{label(row.statusLabel)}</td>
                          <td className="py-2 pr-3 text-xs">{day(row.filedAt)}</td>
                          <td className="py-2 text-xs">{row.institutionReference ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {data.programs.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5" data-testid="university-space-programs">
                <h2 className="font-black text-slate-950">{t("Programmes et rentrées enregistrés par 3M", "Programmes and intakes recorded by 3M")}</h2>
                <ul className="mt-2 space-y-2 text-sm">
                  {data.programs.map((program) => (
                    <li key={program.name} className="rounded-lg border border-slate-100 p-3">
                      <p className="font-semibold">{program.name} {!program.published && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">{t("non publié", "not published")}</span>}</p>
                      {program.intakes.length > 0 && <p className="text-xs text-slate-600">{program.intakes.map((intake) => `${intake.label}${intake.published ? "" : ` (${t("non publiée", "not published")})`}`).join(" · ")}</p>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">{t("Une information à corriger ? Écrivez à hello@3mtravelagency.com en rappelant la référence de votre demande.", "Something to correct? Write to hello@3mtravelagency.com quoting your request reference.")}</p>
              </section>
            )}

            <p className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{t("Ce lien est personnel à votre établissement : ne le transférez pas. 3M ne communique jamais le téléphone ni l’e-mail des candidats ; les échanges passent par l’équipe 3M.", "This link is personal to your institution: do not forward it. 3M never shares candidates’ phone numbers or email addresses; communication goes through the 3M team.")}</p>
          </>
        )}
      </div>
    </main>
  );
}
