import { setGridOverrides, type GridOverrides } from "@shared/countryDocumentGrids";

let loading: Promise<boolean> | null = null;

/** Charge une fois les listes de pièces relues par l'agence (réglage public, sans nom de conseiller). Silencieux en cas d'échec : la liste d'origine reste. */
export function loadPublicGridOverrides(): Promise<boolean> {
  if (loading) return loading;
  loading = (async () => {
    try {
      if (typeof fetch !== "function") return false;
      const response = await fetch("/api/trpc/adminCountryGrids.publicOverrides", { credentials: "omit" });
      if (!response.ok) return false;
      const body = (await response.json()) as { result?: { data?: { json?: GridOverrides } } };
      const data = body.result?.data?.json;
      if (!data || typeof data !== "object") return false;
      setGridOverrides(data);
      return Object.keys(data).length > 0;
    } catch {
      return false;
    }
  })();
  return loading;
}
