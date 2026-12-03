import { Info } from "lucide-react";
import { describeProcedureClarity } from "@shared/procedureClarity";
import { Button } from "@/components/ui/button";

/** Affiché seulement quand la destination ou le type de procédure est encore générique (« autre », « immigration »…). */
export default function ProcedureToConfirmNotice({ destination, procedure, whatsappHref, onEvaluation }: { destination?: string | null; procedure?: string | null; whatsappHref?: string | null; onEvaluation?: () => void }) {
  const clarity = describeProcedureClarity(destination, procedure);
  if (!clarity.needsConfirmation || !clarity.notice) return null;
  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="status" aria-label="Procédure à confirmer" data-testid="procedure-to-confirm">
      <p className="flex items-center gap-2 font-black"><Info className="h-4 w-4" aria-hidden="true" />Procédure à confirmer : {clarity.destinationLabel} · {clarity.procedureLabel}</p>
      <p className="mt-1 leading-6">{clarity.notice}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {onEvaluation && <Button type="button" size="sm" className="h-10" onClick={onEvaluation}>Préciser mon projet</Button>}
        {whatsappHref && <Button asChild size="sm" variant="outline" className="h-10 bg-white"><a href={whatsappHref} target="_blank" rel="noopener noreferrer">Écrire à mon conseiller</a></Button>}
      </div>
    </section>
  );
}
