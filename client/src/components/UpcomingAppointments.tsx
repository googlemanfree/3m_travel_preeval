import { MessageCircle } from "lucide-react";
import { buildAppointmentReminderMessage } from "@shared/consultationSlots";
import { whatsappLink } from "@shared/candidateRelance";
import { trpc } from "@/lib/trpc";

/** Rendez-vous de consultation des prochaines 72 h, avec un rappel WhatsApp prêt à envoyer (l'agent relit puis envoie). */
export default function UpcomingAppointments({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const query = trpc.consultationRequest.upcomingAppointments.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), staleTime: 60_000, retry: false });
  const mark = trpc.consultationRequest.markWhatsappReminded.useMutation({ onSuccess: () => void utils.consultationRequest.upcomingAppointments.invalidate() });
  const items = query.data?.items ?? [];
  if (query.isLoading || items.length === 0) return null;
  return (
    <section className="rounded-xl border border-blue-200 bg-blue-50/60 p-4" data-testid="upcoming-appointments" aria-label="Rendez-vous des prochains jours">
      <h2 className="font-bold text-slate-950">Rendez-vous des 72 prochaines heures <span className="rounded-full bg-white px-2 py-0.5 text-xs">{items.length}</span></h2>
      <ul className="mt-2 space-y-1.5">
        {items.map((item) => {
          const link = whatsappLink(item.phone, buildAppointmentReminderMessage({ fullName: item.fullName, label: item.label }));
          return (
            <li key={item.requestId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5 text-sm" data-testid="appointment-item">
              <div>
                <p className="font-semibold text-slate-900">{item.label} · {item.fullName}</p>
                <p className="text-xs text-slate-600">{item.targetCountry ? `${item.targetCountry} · ` : ""}{item.emailRemindedAt ? "rappel e-mail envoyé" : "rappel e-mail à venir (la veille)"}{item.whatsappRemindedAt ? ` · WhatsApp envoyé le ${new Date(item.whatsappRemindedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}` : ""}</p>
              </div>
              {link ? (
                <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => mark.mutate({ sessionToken, requestId: item.requestId })} data-testid={`appointment-whatsapp-${item.requestId}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />{item.whatsappRemindedAt ? "Rappeler à nouveau" : "Rappeler par WhatsApp"}
                </a>
              ) : <span className="text-xs text-slate-500" data-testid={`appointment-no-phone-${item.requestId}`}>Pas de numéro</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
