import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDossierCockpit, type CockpitInput } from "../shared/dossierCockpit";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const base: CockpitInput = { evaluationConfirmed: true, paymentConfirmed: true, protocolSigned: true, checklist: { total: 6, missing: 0, replace: 0, received: 6, verified: 6, missingNames: [], replaceNames: [] }, pendingDocuments: 0, guided: null, sla: null };

describe("cockpit d'un dossier actif", () => {
  it("rien ne bloque quand tout est en règle", () => {
    const result = buildDossierCockpit(base);
    expect(result.blockers).toEqual([]);
    expect(result.percent).toBe(100);
    expect(result.items.map((item) => item.key)).toEqual(["evaluation", "payment", "protocol", "pieces"]);
  });
  it("nomme les pièces manquantes et à remplacer, avec l'onglet pour les traiter", () => {
    const result = buildDossierCockpit({ ...base, checklist: { total: 8, missing: 2, replace: 1, received: 5, verified: 4, missingNames: ["passeport", "diplôme"], replaceNames: ["photo"] } });
    const missing = result.items.find((item) => item.key === "missing")!;
    expect(missing).toMatchObject({ state: "blocked", tab: "documents" });
    expect(missing.detail).toBe("2 sur 8 : passeport, diplôme.");
    expect(result.items.find((item) => item.key === "replace")!.detail).toBe("1 : photo.");
    expect(result.items.some((item) => item.key === "pieces")).toBe(false);
  });
  it("tronque les longues listes de pièces", () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const result = buildDossierCockpit({ ...base, checklist: { total: 9, missing: 6, replace: 0, received: 3, verified: 3, missingNames: names, replaceNames: [] } });
    expect(result.items.find((item) => item.key === "missing")!.detail).toBe("6 sur 9 : a, b, c, d et 2 autre(s).");
  });
  it("le paiement non confirmé bloque ; le protocole non signé ne bloque qu'une fois le paiement confirmé", () => {
    expect(buildDossierCockpit({ ...base, paymentConfirmed: false, protocolSigned: false }).items.find((item) => item.key === "protocol")!.state).toBe("todo");
    expect(buildDossierCockpit({ ...base, paymentConfirmed: false }).items.find((item) => item.key === "payment")).toMatchObject({ state: "blocked", tab: "payments" });
    expect(buildDossierCockpit({ ...base, protocolSigned: false }).items.find((item) => item.key === "protocol")!.state).toBe("blocked");
  });
  it("pas de ligne de protocole quand il n'y en a pas à signer", () => {
    expect(buildDossierCockpit({ ...base, protocolSigned: null }).items.some((item) => item.key === "protocol")).toBe(false);
  });
  it("signale les pièces à contrôler, un délai dépassé et la raison qui empêche d'avancer, sans fausser le pourcentage", () => {
    const result = buildDossierCockpit({ ...base, pendingDocuments: 3, sla: { tone: "late", label: "En retard de 4 jours" }, guided: { canAdvance: false, reason: "Il manque la signature.", buttonLabel: "Avancer", focusTab: "overview" } });
    expect(result.items.find((item) => item.key === "review")!.detail).toContain("3 pièce(s)");
    expect(result.items.find((item) => item.key === "sla")).toMatchObject({ state: "blocked", detail: "En retard de 4 jours" });
    expect(result.items.find((item) => item.key === "next")).toMatchObject({ state: "todo", tab: "overview" });
    expect(result.total).toBe(result.items.filter((item) => item.key !== "next").length);
  });
  it("un délai dans les temps n'est pas signalé", () => {
    expect(buildDossierCockpit({ ...base, sla: { tone: "ok", label: "Échéance dans 3 jours" } }).items.some((item) => item.key === "sla")).toBe(false);
  });
  it("est affiché dans la fiche des dossiers actifs, pas dans celle des comptes sans dossier", () => {
    const page = read("client/src/pages/AdminDashboard.tsx");
    expect(page).toContain("<ActiveDossierCockpit");
    expect(page.indexOf("<ActiveDossierCockpit")).toBeGreaterThan(page.indexOf(") : (\n              <>\n              {activeCockpitInput"));
    expect(read("client/src/components/ActiveDossierCockpit.tsx")).toContain('data-testid="active-dossier-cockpit"');
    // les prérequis complets viennent de la fiche complète (getCandidate360), pas de la fiche courte
    expect(page).toContain("trpc.admin.getCandidate360.useQuery");
    expect(page).toContain("fullDossier.data");
  });
});
