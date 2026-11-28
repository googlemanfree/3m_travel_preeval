/**
 * Évaluations réalisées par l'agence (équivalence du diplôme, évaluation des diplômes WES…) : suivi par dossier, téléversement du résultat
 * et envoi dans l'espace du candidat. État dans agency_settings « agency_deliverables:<online|agency>:<id> » (sans migration) ; le fichier remis
 * rejoint les documents du candidat (candidate_files) et reste téléchargeable depuis son espace.
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { adminAuditLogs, candidateFiles, candidates } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import {
  EMPTY_DELIVERABLES, agencyEvaluationsFor, buildDeliverableViews, pendingRequiredEvaluations, type DeliverableRecord, type DeliverablesState,
} from "../../shared/agencyEvaluations";
import { firstName } from "../../shared/remoteSupport";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendClientNotificationEmail } from "../emailService";
import type { getDb } from "../db";
import { storagePut } from "../storage";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import { loadCircuitContext, type CircuitRef } from "./procedureCircuit";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const MAX_BYTES = 10 * 1024 * 1024;
const MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export const deliverablesKey = (ref: CircuitRef) => `agency_deliverables:${ref.source}:${ref.id}`;

export async function readDeliverables(db: Db, ref: CircuitRef): Promise<DeliverablesState> {
  const raw = await readDraftSetting(db, deliverablesKey(ref));
  if (!raw) return { ...EMPTY_DELIVERABLES, items: {} };
  try {
    const value = JSON.parse(raw) as Partial<DeliverablesState>;
    return { items: value.items ?? {} };
  } catch {
    return { items: {} };
  }
}
const writeDeliverables = (db: Db, ref: CircuitRef, state: DeliverablesState) => writeDraftSetting(db, deliverablesKey(ref), JSON.stringify(state));

async function audit(db: Db, admin: { id: number; email: string }, action: string, ref: CircuitRef, details: string) {
  await db.insert(adminAuditLogs).values({ adminAccountId: admin.id, adminEmail: admin.email, action, category: "case_management", resourceType: `${ref.source}_dossier`, resourceId: String(ref.id), outcome: "success", details: details.slice(0, 1500) }).catch(() => undefined);
}

export async function loadDeliverableState(db: Db, ref: CircuitRef) {
  const context = await loadCircuitContext(db, ref);
  const defs = agencyEvaluationsFor(context.destination, context.visaType);
  const state = await readDeliverables(db, ref);
  const items = buildDeliverableViews(defs, state);
  return {
    procedureLabel: context.procedureLabel, fullName: context.fullName, candidateId: context.candidateId, hasClientAccount: Boolean(context.candidateId),
    items, pendingRequired: pendingRequiredEvaluations(defs, state).map((def) => def.label),
  };
}

function requireDef(destination: string | null, visaType: string | null, key: string) {
  const def = agencyEvaluationsFor(destination, visaType).find((item) => item.key === key);
  if (!def) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette évaluation ne s'applique pas à la procédure de ce dossier." });
  return def;
}

export async function setDeliverableStatus(db: Db, ref: CircuitRef, key: string, action: "start" | "reset" | "not_applicable", admin: { id: number; email: string }, options: { reason?: string | null } = {}) {
  const context = await loadCircuitContext(db, ref);
  const def = requireDef(context.destination, context.visaType, key);
  const state = await readDeliverables(db, ref);
  const current = state.items[key] ?? { status: "pending" as const };
  if (current.status === "delivered") throw new TRPCError({ code: "BAD_REQUEST", message: "Cette évaluation a déjà été remise : elle ne peut plus changer de statut." });
  const now = new Date().toISOString();
  let next: DeliverableRecord;
  if (action === "start") next = { ...current, status: "in_progress", startedAt: current.startedAt ?? now, startedBy: current.startedBy ?? admin.email, naReason: null };
  else if (action === "reset") next = { status: "pending" };
  else {
    const reason = (options.reason ?? "").trim();
    if (reason.length < 10) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez pourquoi cette évaluation ne s'applique pas (10 caractères minimum)." });
    next = { status: "not_applicable", naReason: reason.slice(0, 300) };
  }
  await writeDeliverables(db, ref, { items: { ...state.items, [key]: next } });
  await audit(db, admin, `deliverable_${action}`, ref, `${def.label}${next.naReason ? ` · ${next.naReason}` : ""}`);
  return loadDeliverableState(db, ref);
}

export type DeliverInput = { fileName: string; mimeType: string; dataUrl: string; reference?: string | null; note?: string | null };

/** Téléverse le résultat, le range dans les documents du candidat, marque l'évaluation « remise » et prévient le candidat (espace, e-mail, WhatsApp). */
export async function deliverEvaluation(db: Db, ref: CircuitRef, key: string, input: DeliverInput, admin: { id: number; email: string }) {
  const context = await loadCircuitContext(db, ref);
  const def = requireDef(context.destination, context.visaType, key);
  if (!context.candidateId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Ce candidat n'a pas encore de compte client : créez-lui un accès, sinon il ne verra pas l'évaluation." });
  if (!MIME_TYPES.has(input.mimeType)) throw new TRPCError({ code: "BAD_REQUEST", message: "Format accepté : PDF, JPG, PNG ou WebP." });
  const match = input.dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match || match[1] !== input.mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Fichier invalide." });
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "Le fichier doit peser au maximum 10 Mo." });
  if (input.mimeType === "application/pdf" && !buffer.subarray(0, 4).equals(Buffer.from("%PDF"))) throw new TRPCError({ code: "BAD_REQUEST", message: "Le PDF est invalide." });

  const state = await readDeliverables(db, ref);
  if (state.items[key]?.status === "delivered") throw new TRPCError({ code: "BAD_REQUEST", message: "Cette évaluation a déjà été remise. Pour la remplacer, demandez à la direction de la rouvrir." });
  const extension = input.mimeType === "application/pdf" ? "pdf" : input.mimeType.split("/")[1];
  const displayName = `${def.resultLabel} - ${context.fullName}.${extension}`.replace(/[\\/:*?"<>|]/g, "_").slice(0, 200);
  const stored = await storagePut(`agency-deliverables/${context.candidateId}/${key}/${Date.now()}-${displayName.replace(/[^a-zA-Z0-9._-]/g, "_")}`, buffer, input.mimeType);
  const [inserted] = await db.insert(candidateFiles).values({
    candidateId: context.candidateId, fileType: "autre", fileName: displayName, fileUrl: stored.url, fileKey: stored.key, fileSizeBytes: buffer.length, mimeType: input.mimeType, status: "verified",
    correctionComment: `Document remis par l’agence : ${def.label}.`,
    extractedData: JSON.stringify({ source: "agency_deliverable", deliverable: key, label: def.label, reference: input.reference?.trim() || null }),
  }).$returningId();
  const now = new Date().toISOString();
  const record: DeliverableRecord = { ...(state.items[key] ?? { status: "pending" }), status: "delivered", startedAt: state.items[key]?.startedAt ?? now, deliveredAt: now, deliveredBy: admin.email, reference: input.reference?.trim() || null, note: input.note?.trim() || null, fileId: inserted?.id ?? null, fileName: displayName, naReason: null };
  await writeDeliverables(db, ref, { items: { ...state.items, [key]: record } });

  // Prévenir le candidat : espace client d'abord, puis e-mail et WhatsApp au mieux (un envoi qui échoue ne défait jamais la remise).
  const title = "Votre évaluation est disponible";
  const body = `${def.label} : l’agence a réalisé cette évaluation pour votre dossier ${context.dossierNumber}. Vous la trouvez dans votre espace, rubrique Documents.${record.note ? `\n\nNote de votre conseiller : ${record.note}` : ""}`;
  await db.insert(clientNotifications).values({ candidateId: context.candidateId, type: "agency_deliverable", title, body, actionUrl: "/mon-espace?section=documents" }).catch(() => undefined);
  const emailSent = context.email ? await sendClientNotificationEmail({ to: context.email, fullName: context.fullName, title, body, actionUrl: "/mon-espace?section=documents", sourceLabel: "3M TRAVEL AGENCY" }).catch(() => false) : false;
  let whatsappSent = false;
  const [account] = await db.select({ phone: candidates.phone }).from(candidates).where(eq(candidates.id, context.candidateId)).limit(1);
  const phone = account?.phone ?? null;
  if (isWhatsAppConfigured() && toE164WhatsApp(phone)) {
    const result = await sendWhatsAppMessage(phone as string, `Bonjour ${firstName(context.fullName) || ""}, votre évaluation « ${def.label} » est disponible dans votre espace 3M TRAVEL AGENCY (Documents) : https://www.3mtravelagency.com/mon-espace?section=documents`.replace("Bonjour ,", "Bonjour,")).catch(() => ({ success: false }));
    whatsappSent = Boolean(result.success);
  }
  await audit(db, admin, "deliverable_delivered", ref, `${def.label} · ${displayName}${record.reference ? ` · réf. ${record.reference}` : ""} · espace oui, e-mail ${emailSent ? "oui" : "non"}, WhatsApp ${whatsappSent ? "oui" : "non"}`);
  return { ...(await loadDeliverableState(db, ref)), notified: { emailSent, whatsappSent } };
}

// ── Vue candidat ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function loadCandidateDeliverables(db: Db, ref: CircuitRef) {
  const state = await loadDeliverableState(db, ref);
  const { resolveClientDocumentUrl } = await import("./resolveClientDocumentUrl");
  const visible = state.items.filter((item) => item.visibleToCandidate);
  const files = visible.some((item) => item.record.fileId) && state.candidateId ? await db.select({ id: candidateFiles.id, fileUrl: candidateFiles.fileUrl }).from(candidateFiles).where(eq(candidateFiles.candidateId, state.candidateId)).limit(200) : [];
  return Promise.all(visible.map(async (item) => {
    const file = files.find((candidateFile) => candidateFile.id === item.record.fileId);
    return {
      key: item.key, label: item.label, body: item.body, status: item.status, deliveredAt: item.record.deliveredAt ?? null, reference: item.record.reference ?? null,
      fileName: item.record.fileName ?? null, fileUrl: file ? await resolveClientDocumentUrl(file.fileUrl) : null,
      inputs: item.inputs, waitingFor: item.status === "delivered" ? null : item.inputs,
    };
  }));
}
