import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, applications, candidateFiles, candidates, clientDocuments } from "../../drizzle/schema";
import { getDb } from "../db";
import { resolveClientDocumentUrl } from "./resolveClientDocumentUrl";
import { buildZip, uniqueZipNames, type ZipEntry } from "./zipStore";
import { buildArchiveSheetPdf, type ArchiveSheet, type ArchiveSheetSection } from "../utils/dossierArchiveSheetPdf";
import { dossierStatusLabel, formatDestinationLabel } from "../../shared/dossierStages";
import { procedureLabelForDossier } from "../../shared/clientMultiDossier";

export const EXPORT_MAX_FILES = 60;
export const EXPORT_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const EXPORT_MAX_TOTAL_BYTES = 150 * 1024 * 1024;

const TYPE_LABELS: Record<string, string> = {
  cv: "CV",
  passeport: "Passeport",
  diplome: "Diplome",
  releve_notes: "Releve_de_notes",
  photo: "Photo",
  justificatif_domicile: "Justificatif_de_domicile",
  extrait_naissance: "Acte_de_naissance",
  casier_judiciaire: "Casier_judiciaire",
  justificatif_paiement: "Justificatif_de_paiement",
  document_remis_main_propre: "Document_remis_en_agence",
  autre: "Autre",
};

const STATUS_LABELS: Record<string, string> = { uploaded: "à vérifier", verified: "validée", rejected: "rejetée" };

export type ExportFileRow = {
  id: number;
  fileType: string;
  fileName: string;
  fileUrl: string;
  fileKey: string;
  status: string;
  rejectionReason: string | null;
  uploadedAt: Date;
};

export type ExportSkip = { fileName: string; reason: string };

export type DossierExportResult = {
  zip: Buffer;
  fileName: string;
  included: number;
  skipped: ExportSkip[];
  /** Documents produits par 3M ajoutés à l'archive (fiche, relevés de paiement). */
  generated: number;
};

/** Pièce d'un autre registre (documents du dossier en ligne, dossier agence, protocoles signés), rangée dans un sous-dossier. */
export type ExtraExportFile = { folder: string; fileName: string; location: string; label: string; status: string; at: Date };
export type GeneratedExportFile = { name: string; data: Buffer };

/** Ce que l'archive ajoute aux pièces du compte : fiche d'archive, relevés de paiement, pièces des dossiers rattachés. */
export type ArchiveExtras = { sheetSections: ArchiveSheetSection[]; extraFiles: ExtraExportFile[]; generated: GeneratedExportFile[] };

export type ArchiveCandidate = { id: number; fullName: string; email: string; phone: string | null; nationality: string | null; dateOfBirth: string | null; activeDossierNumber: string | null; createdAt: Date | null };

const asciiSlug = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");

/** Nom d'une pièce dans l'archive : « Passeport_validee_passeport.pdf » (catégorie + statut + nom d'origine). */
export function exportEntryName(row: Pick<ExportFileRow, "fileType" | "fileName" | "status">): string {
  const type = TYPE_LABELS[row.fileType] ?? asciiSlug(row.fileType) ?? "Document";
  const status = asciiSlug(STATUS_LABELS[row.status] ?? row.status);
  return `${type}_${status}_${asciiSlug(row.fileName) || "fichier"}`;
}

