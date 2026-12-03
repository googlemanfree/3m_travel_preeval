import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHiddenMessages, hiddenMessagesKey } from "./services/hiddenMessages";
import { isAdminSessionError } from "../client/src/lib/adminSession";

const read = (path: string) => readFileSync(path, "utf8");

describe("admin — fin de session sans page Manus", () => {
  it("« Please login (10001) » est une session perdue dans l'administration, et ne lance plus la connexion Manus sur /admin", () => {
    expect(isAdminSessionError({ message: "Please login (10001)" })).toBe(true);
    expect(isAdminSessionError({ message: "Droit insuffisant" })).toBe(false);
    const main = read("client/src/main.tsx");
    expect(main).toMatch(/pathname\.startsWith\("\/admin"\)\) return;\s*\n\s*startLogin\(\)/);
  });
});

describe("admin — compteurs honnêtes", () => {
  it("« — » tant que les compteurs ne sont pas chargés, avec explication et bouton Réessayer", () => {
    const page = read("client/src/pages/AdminDashboard.tsx");
    expect(page).toContain("const statsReady = Boolean(listSummary);");
    expect(page).toContain('{statsReady ? s.value : "—"}');
    expect(page).toContain("admin-stats-unavailable");
    expect(page).toContain("Les « — » ne sont pas des zéros.");
  });
});

describe("admin — masquer un message côté candidat (sans suppression)", () => {
  it("lecture tolérante de la liste des messages masqués", () => {
    expect(hiddenMessagesKey(12)).toBe("hidden_candidate_messages:12");
    expect(parseHiddenMessages(null)).toEqual([]);
    expect(parseHiddenMessages("pas du json")).toEqual([]);
    expect(parseHiddenMessages(JSON.stringify([{ id: 5, hiddenAt: "2026-12-03T00:00:00Z", hiddenBy: "a@b.c", reason: "test" }, { id: "x" }]))).toEqual([{ id: 5, hiddenAt: "2026-12-03T00:00:00Z", hiddenBy: "a@b.c", reason: "test" }]);
  });
  it("le candidat ne voit pas les messages masqués ; l'équipe les voit avec la mention ; action journalisée ; aucune suppression", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("hiddenMessageIds.has(message.id)");
    expect(candidate).toContain("dashboardHiddenIds.has(message.id)");
    const admin = read("server/routers/adminCandidateManagement.ts");
    expect(admin).toContain("setMessageHidden: publicProcedure");
    expect(admin).toContain("candidate_message_hidden");
    expect(admin).toContain("hiddenFromCandidate");
    expect(admin).not.toMatch(/\.delete\(candidateMessages\)/);
    const ui = read("client/src/pages/CandidatesManager.tsx");
    expect(ui).toContain("message-hide-toggle");
    expect(ui).toContain("Masqué côté candidat");
  });
});

describe("promesses de délai prudentes", () => {
  it("plus de « sous 24h » ferme ni de « 24-48 heures » promis ; « objectif » et « ouvrées »", () => {
    expect(read("client/src/pages/DocumentUploadPage.tsx")).not.toMatch(/sous 24 ?h/);
    expect(read("client/src/pages/PaymentSuccess.tsx")).not.toMatch(/sous 24 ?h/);
    for (const file of ["client/src/components/ConsultationSlotPicker.tsx", "client/src/pages/ConsultationBooking.tsx"]) {
      expect(read(file), file).not.toMatch(/sous 24-48 h|dans les 24-48 heures/);
      expect(read(file), file).toContain("objectif");
    }
    const success = read("client/src/components/SuccessConfirmation.tsx");
    expect(success).not.toMatch(/'3-7 jours'|'1-2 jours'/);
  });
});

describe("menu admin — groupes repliés et recherche", () => {
  it("les groupes montrent 7 sections + la section active ; « Voir les N autres » ; recherche globale", () => {
    const page = read("client/src/pages/AdminDashboard.tsx");
    expect(page).toContain("NAV_VISIBLE_BY_DEFAULT = 7");
    expect(page).toContain("admin-nav-search");
    expect(page).toContain("admin-nav-group-toggle");
    expect((page.match(/<AdminNavGroup title=/g) ?? []).length).toBe(5);
    expect((page.match(/<AdminNavGroup title="[^"]+" query=\{adminNavQuery\} activeTab=\{activeAdminTab\}>/g) ?? []).length).toBe(5);
  });
});
