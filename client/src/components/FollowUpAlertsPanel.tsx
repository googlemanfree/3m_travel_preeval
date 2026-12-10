import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, GraduationCap, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { buildUniversityRelanceEmail, FOLLOW_UP_DAY_OPTIONS, FOLLOW_UP_KIND_LABELS, mailtoLink, DEFAULT_FOLLOW_UP_DAYS, type FollowUpKind, type UniversityRelanceLanguage } from "@shared/followUpAlerts";
import { trpc } from "@/lib/trpc";
import { getAdminSessionToken } from "@/lib/adminSession";
import { Button } from "@/components/ui/button";
import { useLogRelance, useRelanceLog } from "@/components/CandidateRelance";

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/**
 * Alertes de relance : dossiers bloqués depuis N jours (pièces manquantes, réponse d'université en attente),
 * avec la relance en un clic. Rien ne part sans le clic du conseiller ; chaque relance est notée (« relancé le … par … »)
 * et apparaît dans le journal d'activité du dossier.
 */
export default function FollowUpAlertsPanel() {
  const [open, setOpen] = useState(false);
  const [staleDays, setStaleDays] = useState<number>(DEFAULT_FOLLOW_UP_DAYS);
  const [kind, setKind] = useState<"all" | FollowUpKind>("all");
  const [language, setLanguage] = useState<UniversityRelanceLanguage>("en");
  const query = trpc.followUpAlerts.list.useQuery({ staleDays, origin: window.location.origin }, { staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
  const alerts = query.data?.alerts ?? [];
  const visible = useMemo(() => alerts.filter((alert) => kind === "all" || alert.kind === kind), [alerts, kind]);
  const relanceLog = useRelanceLog(useMemo(() => alerts.map((alert) => alert.relanceKey), [alerts]));
  const logRelance = useLogRelance();
  const emailReminder = trpc.admin.sendCandidate360DocumentReminder.useMutation();
  const total = alerts.length;

  const sendEmail = async (alert: (typeof alerts)[number]) => {
    const sessionToken = getAdminSessionToken();
    if (!sessionToken) { toast.error("Session administrateur requise. Reconnectez-vous."); return; }
    try {
      const result = await emailReminder.mutateAsync({ sessionToken, candidateId: alert.ref });
      logRelance.mutate({ refs: [alert.relanceKey], action: "missing_documents", channel: "email" });
      toast.success(`E-mail de relance envoyé à ${alert.fullName} (${result.count} pièce(s) listée(s)).`);
    } catch (error) {
      toast.error((error as Error)?.message || "L’e-mail de relance n’a pas pu être envoyé.");
    }
  };

  return (
    <section className="mb-6 rounded-lg border border-amber-200 bg-amber-50/60 shadow-sm" data-testid="follow-up-alerts" aria-label="Alertes de relance">
      <button type="button" className="flex w-full items-center justify-between gap-3 p-4 text-left" onClick={() => setOpen((value) => !value)} aria-expanded={open} data-testid="follow-up-alerts-toggle">
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <span>
            <span className="block font-semibold text-slate-950">Alertes de relance</span>
            <span className="block text-sm text-slate-700">
              {query.isLoading ? "Recherche des dossiers bloqués…" : query.isError ? "Alertes indisponibles pour le moment." : total === 0 ? `Aucun dossier bloqué depuis ${staleDays} jours ou plus.` : `${total} dossier(s) sans mouvement depuis ${staleDays} jours ou plus : ${query.data?.counts.missing_documents ?? 0} en attente de pièces, ${query.data?.counts.university_pending ?? 0} en attente d’une université.`}
            </span>
          </span>
        </span>
        {open ? <ChevronUp className="h-5 w-5 text-slate-600" aria-hidden="true" /> : <ChevronDown className="h-5 w-5 text-slate-600" aria-hidden="true" />}
      </button>
      {open && (
        <div className="border-t border-amber-200 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">Sans mouvement depuis</span>
            {FOLLOW_UP_DAY_OPTIONS.map((days) => (
              <Button key={days} type="button" size="sm" variant={staleDays === days ? "default" : "outline"} className="h-8" onClick={() => setStaleDays(days)} aria-pressed={staleDays === days}>{days} j</Button>
            ))}
            <span className="mx-2 h-5 w-px bg-amber-200" aria-hidden="true" />
            {(["all", "missing_documents", "university_pending"] as const).map((value) => (
              <Button key={value} type="button" size="sm" variant={kind === value ? "secondary" : "ghost"} className="h-8" onClick={() => setKind(value)} aria-pressed={kind === value} data-testid={`follow-up-filter-${value}`}>
                {value === "all" ? "Toutes" : FOLLOW_UP_KIND_LABELS[value]} ({value === "all" ? total : query.data?.counts[value] ?? 0})
              </Button>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="rounded-md border border-dashed border-amber-300 bg-white p-3 text-sm text-slate-600">Rien à relancer avec ce filtre.</p>
          ) : (
            <ul className="space-y-2">
              {visible.map((alert) => {
                const last = relanceLog.data?.[alert.relanceKey];
                const email = alert.kind === "university_pending" ? buildUniversityRelanceEmail(alert, language) : null;
                return (
                  <li key={alert.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm" data-testid="follow-up-alert" data-kind={alert.kind}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-950">
                          <a href={`/admin?open=${encodeURIComponent(alert.ref)}`} className="hover:underline">{alert.fullName}</a>
                          <span className="ml-2 text-xs font-normal text-slate-500">{alert.reference}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-700">
                          <span className={`mr-2 inline-block rounded-full px-2 py-0.5 font-semibold ${alert.kind === "university_pending" ? "bg-violet-100 text-violet-900" : "bg-amber-100 text-amber-900"}`}>{FOLLOW_UP_KIND_LABELS[alert.kind]}</span>
                          <span data-testid="follow-up-idle">sans mouvement depuis {alert.idleDays} j</span> · {alert.statusLabel}
                        </p>
                        {alert.kind === "missing_documents" && (
                          <p className="mt-1 text-xs text-slate-700">
                            {alert.missingDocuments.length ? <>Pièces attendues : {alert.missingDocuments.join(", ")}</> : "Pièces attendues : aucune liste dans la checklist du dossier (à compléter dans la fiche 360)."}
                          </p>
                        )}
                        {alert.study && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-700"><GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />{alert.study.institutionName} · {alert.study.programName} · {alert.study.intakeLabel}</p>
                        )}
                        {last && <p className="mt-1 text-[11px] text-slate-600" data-testid="follow-up-last">Relancé le {dateLabel(last.at)}{last.channel === "email" ? " par e-mail" : last.channel === "whatsapp" ? " par WhatsApp" : ""}{last.by ? ` (${last.by})` : ""}</p>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {alert.kind === "missing_documents" && (
                          <>
                            {alert.whatsappHref ? (
                              <a href={alert.whatsappHref} target="_blank" rel="noopener noreferrer" data-testid="follow-up-whatsapp" onClick={() => logRelance.mutate({ refs: [alert.relanceKey], action: "missing_documents", channel: "whatsapp" })} className="inline-flex items-center gap-1 rounded-full bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700">
                                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />WhatsApp
                              </a>
                            ) : <span className="text-xs text-slate-500">Numéro WhatsApp inutilisable</span>}
                            <Button type="button" size="sm" variant="outline" className="h-8" data-testid="follow-up-email" disabled={!alert.canEmail || emailReminder.isPending} title={alert.canEmail ? "Envoie l’e-mail de relance des pièces (et la notification de l’espace candidat)" : "Aucune pièce listée dans la checklist du dossier : relancez par WhatsApp ou ajoutez les pièces dans la fiche 360"} onClick={() => void sendEmail(alert)}>
                              <Mail className="mr-1 h-3.5 w-3.5" aria-hidden="true" />E-mail
                            </Button>
                          </>
                        )}
                        {email && (
                          <>
                            <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setLanguage(language === "en" ? "fr" : "en")} title="Langue du message à l’établissement">{language === "en" ? "EN" : "FR"}</Button>
                            <a href={mailtoLink(alert.institutionEmail, email.subject, email.body)} data-testid="follow-up-university" onClick={() => logRelance.mutate({ refs: [alert.relanceKey], action: "university_pending", channel: "email", journalRef: alert.ref })} className="inline-flex items-center gap-1 rounded-full bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800" title={alert.institutionEmail ? `Ouvre votre messagerie avec le message adressé à ${alert.institutionEmail}` : "Ouvre votre messagerie avec le message prêt : ajoutez l’adresse de l’établissement"}>
                              <Mail className="h-3.5 w-3.5" aria-hidden="true" />Relancer l’université
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-600">Un dossier compte comme bloqué quand ni son statut, ni ses pièces n’ont bougé depuis le nombre de jours choisi. Les relances sont notées dans le journal d’activité du dossier.</p>
        </div>
      )}
    </section>
  );
}
