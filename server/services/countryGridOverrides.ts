/**
 * Relecture des listes de pièces par pays : réglages enregistrés par les conseillers (liste modifiée et/ou « relu le … »).
 * Stockage : une ligne agency_settings (« country_grid_overrides », JSON). Rechargé toutes les minutes sur chaque instance.
 */

import { COUNTRY_GRIDS, GRID_KIND_LABELS, GRID_LABELS, getGridOverrides, gridOverrideKey, setGridOverrides, type GridLine, type GridOverrides } from "../../shared/countryDocumentGrids";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const GRID_OVERRIDES_KEY = "country_grid_overrides";
const MAX_LINES = 30;

export const cleanGridLines = (lines: GridLine[]): GridLine[] =>
  lines.slice(0, MAX_LINES).map((line) => ({ documentType: line.documentType.trim().slice(0, 120), comment: line.comment.trim().slice(0, 400) })).filter((line) => line.documentType && line.comment);

export async function loadGridOverrides(db: Db): Promise<GridOverrides> {
  try {
    const raw = await readDraftSetting(db, GRID_OVERRIDES_KEY);
    const parsed = raw ? (JSON.parse(raw) as GridOverrides) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Charge les réglages dans la mémoire du processus (pris en compte par toutes les listes de pièces). */
export async function refreshGridOverrides(db: Db): Promise<GridOverrides> {
  const loaded = await loadGridOverrides(db);
  setGridOverrides(loaded);
  return loaded;
}

export function startGridOverrideSync(getDatabase: () => Promise<Db | null>, everyMs = 60_000): () => void {
  const tick = async () => { try { const db = await getDatabase(); if (db) await refreshGridOverrides(db); } catch { /* base indisponible : on garde les réglages en mémoire */ } };
  void tick();
  const timer = setInterval(tick, everyMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

export type GridEntryView = {
  key: string;
  sourceKey: string;
  country: string;
  kind: string;
  kindLabel: string;
  defaultLines: GridLine[];
  lines: GridLine[];
  customised: boolean;
  review: { reviewedAt: string; reviewedBy?: string; note?: string } | null;
};

/** Toutes les listes modifiables (pays × procédure) avec leur état de relecture. */
export function listGridEntries(overrides: GridOverrides = getGridOverrides()): GridEntryView[] {
  const rows: GridEntryView[] = [];
  for (const grid of COUNTRY_GRIDS) {
    for (const [kind, defaultLines] of Object.entries(grid.byKind)) {
      const key = gridOverrideKey(grid.sourceKey, kind);
      const override = overrides[key];
      rows.push({
        key, sourceKey: grid.sourceKey, country: GRID_LABELS[grid.sourceKey] ?? grid.sourceKey, kind, kindLabel: GRID_KIND_LABELS[kind] ?? kind,
        defaultLines: defaultLines ?? [], lines: override?.lines ?? defaultLines ?? [], customised: Boolean(override?.lines), review: override?.review ?? null,
      });
    }
  }
  return rows.sort((a, b) => a.country.localeCompare(b.country, "fr") || a.kindLabel.localeCompare(b.kindLabel, "fr"));
}

export async function saveGridOverride(db: Db, input: { sourceKey: string; kind: string; lines?: GridLine[]; note?: string; reviewedBy: string }): Promise<GridOverrides> {
  const key = gridOverrideKey(input.sourceKey, input.kind);
  const known = COUNTRY_GRIDS.some((grid) => grid.sourceKey === input.sourceKey && input.kind in grid.byKind);
  if (!known) throw new Error("Liste inconnue.");
  const current = await loadGridOverrides(db);
  const previous = current[key] ?? {};
  current[key] = {
    ...(input.lines ? { lines: cleanGridLines(input.lines) } : previous.lines ? { lines: previous.lines } : {}),
    review: { reviewedAt: new Date().toISOString(), reviewedBy: input.reviewedBy, ...(input.note?.trim() ? { note: input.note.trim().slice(0, 300) } : {}) },
  };
  await writeDraftSetting(db, GRID_OVERRIDES_KEY, JSON.stringify(current));
  setGridOverrides(current);
  return current;
}

export async function resetGridOverride(db: Db, sourceKey: string, kind: string): Promise<GridOverrides> {
  const current = await loadGridOverrides(db);
  delete current[gridOverrideKey(sourceKey, kind)];
  await writeDraftSetting(db, GRID_OVERRIDES_KEY, JSON.stringify(current));
  setGridOverrides(current);
  return current;
}

/** Version publique : sans le nom du conseiller. */
export const publicGridOverrides = (overrides: GridOverrides): GridOverrides =>
  Object.fromEntries(Object.entries(overrides).map(([key, value]) => [key, { ...(value.lines ? { lines: value.lines } : {}), ...(value.review ? { review: { reviewedAt: value.review.reviewedAt } } : {}) }]));
