/**
 * Circuit d'étapes métier par dossier (stockage : agency_settings « procedure_circuit:<source>:<id> », sans migration).
 * Étape courante, conditions de passage, éléments cochés, étapes du pays validées, échéances, contrôles de cohérence, tableau par procédure.
 */

import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, like, notInArray, sql } from "drizzle-orm";
import { adminAuditLogs, agencyDossiers, agencySettings, applications, candidateFiles, candidates } from "../../drizzle/schema";
import { caseTasks, cases } from "../../drizzle/caseTrackingSchema";
import { getEnrichedCandidateJourney } from "../../shared/candidateJourneyCatalog";
import { summarizeCountryProcedureChecklist } from "../../shared/countryProcedureChecklist";
import {
  EMPTY_CIRCUIT, OVERRIDE_MIN_LENGTH, afterDecisionTasksFor, buildCircuitView, checkWorkflowCoherence, deadlineState, deriveStepFromStatus, gatesForStep, looksLikeAccommodationDocument,
  looksLikeAdmissionDocument, stepsForProcedure, validateDeadline, type CircuitRecord, type CoherenceFinding, type DossierFacts,
} from "../../shared/procedureCircuit";
import { agencyEvaluationsFor, pendingRequiredEvaluations, type DeliverablesState } from "../../shared/agencyEvaluations";
import { checkFileCoherence } from "../../shared/fileCoherence";
import { resolveProcedureKind, type ProcedureKind } from "../../shared/procedureKind";
import { OFFICIAL_DEADLINES, officialDeadlineDef, officialDeadlineState, validateOfficialDeadline, type OfficialDeadlineKind } from "../../shared/officialDeadlines";
import { completenessFromChecklist } from "../../shared/procedureWorkflow";
import type { getDb } from "../db";
import { loadAgencyAgreementSignature, loadAgencyAgreementSignaturesByIds, loadAgencyProtocolSignedDocIds } from "./agencyAgreementSignature";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type CircuitRef = { source: "online" | "agency"; id: number };

export const circuitKey = (ref: CircuitRef) => `procedure_circuit:${ref.source}:${ref.id}`;
export const CIRCUIT_PREFIX = "procedure_circuit:";

export function parseCircuitRef(value: string): CircuitRef | null {
  const match = /^(online|agency)_(\d+)$/.exec(value);
  return match ? { source: match[1] as CircuitRef["source"], id: Number(match[2]) } : null;
}

export const parseCircuitRecord = (raw: string | null | undefined): CircuitRecord => {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<CircuitRecord>) : {};
    return { ...EMPTY_CIRCUIT, ...value, history: value.history ?? [], markers: value.markers ?? {}, countrySteps: value.countrySteps ?? {}, deadlines: value.deadlines ?? [] };
  } catch {
    return { ...EMPTY_CIRCUIT, history: [], markers: {}, countrySteps: {}, deadlines: [] };
  }
};

export async function readCircuit(db: Db, ref: CircuitRef): Promise<CircuitRecord> {
  return parseCircuitRecord(await readDraftSetting(db, circuitKey(ref)));
}
async function writeCircuit(db: Db, ref: CircuitRef, record: CircuitRecord): Promise<void> {
  await writeDraftSetting(db, circuitKey(ref), JSON.stringify(record));
}

export type CircuitContext = {
  ref: CircuitRef; fullName: string; email: string; candidateId: number | null; dossierNumber: string;
  destination: string | null; visaType: string | null; procedureLabel: string; kind: ProcedureKind; facts: DossierFacts; changedAt: Date | null;
};

