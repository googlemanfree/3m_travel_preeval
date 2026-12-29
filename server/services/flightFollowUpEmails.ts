import { payLink } from "./flightWorkflow";
import { EMAIL_CARNET, emailItineraryRule } from "../../shared/brandHtml";
import { CHANGE_KIND_LABELS, type ChangeKind } from "../../shared/flightFollowUps";
import { formatFlightDateFr } from "../../shared/flightLegDisplay";
import { FLIGHT_LEG_LABELS, FLIGHT_UPDATE_LABELS, flightUpdateLine, type FlightLegKey, type FlightUpdateInput, type TripReminderStage } from "../../shared/flightUpdates";

const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const oneLine = (value: string, max = 200): string => value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
// Mêmes titres et boutons que les autres e-mails de l'agence (EMAIL_CARNET) ; l'en-tête officiel est ajouté à l'envoi.
const frame = (title: string, inner: string): string => `<div style="font-family:${EMAIL_CARNET.sans};max-width:620px;margin:0 auto;padding:22px;color:${EMAIL_CARNET.ink}"><h2 style="margin:0;font:normal 23px/1.3 ${EMAIL_CARNET.serif};color:${EMAIL_CARNET.navy}">${escapeHtml(title)}</h2>${emailItineraryRule()}${inner}<p style="margin-top:18px">Cordialement,<br/><strong>3M TRAVEL AGENCY</strong></p></div>`;
const button = (href: string, label: string): string => `<a href="${escapeHtml(href)}" style="display:inline-block;background:${EMAIL_CARNET.navy};color:#ffffff;padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a>`;
const stopLine = (stopUrl: string): string => `<p style="margin-top:16px;font-size:12px;color:#64748b">Vous ne souhaitez plus recevoir ces rappels ? <a href="${escapeHtml(stopUrl)}" style="color:#64748b">Les arrêter</a>.</p>`;

