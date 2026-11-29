/** Chargement des comptes de la cohorte pour l'entonnoir d'inscription (lecture seule, tout vient des tables existantes). */

import { and, gt, inArray, isNull } from "drizzle-orm";
import { agencyDossiers, applications, candidates, evaluations } from "../../drizzle/schema";
import { parsePreferredDestinations } from "../../shared/candidateDestinationOptions";
import { isTestRecord } from "../../shared/candidateListMeta";
import { computeRegistrationFunnel, type FunnelAccount, type FunnelFilters } from "../../shared/registrationFunnel";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const MAX_ACCOUNTS = 5000;
const CHUNK = 400;

export async function loadRegistrationFunnel(db: Db, filters: FunnelFilters & { country?: string | null; source?: string | null }) {
  const now = filters.now ?? new Date();
  const since = new Date(now.getTime() - Math.max(1, filters.days) * 86_400_000);
  const allAccounts = await db
    .select({
      id: candidates.id, fullName: candidates.fullName, email: candidates.email, createdAt: candidates.createdAt, emailVerified: candidates.emailVerified, visaType: candidates.visaType,
      destination: candidates.destination, preferredDestinations: candidates.preferredDestinations, dossierStatus: candidates.dossierStatus,
      evaluationDeclarationStatus: candidates.evaluationDeclarationStatus,
      acquisitionSource: candidates.acquisitionSource, acquisitionCampaign: candidates.acquisitionCampaign,
    })
    .from(candidates)
    .where(and(isNull(candidates.deletedAt), gt(candidates.createdAt, since)))
    .limit(MAX_ACCOUNTS);

  // Les comptes de test ou de démonstration ne comptent ni dans l'entonnoir ni dans le rapport du lundi.
  const accounts = allAccounts.filter((account) => !isTestRecord(account));
  const emails = Array.from(new Set(accounts.map((account) => account.email.trim().toLowerCase())));
  const evaluated = new Set<string>();
  const bilan = new Set<string>();
  const paid = new Set<string>();
  const signed = new Set<string>();
  for (let index = 0; index < emails.length; index += CHUNK) {
    const slice = emails.slice(index, index + CHUNK);
    const evaluationRows = await db.select({ email: evaluations.email, finalResponseSentAt: evaluations.finalResponseSentAt }).from(evaluations).where(inArray(evaluations.email, slice)).limit(CHUNK * 4);
    for (const row of evaluationRows) {
      const key = row.email.trim().toLowerCase();
      evaluated.add(key);
      if (row.finalResponseSentAt) bilan.add(key);
    }
    const applicationRows = await db.select({ email: applications.email, paymentStatus: applications.paymentStatus, agreementSigned: applications.agreementSigned }).from(applications).where(and(inArray(applications.email, slice), isNull(applications.deletedAt))).limit(CHUNK * 3);
    for (const row of applicationRows) {
      const key = row.email.trim().toLowerCase();
      if (row.paymentStatus === "SUCCESS") paid.add(key);
      if (row.agreementSigned) signed.add(key);
    }
    const agencyRows = await db.select({ email: agencyDossiers.email, initialPaymentStatus: agencyDossiers.initialPaymentStatus }).from(agencyDossiers).where(and(inArray(agencyDossiers.email, slice), isNull(agencyDossiers.deletedAt))).limit(CHUNK * 2);
    for (const row of agencyRows) if (row.initialPaymentStatus === "paid") paid.add(row.email.trim().toLowerCase());
  }

  const funnelAccounts: FunnelAccount[] = accounts.map((account) => {
    const key = account.email.trim().toLowerCase();
    const declared = account.evaluationDeclarationStatus !== "not_declared";
    return {
      createdAt: account.createdAt as Date,
      country: parsePreferredDestinations(account.preferredDestinations)[0] ?? null,
      procedure: account.visaType ?? null,
      source: account.acquisitionSource ?? null,
      campaign: account.acquisitionCampaign ?? null,
      activated: Boolean(account.emailVerified),
      evaluated: evaluated.has(key) || declared,
      bilan: bilan.has(key) || account.evaluationDeclarationStatus === "validated",
      opened: paid.has(key) || ["documents", "traitement", "soumis", "approuve"].includes(String(account.dossierStatus)),
      signed: signed.has(key),
    };
  });
  const countries = Array.from(new Set(funnelAccounts.map((account) => account.country).filter((country): country is string => Boolean(country)))).sort((a, b) => a.localeCompare(b, "fr"));
  return { ...computeRegistrationFunnel(funnelAccounts, filters), countries, truncated: accounts.length >= MAX_ACCOUNTS };
}
