/**
 * POST /api/track/country-visit {"country": "Canada"} : compte une ouverture de fiche pays (tableau « Conversions par pays »).
 * Aucune donnée personnelle : ni cookie, ni adresse IP enregistrée (l'adresse sert seulement, en mémoire, à limiter les envois),
 * un seul compteur par jour et par pays. Les robots sont ignorés. Réponse toujours 204 : le site n'attend jamais ce compteur.
 */
import type { Request, Response } from "express";
import { cleanVisitCountry } from "../../shared/countryConversions";
import { destinationKey } from "../../shared/corridorStats";
import { getDb } from "../db";
import { recordCountryVisit } from "./countryConversionsLoader";

const BOT_PATTERN = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|monitor|curl|wget|python|axios/i;
/** Envois au plus par adresse et par heure (le navigateur n'en envoie qu'un par pays et par jour). */
export const VISIT_RATE_PER_HOUR = 30;
const hits = new Map<string, { count: number; resetAt: number }>();

export function allowVisit(ip: string, now = Date.now()): boolean {
  if (hits.size > 20000) hits.clear();
  const current = hits.get(ip);
  if (!current || current.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + 3_600_000 });
    return true;
  }
  current.count += 1;
  return current.count <= VISIT_RATE_PER_HOUR;
}
export const resetVisitRateForTests = () => hits.clear();

export async function handleCountryVisit(req: Request, res: Response): Promise<void> {
  res.status(204).end();
  try {
    if (BOT_PATTERN.test(String(req.headers["user-agent"] ?? ""))) return;
    const body = typeof req.body === "string" ? safeJson(req.body) : req.body;
    const label = cleanVisitCountry((body as { country?: unknown } | null)?.country);
    if (!label) return;
    const ip = String(req.ip || req.socket?.remoteAddress || "inconnu");
    if (!allowVisit(ip)) return;
    const db = await getDb();
    if (!db) return;
    await recordCountryVisit(db, { key: destinationKey(label), label });
  } catch (error) {
    console.warn("[visites pays] compteur indisponible :", error instanceof Error ? error.message : error);
  }
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
