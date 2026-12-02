import { and, inArray, isNotNull, isNull, like } from "drizzle-orm";
import { agencyDossiers, agencySettings, applications } from "../../drizzle/schema";
import type { ProtocolTwoRow } from "../../shared/protocolTwoFollowUps";
import { AGENCY_SECOND_PROTOCOL_PREFIX, parseAgencySecondProtocol } from "./agencySecondProtocol";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Tous les seconds protocoles proposés (dossiers en ligne et dossiers d'agence), signés ou non. Lecture seule. */
export async function loadProtocolTwoRows(db: Db): Promise<ProtocolTwoRow[]> {
  const rows: ProtocolTwoRow[] = [];
  const online = await db.select({
    id: applications.id, fullName: applications.fullName, phone: applications.whatsappNumber, employer: applications.secondAgreementEmployer,
    position: applications.secondAgreementPosition, readyAt: applications.secondAgreementReadyAt, signed: applications.secondAgreementSigned, signedAt: applications.secondAgreementSignedAt,
  }).from(applications).where(and(isNotNull(applications.secondAgreementReadyAt), isNull(applications.deletedAt))).limit(2000);
  for (const row of online) {
    if (!row.readyAt) continue;
    rows.push({
      ref: `online_${row.id}`, fullName: row.fullName, phone: row.phone ?? null, employer: row.employer ?? "—", position: row.position ?? "—",
      readyAt: new Date(row.readyAt).toISOString(), signedAt: row.signed && row.signedAt ? new Date(Number(row.signedAt) * 1000).toISOString() : null,
    });
  }
  const settings = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${AGENCY_SECOND_PROTOCOL_PREFIX}%`)).limit(2000);
  const records = settings.map((row) => parseAgencySecondProtocol(row.value)).filter((record): record is NonNullable<typeof record> => Boolean(record));
  if (records.length) {
    const people = await db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, phone: agencyDossiers.phone }).from(agencyDossiers).where(and(inArray(agencyDossiers.id, records.map((record) => record.dossierId)), isNull(agencyDossiers.deletedAt)));
    const byId = new Map(people.map((person) => [person.id, person]));
    for (const record of records) {
      const person = byId.get(record.dossierId);
      if (!person) continue; // dossier supprimé : plus de suivi
      rows.push({ ref: `agency_${record.dossierId}`, fullName: person.fullName, phone: person.phone ?? null, employer: record.employer, position: record.position, readyAt: record.readyAt, signedAt: record.signed?.signedAt ?? null });
    }
  }
  return rows;
}
