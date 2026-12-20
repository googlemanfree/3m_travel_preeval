import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateVIPEvaluationEmail, vipScoreReading } from "./services/emailTemplates";
import { renderBrandedEmailHtml } from "../shared/brandLetterhead";

const read = (path: string) => readFileSync(path, "utf8");

const vipData = {
  fullName: "Awa Test",
  email: "awa@example.com",
  destination: "Pologne",
  score: 84,
  status: "Dossier à compléter",
  strategy: "Permis de travail type A",
  strategyDescription: "Expérience cohérente avec le poste visé.",
  requiredDocuments: ["Passeport", "Diplôme"],
  folderId: "3M-2026-0001",
  pricingFormulas: { opening: 50000, formula1: 1500000, formula2: 1725000, formula3: 1875000 },
  recommendation: "Compléter les attestations de travail.",
  nextSteps: ["Déposer les pièces", "Signer le protocole"],
};

describe("aucune promesse de résultat dans les messages au candidat", () => {
  it("le bilan VIP ne promet ni contrat, ni visa, ni accès Schengen, ni disponibilité 24/7", () => {
    const html = generateVIPEvaluationEmail(vipData);
    for (const forbidden of ["Contrat garanti", "garantie d'accès", "24/7", "Officiel", "Hautement", "critères consulaires stricts", "Assistance WhatsApp : +237 694 292 843 / +237 620 996 045"]) {
      expect(html).not.toContain(forbidden);
    }
    expect(html).toContain("ne peuvent être garantis par une agence");
    expect(html).toContain("appartient toujours à l'autorité");
    expect(vipScoreReading(90)).not.toMatch(/[ée]ligible|garanti|assur/i);
  });

  it("le bilan VIP reprend le papier à en-tête carnet de voyage", () => {
    const html = generateVIPEvaluationEmail(vipData);
    expect(html).toContain("<!--3m-brand-->");
    expect(html).toContain("01 &mdash;");
    expect(html).toContain("Réf. 3M-2026-0001");
  });

  it("les fiches pays publiques ne promettent ni taux de succès, ni visa garanti, ni délai ferme de l'agence", () => {
    const data = read("shared/procedureData.ts");
    for (const forbidden of ["Visa Garanti", "taux de succès", "sous 48h", "défense béton", "Emploi garanti", "épargne maximale garantie", "Transparence totale garantie", "75 à 90%"]) {
      expect(data).not.toContain(forbidden);
    }
  });

  it("les délais de l'agence sont présentés comme des objectifs indicatifs", () => {
    for (const file of ["server/routers/candidate.ts", "server/routers/oauthUserDashboard.ts", "server/routers/evaluationAI.ts", "server/utils/confirmationEmail.ts", "client/src/components/DossierProgressBar.tsx", "client/src/components/EvaluationFormModal.tsx", "client/src/components/BilanDisplay.tsx"]) {
      const source = read(file);
      expect(source, file).not.toMatch(/dans (les )?(24-)?48 heures|sous 48h par Mail/);
    }
    expect(read("server/routers/contact.ts")).not.toContain("reponse dans les 24 heures");
    expect(read("client/src/pages/Home.tsx")).not.toContain("Le plus choisi");
    expect(read("client/src/pages/Home.tsx")).not.toContain("Traitement accéléré");
  });
});

describe("e-mails au style carnet de voyage", () => {
  it("le gabarit commun utilise le papier ivoire, le bleu nuit, un titre à empattements et le filet doré", () => {
    const html = renderBrandedEmailHtml({ title: "Titre", bodyHtml: "<p>x</p>", reference: "REF-1", cta: { label: "Ouvrir", url: "https://www.3mtravelagency.com" } });
    expect(html).toContain("background:#f4f0e6");
    expect(html).toContain('bgcolor="#071a36"');
    expect(html).toContain("Georgia");
    expect(html).toContain("2px dashed #b8892c");
    expect(html).not.toContain("linear-gradient");
  });

  it("les anciens e-mails n'ont plus de dégradé bleu ou violet", () => {
    for (const file of ["server/routers/admin.ts", "server/services/clientAccessInviteEmail.ts", "server/services/signedAgreementEmail.ts", "server/routers/consultationRequest.ts", "server/routers/translation.ts", "server/utils/confirmationEmail.ts", "server/routers/luxembourgEvaluation.ts"]) {
      expect(read(file), file).not.toMatch(/linear-gradient\([^)]*#(2563eb|1e3a8a|0066cc|667eea|764ba2)/i);
    }
  });
});
