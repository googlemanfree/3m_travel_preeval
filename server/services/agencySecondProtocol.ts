/**
 * Second protocole d'accord (N°02) d'un dossier d'agence (3M-AGN-*).
 * Stocké dans agency_settings (une ligne par dossier) : aucune migration, aucune écriture du statut du dossier.
 * Il se propose après la confirmation du paiement ET la signature du Protocole N°01, pour un employeur et un poste précis ;
 * le candidat le signe ensuite dans son espace client. Les dossiers en ligne gardent leur propre circuit (table applications).
 */
import { and, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { agencyDossiers, agencySettings } from "../../drizzle/schema";
import type { getDb } from "../db";
import { loadAgencyAgreementSignature } from "./agencyAgreementSignature";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const AGENCY_SECOND_PROTOCOL_PREFIX = "agency_second_protocol:";
export const agencySecondProtocolKey = (dossierId: number) => `${AGENCY_SECOND_PROTOCOL_PREFIX}${dossierId}`;
export const agencyDossierNumber = (dossierId: number) => `3M-AGN-${String(dossierId).padStart(4, "0")}`;

export type AgencySecondProtocolSignature = {
  signedAt: string;
  signatureName: string;
  ipAddress: string;
  empreinteSha: string;
  pdfUrl: string | null;
  formulaChosen: string | null;
};

export type AgencySecondProtocol = {
  dossierId: number;
  dossierNumber: string;
  readyAt: string;
  readyBy: string;
  employer: string;
  position: string;
  signed: AgencySecondProtocolSignature | null;
};

export function parseAgencySecondProtocol(raw: string | null | undefined): AgencySecondProtocol | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AgencySecondProtocol>;
    if (!parsed?.dossierId || !parsed.readyAt || !parsed.employer || !parsed.position) return null;
    const signed = parsed.signed && parsed.signed.signedAt && parsed.signed.signatureName
      ? {
          signedAt: String(parsed.signed.signedAt), signatureName: String(parsed.signed.signatureName), ipAddress: String(parsed.signed.ipAddress ?? ""),
          empreinteSha: String(parsed.signed.empreinteSha ?? ""), pdfUrl: parsed.signed.pdfUrl ?? null, formulaChosen: parsed.signed.formulaChosen ?? null,
        }
      : null;
    return {
      dossierId: Number(parsed.dossierId), dossierNumber: String(parsed.dossierNumber ?? agencyDossierNumber(Number(parsed.dossierId))),
      readyAt: String(parsed.readyAt), readyBy: String(parsed.readyBy ?? ""), employer: String(parsed.employer), position: String(parsed.position), signed,
    };
  } catch {
    return null;
  }
}

export async function loadAgencySecondProtocol(db: Db, dossierId: number): Promise<AgencySecondProtocol | null> {
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, agencySecondProtocolKey(dossierId))).limit(1);
  return parseAgencySecondProtocol(row?.value);
}

async function saveAgencySecondProtocol(db: Db, record: AgencySecondProtocol): Promise<void> {
  const key = agencySecondProtocolKey(record.dossierId);
  const settingValue = JSON.stringify(record);
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue, updatedAt: new Date() }).where(eq(agencySettings.id, existing.id));
  else await db.insert(agencySettings).values({ settingKey: key, settingValue });
}

/** Prérequis et état d'un dossier d'agence : paiement confirmé, N°01 signé, proposition faite, signature. Lecture seule. */
export async function readAgencySecondProtocolState(db: Db, dossierId: number) {
  const [dossier] = await db.select().from(agencyDossiers).where(and(eq(agencyDossiers.id, dossierId), isNull(agencyDossiers.deletedAt))).limit(1);
  if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
  const [signatureOne, record] = await Promise.all([loadAgencyAgreementSignature(db, dossierId), loadAgencySecondProtocol(db, dossierId)]);
  return {
    dossier,
    paymentConfirmed: dossier.initialPaymentStatus === "paid",
    protocolOneSigned: Boolean(signatureOne),
    record,
  };
}

/** Propose le second protocole : contrôles, écriture de la proposition. N'envoie rien (l'e-mail éventuel est géré par l'appelant). */
export async function activateAgencySecondProtocol(db: Db, input: { dossierId: number; employer: string; position: string; adminEmail: string }, now = new Date()): Promise<AgencySecondProtocol & { email: string; fullName: string }> {
  const state = await readAgencySecondProtocolState(db, input.dossierId);
  if (!state.paymentConfirmed) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Paiement confirmé requis avant le Protocole N°02." });
  if (!state.protocolOneSigned) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le Protocole N°01 doit être signé avant d’activer le Protocole N°02." });
  if (state.record?.signed) throw new TRPCError({ code: "CONFLICT", message: "Le Protocole N°02 est déjà signé." });
  const employer = input.employer.trim();
  const position = input.position.trim();
  if (employer.length < 2 || position.length < 2) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez l'employeur et le poste." });
  const record: AgencySecondProtocol = {
    dossierId: input.dossierId, dossierNumber: agencyDossierNumber(input.dossierId), readyAt: now.toISOString(), readyBy: input.adminEmail,
    employer: employer.slice(0, 255), position: position.slice(0, 255), signed: null,
  };
  await saveAgencySecondProtocol(db, record);
  return { ...record, email: state.dossier.email, fullName: state.dossier.fullName };
}

/** Enregistre la signature du candidat. Une seule signature par dossier ; la proposition doit exister. */
export async function recordAgencySecondProtocolSignature(db: Db, dossierId: number, signature: AgencySecondProtocolSignature): Promise<AgencySecondProtocol> {
  const record = await loadAgencySecondProtocol(db, dossierId);
  if (!record) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le Protocole N°02 n’est pas encore proposé par l’agence." });
  if (record.signed) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce Protocole N°02 a déjà été signé." });
  const next: AgencySecondProtocol = { ...record, signed: signature };
  await saveAgencySecondProtocol(db, next);
  return next;
}