/** Évaluations obligatoires de l'agence encore à remettre (lecture directe de l'état, sans dépendre du service des livrables). */
async function pendingEvaluationLabels(db: Db, ref: CircuitRef, destination: string | null, visaType: string | null): Promise<string[]> {
  const defs = agencyEvaluationsFor(destination, visaType);
  if (defs.length === 0) return [];
  let state: DeliverablesState = { items: {} };
  try {
    const raw = await readDraftSetting(db, `agency_deliverables:${ref.source}:${ref.id}`);
    if (raw) state = { items: (JSON.parse(raw) as Partial<DeliverablesState>).items ?? {} };
  } catch { /* état illisible : tout est considéré à remettre */ }
  return pendingRequiredEvaluations(defs, state).map((def) => def.label);
}

export async function loadCircuitContext(db: Db, ref: CircuitRef): Promise<CircuitContext> {
  let fullName = ""; let email = ""; let candidateId: number | null = null; let dossierNumber = "";
  let destination: string | null = null; let visaType: string | null = null; let status: string | null = null;
  let paymentConfirmed = false; let protocolSigned = false; let changedAt: Date | null = null;
  if (ref.source === "online") {
    const [app] = await db.select().from(applications).where(eq(applications.id, ref.id)).limit(1);
    if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
    ({ fullName, email, destination, visaType } = { fullName: app.fullName, email: app.email, destination: app.destination, visaType: app.visaType });
    candidateId = app.candidateId ?? null; dossierNumber = app.dossierNumber; status = app.dossierStatus;
    paymentConfirmed = app.paymentStatus === "SUCCESS"; protocolSigned = Boolean(app.agreementSigned);
    changedAt = (app.lastStatusUpdateAt as Date | null) ?? (app.updatedAt as Date | null) ?? null;
  } else {
    const [dossier] = await db.select().from(agencyDossiers).where(and(eq(agencyDossiers.id, ref.id), isNull(agencyDossiers.deletedAt))).limit(1);
    if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
    fullName = dossier.fullName; email = dossier.email; destination = dossier.destination; visaType = dossier.visaType; status = dossier.status;
    dossierNumber = `3M-AGN-${String(dossier.id).padStart(4, "0")}`;
    paymentConfirmed = dossier.initialPaymentStatus === "paid";
    protocolSigned = Boolean(await loadAgencyAgreementSignature(db, dossier.id)) || (await loadAgencyProtocolSignedDocIds(db, [dossier.id])).has(dossier.id);
    changedAt = (dossier.lastStatusChangeAt as Date | null) ?? (dossier.updatedAt as Date | null) ?? null;
  }
  if (!candidateId && email) {
    const [account] = await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = LOWER(${email})`).limit(1);
    candidateId = account?.id ?? null;
  }
  const procedureLabel = [destination, visaType].filter(Boolean).join(" · ");
  const files = candidateId ? await db.select({ id: candidateFiles.id, fileType: candidateFiles.fileType, fileName: candidateFiles.fileName, status: candidateFiles.status, fileSizeBytes: candidateFiles.fileSizeBytes, uploadedAt: candidateFiles.uploadedAt }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId)).limit(2000) : [];
  const snapshot = summarizeCountryProcedureChecklist({ destination, procedureType: visaType, documents: files.map((file) => ({ documentType: file.fileType, documentName: file.fileName, status: file.status })) });
  const facts: DossierFacts = {
    status, paymentConfirmed, protocolSigned,
    documentsComplete: candidateId ? completenessFromChecklist(snapshot).complete : false,
    hasAdmissionDocument: files.some((file) => looksLikeAdmissionDocument(`${file.fileName} ${file.fileType}`)),
    hasAccommodationDocument: files.some((file) => looksLikeAccommodationDocument(`${file.fileName} ${file.fileType}`)),
    pendingRequiredEvaluations: await pendingEvaluationLabels(db, ref, destination, visaType),
    fileIssues: checkFileCoherence(files.map((file) => ({ ...file, uploadedAt: file.uploadedAt as Date | null }))),
  };
  return { ref, fullName, email, candidateId, dossierNumber, destination, visaType, procedureLabel, kind: resolveProcedureKind(visaType), facts, changedAt };
}

export type CircuitState = Awaited<ReturnType<typeof loadCircuitState>>;

export async function loadCircuitState(db: Db, ref: CircuitRef, now: Date = new Date()) {
  const context = await loadCircuitContext(db, ref);
  const record = await readCircuit(db, ref);
  const view = buildCircuitView({ procedureLabel: context.procedureLabel, facts: context.facts, record });
  const journey = getEnrichedCandidateJourney(context.destination, context.visaType, context.visaType);
  // Étapes du pays et de la procédure (parcours du catalogue) : les 13 premières sont le traitement interne de l'agence.
  const countrySteps = journey.steps.slice(13).map((step) => ({ id: step.id, label: step.label, done: record.countrySteps[step.id] ?? null }));
  const deadlines = record.deadlines.map((deadline) => {
    const official = officialDeadlineState(deadline, now);
    const def = officialDeadlineDef(deadline.kind);
    return { ...deadline, kind: def.kind, kindLabel: def.label, state: deadlineState(deadline, now), early: official.state === "early", daysLeft: official.daysLeft };
  }).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const findings = checkWorkflowCoherence({ procedureLabel: context.procedureLabel, facts: context.facts, record });
  return {
    dossierNumber: context.dossierNumber, fullName: context.fullName, procedureLabel: context.procedureLabel, kind: context.kind, status: context.facts.status,
    view, countrySteps, countryProgress: countrySteps.length ? Math.round((countrySteps.filter((step) => step.done).length / countrySteps.length) * 100) : null,
    deadlines, findings, history: [...record.history].reverse().slice(0, 30), facts: context.facts, enteredAt: record.enteredAt ?? (context.changedAt ? context.changedAt.toISOString() : null),
  };
}

const requireSteps = (procedureLabel: string) => {
  const steps = stepsForProcedure(procedureLabel);
  if (!steps) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Procédure non qualifiée : précisez le pays et le type de visa du dossier avant d'utiliser le circuit." });
  return steps;
};

async function audit(db: Db, admin: { id: number; email: string }, action: string, ref: CircuitRef, details: string) {
  await db.insert(adminAuditLogs).values({ adminAccountId: admin.id, adminEmail: admin.email, action, category: "case_management", resourceType: `${ref.source}_dossier`, resourceId: String(ref.id), outcome: "success", details: details.slice(0, 2000) }).catch(() => undefined);
}

/**
 * Change l'étape métier. En avant : une étape à la fois, conditions remplies (sinon dérogation motivée). En arrière : motif obligatoire.
 * Le candidat est prévenu (espace client) à chaque avancée.
 */
export async function moveCircuitStep(db: Db, ref: CircuitRef, toKey: string, admin: { id: number; email: string }, options: { overrideReason?: string | null; note?: string | null } = {}) {
  const context = await loadCircuitContext(db, ref);
  const steps = requireSteps(context.procedureLabel);
  const record = await readCircuit(db, ref);
  const current = steps.find((step) => step.key === record.currentStep) ?? deriveStepFromStatus(steps, context.facts.status);
  const target = steps.find((step) => step.key === toKey);
  if (!target) throw new TRPCError({ code: "BAD_REQUEST", message: "Étape inconnue pour cette procédure." });
  const currentIndex = steps.findIndex((step) => step.key === current.key);
  const targetIndex = steps.findIndex((step) => step.key === target.key);
  if (targetIndex === currentIndex) return loadCircuitState(db, ref);
  const note = options.note?.trim() || null;
  let overridden = false;
  if (targetIndex > currentIndex) {
    if (targetIndex !== currentIndex + 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Passez les étapes une par une." });
    const blocking = gatesForStep(target, context.facts, record).filter((gate) => !gate.ok);
    if (blocking.length > 0) {
      const reason = (options.overrideReason ?? "").trim();
      if (reason.length < OVERRIDE_MIN_LENGTH) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `CONDITIONS_NON_REMPLIES: pour entrer dans « ${target.label.fr} » il manque : ${blocking.map((gate) => gate.label).join(" ; ")}.` });
      overridden = true;
      await audit(db, admin, "circuit_override", ref, `Passage à « ${target.label.fr} » avec conditions non remplies (${blocking.map((gate) => gate.label).join(", ")}). Motif : ${reason.slice(0, 300)}`);
    }
  } else if (!note || note.length < 5) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Un retour en arrière exige un motif (5 caractères minimum)." });
  }
  const at = new Date().toISOString();
  const next: CircuitRecord = { ...record, currentStep: target.key, enteredAt: at, history: [...record.history, { step: target.key, at, by: admin.email, note: overridden ? `Dérogation : ${options.overrideReason?.trim()}` : note, override: overridden }].slice(-60) };
  await writeCircuit(db, ref, next);
  await audit(db, admin, "circuit_step_changed", ref, `${current.label.fr} → ${target.label.fr}${note ? `. Note : ${note}` : ""}`);
  // Entrée dans l'après-décision : les tâches (billet, assurance, logement, formalités d'arrivée) sont créées, sans doublon.
  if (target.stage === "after") await createAfterDecisionTasks(db, ref, admin).catch((error) => console.warn("[circuit] tâches après décision non créées", error instanceof Error ? error.message : error));
  if (targetIndex > currentIndex && context.candidateId) {
    // Espace client toujours ; e-mail et WhatsApp selon les préférences du candidat (voir stepNotification).
    const { notifyCandidateStepAdvance } = await import("./stepNotification");
    await notifyCandidateStepAdvance(db, { candidateId: context.candidateId, fullName: context.fullName, email: context.email, dossierNumber: context.dossierNumber, procedureLabel: context.procedureLabel, step: { key: target.key, label: target.label } }).catch((error) => console.warn("[circuit] notification d'étape non envoyée", error instanceof Error ? error.message : error));
  }
  return loadCircuitState(db, ref);
}

export async function setCircuitMarker(db: Db, ref: CircuitRef, key: string, done: boolean, admin: { id: number; email: string }) {
  const context = await loadCircuitContext(db, ref);
  const steps = requireSteps(context.procedureLabel);
  if (!steps.some((step) => (step.markers ?? []).some((marker) => marker.key === key))) throw new TRPCError({ code: "BAD_REQUEST", message: "Élément inconnu pour cette procédure." });
  const record = await readCircuit(db, ref);
  const markers = { ...record.markers };
  if (done) markers[key] = { at: new Date().toISOString(), by: admin.email }; else delete markers[key];
  await writeCircuit(db, ref, { ...record, markers });
  await audit(db, admin, done ? "circuit_marker_set" : "circuit_marker_cleared", ref, key);
  return loadCircuitState(db, ref);
}

export async function setCountryStep(db: Db, ref: CircuitRef, stepId: string, done: boolean, proof: string | null, admin: { id: number; email: string }) {
  const context = await loadCircuitContext(db, ref);
  const journey = getEnrichedCandidateJourney(context.destination, context.visaType, context.visaType);
  if (!journey.steps.slice(13).some((step) => step.id === stepId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Étape du pays inconnue pour cette procédure." });
  const record = await readCircuit(db, ref);
  const countrySteps = { ...record.countrySteps };
  if (done) countrySteps[stepId] = { at: new Date().toISOString(), by: admin.email, proof: proof?.trim() ? proof.trim().slice(0, 300) : null }; else delete countrySteps[stepId];
  await writeCircuit(db, ref, { ...record, countrySteps });
  await audit(db, admin, done ? "circuit_country_step_done" : "circuit_country_step_undone", ref, `${stepId}${proof ? ` · preuve : ${proof.slice(0, 120)}` : ""}`);
  return loadCircuitState(db, ref);
}

/**
 * Ajoute une échéance. Délai officiel typé (invitation, visite médicale, biométrie, test de langue) : le libellé par défaut du type
 * est repris si l'équipe n'en saisit pas ; la date retenue est toujours celle saisie (la suggestion de calcul est faite à l'écran).
 */
export async function addCircuitDeadline(db: Db, ref: CircuitRef, input: { label?: string | null; dueOn: string; kind?: OfficialDeadlineKind | null; eventOn?: string | null }, admin: { id: number; email: string }) {
  const kind = input.kind && input.kind !== "other" ? input.kind : null;
  const label = (input.label ?? "").trim() || (kind ? OFFICIAL_DEADLINES[kind].defaultLabel : "");
  const error = validateDeadline({ label, dueOn: input.dueOn }) ?? validateOfficialDeadline({ kind, dueOn: input.dueOn, eventOn: input.eventOn ?? null }, new Date());
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  const record = await readCircuit(db, ref);
  if (record.deadlines.length >= 30) throw new TRPCError({ code: "BAD_REQUEST", message: "30 échéances au maximum par dossier." });
  if (kind && record.deadlines.some((deadline) => deadline.kind === kind && !deadline.doneAt && deadline.dueOn === input.dueOn)) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette échéance existe déjà pour ce dossier." });
  await writeCircuit(db, ref, { ...record, deadlines: [...record.deadlines, { id: crypto.randomUUID(), label: label.slice(0, 140), dueOn: input.dueOn, ...(kind ? { kind } : {}), ...(input.eventOn ? { eventOn: input.eventOn } : {}), addedBy: admin.email.slice(0, 320) }] });
  await audit(db, admin, "circuit_deadline_added", ref, `${kind ? `[${kind}] ` : ""}${label} · ${input.dueOn}${input.eventOn ? ` (événement du ${input.eventOn})` : ""}`);
  return loadCircuitState(db, ref);
}

export async function updateCircuitDeadline(db: Db, ref: CircuitRef, id: string, action: "done" | "reopen" | "remove", admin: { id: number; email: string }) {
  const record = await readCircuit(db, ref);
  if (!record.deadlines.some((deadline) => deadline.id === id)) throw new TRPCError({ code: "NOT_FOUND", message: "Échéance introuvable." });
  // Rouvrir une échéance remet ses alertes à zéro : elles repartent de l'étape où en est la date.
  const deadlines = action === "remove" ? record.deadlines.filter((deadline) => deadline.id !== id) : record.deadlines.map((deadline) => (deadline.id === id ? (action === "done" ? { ...deadline, doneAt: new Date().toISOString() } : { ...deadline, doneAt: null, noticeStage: null, teamNoticeStage: null, notifiedAt: null }) : deadline));
  await writeCircuit(db, ref, { ...record, deadlines });
  await audit(db, admin, `circuit_deadline_${action}`, ref, id);
  return loadCircuitState(db, ref);
}

// ── Tableau par procédure + cohérence + échéances (toute la liste) ─────────
export type BoardRow = { key: string; ref: CircuitRef; fullName: string; dossierNumber: string; country: string | null; procedure: string; kind: ProcedureKind; stepKey: string; stepLabel: string; stage: string; daysInStep: number; findings: CoherenceFinding[]; candidateId: number | null };

export async function loadCircuitBoard(db: Db, now: Date = new Date()): Promise<{
  rows: BoardRow[];
  columns: Record<string, Array<{ key: string; label: string; count: number; averageDays: number | null }>>;
  incoherent: BoardRow[];
  deadlines: Array<{ key: string; fullName: string; dossierNumber: string; label: string; dueOn: string; state: "overdue" | "soon"; kind: OfficialDeadlineKind; kindLabel: string; country: string | null }>;
}> {
  const apps = await db.select({ id: applications.id, fullName: applications.fullName, email: applications.email, dossierNumber: applications.dossierNumber, destination: applications.destination, visaType: applications.visaType, status: applications.dossierStatus, candidateId: applications.candidateId, paid: applications.paymentStatus, signed: applications.agreementSigned, changed: applications.lastStatusUpdateAt, updated: applications.updatedAt })
    .from(applications).where(and(isNull(applications.deletedAt), notInArray(applications.dossierStatus, ["refuse"]))).orderBy(desc(applications.id)).limit(800);
  const agencyRows = await db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, email: agencyDossiers.email, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType, status: agencyDossiers.status, paid: agencyDossiers.initialPaymentStatus, changed: agencyDossiers.lastStatusChangeAt, updated: agencyDossiers.updatedAt })
    .from(agencyDossiers).where(and(isNull(agencyDossiers.deletedAt), notInArray(agencyDossiers.status, ["refuse"]))).orderBy(desc(agencyDossiers.id)).limit(500);
  const onlineEmails = new Set(apps.map((app) => app.email.trim().toLowerCase()));
  const agencyOnly = agencyRows.filter((row) => !onlineEmails.has(row.email.trim().toLowerCase()));
  const agencyIds = agencyOnly.map((row) => row.id);
  const [signatures, signedDocs] = await Promise.all([loadAgencyAgreementSignaturesByIds(db, agencyIds), loadAgencyProtocolSignedDocIds(db, agencyIds)]);
  const settings = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${CIRCUIT_PREFIX}%`)).limit(5000);
  const records = new Map(settings.map((row) => [String(row.key).slice(CIRCUIT_PREFIX.length), parseCircuitRecord(row.value)] as const));
  const deliverableRows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "agency_deliverables:%")).limit(5000);
  const deliverables = new Map(deliverableRows.map((row) => {
    let items: DeliverablesState["items"] = {};
    try { items = (JSON.parse(String(row.value)) as Partial<DeliverablesState>).items ?? {}; } catch { /* état illisible */ }
    return [String(row.key).slice("agency_deliverables:".length), { items }] as const;
  }));

  const rows: BoardRow[] = [];
  const deadlines: Array<{ key: string; fullName: string; dossierNumber: string; label: string; dueOn: string; state: "overdue" | "soon"; kind: OfficialDeadlineKind; kindLabel: string; country: string | null }> = [];
  const push = (source: "online" | "agency", row: { id: number; fullName: string; dossierNumber: string; destination: string | null; visaType: string | null; status: string; paid: boolean; signed: boolean; changed: Date | null; candidateId: number | null }) => {
    const key = `${source}:${row.id}`;
    const record = records.get(key) ?? { ...EMPTY_CIRCUIT, history: [], markers: {}, countrySteps: {}, deadlines: [] };
    const procedure = [row.destination, row.visaType].filter(Boolean).join(" · ");
    const kind = resolveProcedureKind(row.visaType);
    const steps = stepsForProcedure(procedure);
    // Dossiers décidés et clos : hors tableau (le circuit « après décision » reste suivi par les tâches).
    const facts: DossierFacts = {
      status: row.status, paymentConfirmed: row.paid, protocolSigned: row.signed, documentsComplete: false, hasAdmissionDocument: false, hasAccommodationDocument: false,
      pendingRequiredEvaluations: pendingRequiredEvaluations(agencyEvaluationsFor(row.destination, row.visaType), deliverables.get(key) ?? { items: {} }).map((def) => def.label),
    };
    const step = steps ? (steps.find((item) => item.key === record.currentStep) ?? deriveStepFromStatus(steps, row.status)) : null;
    const entered = record.enteredAt ? new Date(record.enteredAt) : row.changed;
    const findings = checkWorkflowCoherence({ procedureLabel: procedure, facts, record });
    rows.push({ key, ref: { source, id: row.id }, fullName: row.fullName, dossierNumber: row.dossierNumber, country: row.destination, procedure, kind, stepKey: step?.key ?? "unknown", stepLabel: step?.label.fr ?? "Procédure non qualifiée", stage: step?.stage ?? "unknown", daysInStep: entered ? Math.max(0, Math.floor((now.getTime() - entered.getTime()) / 86_400_000)) : 0, findings, candidateId: row.candidateId });
    for (const deadline of record.deadlines) {
      const state = deadlineState(deadline, now);
      const def = officialDeadlineDef(deadline.kind);
      if (state === "overdue" || state === "soon") deadlines.push({ key, fullName: row.fullName, dossierNumber: row.dossierNumber, label: deadline.label, dueOn: deadline.dueOn, state, kind: def.kind, kindLabel: def.label, country: row.destination });
    }
  };
  for (const app of apps) push("online", { id: app.id, fullName: app.fullName, dossierNumber: app.dossierNumber, destination: app.destination, visaType: app.visaType, status: app.status, paid: app.paid === "SUCCESS", signed: Boolean(app.signed), changed: (app.changed as Date | null) ?? (app.updated as Date | null), candidateId: app.candidateId ?? null });
  for (const row of agencyOnly) push("agency", { id: row.id, fullName: row.fullName, dossierNumber: `3M-AGN-${String(row.id).padStart(4, "0")}`, destination: row.destination, visaType: row.visaType, status: row.status, paid: row.paid === "paid", signed: signatures.has(row.id) || signedDocs.has(row.id), changed: (row.changed as Date | null) ?? (row.updated as Date | null), candidateId: null });

  const columns: Record<string, Array<{ key: string; label: string; count: number; averageDays: number | null }>> = {};
  for (const kind of ["travail", "etudes", "visiteur", "famille", "residence", "evisa"] as const) {
    const steps = stepsForProcedure(kind) ?? [];
    columns[kind] = steps.map((step) => {
      const inStep = rows.filter((row) => row.kind === kind && row.stepKey === step.key);
      return { key: step.key, label: step.label.fr, count: inStep.length, averageDays: inStep.length ? Math.round(inStep.reduce((sum, row) => sum + row.daysInStep, 0) / inStep.length) : null };
    });
  }
  const severityRank = { high: 0, medium: 1, low: 2 } as const;
  const incoherent = rows.filter((row) => row.findings.length > 0).sort((a, b) => severityRank[a.findings[0].severity] - severityRank[b.findings[0].severity]);
  deadlines.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  return { rows, columns, incoherent, deadlines };
}