/** Index lisible placé à la racine : ce qui est inclus, ce qui ne l'est pas et pourquoi. */
export function buildExportIndex(input: { candidateName: string; reference: string; generatedAt: Date; rows: ExportFileRow[]; names: string[]; skipped: ExportSkip[] }): string {
  const lines = [
    "3M TRAVEL AGENCY — Export des pièces du dossier",
    `Candidat : ${input.candidateName}`,
    `Référence : ${input.reference}`,
    `Établi le : ${input.generatedAt.toISOString().slice(0, 10)}`,
    "Document confidentiel : à usage interne et pour la transmission autorisée par le candidat.",
    "",
    `Pièces incluses (${input.names.length}) :`,
    ...input.rows
      .filter((_, index) => input.names[index])
      .map((row, index) => `- ${input.names[index]} | ${TYPE_LABELS[row.fileType] ?? row.fileType} | ${STATUS_LABELS[row.status] ?? row.status} | déposée le ${row.uploadedAt.toISOString().slice(0, 10)}${row.rejectionReason && row.status === "rejected" ? ` | motif : ${row.rejectionReason.replace(/\s+/g, " ").slice(0, 200)}` : ""}`),
  ];
  if (input.skipped.length > 0) {
    lines.push("", `Pièces non incluses (${input.skipped.length}) :`, ...input.skipped.map((item) => `- ${item.fileName} : ${item.reason}`));
  }
  return lines.join("\n") + "\n";
}

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; arrayBuffer: () => Promise<ArrayBuffer>; headers?: { get: (name: string) => string | null } }>;

/**
 * Construit l'archive des pièces d'un candidat (hors pièces rejetées si `includeRejected` est faux).
 * Les limites (nombre, taille d'une pièce, taille totale) protègent le serveur : ce qui dépasse est listé comme non inclus.
 */
