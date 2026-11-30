import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DEFAULT_SLOTS_CONFIG, parseTimesInput, validateSlotsConfig, type SlotsConfig } from "@shared/consultationSlots";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

const DAY_NAMES: Array<[string, string]> = [["1", "Lundi"], ["2", "Mardi"], ["3", "Mercredi"], ["4", "Jeudi"], ["5", "Vendredi"], ["6", "Samedi"], ["0", "Dimanche"]];

/** Réglage des créneaux de rendez-vous réservables (jours, heures de début, durée, horizon, rendez-vous simultanés). */
export default function ConsultationSlotsSettings({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const query = trpc.consultationRequest.getSlotsConfig.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, refetchOnWindowFocus: false });
  const save = trpc.consultationRequest.saveSlotsConfig.useMutation({
    onSuccess: () => { toast.success("Créneaux enregistrés."); void utils.consultationRequest.slots.invalidate(); void query.refetch(); },
    onError: (error) => toast.error(error.message),
  });
  const [config, setConfig] = useState<SlotsConfig>(DEFAULT_SLOTS_CONFIG);
  const [texts, setTexts] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!query.data) return;
    setConfig(query.data);
    setTexts(Object.fromEntries(DAY_NAMES.map(([day]) => [day, (query.data!.weekly[day] ?? []).join(", ")])));
  }, [query.data]);

  const draft: SlotsConfig = { ...config, weekly: Object.fromEntries(DAY_NAMES.map(([day]) => [day, parseTimesInput(texts[day] ?? "")]).filter(([, times]) => (times as string[]).length > 0)) };
  const problem = validateSlotsConfig(draft);
  const number = (key: keyof SlotsConfig, label: string, min: number, max: number) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">{label}
      <input type="number" min={min} max={max} value={Number(config[key])} onChange={(event) => setConfig((current) => ({ ...current, [key]: Number(event.target.value) }))} className="rounded-md border border-slate-300 px-2 py-1 text-sm font-normal" data-testid={`slots-${String(key)}`} />
    </label>
  );

  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4" aria-label="Créneaux de rendez-vous" data-testid="slots-settings">
      <h2 className="text-lg font-bold text-slate-950">Créneaux de rendez-vous</h2>
      <p className="mt-1 text-sm text-slate-600">Quand c’est activé, le visiteur peut choisir un créneau libre sur la page « Consultation ». Il reçoit une confirmation avec un fichier d’agenda, et un rappel la veille. Heures du Cameroun (UTC+1).</p>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={config.enabled} onChange={(event) => setConfig((current) => ({ ...current, enabled: event.target.checked }))} data-testid="slots-enabled" />Activer la prise de rendez-vous</label>
      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        {number("slotMinutes", "Durée d’un créneau (min)", 15, 120)}
        {number("horizonDays", "Réservable jusqu’à (jours)", 1, 30)}
        {number("maxPerSlot", "Rendez-vous simultanés", 1, 5)}
        {number("minNoticeHours", "Délai de prévenance (h)", 0, 168)}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {DAY_NAMES.map(([day, name]) => (
          <label key={day} className="flex items-center gap-2 text-sm">
            <span className="w-24 font-semibold">{name}</span>
            <input value={texts[day] ?? ""} onChange={(event) => setTexts((current) => ({ ...current, [day]: event.target.value }))} placeholder="Heures de début : 09:00, 10:00, 15:30" className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1" data-testid={`slots-day-${day}`} />
          </label>
        ))}
      </div>
      {problem && config.enabled && <p role="alert" className="mt-3 text-sm font-semibold text-red-800" data-testid="slots-problem">{problem}</p>}
      <Button type="button" className="mt-3" disabled={save.isPending || Boolean(problem)} onClick={() => save.mutate({ sessionToken, ...draft })} data-testid="slots-save">{save.isPending ? "Enregistrement…" : "Enregistrer les créneaux"}</Button>
    </section>
  );
}
