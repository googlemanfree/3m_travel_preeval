import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import "@/styles/carnetSerie39.css";

const CHECKS = [
  { title: "La page entière", text: "Les quatre coins de la page d’identité sont visibles, sans doigt ni objet posé dessus." },
  { title: "Les deux lignes du bas", text: "Les lignes de code avec les chevrons « < » sont nettes et complètes : elles servent à préremplir votre demande." },
  { title: "La lumière", text: "Lumière du jour, sans flash : aucun reflet sur la photo ni sur le texte. Un scan PDF convient aussi." },
  { title: "La validité", text: "La plupart des pays demandent un passeport valable au moins 6 mois après la date de retour." },
];

/** Aide à la prise de vue du passeport, repliée par défaut : le croquis montre ce qui doit rester dans le cadre. */
export function PassportAssistanceWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();

  return (
    <section className="field-note mb-6" data-testid="passport-guide">
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((open) => !open)}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a2b5c]"
        >
          <span>
            <span className="block text-base font-bold text-slate-900">Réussir la photo de votre passeport</span>
            <span className="mt-0.5 block text-sm font-normal text-slate-600">Quatre points à vérifier avant l’envoi.</span>
          </span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-[#8a5a12] transition-transform duration-200 motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </h3>

      <div id={panelId} hidden={!isOpen}>
        <div className="grid gap-6 border-t border-dashed border-[#10233f]/20 p-4 pt-5 md:grid-cols-[17rem_minmax(0,1fr)] md:items-center">
          <div className="passport-frame mx-auto md:mx-0" aria-hidden="true">
            <span className="passport-frame__corner" />
            <span className="passport-frame__corner" />
            <span className="passport-frame__corner" />
            <span className="passport-frame__corner" />
            <span className="passport-frame__photo" />
            <span className="passport-frame__lines" />
            <span className="passport-frame__mrz">
              {"P<CMRNOM<<PRENOM<<<<<<<<<<<<<<<<<<<<<<<<<<<"}
              <br />
              {"0000000000CMR0000000M0000000<<<<<<<<<<<<<<00"}
            </span>
          </div>
          <dl className="space-y-3 text-sm leading-6">
            {CHECKS.map((check) => (
              <div key={check.title}>
                <dt className="font-bold text-slate-900">{check.title}</dt>
                <dd className="text-slate-700">{check.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