/**
 * Alertes des échéances et délais officiels (candidat : espace, e-mail, WhatsApp ; équipe : cloche + récapitulatif), une fois par étape.
 * Le détail est dans server/scheduled/officialDeadlineReminders.ts ; cette fonction garde le nom utilisé par la minuterie.
 */
export async function notifyCircuitDeadlines(db: Db, now: Date = new Date()): Promise<{ notified: number }> {
  const { runOfficialDeadlineReminders } = await import("../scheduled/officialDeadlineReminders");
  const summary = await runOfficialDeadlineReminders(db, { now });
  return { notified: summary.outcomes.filter((outcome) => outcome.candidateNotified).length };
}

/** Crée les tâches de l'après-décision favorable (idempotent : une tâche déjà créée n'est jamais recréée). */
export async function createAfterDecisionTasks(db: Db, ref: CircuitRef, admin: { id: number; email: string }): Promise<{ created: number; existing: number; caseNumber: string }> {
  const context = await loadCircuitContext(db, ref);
  const templates = afterDecisionTasksFor(context.procedureLabel);
  if (templates.length === 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Procédure non qualifiée : précisez le pays et le type de visa avant de créer les tâches." });
  const [operationalCase] = await db.select({ id: cases.id, caseNumber: cases.caseNumber, assignedAdminId: cases.assignedAdminId }).from(cases)
    .where(ref.source === "online" ? eq(cases.legacyApplicationId, ref.id) : eq(cases.legacyAgencyDossierId, ref.id)).limit(1);
  if (!operationalCase) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun dossier opérationnel lié : les tâches ne peuvent pas être créées." });
  const existing = await db.select({ description: caseTasks.description }).from(caseTasks).where(and(eq(caseTasks.caseId, operationalCase.id), like(caseTasks.description, "[auto:after:%"))).limit(100);
  const have = new Set(existing.map((row) => String(row.description ?? "").split("]")[0]));
  const toInsert = templates.filter((task) => !have.has(`[auto:after:${task.tag}`));
  const dueAt = new Date(Date.now() + 7 * 86_400_000);
  for (const task of toInsert) {
    await db.insert(caseTasks).values({ caseId: operationalCase.id, title: task.title, description: `[auto:after:${task.tag}] ${task.description}`, assignedAdminId: operationalCase.assignedAdminId ?? null, dueAt, createdByAdminId: admin.id });
  }
  if (toInsert.length > 0) await audit(db, admin, "circuit_after_decision_tasks", ref, `${toInsert.map((task) => task.title).join(", ")}`);
  return { created: toInsert.length, existing: templates.length - toInsert.length, caseNumber: operationalCase.caseNumber };
}

// ── Vue candidat : avancement de sa procédure (étapes validées, progression du pays, échéances) ─────────────────────────────────
export async function resolveCandidateCircuitRef(db: Db, candidate: { id: number; email: string; activeDossierNumber?: string | null }): Promise<CircuitRef | null> {
  const active = candidate.activeDossierNumber?.trim();
  if (active) {
    const agency = /^3M-AGN-(\d+)$/.exec(active);
    if (agency) return { source: "agency", id: Number(agency[1]) };
    const [app] = await db.select({ id: applications.id }).from(applications).where(and(eq(applications.dossierNumber, active), isNull(applications.deletedAt))).limit(1);
    if (app) return { source: "online", id: app.id };
  }
  const [latest] = await db.select({ id: applications.id }).from(applications)
    .where(and(sql`LOWER(${applications.email}) = LOWER(${candidate.email})`, isNull(applications.deletedAt))).orderBy(desc(applications.id)).limit(1);
  return latest ? { source: "online", id: latest.id } : null;
}

export async function loadCandidateCircuitView(db: Db, ref: CircuitRef, now: Date = new Date()) {
  const state = await loadCircuitState(db, ref, now);
  if (!state.view) return null;
  return {
    procedureLabel: state.procedureLabel,
    steps: state.view.steps.map((step) => ({ key: step.key, label: step.label, state: step.state })),
    currentLabel: state.view.steps[state.view.currentIndex]?.label ?? null,
    nextLabel: state.view.next?.label ?? null,
    percent: Math.round((state.view.currentIndex / Math.max(1, state.view.total - 1)) * 100),
    countryProgress: state.countryProgress,
    countrySteps: state.countrySteps.map((step) => ({ label: step.label, done: Boolean(step.done), doneAt: step.done?.at ?? null })),
    deadlines: state.deadlines.filter((deadline) => deadline.state !== "done").map((deadline) => ({ label: deadline.label, dueOn: deadline.dueOn, state: deadline.state, kind: deadline.kind, kindLabel: deadline.kind === "other" ? null : deadline.kindLabel, daysLeft: deadline.daysLeft, action: deadline.state === "later" && !deadline.early ? null : officialDeadlineDef(deadline.kind).candidateAction })),
  };
}

let deadlineTimer: ReturnType<typeof setInterval> | null = null;
/** Rappel automatique des échéances de dossier au candidat (toutes les heures, aux heures de bureau). Coupure : CIRCUIT_DEADLINES_AUTO=off. */
export function startCircuitDeadlineAuto(): void {
  if (deadlineTimer || (process.env.CIRCUIT_DEADLINES_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { isWithinSendWindow } = await import("../../shared/bilanRelanceAuto");
      if (!isWithinSendWindow(new Date())) return;
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const { notified } = await notifyCircuitDeadlines(db);
      if (notified > 0) console.log(`[circuit-echeances-auto] ${notified} rappel(s) d'échéance envoyé(s)`);
    } catch (error) {
      console.warn("[circuit-echeances-auto] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 300_000).unref?.();
  deadlineTimer = setInterval(() => void run(), 60 * 60 * 1000);
  deadlineTimer.unref?.();
}
