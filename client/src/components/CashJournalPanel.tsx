import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { cashJournalCsv, cashJournalPrintHtml, describeCheck, formatAmount, todayLocal } from "@shared/cashJournal";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Journal de caisse d'un jour : reçus (ouverture et autres versements), totaux, contrôle des espèces comptées. Impression et export. */
export default function CashJournalPanel() {
  const [date, setDate] = useState(() => todayLocal());
  const [counted, setCounted] = useState("");
  const countedAmount = counted.trim() === "" ? null : Number(counted.replace(/\s/g, ""));
  const validCount = countedAmount !== null && Number.isFinite(countedAmount) && countedAmount >= 0;
  const query = trpc.adminCandidateManagement.cashJournal.useQuery({ date, countedAmount: validCount ? countedAmount : null, currency: "XAF" }, { staleTime: 30_000, retry: false, placeholderData: (previous) => previous });
  const data = query.data;

  const print = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([cashJournalPrintHtml(date, data)], { type: "text/html;charset=utf-8" }));
    const win = window.open(url, "_blank", "width=900,height=700");
    if (!win) { URL.revokeObjectURL(url); toast.error("Autorisez les pop-ups pour imprimer le journal."); return; }
    const trigger = () => { try { win.print(); } catch { /* ignore */ } window.setTimeout(() => URL.revokeObjectURL(url), 60_000); };
    win.addEventListener?.("load", trigger);
    window.setTimeout(trigger, 400);
  };
  const exportCsv = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([cashJournalCsv(data.lines)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = `journal-de-caisse-${date}.csv`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  return (
    <div className="space-y-3" data-testid="cash-journal">
      <div className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="cash-date">Jour</Label><Input id="cash-date" data-testid="cash-date" type="date" value={date} max={todayLocal()} onChange={(event) => event.target.value && setDate(event.target.value)} className="w-44" /></div>
        <div><Label htmlFor="cash-counted">Espèces comptées en caisse (XAF)</Label><Input id="cash-counted" data-testid="cash-counted" inputMode="numeric" value={counted} onChange={(event) => setCounted(event.target.value.replace(/[^\d\s]/g, ""))} placeholder="Ex. 125 000" className="w-52" /></div>
        <Button type="button" variant="outline" size="sm" className="gap-1" disabled={!data} onClick={print} data-testid="cash-print"><Printer className="h-4 w-4" />Imprimer</Button>
        <Button type="button" variant="outline" size="sm" className="gap-1" disabled={!data} onClick={exportCsv} data-testid="cash-csv"><Download className="h-4 w-4" />Exporter (CSV)</Button>
      </div>
      {query.isLoading ? <p role="status" className="text-sm text-slate-700">Chargement…</p> : query.error ? <p role="alert" className="text-sm text-red-800">Impossible de charger le journal : {query.error.message}</p> : data && (
        <>
          {data.check && <p role="status" data-testid="cash-check" data-status={data.check.status} className={`rounded-lg border p-2 text-sm font-semibold ${data.check.status === "balanced" ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-rose-300 bg-rose-50 text-rose-950"}`}>{describeCheck(data.check)}</p>}
          {data.truncated && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950">Plus de 300 dossiers ce jour : la liste est incomplète, contrôlez avec la liste des paiements.</p>}
          <div className="grid gap-2 sm:grid-cols-3" data-testid="cash-totals">
            {data.totals.length === 0 ? <p className="text-sm text-slate-600 sm:col-span-3" data-testid="cash-empty">Aucun reçu enregistré ce jour.</p> : data.totals.map((total) => (
              <div key={total.currency} className="rounded-lg border border-slate-200 p-2 text-sm"><p className="text-xs uppercase text-slate-500">Total {total.currency}</p><p className="text-lg font-bold" data-testid={`cash-total-${total.currency}`}>{formatAmount(total.total, total.currency)}</p><p className="text-xs text-slate-600">{total.count} reçu(s) · espèces {formatAmount(total.cash, total.currency)}</p></div>
            ))}
          </div>
          {data.unnumbered > 0 && <p className="text-xs text-amber-900" data-testid="cash-unnumbered">{data.unnumbered} reçu(s) pas encore numéroté(s) : le numéro est attribué à la première impression A5 ou au premier envoi du reçu.</p>}
          {data.lines.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full text-left text-xs" data-testid="cash-lines"><thead><tr className="border-b text-slate-600"><th className="py-1 pr-2">Heure</th><th className="pr-2">N° reçu</th><th className="pr-2">Client</th><th className="pr-2">Objet</th><th className="pr-2">Mode</th><th className="pr-2 text-right">Montant</th><th>Agent</th></tr></thead>
              <tbody>{data.lines.map((line) => (
                <tr key={line.key} className="border-b border-slate-100 align-top"><td className="py-1 pr-2 whitespace-nowrap">{new Date(line.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" })}</td><td className="pr-2 font-mono">{line.receiptNumber ?? <span className="text-amber-800">à numéroter</span>}</td><td className="pr-2">{line.fullName}<br /><span className="text-slate-500">{line.dossier}</span></td><td className="pr-2">{line.label}</td><td className="pr-2">{line.method}</td><td className="pr-2 text-right whitespace-nowrap">{formatAmount(line.amount, line.currency)}</td><td>{line.agent}</td></tr>
              ))}</tbody></table></div>
          )}
          {data.voided.length > 0 && <div className="rounded-lg border border-slate-200 p-2 text-xs text-slate-700" data-testid="cash-voided"><p className="font-semibold">Versements annulés ce jour ({data.voided.length})</p><ul className="list-disc pl-4">{data.voided.map((item, index) => <li key={index}>{item.fullName} · {item.dossier} · {formatAmount(item.amount, item.currency)}{item.receiptNumber ? ` · ${item.receiptNumber}` : ""} — {item.reason}</li>)}</ul></div>}
        </>
      )}
    </div>
  );
}
