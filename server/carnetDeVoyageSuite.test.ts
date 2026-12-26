import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const css = read("client/src/index.css");

/**
 * Suite du langage « carnet de voyage » (PR 378) sur les pages encore génériques : fiches pays et procédures, formulaire
 * d'évaluation, espace candidat, pied de page, page Preuves et confiance, e-mail de bilan. Tout reste statique.
 */
describe("carnet de voyage — pages pays, évaluation, espace candidat, pied de page", () => {
  it("les composants CSS sont statiques (aucune animation) et prévus pour le thème sombre", () => {
    for (const token of [".carnet-rubrics {", ".carnet-rubric-no::before", ".itinerary > li::before", ".itinerary__stop {", ".field-note {", ".place-code {", ".carnet-title {"]) {
      expect(css, token).toContain(token);
    }
    const block = css.slice(css.indexOf("Carnet de voyage, suite"), css.indexOf("Carnet de voyage : appartenance"));
    expect(block.length).toBeGreaterThan(1000);
    expect(block).not.toMatch(/animation|@keyframes|infinite/);
    expect(block).toContain(".dark .field-note");
  });

  it("les étapes des fiches pays et du parcours complet sont un itinéraire d'escales (plus de pastilles bleues)", () => {
    const detail = read("client/src/pages/CountryDetailPage.tsx");
    expect(detail).toContain('data-testid="procedure-steps-itinerary"');
    expect(detail).not.toContain("w-8 h-8 rounded-full bg-blue-700");
    expect(detail).not.toContain("from-sky-50 to-white");
    expect(detail).not.toContain("text-slate-400 uppercase");
    const blueprint = read("client/src/components/ProcedureBlueprint.tsx");
    expect(blueprint).toMatch(/className="itinerary" data-testid="blueprint-steps"/);
    expect(blueprint).not.toContain("bg-gradient-to-br from-white to-blue-50");
  });

  it("les pages de service numérotent leurs rubriques et n'ont plus de voile bleu vif", () => {
    const shell = read("client/src/components/ServicePageShell.tsx");
    expect(shell).toContain("carnet-rubrics");
    expect(shell).toContain('<span className="carnet-rubric-no" aria-hidden="true" />');
    expect(shell).not.toContain("#0e5b9f");
    expect(shell).not.toContain("rgba(96,165,250");
    const procedures = read("client/src/pages/ProceduresAdvanced.tsx");
    expect(procedures).not.toMatch(/from-purple|to-blue-50|from-blue-600|#0e5b9f|whileHover/);
  });

  it("le formulaire d'évaluation annonce l'étape en repère et pose la référence comme un tampon", () => {
    const form = read("client/src/components/SimpleMultiProjectForm.tsx");
    expect(form).toContain('data-testid="evaluation-step-kicker"');
    expect(form).toContain('className="proof-stamp bg-white" data-testid="evaluation-success-stamp"');
  });

  it("l'espace candidat : billet de prochaine étape, itinéraire officiel, plus de violet ni de dégradé bleu-indigo", () => {
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).not.toMatch(/violet-|from-blue-50 to-indigo-100|to-indigo-50|Sparkles/);
    const next = read("client/src/components/NextStepCard.tsx");
    expect(next).toContain('className="route-ticket"');
    expect(next).toContain("route-ticket__perforation");
    expect(next).not.toContain("bg-gradient");
    const track = read("client/src/components/ProcedureMilestoneTrack.tsx");
    // Candidat seulement : la fiche 360 de l'administration garde sa présentation.
    expect(track).toContain('const carnet = audience === "candidate"');
    expect(track).toContain('carnet ? "itinerary mt-5"');
  });

  it("le pied de page utilise le fond de marque, des codes de lieu et plus aucun ressort au survol", () => {
    const footer = read("client/src/components/Footer.tsx");
    expect(footer).toContain("bg-3m-chart");
    expect(footer).not.toContain("radial-gradient");
    expect(footer).not.toContain("whileHover");
    expect(footer).toContain('data-testid="footer-office-yaounde"');
    expect(footer).toContain(">YAO<");
    expect(footer).toContain(">OTT<");
  });

  it("la page Preuves et confiance date chaque résultat d'un tampon", () => {
    const trust = read("client/src/pages/TrustProof.tsx");
    expect(trust).toContain('data-testid="trust-result-stamp"');
    expect(trust).toContain("proof-perforation");
  });

  it("l'e-mail de bilan utilise le papier à en-tête carnet de voyage, sans dégradé bleu", () => {
    const mail = read("server/services/emailTemplates.ts");
    expect(mail).not.toContain("linear-gradient(135deg, #0066cc");
    expect(mail).toContain("renderBrandedEmailHtml");
    expect(mail).toContain("emailRubric(");
  });
});

describe("cartes sombres de l'espace candidat", () => {
  it("le style .glass-card (hors couche) ne recouvre plus le fond bleu nuit des cartes .bg-3m-chart", () => {
    expect(css).toMatch(/\.glass-card\.bg-3m-chart \{[^}]*background-color: #071a36;[^}]*var\(--brand-chart-lines\)/);
    expect(css.indexOf(".glass-card.bg-3m-chart {")).toBeGreaterThan(css.indexOf(".glass-card {"));
    expect(css).toMatch(/\.glass-card\.field-note \{[^}]*border-left: 3px solid #b8892c;/);
  });
});
