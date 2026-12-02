import TwoFactorInlineNotice from "@/components/TwoFactorInlineNotice";
import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { closingError, CLOSING_NOTE_MIN } from "@shared/cashClosing";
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
  const utils = trpc.useUtils();
  const [closeNote, setCloseNote] = useState("");
  const closingsQuery = trpc.adminCandidateManagement.cashClosings.useQuery({ date }, { staleTime: 15_000, retry: false });
  const closeDay = trpc.adminCandidateManagement.closeCashDay.useMutation({
    onSuccess: () => { toast.success("Caisse clôturée."); setCloseNote(""); void utils.adminCandidateManagement.cashClosings.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const [seriesYear, setSeriesYear] = useState(() => Number(todayLocal().slice(0, 4)));
  const [seriesOn, setSeriesOn] = useState(false);
  const seriesQuery = trpc.adminCandidateManagement.receiptSeries.useQuery({ year: seriesYear }, { enabled: seriesOn, staleTime: 30_000, retry: false });
  const closedToday = (closingsQuery.data?.closings ?? []).find((closing) => closing.currency === "XAF");
  const expectedCash = data?.totals.find((total) => total.currency === "XAF")?.cash ?? 0;
  const closeProblem = validCount ? closingError({ date, currency: "XAF", expectedCash, counted: countedAmount as number, note: closeNote, receiptCount: 0 }, todayLocal()) : "Saisissez les espèces comptées ci-dessus.";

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
          <section className="space-y-2 rounded-lg border border-slate-200 p-3" aria-label="Clôture de caisse" data-testid="cash-closing">
            <h4 className="text-sm font-bold text-slate-950">Clôture de caisse</h4>
            <TwoFactorInlineNotice action="clôturer la caisse" />
            {closedToday ? (
              <p role="status" data-testid="cash-closed" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-950">
                Journée clôturée par {closedToday.closedBy} le {new Date(closedToday.closedAt).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })} : comptés {formatAmount(closedToday.counted, closedToday.currency)}, attendus {formatAmount(closedToday.expectedCash, closedToday.currency)}, écart {closedToday.difference > 0 ? "+" : ""}{closedToday.difference}.{closedToday.note ? ` Motif : ${closedToday.note}` : ""} Une clôture ne se modifie pas.
              </p>
            ) : (
              <>
                <p className="text-xs text-slate-600">Une fois clôturée, la journée ne se modifie plus. S'il y a un écart entre les espèces comptées et le journal, un motif est obligatoire ({CLOSING_NOTE_MIN} caractères au minimum).</p>
                <Input aria-label="Motif de l'écart" data-testid="cash-close-note" placeholder="Motif de l'écart (seulement s'il y en a un)" value={closeNote} maxLength={500} onChange={(event) => setCloseNote(event.target.value)} />
                <Button type="button" size="sm" disabled={Boolean(closeProblem) || closeDay.isPending} data-testid="cash-close-submit" onClick={() => closeDay.mutate({ date, currency: "XAF", countedAmount: countedAmount as number, note: closeNote || undefined })}>Clôturer la journée</Button>
                {closeProblem && validCount && <p className="text-xs text-amber-900" data-testid="cash-close-problem">{closeProblem}</p>}
              </>
            )}
          </section>
        </>
      )}
      <section className="space-y-2 rounded-lg border border-slate-200 p-3" aria-label="Contrôle de la série des reçus" data-testid="receipt-series">
        <h4 className="text-sm font-bold text-slate-950">Contrôle de la série des reçus</h4>
        <div className="flex flex-wrap items-end gap-2">
          <div><Label htmlFor="series-year">Année</Label><Input id="series-year" type="number" min={2024} max={2100} className="w-28" value={seriesYear} onChange={(event) => setSeriesYear(Number(event.target.value) || seriesYear)} /></div>
          <Button type="button" variant="outline" size="sm" data-testid="receipt-series-check" onClick={() => { setSeriesOn(true); void seriesQuery.refetch(); }}>Vérifier la série</Button>
        </div>
        {seriesOn && seriesQuery.data && (
          <p role="status" data-testid="receipt-series-result" data-status={seriesQuery.data.status} className={`rounded-lg border p-2 text-sm ${seriesQuery.data.status === "gaps" ? "border-red-300 bg-red-50 text-red-950" : "border-emerald-300 bg-emerald-50 text-emerald-950"}`}>
            {seriesQuery.data.status === "empty" ? `Aucun reçu numéroté en ${seriesQuery.data.year}.` : seriesQuery.data.status === "ok" ? `${seriesQuery.data.claimed} numéros attribués en ${seriesQuery.data.year}, sans trou (dernier : n° ${seriesQuery.data.last}).${seriesQuery.data.retired > 0 ? ` ${seriesQuery.data.retired} reçu(s) annulé(s) : leur numéro reste attribué.` : ""}` : `Numéros manquants : ${seriesQuery.data.missing.join(", ")}. À expliquer (reçu perdu ou émis hors système).`}
          </p>
        )}
        {seriesOn && seriesQuery.error && <p role="alert" className="text-sm text-red-800">{seriesQuery.error.message}</p>}
      </section>
    </div>
  );
}
