import { Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const TEXT = {
  fr: {
    title: "Mes reçus", intro: "Retrouvez ici les reçus de vos paiements et téléchargez-les à tout moment.",
    download: "Télécharger le reçu", statement: "Relevé de tous mes paiements", error: "Le document n'a pas pu être généré. Réessayez dans un instant.",
    number: "Reçu", dossier: "Dossier", locale: "fr-FR", balance: "Reste à payer",
  },
  en: {
    title: "My receipts", intro: "Find the receipts for your payments here and download them at any time.",
    download: "Download receipt", statement: "Statement of all my payments", error: "The document could not be generated. Please try again in a moment.",
    number: "Receipt", dossier: "File", locale: "en-GB", balance: "Balance due",
  },
} as const;

function saveBase64Pdf(fileName: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url; link.download = fileName; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Espace client : reçus des paiements (frais d'ouverture signés, autres versements) et relevé de paiements, en PDF. Invisible tant qu'il n'y a aucun reçu. */
export function ClientReceipts({ enabled = true }: { enabled?: boolean }) {
  const query = trpc.clientSpace.myReceipts.useQuery(undefined, { enabled, retry: false, staleTime: 60_000 });
  const fail = () => toast.error(TEXT[query.data?.language ?? "fr"].error);
  const receipt = trpc.clientSpace.myReceiptPdf.useMutation({ onSuccess: (result) => saveBase64Pdf(result.fileName, result.pdfBase64), onError: fail });
  const statement = trpc.clientSpace.myStatementPdf.useMutation({ onSuccess: (result) => saveBase64Pdf(result.fileName, result.pdfBase64), onError: fail });
  const data = query.data;
  if (!data || data.dossiers.length === 0) return null;
  const t = TEXT[data.language];
  const busy = receipt.isPending || statement.isPending;
  return (
    <Card className="border border-slate-200 bg-white p-4 shadow-sm sm:p-5" data-testid="client-receipts" aria-labelledby="client-receipts-title">
      <h2 id="client-receipts-title" className="flex items-center gap-2 text-lg font-bold text-slate-950"><FileText className="h-5 w-5 text-blue-700" aria-hidden="true" />{t.title}</h2>
      <p className="mt-1 text-sm text-slate-600">{t.intro}</p>
      {data.dossiers.map((dossier) => (
        <section key={dossier.id} className="mt-4" aria-label={`${t.dossier} ${dossier.dossierNumber}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">{t.dossier} {dossier.dossierNumber}{dossier.destination ? ` · ${dossier.destination}` : ""}</p>
            <Button type="button" size="sm" variant="outline" className="min-h-11 gap-1" disabled={busy} data-testid={`client-statement-${dossier.id}`} onClick={() => statement.mutate({ dossier: dossier.id })}>
              {statement.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}{t.statement}
            </Button>
          </div>
          {dossier.balance && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" data-testid="client-balance">
              <strong>{t.balance} : {Math.round(dossier.balance.amount).toLocaleString(t.locale)} {dossier.balance.currency}</strong>
              {dossier.balance.dueSentence && t.locale === "fr-FR" ? <span className="block text-xs">{dossier.balance.dueSentence}</span> : null}
              {dossier.balance.dueDate && t.locale !== "fr-FR" ? <span className="block text-xs">Due date: {new Date(`${dossier.balance.dueDate}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</span> : null}
            </p>
          )}
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {dossier.receipts.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm" data-testid="client-receipt-item">
                <div>
                  <p className="font-medium text-slate-900">{item.label}</p>
                  {item.refundMention && (
                    <p className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${/NON/.test(item.refundMention) ? "bg-rose-100 text-rose-900" : "bg-emerald-100 text-emerald-900"}`} data-testid="client-receipt-refund">
                      {t.locale.startsWith("en") ? item.refundMention.replace("Remboursable : OUI", "Refundable: YES").replace("Remboursable : NON", "Refundable: NO") : item.refundMention}
                    </p>
                  )}
                  <p className="text-xs text-slate-600">{new Date(item.at).toLocaleDateString(t.locale, { timeZone: "Africa/Douala" })} · {Math.round(item.amount).toLocaleString(t.locale)} {item.currency}{item.receiptNumber ? ` · ${t.number} ${item.receiptNumber}` : ""}</p>
                </div>
                <Button type="button" size="sm" className="min-h-11 gap-1" disabled={busy} data-testid="client-receipt-download" onClick={() => receipt.mutate({ receiptId: item.id })}>
                  {receipt.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}{t.download}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  );
}