export async function buildDossierExport(
  input: { candidateId: number; includeRejected?: boolean; now?: Date; generatedBy?: string | null },
  deps: { fetcher?: Fetcher; resolveUrl?: (url: string) => Promise<string>; extras?: (candidate: ArchiveCandidate, rows: ExportFileRow[]) => Promise<ArchiveExtras>; sheetPdf?: (sheet: ArchiveSheet) => Promise<Buffer> } = {},
): Promise<DossierExportResult | null> {
  const db = await getDb();
  if (!db) throw new Error("Base de données indisponible");
  const [candidate] = await db
    .select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone, nationality: candidates.nationality, dateOfBirth: candidates.dateOfBirth, activeDossierNumber: candidates.activeDossierNumber, createdAt: candidates.createdAt })
    .from(candidates)
    .where(and(eq(candidates.id, input.candidateId), isNull(candidates.deletedAt)))
    .limit(1);
  if (!candidate) return null;

  const allRows = (await db
    .select({ id: candidateFiles.id, fileType: candidateFiles.fileType, fileName: candidateFiles.fileName, fileUrl: candidateFiles.fileUrl, fileKey: candidateFiles.fileKey, status: candidateFiles.status, rejectionReason: candidateFiles.rejectionReason, uploadedAt: candidateFiles.uploadedAt })
    .from(candidateFiles)
    .where(eq(candidateFiles.candidateId, input.candidateId))
    .orderBy(asc(candidateFiles.fileType), asc(candidateFiles.uploadedAt))
    .limit(500)) as ExportFileRow[];

  const skipped: ExportSkip[] = [];
  const wanted = allRows.filter((row) => {
    if (row.status === "rejected" && !input.includeRejected) {
      skipped.push({ fileName: row.fileName, reason: "pièce rejetée (non incluse par défaut)" });
      return false;
    }
    return true;
  });

  const fetcher = deps.fetcher ?? ((url: string) => fetch(url));
  const resolveUrl = deps.resolveUrl ?? resolveClientDocumentUrl;
  const now = input.now ?? new Date();
  const archiveCandidate: ArchiveCandidate = { id: candidate.id, fullName: candidate.fullName, email: String(candidate.email ?? ""), phone: candidate.phone ?? null, nationality: candidate.nationality ?? null, dateOfBirth: candidate.dateOfBirth ?? null, activeDossierNumber: candidate.activeDossierNumber ?? null, createdAt: candidate.createdAt ?? null };
  // Les compléments (fiche, relevés, autres registres) ne doivent jamais empêcher l'export des pièces.
  let extras: ArchiveExtras = { sheetSections: [], extraFiles: [], generated: [] };
  try {
    extras = await (deps.extras ?? loadArchiveExtras)(archiveCandidate, allRows);
  } catch (error) {
    console.error("[Dossier Export] compléments indisponibles", error instanceof Error ? error.message : error);
  }

  type Task = { fileName: string; location: string; zipName: string; at: Date; row?: ExportFileRow; extra?: ExtraExportFile };
  const tasks: Task[] = [
    ...wanted.map((row) => ({ fileName: row.fileName, location: row.fileKey || row.fileUrl, zipName: exportEntryName(row), at: row.uploadedAt, row })),
    ...extras.extraFiles.map((extra) => ({ fileName: extra.fileName, location: extra.location, zipName: `${extra.folder}/${asciiSlug(extra.fileName) || "fichier"}`, at: extra.at, extra })),
  ];
  const included: Task[] = [];
  const contents: Buffer[] = [];
  let total = 0;
  for (const task of tasks) {
    if (included.length >= EXPORT_MAX_FILES) {
      skipped.push({ fileName: task.fileName, reason: `limite de ${EXPORT_MAX_FILES} pièces atteinte` });
      continue;
    }
    try {
      const url = await resolveUrl(task.location);
      if (!/^https?:\/\//i.test(url)) {
        skipped.push({ fileName: task.fileName, reason: "fichier non récupérable depuis le stockage" });
        continue;
      }
      const response = await fetcher(url);
      if (!response.ok) {
        skipped.push({ fileName: task.fileName, reason: `stockage indisponible (${response.status})` });
        continue;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > EXPORT_MAX_FILE_BYTES) {
        skipped.push({ fileName: task.fileName, reason: "fichier trop volumineux pour l'export" });
        continue;
      }
      if (total + bytes.length > EXPORT_MAX_TOTAL_BYTES) {
        skipped.push({ fileName: task.fileName, reason: "taille totale maximale de l'export atteinte" });
        continue;
      }
      total += bytes.length;
      included.push(task);
      contents.push(bytes);
    } catch {
      skipped.push({ fileName: task.fileName, reason: "erreur de lecture du fichier" });
    }
  }

  // Même numéro de compte que partout ailleurs (COMPTE-00001), jamais « COMPTE-1 ».
  const reference = candidate.activeDossierNumber || `COMPTE-${String(candidate.id).padStart(5, "0")}`;
  const generatedFiles = [...extras.generated];
  const names = uniqueZipNames([...included.map((task) => task.zipName), ...generatedFiles.map((file) => file.name)]);
  const pieceNames = names.slice(0, included.length);
  const accountRows = included.filter((task) => task.row).map((task) => task.row as ExportFileRow);
  const accountNames = included.map((task, index) => (task.row ? pieceNames[index] : null)).filter((name): name is string => Boolean(name));
  const otherLines = included
    .map((task, index) => (task.extra ? `- ${pieceNames[index]} | ${task.extra.label} | ${task.extra.status} | du ${task.extra.at.toISOString().slice(0, 10)}` : null))
    .filter((line): line is string => Boolean(line));
  let index = buildExportIndex({ candidateName: candidate.fullName, reference, generatedAt: now, rows: accountRows, names: accountNames, skipped });
  if (otherLines.length > 0 || generatedFiles.length > 0) {
    index += ["", `Documents des dossiers rattachés (${otherLines.length}) :`, ...(otherLines.length ? otherLines : ["- aucun"]), "", "Documents établis par 3M pour cette archive :", "- FICHE_DOSSIER.pdf | fiche d'archive (identité, dossiers, signatures, paiements, pièces)", ...generatedFiles.map((file) => `- ${file.name}`)].join("\n") + "\n";
  } else {
    index += "\nDocument établi par 3M pour cette archive :\n- FICHE_DOSSIER.pdf | fiche d'archive (identité, dossiers, signatures, paiements, pièces)\n";
  }

  // Fiche d'archive : identité et dossiers (compléments), puis l'inventaire des pièces telles qu'archivées.
  const inventory: ArchiveSheetSection = {
    title: "Inventaire de l'archive",
    rows: [
      ["Pièces incluses", String(included.length)],
      ["Pièces non incluses", skipped.length ? `${skipped.length} (détail dans LISEZ-MOI.txt)` : "0"],
      ["Pièces du compte par statut", summarizeStatuses(allRows)],
    ],
  };
  const sheet: ArchiveSheet = {
    reference,
    candidateName: candidate.fullName,
    generatedAt: now,
    generatedBy: input.generatedBy ?? null,
    sections: extras.sheetSections.length ? [...extras.sheetSections, inventory] : [identitySection(archiveCandidate), inventory],
  };
  const entries: ZipEntry[] = [
    { name: "LISEZ-MOI.txt", data: Buffer.from(index, "utf8"), modifiedAt: now },
  ];
  try {
    entries.push({ name: "FICHE_DOSSIER.pdf", data: await (deps.sheetPdf ?? buildArchiveSheetPdf)(sheet), modifiedAt: now });
  } catch (error) {
    console.error("[Dossier Export] fiche non générée", error instanceof Error ? error.message : error);
  }
  entries.push(...included.map((task, position) => ({ name: pieceNames[position], data: contents[position], modifiedAt: task.at })));
  entries.push(...generatedFiles.map((file, position) => ({ name: names[included.length + position], data: file.data, modifiedAt: now })));
  return {
    zip: buildZip(entries),
    fileName: `Dossier_${asciiSlug(reference) || candidate.id}_pieces.zip`,
    included: included.length,
    skipped,
    generated: entries.filter((entry) => entry.name === "FICHE_DOSSIER.pdf").length + generatedFiles.length,
  };
}

