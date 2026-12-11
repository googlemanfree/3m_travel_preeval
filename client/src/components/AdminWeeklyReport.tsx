import { useEffect, useState } from "react";
import { Mail, Send } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";

/** Rapport du lundi : aperçu de la semaine, destinataires, envoi d'essai à soi-même. Aucun envoi automatique tant qu'il n'est pas activé avec au moins une adresse. */
export default function AdminWeeklyReport({ sessionToken }: { sessionToken: string }) {
  const { toast } = useToast();
  const utils = trpc.useUtils();
  const query = trpc.adminWeeklyReport.get.useQuery({ sessionToken }, { enabled: Boolean(sessionToken) });
  const [emails, setEmails] = useState("");
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (query.data) { setEmails(query.data.settings.emails.join(", ")); setEnabled(query.data.settings.enabled); }
  }, [query.data?.settings.emails.join(","), query.data?.settings.enabled]);

  const save = trpc.adminWeeklyReport.saveSettings.useMutation({
    onSuccess: async (settings) => { toast({ title: settings.enabled ? "Rapport du lundi activé" : "Rapport du lundi désactivé", description: settings.enabled ? `${settings.emails.length} destinataire(s).` : undefined }); await utils.adminWeeklyReport.get.invalidate(); },
    onError: (error) => toast({ title: "Enregistrement impossible", description: error.message, variant: "destructive" }),
  });
  const test = trpc.adminWeeklyReport.sendTest.useMutation({
    onSuccess: (result) => toast({ title: "Rapport d'essai envoyé", description: `Vérifiez la boîte de ${result.sentTo}.` }),
    onError: (error) => toast({ title: "Envoi impossible", description: error.message, variant: "destructive" }),
  });

  const parsed = emails.split(/[\s,;]+/).map((item) => item.trim()).filter(Boolean);
  const last = query.data?.settings.lastSentAt;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="admin-weekly-report" aria-label="Rapport hebdomadaire">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold text-slate-950"><Mail className="h-5 w-5 text-blue-700" />Rapport du lundi</h3>
          <p className="text-sm text-slate-600">Chaque lundi matin, un résumé de la semaine part par e-mail : inscriptions par canal, où l’on perd du monde, dossiers en cours, relances, blocages (pièces, passeports, relevés bancaires), e-mails en échec.{last ? ` Dernier envoi : ${new Date(last).toLocaleDateString("fr-FR")}.` : ""}</p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate({ sessionToken })}><Send className="mr-1 h-4 w-4" />M’envoyer ce rapport maintenant</Button>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-2">
          <label className="block text-sm"><span className="font-medium text-slate-800">Destinataires (jusqu’à 10, séparés par des virgules)</span>
            <textarea value={emails} onChange={(event) => setEmails(event.target.value)} rows={2} placeholder="direction@3mtravelagency.com, conseiller@3mtravelagency.com" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 text-sm" />
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />Envoyer automatiquement chaque lundi matin</label>
          <Button type="button" disabled={save.isPending || (enabled && parsed.length === 0)} onClick={() => save.mutate({ sessionToken, enabled, emails: parsed })}>Enregistrer</Button>
          {query.data?.settings.isDefault ? <p className="text-xs text-slate-600" data-testid="weekly-report-default">Réglage par défaut : le rapport part à l’adresse de l’équipe. Modifiez les destinataires puis enregistrez pour en choisir d’autres.</p> : null}
          {enabled && parsed.length === 0 ? <p className="text-xs text-amber-800">Ajoutez au moins une adresse pour activer l’envoi.</p> : null}
        </div>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800" aria-label="Aperçu du rapport">{query.isLoading ? "Chargement…" : query.error ? query.error.message : query.data?.preview}</pre>
      </div>
    </section>
  );
}
