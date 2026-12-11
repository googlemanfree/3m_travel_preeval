/**
 * Instantané en mémoire des offres d'emploi PUBLIÉES et encore ouvertes : le prérendu serveur (synchrone, lu par les robots),
 * le plan du site et la page publique lisent la même vue publique (voir shared/publicJobOffers.ts).
 * Rafraîchi au démarrage, toutes les 10 minutes et à chaque publication / clôture par l'administration.
 */
import { desc, eq } from "drizzle-orm";
import { jobOffers } from "../../drizzle/jobOffersSchema";
import { isOfferOpen } from "../../shared/jobOffers";
import { toPublicJobOffer, type PublicJobOffer } from "../../shared/publicJobOffers";
import type { JobOfferQuestion } from "../../shared/jobOfferQuestions";
import { logger } from "../_core/logger";

let snapshot: PublicJobOffer[] = [];
let timer: ReturnType<typeof setInterval> | null = null;
let refreshedAt = 0;
let inFlight: Promise<number> | null = null;

export function getPublicJobOffers(): readonly PublicJobOffer[] {
  return snapshot;
}

export function getPublicJobOffer(reference: string): PublicJobOffer | undefined {
  const wanted = reference.toUpperCase();
  return snapshot.find((offer) => offer.reference.toUpperCase() === wanted);
}

/** Pour les tests : remplace l'instantané. */
export function setPublicJobOffersForTest(offers: PublicJobOffer[]) {
  snapshot = offers;
}

/** Pur et testable : ne garde que les offres publiées et ouvertes, les plus récentes d'abord. */
export function buildPublicJobOffers(rows: Array<typeof jobOffers.$inferSelect>, now: Date = new Date(), questions: Map<number, JobOfferQuestion[]> = new Map()): PublicJobOffer[] {
  return rows
    .filter((row) => isOfferOpen(row, now))
    .sort((a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime())
    .map((row) => toPublicJobOffer(row, questions.get(row.id) ?? []));
}

/** Recharge depuis la base. Une base ou une table absente laissent l'instantané tel quel (vide au démarrage). */
export async function refreshPublicJobOffers(): Promise<number> {
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (!db) return snapshot.length;
    const rows = await db.select().from(jobOffers).where(eq(jobOffers.status, "published")).orderBy(desc(jobOffers.publishedAt)).limit(300);
    // Questions propres à chaque offre : lecture tolérante, une table absente laisse les offres sans questions.
    const { loadOfferQuestions } = await import("./jobOfferQuestionsStore");
    const questions = await loadOfferQuestions(db, rows.map((row) => row.id));
    snapshot = buildPublicJobOffers(rows, new Date(), questions);
    refreshedAt = Date.now();
    return snapshot.length;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (!/ER_NO_SUCH_TABLE|doesn't exist/i.test(detail)) logger.warn("job_offers.snapshot_refresh_failed", { error: detail });
    return snapshot.length;
  }
}

/** Pages publiques : relit la base au plus une fois par minute, quel que soit le trafic. */
export async function refreshPublicJobOffersIfStale(maxAgeMs = 60_000): Promise<readonly PublicJobOffer[]> {
  if (Date.now() - refreshedAt > maxAgeMs) {
    inFlight ??= refreshPublicJobOffers().finally(() => { inFlight = null; });
    await inFlight;
  }
  return snapshot;
}

export function startPublicJobOffersRefresh(intervalMs = 10 * 60 * 1000) {
  void refreshPublicJobOffers();
  if (timer) return;
  timer = setInterval(() => { void refreshPublicJobOffers(); }, intervalMs);
  timer.unref?.();
}