function summarizeStatuses(rows: ExportFileRow[]): string {
  if (rows.length === 0) return "aucune pièce déposée";
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  return Array.from(counts.entries()).map(([status, count]) => `${count} ${STATUS_LABELS[status] ?? status}`).join(", ");
}

const dateFr = (value: Date | string | number | null | undefined): string => {
  if (value === null || value === undefined || value === "") return "—";
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" });
};

export function identitySection(candidate: ArchiveCandidate): ArchiveSheetSection {
  return {
    title: "Identité et compte",
    rows: [
      ["Nom complet", candidate.fullName],
      ["E-mail", candidate.email || "—"],
      ["Téléphone", candidate.phone || "—"],
      ["Nationalité", candidate.nationality || "—"],
      ["Date de naissance", candidate.dateOfBirth || "—"],
      ["Compte client", `COMPTE-${String(candidate.id).padStart(5, "0")}${candidate.createdAt ? `, créé le ${dateFr(candidate.createdAt)}` : ""}`],
      ["Dossier actif", candidate.activeDossierNumber || "—"],
    ],
  };
}

const PAYMENT_STATUS_FR: Record<string, string> = { PENDING: "en attente", SUCCESS: "confirmé", FAILED: "échoué", CANCELLED: "annulé", unknown: "non renseigné", pending: "en attente", paid: "confirmé" };

/**
 * Compléments de l'archive, lus en base : dossiers rattachés (en ligne par compte ou e-mail, agence par e-mail), signatures des protocoles,
 * situation des paiements avec relevé PDF, et pièces des autres registres (documents du dossier en ligne, dossier agence).
 */
