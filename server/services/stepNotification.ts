/**
 * Prévenir le candidat quand son dossier change d'étape : espace client toujours, puis e-mail et WhatsApp selon SES préférences
 * (e-mail sauf refus ; WhatsApp seulement avec son accord explicite ; rien par e-mail / WhatsApp pendant ses heures de silence),
 * dans sa langue et avec le vocabulaire de sa procédure. Jamais plus d'un e-mail / WhatsApp par heure pour un même candidat.
 */
import { eq } from "drizzle-orm";
import { candidates } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { candidateNotificationPrefs } from "../../drizzle/remoteSupportSchema";
import { firstName } from "../../shared/remoteSupport";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendClientNotificationEmail } from "../emailService";
import type { getDb } from "../db";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import { sendPushToCandidate } from "./pushSender";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type StepNoticeInput = {
  candidateId: number; fullName: string; email: string; dossierNumber: string; procedureLabel: string;
  step: { key: string; label: { fr: string; en: string } };
};
export type Language = "fr" | "en";

const MIN_GAP_MS = 60 * 60 * 1000;
const key = (candidateId: number) => `circuit_step_notice:${candidateId}`;

/** Ce que le candidat peut avoir à faire ensuite, selon l'étape (jamais d'engagement sur une décision). */
const NEXT_HINT: Record<string, { fr: string; en: string }> = {
  documents: { fr: "Déposez les pièces demandées dans votre espace, rubrique Documents.", en: "Upload the requested documents in your space, Documents section." },
  decision: { fr: "Votre dossier est entre les mains de l'autorité compétente : nous suivons la décision et vous prévenons.", en: "Your file is with the competent authority: we follow the decision and will let you know." },
  authorization: { fr: "Nous suivons la décision de l'autorité et vous prévenons dès qu'elle est connue.", en: "We are following the authority's decision and will let you know as soon as it is known." },
  departure: { fr: "Préparez la suite avec votre conseiller : billet, assurance, logement.", en: "Prepare the next steps with your adviser: ticket, insurance, housing." },
};

export function buildStepNotice(input: StepNoticeInput & { language: Language }): { title: string; body: string; whatsapp: string } {
  const label = input.step.label[input.language];
  const hint = NEXT_HINT[input.step.key]?.[input.language];
  const name = firstName(input.fullName);
  if (input.language === "en") {
    const body = `Your file ${input.dossierNumber} (${input.procedureLabel}) has moved to the next stage: ${label}.${hint ? ` ${hint}` : ""}`;
    return { title: "Your file is moving forward", body, whatsapp: `Hello${name ? ` ${name}` : ""}, ${body} Details: https://www.3mtravelagency.com/mon-espace` };
  }
  const body = `Votre dossier ${input.dossierNumber} (${input.procedureLabel}) est passé à l'étape : ${label}.${hint ? ` ${hint}` : ""}`;
  return { title: "Votre dossier avance", body, whatsapp: `Bonjour${name ? ` ${name}` : ""}, ${body} Détails : https://www.3mtravelagency.com/mon-espace` };
}

const inQuiet = (from: number | null, to: number | null, hour: number) => from !== null && to !== null && from !== to && (from < to ? hour >= from && hour < to : hour >= from || hour < to);

export async function notifyCandidateStepAdvance(db: Db, input: StepNoticeInput, now: Date = new Date()) {
  const [account] = await db.select({ phone: candidates.phone, language: candidates.preferredLanguage }).from(candidates).where(eq(candidates.id, input.candidateId)).limit(1);
  const [prefs] = await db.select({ emailEnabled: candidateNotificationPrefs.emailEnabled, whatsappOptIn: candidateNotificationPrefs.whatsappOptIn, quietFrom: candidateNotificationPrefs.quietFrom, quietTo: candidateNotificationPrefs.quietTo }).from(candidateNotificationPrefs).where(eq(candidateNotificationPrefs.candidateId, input.candidateId)).limit(1);
  const language: Language = account?.language === "en" ? "en" : "fr";
  const message = buildStepNotice({ ...input, language });
  const result = { notified: false, emailSent: false, whatsappSent: false };
  await db.insert(clientNotifications).values({ candidateId: input.candidateId, type: "dossier_step", title: message.title, body: message.body, actionUrl: "/mon-espace" }).then(() => { result.notified = true; }).catch(() => undefined);

  // E-mail et WhatsApp : pas la nuit (heure de Douala, UTC+1), pas plus d'un par heure.
  const douala = (now.getUTCHours() + 1) % 24;
  if (inQuiet(prefs?.quietFrom ?? null, prefs?.quietTo ?? null, douala)) return result;
  // Application mobile : alerte sur les appareils que le candidat a activés (aucun effet sans clés ni appareil).
  await sendPushToCandidate(db, input.candidateId, { title: message.title, body: message.body, path: "/mon-espace" });
  const lastRaw = await readDraftSetting(db, key(input.candidateId));
  if (lastRaw && now.getTime() - new Date(lastRaw).getTime() < MIN_GAP_MS) return result;
  if (prefs?.emailEnabled !== 0 && input.email) result.emailSent = await sendClientNotificationEmail({ to: input.email, fullName: input.fullName, title: message.title, body: message.body, actionUrl: "/mon-espace", sourceLabel: "3M TRAVEL AGENCY" }).catch(() => false);
  if (prefs?.whatsappOptIn === 1 && isWhatsAppConfigured() && toE164WhatsApp(account?.phone)) {
    const sent = await sendWhatsAppMessage(account!.phone as string, message.whatsapp).catch(() => ({ success: false }));
    result.whatsappSent = Boolean(sent.success);
  }
  if (result.emailSent || result.whatsappSent) await writeDraftSetting(db, key(input.candidateId), now.toISOString());
  return result;
}
