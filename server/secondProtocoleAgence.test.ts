import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agencyDossierNumber, agencySecondProtocolKey, parseAgencySecondProtocol } from "./services/agencySecondProtocol";

const read = (path: string) => readFileSync(path, "utf8");

describe("second protocole d'accord des dossiers d'agence : logique pure et câblage", () => {
  it("clé de stockage et numéro de dossier", () => {
    expect(agencySecondProtocolKey(42)).toBe("agency_second_protocol:42");
    expect(agencyDossierNumber(5)).toBe("3M-AGN-0005");
    expect(agencyDossierNumber(690001)).toBe("3M-AGN-690001");
  });
  it("relit un enregistrement valide, avec ou sans signature, et ignore un enregistrement abîmé", () => {
    const base = { dossierId: 5, readyAt: "2026-12-02T09:00:00Z", readyBy: "a@3m.test", employer: "Société Exemple", position: "Soudeur" };
    expect(parseAgencySecondProtocol(JSON.stringify(base))).toMatchObject({ dossierId: 5, dossierNumber: "3M-AGN-0005", signed: null });
    const signed = parseAgencySecondProtocol(JSON.stringify({ ...base, signed: { signedAt: "2026-12-03T10:00:00Z", signatureName: "Exemple", ipAddress: "1.2.3.4", empreinteSha: "abc", pdfUrl: "https://f.test/p.pdf", formulaChosen: "integral" } }));
    expect(signed?.signed).toMatchObject({ signatureName: "Exemple", formulaChosen: "integral", pdfUrl: "https://f.test/p.pdf" });
    expect(parseAgencySecondProtocol("pas du json")).toBeNull();
    expect(parseAgencySecondProtocol(JSON.stringify({ dossierId: 5 }))).toBeNull();
    expect(parseAgencySecondProtocol(null)).toBeNull();
  });
  it("l'activation accepte les dossiers d'agence, journalise, et l'e-mail n'est envoyé que si la case est cochée", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    expect(router).toContain('candidateId: z.string().regex(/^(online|agency)_\\d+$/),\n      employerName');
    const start = router.indexOf('if (reference.source === "agency") {\n        const { activateAgencySecondProtocol }');
    expect(start).toBeGreaterThan(0);
    const body = router.slice(start, start + 2600);
    expect(body).toContain("if (input.notifyClient && record.email)");
    expect(body).toContain('action: "second_agreement_activated"');
  });
  it("la signature côté candidat vérifie le propriétaire du dossier, le N°01 signé, la proposition et l'absence de double signature", () => {
    const candidate = read("server/routers/candidate.ts");
    const start = candidate.indexOf("const agencySecondId = parseAgencyDossierReference(input.dossierNumber);");
    expect(start).toBeGreaterThan(0);
    const body = candidate.slice(start, start + 7000);
    expect(body).toContain("LOWER(${ctx.candidate.email})"); // seul le candidat du dossier signe
    expect(body).toContain("Signez d’abord le Protocole N°01.");
    expect(body).toContain("n’est pas encore proposé par l’agence");
    expect(body).toContain("a déjà été signé");
    expect(body).toContain("Choisissez une formule tarifaire avant de signer.");
    expect(body).toContain("recordAgencySecondProtocolSignature");
    expect(body).toContain('documentTitle: "Protocole d’accord N°02 — exemplaire signé"');
  });
  it("le tableau de bord du candidat et l'écran proposent la signature pour un dossier d'agence", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("(agencySecondProtocol && !agencySecondProtocol.signed)");
    expect(candidate).toContain("loadAgencySecondProtocol(db, activeAgencyDossier.id)");
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).toContain("String(activeDossier?.dossierNumber || activeAgencyDossier?.dossierNumber)");
  });
});
