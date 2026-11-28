import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TARIFF_KINDS, resolveOpeningFee, type TariffEntry } from "@shared/openingFeeTariff";
import { procedureKindLabel } from "@shared/procedureKind";

type Row = { country: string; kind: string; amount: string };

/**
 * Frais d'ouverture par pays et par procédure : l'agence fixe ses propres montants. Le plus précis l'emporte
 * (pays + procédure, puis pays, puis procédure, puis le montant par défaut). Le montant d'un dossier reste ajustable et confirmé par écrit.
 */
export function AdminOpeningFeeTariffs({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const query = trpc.adminPaymentLedger.tariffs.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), refetchOnWindowFocus: false, retry: false });
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [testCountry, setTestCountry] = React.useState("");
  const [testVisa, setTestVisa] = React.useState("Travail");
  React.useEffect(() => {
    if (query.data && rows === null) setRows(query.data.entries.map((entry) => ({ country: entry.country ?? "", kind: entry.kind ?? "", amount: String(entry.amount) })));
  }, [query.data, rows]);
  const save = trpc.adminPaymentLedger.saveTariffs.useMutation({
    onSuccess: (result) => { toast.success("Grille enregistrée", { description: `${result.saved} ligne(s). Elle s'applique aux nouveaux dossiers.` }); void utils.adminPaymentLedger.tariffs.invalidate(); },
    onError: (error) => toast.error("Grille non enregistrée", { description: error.message }),
  });
  if (!rows) return <p className="text-sm text-slate-600">Chargement…</p>;
  const entries: TariffEntry[] = rows.flatMap((row) => (Number(row.amount.replace(/\s/g, "")) > 0 ? [{ country: row.country.trim() || null, kind: (row.kind || null) as TariffEntry["kind"], amount: Number(row.amount.replace(/\s/g, "")) }] : []));
  const test = resolveOpeningFee({ visaType: testVisa, destination: testCountry, tariffs: entries });
  const set = (index: number, patch: Partial<Row>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <div className="space-y-3" data-testid="tariffs-panel">
      <p className="text-sm text-slate-700">Un montant par pays et/ou par procédure. Laissez le pays vide pour « tous pays », la procédure vide pour « toutes procédures ». Sans ligne correspondante, le montant par défaut s'applique.</p>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2" data-testid={`tariff-row-${index}`}>
            <Input className="w-44" placeholder="Pays (ex. Canada)" value={row.country} onChange={(event) => set(index, { country: event.target.value })} aria-label="Pays" />
            <select className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={row.kind} onChange={(event) => set(index, { kind: event.target.value })} aria-label="Procédure">
              <option value="">Toutes procédures</option>
              {TARIFF_KINDS.map((kind) => <option key={kind} value={kind}>{procedureKindLabel(kind)}</option>)}
            </select>
            <Input className="w-36" inputMode="numeric" placeholder="Montant XAF" value={row.amount} onChange={(event) => set(index, { amount: event.target.value.replace(/[^\d\s]/g, "") })} aria-label="Montant en XAF" />
            <Button type="button" size="sm" variant="ghost" onClick={() => setRows(rows.filter((_, i) => i !== index))} aria-label="Supprimer la ligne"><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => setRows([...rows, { country: "", kind: "", amount: "" }])}><Plus className="h-4 w-4" />Ajouter une ligne</Button>
        <Button type="button" size="sm" disabled={save.isPending} data-testid="tariffs-save" onClick={() => save.mutate({ sessionToken, entries: entries.map((entry) => ({ country: entry.country, kind: entry.kind as string | null, amount: entry.amount })) as never })}>Enregistrer la grille</Button>
      </div>
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" data-testid="tariffs-test">
        <p className="font-semibold text-slate-800">Simulation</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Input className="w-44" placeholder="Pays" value={testCountry} onChange={(event) => setTestCountry(event.target.value)} aria-label="Pays à tester" />
          <Input className="w-44" placeholder="Type de visa" value={testVisa} onChange={(event) => setTestVisa(event.target.value)} aria-label="Type de visa à tester" />
          <span data-testid="tariffs-test-result">→ <strong>{test.amount.toLocaleString("fr-FR")} XAF</strong> <span className="text-xs text-slate-600">({test.source === "country_kind" ? "pays + procédure" : test.source === "country" ? "pays" : test.source === "kind" ? "procédure" : "montant par défaut"})</span></span>
        </div>
      </div>
    </div>
  );
}
