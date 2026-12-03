import { CalendarClock } from "lucide-react";
import { formatSlotLabel } from "@shared/consultationSlots";
import { trpc } from "@/lib/trpc";

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const dayLabel = (date: string) => { const d = new Date(`${date}T00:00:00Z`); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

/** Choix facultatif d'un créneau de rendez-vous (affiché seulement si l'agence a activé la prise de rendez-vous et qu'il reste des créneaux). */
export default function ConsultationSlotPicker({ value, onChange }: { value: string; onChange: (startsAt: string) => void }) {
  const query = trpc.consultationRequest.slots.useQuery(undefined, { staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
  const data = query.data;
  if (!data?.enabled || data.slots.length === 0) return null;
  const days = Array.from(new Set(data.slots.map((slot) => slot.date)));
  return (
    <fieldset className="space-y-3 rounded-xl border border-blue-100 bg-white p-4" data-testid="consultation-slot-picker">
      <legend className="flex items-center gap-2 px-1 text-sm font-bold text-slate-950"><CalendarClock className="h-4 w-4 text-blue-700" aria-hidden="true" />Choisir un créneau de rendez-vous (facultatif)</legend>
      <p className="text-xs text-slate-600">Heure du Cameroun. Sans créneau, un conseiller vous recontacte dès que possible (objectif : 24 à 48 h ouvrées, sans engagement ferme). Vous recevrez une confirmation avec un fichier pour votre agenda, puis un rappel la veille.</p>
      <div className="space-y-2">
        {days.map((date) => (
          <div key={date}>
            <p className="text-xs font-semibold capitalize text-slate-800">{dayLabel(date)}</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {data.slots.filter((slot) => slot.date === date).map((slot) => {
                const selected = value === slot.startsAt;
                return (
                  <button key={slot.startsAt} type="button" aria-pressed={selected} onClick={() => onChange(selected ? "" : slot.startsAt)} data-testid="consultation-slot"
                    className={`min-h-10 rounded-lg border px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${selected ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-900 hover:bg-blue-50"}`}>
                    {slot.time}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {value && <p className="text-sm font-semibold text-emerald-800" data-testid="consultation-slot-chosen">Créneau choisi : {formatSlotLabel(value, data.utcOffsetMinutes)}</p>}
    </fieldset>
  );
}
