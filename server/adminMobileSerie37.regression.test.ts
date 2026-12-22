import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";

const requireAdminSessionFromCookie = vi.fn();
vi.mock("./routers/adminAuth", () => ({ requireAdminSessionFromCookie: (...args: unknown[]) => requireAdminSessionFromCookie(...args) }));

import { router } from "./_core/trpc";
import { teamAdminProcedure } from "./routers/teamAdminProcedure";

const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8");
const probe = router({ who: teamAdminProcedure.query(({ ctx }) => ctx.user) });
const call = (user: unknown) => probe.createCaller({ user, req: { headers: { cookie: "admin_session=x" } }, res: {}, db: null } as never).who();

describe("pré-dossiers agence : accès de l'équipe", () => {
  beforeEach(() => { requireAdminSessionFromCookie.mockReset(); });

  it("accepte une session d'équipe valide et garde son adresse comme auteur", async () => {
    requireAdminSessionFromCookie.mockResolvedValue({ id: 2, email: "conseiller@example.com" });
    expect(await call(null)).toEqual({ email: "conseiller@example.com", role: "admin" });
  });

  it("refuse un visiteur sans session et n'accorde rien à un candidat connecté", async () => {
    requireAdminSessionFromCookie.mockImplementation(async () => { throw new TRPCError({ code: "UNAUTHORIZED" }); });
    const refused = await call(null).then(() => null, (error: unknown) => error);
    expect(refused).toBeInstanceOf(TRPCError);
    expect((refused as TRPCError).code).toBe("UNAUTHORIZED");
    expect(await call({ email: "candidat@example.com", role: "user" })).toEqual({ email: "candidat@example.com", role: "user" });
  });

  it("protège toutes les procédures des deux routeurs", () => {
    for (const file of ["server/routers/agencyDossier.ts", "server/routers/agencyDossierDocuments.ts"]) {
      expect(read(file)).not.toMatch(/: (publicProcedure|protectedProcedure)/);
    }
  });

  it("n'applique plus normalizeSearch à la date brute (objet Date : la page plantait dès le premier dossier)", () => {
    expect(read("client/src/pages/AdminAgencyDossiers.tsx")).not.toMatch(/activationDateValues = \[\s*d\.createdAt,/);
  });
});

describe("pages équipe sur téléphone", () => {
  const css = read("client/src/index.css");

  it("présente les tableaux en fiches avec l'intitulé de chaque valeur", () => {
    for (const file of ["pages/AdminsList", "pages/AdminUsersManagement", "pages/AdminInsuranceRequests", "pages/AdminEvaluations", "pages/FlightAgentDashboard", "pages/AdminAgencyDossiers", "components/AdminEmailDeliveryManagement"]) {
      const source = read(`client/src/${file}.tsx`);
      expect(source, file).toContain("admin-card-table");
      expect(source, file).toContain(file.endsWith("InsuranceRequests") ? 'data-label="Contact"' : 'data-label="Statut"');
    }
    expect(css).toContain("content: attr(data-label);");
  });

  it("ne recouvre plus le contenu avec la cloche ni avec le rappel 2FA", () => {
    expect(read("client/src/components/AdminGuard.tsx")).toContain("fixed left-[4.25rem] top-2 z-50 rounded-full md:left-auto");
    const notice = read("client/src/components/AdminTwoFactorNotice.tsx");
    expect(notice).toContain('className="relative m-2');
    expect(notice).toContain("sm:fixed");
  });

  it("limite le Kanban à deux dossiers par étape, avec un bouton pour voir les autres", () => {
    const kanban = read("client/src/components/AdminCandidateKanban.tsx");
    expect(kanban).toContain("const MOBILE_COLUMN_PREVIEW = 2;");
    expect(kanban).toContain("data-testid={`kanban-more-${status}`}");
  });

  it("ne recharge pas la page à la première visite, seulement au remplacement d'une version", () => {
    expect(read("client/index.html")).toContain("if (!hadController) { hadController = true; return; }");
  });
});
