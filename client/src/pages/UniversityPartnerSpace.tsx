import { useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useLanguage } from "@/contexts/LanguageContext";
import "@/styles/carnetSerie39.css";
import "@/styles/carnetSerie41.css";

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
    <main className="min-h-screen paper-ground px-4 py-10 sm:py-14" data-testid="university-partner-space">
      <div className="mx-auto max-w-5xl space-y-5">
        <h1 className="text-3xl font-semibold text-[#0a2b5c]">{t("Suivi de votre établissement", "Your institution’s tracking page")}</h1>

        {space.isLoading && token.length >= 20 ? (
          <div className="max-w-xs text-sm text-slate-700" role="status"><div className="route-loader route-loader--on-light mb-3" aria-hidden="true" />{t("Chargement…", "Loading…")}</div>
        ) : invalid || !data ? (
          <div className="field-note max-w-xl p-5" role="alert" data-testid="university-space-invalid">
            <p className="text-lg font-bold">{t("Lien non valable", "Link not valid")}</p>
            <p className="mt-1 text-sm">{space.error?.message ?? t("Ce lien n’est pas valable. Demandez-en un nouveau à 3M TRAVEL AGENCY.", "This link is not valid. Ask 3M TRAVEL AGENCY for a new one.")}</p>
          </div>
        ) : (
          <>
            <section className="desk-sheet p-5 sm:p-6" data-testid="university-space-request">
              <p className="text-2xl font-semibold text-[#0a2b5c] [font-family:var(--font-display)]">{data.institution?.name ?? data.request.institutionName}</p>
              <p className="text-sm text-slate-600">{data.request.countryName} · {t("demande", "request")} {data.request.reference} · {t("reçue le", "received on")} {day(data.request.createdAt)}</p>
              <p className="mt-2 text-sm"><span className="text-slate-600">{t("Statut de la collaboration", "Partnership status")} : </span><strong className="text-slate-950">{label(data.request.statusLabel)}</strong></p>
              {data.institution && <p className="mt-1 text-xs text-slate-600">{data.institution.published ? (data.institution.partner ? t("Votre établissement est présenté aux candidats comme partenaire.", "Your institution is shown to candidates as a partner.") : t("Votre établissement est publié dans le catalogue (référencé).", "Your institution is published in the catalogue (listed).")) : t("La fiche de votre établissement est en préparation par 3M : elle n’est pas encore visible des candidats.", "Your institution page is being prepared by 3M: candidates cannot see it yet.")}</p>}
              <p className="mt-1 text-xs text-slate-600">{t("Lien valable jusqu’au", "Link valid until")} {day(data.linkExpiresAt)}</p>
            </section>

            <dl className="tally tally--five" data-testid="university-space-kpis">
              {[
                [t("En vérification chez 3M", "Being verified by 3M"), data.overview.inVerification],
                [t("Déposées auprès de vous", "Filed with you"), data.overview.totals.filed],
                [t("Décision attendue", "Awaiting your decision"), data.overview.totals.awaitingDecision],
                [t("Admissions", "Offers"), data.overview.totals.admitted],
                [t("Délai moyen de décision", "Average decision time"), data.overview.averageDecisionDays === null ? "—" : `${data.overview.averageDecisionDays.toLocaleString(locale, { maximumFractionDigits: 1 })} ${t("j", "d")}`],
              ].map(([name, value]) => (
                <div key={String(name)}><dt>{name}</dt><dd className="tally__value">{value}</dd></div>
              ))}
            </dl>

            <section className="desk-sheet p-5 sm:p-6" data-testid="university-space-applications">
              <h2 className="text-xl font-semibold text-[#0a2b5c]">{t("Candidatures déposées par 3M", "Applications filed by 3M")}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">{t("3M vérifie chaque dossier avant de le déposer. Les profils sont anonymisés ; pour toute question sur un candidat, rappelez sa référence 3M à l’équipe.", "3M verifies each file before filing it. Profiles are anonymised; for any question about a candidate, quote the 3M reference to our team.")}</p>
              {data.overview.applications.length === 0 ? (
                <p className="mt-3 text-sm text-slate-700">{t("Aucune candidature déposée pour le moment.", "No application filed yet.")}</p>
              ) : (
                <div className="mt-3">
                  <table className="ledger">
                    <thead><tr>
                      <th scope="col">{t("Référence 3M", "3M reference")}</th>
                      <th scope="col">{t("Candidat", "Candidate")}</th>
                      <th scope="col">{t("Programme · rentrée", "Programme · intake")}</th>
                      <th scope="col">{t("Statut", "Status")}</th>
                      <th scope="col">{t("Déposée le", "Filed on")}</th>
                      <th scope="col">{t("Votre référence", "Your reference")}</th>
                    </tr></thead>
                    <tbody>
                      {data.overview.applications.map((row) => (
                        <tr key={row.code} data-testid={`university-application-${row.code}`}>
                          <td data-label={t("Référence 3M", "3M reference")} className="font-semibold">{row.code}</td>
                          <td data-label={t("Candidat", "Candidate")}><div><p className="font-semibold">{row.identity}</p>{row.nationality && <p className="text-xs text-slate-600">{row.nationality}</p>}</div></td>
                          <td data-label={t("Programme", "Programme")}><div><p>{row.programName}</p><p className="text-xs text-slate-600">{row.intakeLabel}</p></div></td>
                          <td data-label={t("Statut", "Status")} className="font-semibold">{label(row.statusLabel)}</td>
                          <td data-label={t("Déposée le", "Filed on")}>{day(row.filedAt)}</td>
                          <td data-label={t("Votre référence", "Your reference")}>{row.institutionReference ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {data.programs.length > 0 && (
              <section className="desk-sheet p-5 sm:p-6" data-testid="university-space-programs">
                <h2 className="text-xl font-semibold text-[#0a2b5c]">{t("Programmes et rentrées enregistrés par 3M", "Programmes and intakes recorded by 3M")}</h2>
                <ul className="mt-2 space-y-2 text-sm">
                  {data.programs.map((program) => (
                    <li key={program.name} className="desk-row p-3">
                      <p className="font-semibold">{program.name} {!program.published && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">{t("non publié", "not published")}</span>}</p>
                      {program.intakes.length > 0 && <p className="text-xs text-slate-600">{program.intakes.map((intake) => `${intake.label}${intake.published ? "" : ` (${t("non publiée", "not published")})`}`).join(" · ")}</p>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-600">{t("Une information à corriger ? Écrivez à hello@3mtravelagency.com en rappelant la référence de votre demande.", "Something to correct? Write to hello@3mtravelagency.com quoting your request reference.")}</p>
              </section>
            )}

            <p className="field-note p-4 text-sm leading-6">{t("Ce lien est personnel à votre établissement : ne le transférez pas. 3M ne communique jamais le téléphone ni l’e-mail des candidats ; les échanges passent par l’équipe 3M.", "This link is personal to your institution: do not forward it. 3M never shares candidates’ phone numbers or email addresses; communication goes through the 3M team.")}</p>
          </>
        )}
      </div>
    </main>
  );
}