/** Relance d'un devis non payé (étape 1 ou 2). Aucun tarif n'y est répété : il est déjà dans la demande et à revalider par le conseiller. */
export function buildQuoteReminderEmail(input: { requestRef: string; route: string; stage: number; siteUrl: string; whatsappDisplay: string; stopUrl: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const intro = input.stage >= 2
    ? `<p>Votre réservation <strong>${escapeHtml(ref)}</strong> (${escapeHtml(oneLine(input.route))}) attend toujours son règlement. <strong>Les tarifs de vol évoluent</strong> : plus l’attente se prolonge, plus le conseiller devra revérifier le tarif avant l’émission.</p>`
    : `<p>Nous avons revalidé votre réservation <strong>${escapeHtml(ref)}</strong> (${escapeHtml(oneLine(input.route))}) : il ne reste que le règlement. Le billet n’est émis qu’après confirmation de réception du paiement.</p>`;
  const html = frame("Votre réservation attend son règlement", `<p>Bonjour,</p>${intro}<p style="margin:16px 0">${button(payLink(input.siteUrl, ref), "Comment payer")}</p><p style="font-size:14px">Une question, ou un changement de projet ? Répondez à ce message ou écrivez-nous sur WhatsApp au ${escapeHtml(input.whatsappDisplay)}.</p>${stopLine(input.stopUrl)}`);
  return { subject: `[3M TRAVEL AGENCY] Rappel — règlement de votre réservation ${ref}`, html };
}

/** Le montant à régler a changé après une première annonce : l'ancien et le nouveau, sans promesse. */
export function buildConfirmedFareEmail(input: { requestRef: string; amount: number; previous: number | null; note: string; siteUrl: string; whatsappDisplay: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const fcfa = (value: number) => `${new Intl.NumberFormat("fr-FR").format(value)} FCFA`;
  const follow = `${input.siteUrl.replace(/\/+$/, "")}/suivi-vol?ref=${encodeURIComponent(ref)}`;
  const html = frame("Montant de votre réservation mis à jour", `<p>Bonjour,</p><p>Un conseiller a mis à jour le montant à régler pour votre réservation <strong>${escapeHtml(ref)}</strong> : <strong>${escapeHtml(fcfa(input.amount))}</strong> au total${input.previous && input.previous !== input.amount ? `, au lieu de ${escapeHtml(fcfa(input.previous))}` : ""}.</p>${input.note ? `<p>${escapeHtml(oneLine(input.note, 300))}</p>` : ""}<p>Si ce montant ne vous convient pas, ne payez pas : répondez à ce message ou écrivez-nous sur WhatsApp au ${escapeHtml(input.whatsappDisplay)}.</p><p style="margin:16px 0">${button(follow, "Voir ma réservation")}</p>`);
  return { subject: `[3M TRAVEL AGENCY] Montant mis à jour pour votre réservation ${ref}`, html };
}

const list = (items: string[]): string => `<ul style="padding-left:18px;font-size:14px;line-height:1.6">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

/**
 * Rappels de voyage : ce que l'agence sait avec certitude (trajet, PNR, terminal relevé), et des vérifications à faire.
 * « 1 » dans les 3 jours avant le départ, « 2 » la veille, « retour » avant le vol retour. Aucun horaire d'enregistrement n'est inventé.
 */
export function buildPreDepartureEmail(input: { requestRef: string; route: string; departureDate: string; pnrReference: string | null; siteUrl: string; stopUrl: string; stage?: TripReminderStage; departureTime?: string | null; terminal?: string | null }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const site = input.siteUrl.replace(/\/+$/, "");
  const stage = input.stage ?? "1";
  const title = stage === "retour" ? "Votre vol retour approche" : stage === "2" ? "Votre départ est tout proche" : "Votre départ approche";
  const moment = `<strong>${escapeHtml(formatFlightDateFr(oneLine(input.departureDate, 20)))}</strong>${input.departureTime ? ` à <strong>${escapeHtml(oneLine(input.departureTime, 10))}</strong> (heure locale)` : ""}${input.terminal ? `, terminal <strong>${escapeHtml(oneLine(input.terminal, 20))}</strong>` : ""}`;
  const airline = "<strong>Enregistrement :</strong> consultez le site de la compagnie avec votre référence de réservation pour l’heure limite et l’enregistrement en ligne.";
  const bags = "<strong>Bagages :</strong> vérifiez le nombre et le poids autorisés par votre billet avant de fermer vos valises.";
  const items = stage === "1"
    ? [
        `Retrouvez votre billet dans votre espace client (réservation ${escapeHtml(ref)}).`,
        "<strong>Passeport :</strong> vérifiez qu’il est valide et que le nom sur le billet est identique à celui du passeport.",
        "<strong>Visa :</strong> renseignez-vous sur les conditions d’entrée (visa, formalités sanitaires) de votre destination et de vos escales.",
        airline,
        bags,
      ]
    : [airline, bags, "<strong>À garder sur vous :</strong> passeport, visa, billet et adresse d’arrivée, jamais dans le bagage en soute.", "<strong>Horaire et terminal :</strong> revérifiez-les auprès de la compagnie avant de partir pour l’aéroport."];
  const html = frame(title, `<p>Bonjour,</p><p>Votre vol <strong>${escapeHtml(oneLine(input.route))}</strong> est prévu le ${moment}${input.pnrReference ? ` (référence de réservation <strong>${escapeHtml(oneLine(input.pnrReference, 40))}</strong>)` : ""}.</p>${list(items)}<p style="margin:16px 0">${button(`${site}/suivi-vol?ref=${encodeURIComponent(ref)}`, "Voir mon voyage")}</p>${stopLine(input.stopUrl)}`);
  return { subject: `[3M TRAVEL AGENCY] ${title} — ${ref}`, html };
}

/** Information de vol publiée par le comptoir : retard, nouvel horaire, terminal, annulation. */
export function buildFlightUpdateEmail(input: { requestRef: string; route: string; update: FlightUpdateInput; siteUrl: string; whatsappDisplay: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const label = FLIGHT_UPDATE_LABELS[input.update.kind];
  const line = flightUpdateLine(input.update);
  const advice = input.update.kind === "cancelled"
    ? "<p>Un conseiller vous contacte pour examiner les solutions proposées par la compagnie. Ne vous rendez pas à l’aéroport avant d’avoir sa réponse.</p>"
    : "<p style=\"font-size:14px\">Cette information est celle que la compagnie nous a donnée au moment de l’envoi. Revérifiez-la avant de partir pour l’aéroport.</p>";
  const html = frame(label, `<p>Bonjour,</p><p>${escapeHtml(FLIGHT_LEG_LABELS[input.update.leg])} <strong>${escapeHtml(oneLine(input.route))}</strong>, réservation <strong>${escapeHtml(ref)}</strong>.</p>${line ? `<p style="font-size:17px;font-weight:bold;color:#071a36">${escapeHtml(line)}</p>` : ""}${input.update.note.trim() ? `<p style="padding:12px 16px;border-left:3px solid #b8892c;background:#f4f0e6">${escapeHtml(input.update.note).replace(/\n/g, "<br/>")}</p>` : ""}${advice}<p style="margin:16px 0">${button(`${input.siteUrl.replace(/\/+$/, "")}/suivi-vol?ref=${encodeURIComponent(ref)}`, "Voir mon voyage")}</p><p style="font-size:14px">Une question ? WhatsApp : ${escapeHtml(input.whatsappDisplay)}.</p>`);
  return { subject: `[3M TRAVEL AGENCY] ${label} — ${ref}`, html };
}

/** Alerte groupée du comptoir : départs dans les 48 h dont l'horaire et le terminal n'ont pas été relevés. */
export function buildDepartureCheckEmail(input: { items: Array<{ requestRef: string; route: string; leg: FlightLegKey; flight: string; departure: string }>; adminUrl: string }): { subject: string; html: string } {
  const rows = input.items.map((item) => `<tr><td style="padding:6px 10px;font-family:monospace;font-weight:bold">${escapeHtml(oneLine(item.requestRef, 60))}</td><td style="padding:6px 10px">${escapeHtml(FLIGHT_LEG_LABELS[item.leg])} ${escapeHtml(oneLine(item.route))}<br/>${escapeHtml(oneLine(item.flight))}</td><td style="padding:6px 10px;font-weight:bold">${escapeHtml(oneLine(item.departure, 60))}</td></tr>`).join("");
  const plural = input.items.length > 1 ? "s" : "";
  const html = frame("Départs à vérifier", `<p style="font-size:13px">Ces vols partent dans moins de 48 h. Relevez l’horaire et le terminal auprès de la compagnie, puis publiez l’information dans la fiche de la réservation : le client est prévenu aussitôt.</p><table style="width:100%;border-collapse:collapse;background:#fffdf8;border:1px solid #e4dccb;margin:0 0 14px"><tr style="color:#64748b;font-size:12px;text-align:left"><th style="padding:6px 10px">Réservation</th><th style="padding:6px 10px">Vol</th><th style="padding:6px 10px">Départ (heure locale)</th></tr>${rows}</table>${button(input.adminUrl, "Ouvrir l’administration")}`);
  return { subject: `[3M TRAVEL AGENCY] ${input.items.length} départ${plural} à vérifier sous 48 h`, html };
}

/** Alerte du comptoir : le client demande une modification ou une annulation. */
export function buildChangeRequestDeskAlert(input: { requestRef: string; clientEmail: string; kind: ChangeKind; message: string; adminUrl: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const html = frame("Demande de modification d’une réservation", `<p style="font-size:13px">Le client demande : <strong>${escapeHtml(CHANGE_KIND_LABELS[input.kind])}</strong>. Rien n’est modifié automatiquement : appliquez les conditions de la compagnie, puis marquez la demande comme traitée.</p><table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;margin:0 0 14px"><tr><td style="padding:6px 10px;color:#64748b;font-size:12px">Réservation</td><td style="padding:6px 10px;font-weight:bold">${escapeHtml(ref)}</td></tr><tr><td style="padding:6px 10px;color:#64748b;font-size:12px">Client</td><td style="padding:6px 10px;font-weight:bold">${escapeHtml(oneLine(input.clientEmail))}</td></tr><tr><td style="padding:6px 10px;color:#64748b;font-size:12px;vertical-align:top">Message</td><td style="padding:6px 10px">${escapeHtml(input.message).replace(/\n/g, "<br/>")}</td></tr></table>${button(input.adminUrl, "Ouvrir l’administration")}`);
  return { subject: `[3M TRAVEL AGENCY] Demande de modification — ${ref}`, html };
}

/** Accusé de réception au client : sa demande est prise en compte, sans promettre de remboursement ni de frais. */
export function buildChangeRequestAckEmail(input: { requestRef: string; kind: ChangeKind; whatsappDisplay: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const html = frame("Nous avons bien reçu votre demande", `<p>Bonjour,</p><p>Votre demande « <strong>${escapeHtml(CHANGE_KIND_LABELS[input.kind])}</strong> » pour la réservation <strong>${escapeHtml(ref)}</strong> a été transmise à un conseiller. Les possibilités et les éventuels frais dépendent des conditions de votre billet et de la compagnie : le conseiller vous répond avec ces informations avant toute modification.</p><p style="font-size:14px">Urgent ? WhatsApp : ${escapeHtml(input.whatsappDisplay)}.</p>`);
  return { subject: `[3M TRAVEL AGENCY] Demande reçue — ${ref}`, html };
}

/** Réponse du comptoir quand la demande de modification est traitée. */
export function buildChangeHandledEmail(input: { requestRef: string; kind: ChangeKind; note: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const html = frame("Votre demande a été traitée", `<p>Bonjour,</p><p>Votre demande « <strong>${escapeHtml(CHANGE_KIND_LABELS[input.kind])}</strong> » pour la réservation <strong>${escapeHtml(ref)}</strong> a été traitée par notre équipe.</p>${input.note.trim() ? `<p style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px"><strong>Réponse de l’agence :</strong><br/>${escapeHtml(input.note).replace(/\n/g, "<br/>")}</p>` : ""}`);
  return { subject: `[3M TRAVEL AGENCY] Demande traitée — ${ref}`, html };
}

/** Relance d'une demande « informations requises » : le message du conseiller est dans l'e-mail précédent, jamais recopié ici (notes internes). */
export function buildNeedsInfoReminderEmail(input: { requestRef: string; route: string; stage: number; siteUrl: string; whatsappDisplay: string; stopUrl: string }): { subject: string; html: string } {
  const ref = oneLine(input.requestRef, 60);
  const site = input.siteUrl.replace(/\/+$/, "");
  const intro = input.stage >= 2
    ? `<p>Sans les informations demandées, nous ne pouvons pas avancer sur votre réservation <strong>${escapeHtml(ref)}</strong> (${escapeHtml(oneLine(input.route))}). Les tarifs évoluent : plus l’attente se prolonge, plus le conseiller devra revérifier le tarif.</p>`
    : `<p>Le conseiller attend une information de votre part pour poursuivre votre réservation <strong>${escapeHtml(ref)}</strong> (${escapeHtml(oneLine(input.route))}). Sa demande figure dans le message que nous vous avons envoyé lors du changement de statut.</p>`;
  const html = frame("Une information manque pour votre réservation", `<p>Bonjour,</p>${intro}<p style="margin:16px 0">${button(`${site}/mon-espace`, "Ouvrir mon espace client")}</p><p style="font-size:14px">Vous pouvez aussi répondre à cet e-mail ou nous écrire sur WhatsApp au ${escapeHtml(input.whatsappDisplay)}.</p>${stopLine(input.stopUrl)}`);
  return { subject: `[3M TRAVEL AGENCY] Il nous manque une information — ${ref}`, html };
}

/** Alerte groupée du comptoir : options de réservation qui expirent dans les 24 h. */
export function buildOptionAlertEmail(input: { items: Array<{ requestRef: string; route: string; deadline: string }>; adminUrl: string }): { subject: string; html: string } {
  const rows = input.items.map((item) => `<tr><td style="padding:6px 10px;font-family:monospace;font-weight:bold">${escapeHtml(oneLine(item.requestRef, 60))}</td><td style="padding:6px 10px">${escapeHtml(oneLine(item.route))}</td><td style="padding:6px 10px;font-weight:bold;color:#b91c1c">${escapeHtml(oneLine(item.deadline, 40))}</td></tr>`).join("");
  const html = frame("Options de réservation qui expirent", `<p style="font-size:13px">Ces options, posées auprès de la compagnie, expirent dans moins de 24 h : faites payer, émettez ou prolongez-les, sinon le tarif et les places peuvent être perdus. Échéances en heure universelle (UTC).</p><table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;margin:0 0 14px"><tr style="color:#64748b;font-size:12px;text-align:left"><th style="padding:6px 10px">Réservation</th><th style="padding:6px 10px">Trajet</th><th style="padding:6px 10px">Expire</th></tr>${rows}</table>${button(input.adminUrl, "Ouvrir l’administration")}`);
  return { subject: `[3M TRAVEL AGENCY] ${input.items.length} option${input.items.length > 1 ? "s" : ""} de réservation expire${input.items.length > 1 ? "nt" : ""} bientôt`, html };
}
