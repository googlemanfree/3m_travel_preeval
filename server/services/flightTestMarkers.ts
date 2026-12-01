/**
 * Marqueur « Test » des demandes de vol : une demande de test n'est jamais supprimée, mais exclue des compteurs, des alertes d'urgence
 * et des relances automatiques. Stockage sans migration : agency_settings « flight_test_requests » (liste d'identifiants).
 */
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const FLIGHT_TEST_KEY = "flight_test_requests";
export type FlightTestMarker = { id: number; by: string; at: string };

export async function readFlightTestMarkers(db: Db): Promise<FlightTestMarker[]> {
  try {
    const parsed = JSON.parse((await readDraftSetting(db, FLIGHT_TEST_KEY)) ?? "[]") as FlightTestMarker[];
    return Array.isArray(parsed) ? parsed.filter((item) => Number.isInteger(item?.id)) : [];
  } catch { return []; }
}

export async function readFlightTestIds(db: Db): Promise<number[]> {
  return (await readFlightTestMarkers(db)).map((item) => item.id);
}

/** Marque ou démarque une demande comme test (trace de qui et quand). */
export async function setFlightTest(db: Db, requestId: number, isTest: boolean, actor: string, now = new Date()): Promise<FlightTestMarker[]> {
  const others = (await readFlightTestMarkers(db)).filter((item) => item.id !== requestId);
  const next = isTest ? [...others, { id: requestId, by: actor, at: now.toISOString() }] : others;
  await writeDraftSetting(db, FLIGHT_TEST_KEY, JSON.stringify(next));
  return next;
}