export async function loadArchiveExtras(candidate: ArchiveCandidate, _rows: ExportFileRow[]): Promise<ArchiveExtras> {
  const db = await getDb();
  if (!db) throw new Error("Base de données indisponible");
  const email = candidate.email.trim().toLowerCase();
  const online = await db
    .select({ id: applications.id, dossierNumber: applications.dossierNumber, destination: applications.destination, visaType: applications.visaType, paymentStatus: applications.paymentStatus, dossierStatus: applications.dossierStatus, agreementSigned: applications.agreementSigned, agreementSignedAt: applications.agreementSignedAt, agreementSignatureName: applications.agreementSignatureName, secondAgreementSigned: applications.secondAgreementSigned, secondAgreementSignedAt: applications.secondAgreementSignedAt, secondAgreementSignatureName: applications.secondAgreementSignatureName, createdAt: applications.createdAt })
    .from(applications)
    .where(and(or(eq(applications.candidateId, candidate.id), email ? sql`LOWER(${applications.email}) = ${email}` : sql`FALSE`), isNull(applications.deletedAt)))
    .limit(20);
  const agency = email
    ? await db
      .select({ id: agencyDossiers.id, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType, status: agencyDossiers.status, initialPaymentStatus: agencyDossiers.initialPaymentStatus, createdAt: agencyDossiers.createdAt })
      .from(agencyDossiers)
      .where(and(sql`LOWER(${agencyDossiers.email}) = ${email}`, isNull(agencyDossiers.deletedAt)))
      .limit(20)
    : [];

  const { loadAgencyAgreementSignaturesByIds } = await import("./agencyAgreementSignature");
  const agencySignatures = await loadAgencyAgreementSignaturesByIds(db, agency.map((row) => row.id)).catch(() => new Map());

  const dossierLines: string[] = [];
  const signatureLines: string[] = [];
  const paymentLines: string[] = [];
  const generated: GeneratedExportFile[] = [];
  const refs: Array<{ source: "online" | "agency"; id: number; number: string }> = [
    ...online.map((row) => ({ source: "online" as const, id: row.id, number: row.dossierNumber })),
    ...agency.map((row) => ({ source: "agency" as const, id: row.id, number: `3M-AGN-${String(row.id).padStart(4, "0")}` })),
  ];
  for (const row of online) {
    dossierLines.push(`${row.dossierNumber} — en ligne, ${formatDestinationLabel(row.destination)}${row.visaType ? ` (${procedureLabelForDossier({ visaType: row.visaType })})` : ""}, ouvert le ${dateFr(row.createdAt)} ; étape : ${row.dossierStatus ? dossierStatusLabel(row.dossierStatus, `${row.destination ?? ""} ${row.visaType ?? ""}`) : "—"} ; paiement des frais : ${PAYMENT_STATUS_FR[row.paymentStatus] ?? row.paymentStatus}`);
    if (row.agreementSigned) signatureLines.push(`${row.dossierNumber} — Protocole d'accord N°01 signé électroniquement le ${dateFr(row.agreementSignedAt)}${row.agreementSignatureName ? ` par ${row.agreementSignatureName}` : ""}`);
    if (row.secondAgreementSigned) signatureLines.push(`${row.dossierNumber} — Protocole N°02 signé électroniquement le ${dateFr(row.secondAgreementSignedAt)}${row.secondAgreementSignatureName ? ` par ${row.secondAgreementSignatureName}` : ""}`);
  }
  for (const row of agency) {
    const number = `3M-AGN-${String(row.id).padStart(4, "0")}`;
    dossierLines.push(`${number} — agence, ${formatDestinationLabel(row.destination)}${row.visaType ? ` (${procedureLabelForDossier({ visaType: row.visaType })})` : ""}, ouvert le ${dateFr(row.createdAt)} ; étape : ${row.status ? dossierStatusLabel(row.status, `${row.destination ?? ""} ${row.visaType ?? ""}`) : "—"} ; paiement des frais : ${PAYMENT_STATUS_FR[row.initialPaymentStatus] ?? row.initialPaymentStatus}`);
    const signature = agencySignatures.get(row.id);
    if (signature) signatureLines.push(`${number} — Protocole d'accord N°01 signé électroniquement le ${dateFr(signature.signedAt)} par ${signature.signatureName}${signature.empreinteSha ? ` (empreinte ${signature.empreinteSha})` : ""}`);
  }

  if (refs.length > 0) {
    const { loadLedgerState } = await import("./paymentLedger");
    const { generatePaymentStatementPdf } = await import("./paymentStatement");
    const { formatMoney, ledgerSentence } = await import("../../shared/paymentLedger");
    const { balanceDueSentence, doualaToday } = await import("../../shared/balanceDue");
    for (const ref of refs) {
      try {
        const { dossier, ledger, summary } = await loadLedgerState(db, ref);
        if (!dossier.paymentConfirmed && summary.activeEntries.length === 0 && ledger.entries.length === 0) continue;
        const due = balanceDueSentence({ dueDate: ledger.dueDate, balance: summary.balance, today: doualaToday() });
        const reminders = (ledger.remindersSent ?? []).length;
        paymentLines.push(`${dossier.dossierNumber} — ${dossier.paymentConfirmed ? ledgerSentence(summary) : "Frais d'ouverture non confirmés."}${dossier.paymentConfirmed ? ` Premier reçu : ${formatMoney(summary.initialAmount, summary.currency)}.` : ""}${due ? ` ${due}` : ""}${reminders ? ` Rappels de solde envoyés : ${reminders}.` : ""}`);
        const statement = await generatePaymentStatementPdf(db, ref);
        generated.push({ name: `Paiements/${asciiSlug(statement.fileName) || `Releve_${ref.number}.pdf`}`, data: statement.pdf });
      } catch (error) {
        paymentLines.push(`${ref.number} — situation des paiements indisponible au moment de l'export.`);
        console.error("[Dossier Export] paiements", ref.number, error instanceof Error ? error.message : error);
      }
    }
  }

  const extraFiles: ExtraExportFile[] = [];
  if (online.length > 0 && email) {
    const docs = await db
      .select({ id: clientDocuments.id, documentName: clientDocuments.documentName, documentUrl: clientDocuments.documentUrl, status: clientDocuments.status, uploadedAt: clientDocuments.uploadedAt, evaluationId: clientDocuments.evaluationId })
      .from(clientDocuments)
      .where(and(sql`LOWER(${clientDocuments.candidateEmail}) = ${email}`, inArray(clientDocuments.evaluationId, online.map((row) => row.id))))
      .orderBy(asc(clientDocuments.uploadedAt))
      .limit(100);
    for (const doc of docs) {
      if (!doc.documentUrl || doc.status === "rejected") continue;
      const number = online.find((row) => row.id === doc.evaluationId)?.dossierNumber ?? "dossier";
      extraFiles.push({ folder: `Dossier_${asciiSlug(number)}`, fileName: doc.documentName, location: doc.documentUrl, label: /protocole/i.test(doc.documentName) ? "protocole signé" : "document du dossier en ligne", status: doc.status === "verified" ? "validé" : "reçu", at: new Date(doc.uploadedAt) });
    }
  }
  if (agency.length > 0) {
    const docs = await db
      .select({ id: agencyDossierDocuments.id, dossierId: agencyDossierDocuments.dossierId, documentName: agencyDossierDocuments.documentName, documentUrl: agencyDossierDocuments.documentUrl, verificationStatus: agencyDossierDocuments.verificationStatus, createdAt: agencyDossierDocuments.createdAt })
      .from(agencyDossierDocuments)
      .where(inArray(agencyDossierDocuments.dossierId, agency.map((row) => row.id)))
      .orderBy(asc(agencyDossierDocuments.createdAt))
      .limit(100);
    for (const doc of docs) {
      if (!doc.documentUrl || doc.verificationStatus === "rejected") continue;
      const number = `3M-AGN-${String(doc.dossierId).padStart(4, "0")}`;
      extraFiles.push({ folder: `Dossier_${number}`, fileName: doc.documentName, location: doc.documentUrl, label: /protocole/i.test(doc.documentName) ? "protocole signé" : "document du dossier agence", status: doc.verificationStatus === "verified" ? "validé" : "à vérifier", at: new Date(doc.createdAt) });
    }
  }

  return {
    sheetSections: [
      identitySection(candidate),
      { title: "Dossiers", lines: dossierLines, empty: "Aucun dossier de traitement rattaché à ce compte." },
      { title: "Mandats et protocoles signés", lines: signatureLines, empty: "Aucun protocole signé enregistré." },
      { title: "Paiements", lines: paymentLines, empty: "Aucun paiement enregistré." },
    ],
    extraFiles,
    generated,
  };
}
