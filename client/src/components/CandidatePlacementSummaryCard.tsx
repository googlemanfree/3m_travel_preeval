import { useMemo, useState } from "react";
import { CheckCircle2, Download, FileText, Send } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { openSummaryPdfFile } from "@/lib/summaryPdfFile";
import { getCandidateToken } from "@/hooks/useCandidateAuth";
import { clientSpacePolling } from "@/lib/clientSpaceSync";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const formatDate = (value: Date | string | null | undefined) =>
  value ? new Date(value).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }) : "";

/**
 * Espace candidat : « Mon dossier traité ». Le candidat voit sa fiche synthèse validée par 3M (la même que celle remise aux recruteurs)
 * et chaque présentation à un employeur ou une agence de placement, sans le nom de l'organisme.
 */
export function CandidatePlacementSummaryCard() {
  const candidateToken = useMemo(() => getCandidateToken(), []);
  const [downloading, setDownloading] = useState<"fr" | "en" | null>(null);
  const utils = trpc.useUtils();
  const query = trpc.placementPortal.getMyPlacementSummary.useQuery(
    { candidateToken: candidateToken ?? "" },
    { enabled: Boolean(candidateToken), retry: false, ...clientSpacePolling() },
  );
  if (!candidateToken || query.isLoading || query.error || !query.data || query.data.state === "none") return null;
  const data = query.data;
  const processed = data.state === "processed";

  const download = async (locale: "fr" | "en") => {
    setDownloading(locale);
    try {
      const file = await utils.placementPortal.downloadMyPlacementSummary.fetch({ candidateToken, locale });
      openSummaryPdfFile(file);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Téléchargement impossible.");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Card className="border-indigo-100 bg-white shadow-sm" data-testid="candidate-placement-summary-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base text-slate-950"><FileText className="h-4 w-4 text-indigo-700" aria-hidden="true" />Mon dossier traité</CardTitle>
          <Badge className={processed ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"} data-testid="candidate-placement-summary-state">
            {processed ? "Traité par 3M" : "En cours de traitement"}
          </Badge>
        </div>
        <CardDescription>
          {processed
            ? `Votre fiche synthèse a été préparée et validée par l’équipe 3M le ${formatDate(data.validatedAt)}. C’est ce document qui est présenté aux employeurs et aux agences de placement.`
            : "L’équipe 3M prépare votre fiche synthèse à partir de votre CV, de votre bilan et des pièces de votre dossier. Elle apparaîtra ici dès sa validation."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        {processed && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" className="border-indigo-200 text-indigo-900" disabled={downloading !== null} onClick={() => void download("fr")} data-testid="candidate-placement-summary-download">
              <Download className="mr-1 h-4 w-4" aria-hidden="true" />{downloading === "fr" ? "Ouverture…" : "Voir ma fiche synthèse (PDF)"}
            </Button>
            <Button type="button" variant="ghost" className="text-indigo-800" disabled={downloading !== null} onClick={() => void download("en")} data-testid="candidate-placement-summary-download-en">
              <Download className="mr-1 h-4 w-4" aria-hidden="true" />{downloading === "en" ? "Préparation…" : "Version anglaise (PDF)"}
            </Button>
            <span className="text-xs text-slate-500">Réf. {data.profileCode} · Vos coordonnées n’y figurent pas : les recruteurs passent par 3M.</span>
          </div>
        )}
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Send className="h-4 w-4 text-indigo-700" aria-hidden="true" />Présentations aux recruteurs</p>
          {data.submissions.length === 0 ? (
            <p className="mt-1 text-sm text-slate-600" data-testid="candidate-placement-no-submission">Votre dossier n’a pas encore été présenté. Vous serez prévenu(e) ici et par e-mail à chaque présentation.</p>
          ) : (
            <ul className="mt-2 space-y-2" data-testid="candidate-placement-submissions">
              {data.submissions.map((submission) => (
                <li key={submission.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2 text-slate-800"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />Présenté à {submission.recipient} le {formatDate(submission.submittedAt)}</span>
                  <Badge variant="outline" className="bg-white">{submission.statusLabel}</Badge>
                </li>
              ))}
            </ul>
          )}
          {(data.downloads ?? []).length > 0 && (
            <ul className="mt-2 space-y-2" data-testid="candidate-placement-downloads">
              {(data.downloads ?? []).map((download) => (
                <li key={download.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
                  <Download className="h-4 w-4 text-indigo-700" aria-hidden="true" />Fiche synthèse téléchargée par {download.recipient} le {formatDate(download.downloadedAt)}, avec l’autorisation de 3M
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
