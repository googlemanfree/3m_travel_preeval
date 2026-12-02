import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

type ReceiptVersion = { amount: number; currency: string; paymentDate: string; paymentMethod: string; paymentReference: string | null; paymentNature?: "total" | "avance" | null; balanceDue?: number | null; refundPolicy?: "refundable" | "non_refundable" | "to_confirm" | null; refundPolicyNote?: string | null; replacedAt: string; replacedBy: string };
type Props = {
  sessionToken: string;
  candidateId: string;
  onRestoreReceipt: (version: ReceiptVersion) => void;
  onRestoreProtocol: (content: string) => void;
};

const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Douala" });

/** Versions précédentes du reçu et du protocole : rien n'est perdu après un « Enregistrer » ; on peut les recharger dans l'éditeur. */
export function AdminDocumentVersions({ sessionToken, candidateId, onRestoreReceipt, onRestoreProtocol }: Props) {
  const query = trpc.adminDocumentDrafts.history.useQuery({ sessionToken, candidateId }, { refetchOnWindowFocus: false, retry: false });
  if (query.isLoading || query.isError || !query.data) return null;
  const { receipts, protocols } = query.data as { receipts: ReceiptVersion[]; protocols: Array<{ content: string; replacedAt: string; replacedBy: string }> };
  if (receipts.length === 0 && protocols.length === 0) return null;
  return (
    <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3 text-sm" data-testid="document-versions">
      <h4 className="mb-1 font-semibold text-slate-800">Versions précédentes</h4>
      <p className="mb-2 text-xs text-slate-600">Chaque « Enregistrer » conserve la version remplacée. « Recharger » la remet dans l'éditeur : enregistrez ensuite pour la rendre active.</p>
      {receipts.length > 0 && (
        <ul className="mb-2 space-y-1" data-testid="receipt-versions">
          {receipts.map((version, index) => (
            <li key={`r${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1">
              <span>Reçu · {Math.round(version.amount).toLocaleString("fr-FR")} {version.currency} · {version.paymentMethod}{version.paymentNature ? ` · ${version.paymentNature === "avance" ? "avance" : "total"}` : ""} <span className="text-xs text-slate-500">— remplacé le {when(version.replacedAt)} par {version.replacedBy}</span></span>
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => { onRestoreReceipt(version); toast.success("Version du reçu rechargée dans l'éditeur"); }}><RotateCcw className="h-3 w-3" />Recharger</Button>
            </li>
          ))}
        </ul>
      )}
      {protocols.length > 0 && (
        <ul className="space-y-1" data-testid="protocol-versions">
          {protocols.map((version, index) => (
            <li key={`p${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1">
              <span>Protocole · {version.content.length.toLocaleString("fr-FR")} caractères <span className="text-xs text-slate-500">— remplacé le {when(version.replacedAt)} par {version.replacedBy}</span></span>
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => { onRestoreProtocol(version.content); toast.success("Version du protocole rechargée dans l'éditeur"); }}><RotateCcw className="h-3 w-3" />Recharger</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
