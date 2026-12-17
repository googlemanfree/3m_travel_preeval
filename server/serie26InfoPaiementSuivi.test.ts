import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("série 26 : retour de paiement honnête", () => {
  const success = read("client/src/pages/PaymentSuccess.tsx");

  it("le serveur renvoie le statut réel du règlement à la page de retour", () => {
    const router = read("server/routers/application.ts");
    const query = router.slice(router.indexOf("getApplicationByDossierNumber"), router.indexOf("listApplications"));
    expect(query).toContain("paymentStatus: applications.paymentStatus");
  });

  it("« Paiement reçu » et le reçu n'apparaissent qu'après confirmation (SUCCESS)", () => {
    expect(success).toContain('application.paymentStatus === "SUCCESS"');
    expect(success).toContain('{state === "paid" && application && (');
    expect(success).toContain("Paiement en cours de vérification");
    expect(success).not.toContain("Paiement confirmé !");
    expect(success).not.toContain("votre dossier est maintenant actif");
  });

  it("la vérification automatique s'arrête d'elle-même", () => {
    expect(success).toContain("PENDING_MAX_REFRESHES");
    expect(success).toMatch(/dataUpdateCount < PENDING_MAX_REFRESHES/);
  });

  it("le reçu à l'écran est un bordereau sans dégradé, animation ni boîte d'alerte", () => {
    const receipt = read("client/src/components/PaymentReceipt.tsx");
    expect(receipt).toContain('className="carnet-bordereau"');
    expect(receipt).not.toContain("framer-motion");
    expect(receipt).not.toContain("alert(");
    expect(receipt).not.toMatch(/bg-gradient-to/);
    expect(receipt).not.toContain("OUVERT ET PAYÉ");
  });

  it("pages de retour sur papier ivoire, plus de fond vert ou rouge plein écran", () => {
    for (const page of ["client/src/pages/PaymentSuccess.tsx", "client/src/pages/PaymentFailed.tsx"]) {
      const source = read(page);
      expect(source, page).toContain("bg-3m-paper");
      expect(source, page).not.toMatch(/via-(emerald|red)-950/);
      expect(source, page).toContain("carnet-stamp");
    }
  });
});

describe("série 26 : centre d'information, guides, vérification et suivi en carnet", () => {
  it("le blog a un bandeau bleu nuit sans photo plein cadre et des billets de destination", () => {
    const blog = read("client/src/pages/Blog.tsx");
    expect(blog).toContain("bg-3m-chart");
    expect(blog).not.toContain("PremiumCoverImage");
    expect(blog).toContain("route-ticket__code");
    expect(blog).toContain("STUDY_DESTINATION_CODES");
    expect(blog).not.toMatch(/\b(bg|text|border)-blue-\d{2,3}\b/);
  });

  it("l'article d'études utilise escales, liste à cocher et notes de terrain", () => {
    const article = read("client/src/pages/StudyDestinationArticle.tsx");
    for (const token of ['className="itinerary', "carnet-checklist", "field-note", "carnet-rubric-no", "bg-orange-700"]) expect(article).toContain(token);
    expect(article).not.toContain("radial-gradient(circle_at_85%_15%,rgba(96,165,250");
    expect(article).not.toMatch(/\b(bg|text|border)-blue-\d{2,3}\b/);
  });

  it("les guides sont en billets et le sommaire en points de conduite", () => {
    expect(read("client/src/pages/GuidesHub.tsx")).toContain("route-ticket__code");
    const guide = read("client/src/pages/GuidePage.tsx");
    expect(guide).toContain("carnet-toc");
    expect(guide).toContain("carnet-onward");
    expect(guide).not.toMatch(/\b(bg|text|border)-blue-\d{2,3}\b/);
  });

  it("la fiche d'identité légale se copie numéro par numéro", () => {
    const page = read("client/src/pages/VerifierAgence.tsx");
    expect(page).toContain("<CopyIdentifierChip value={identity.registration}");
    expect(page).toContain("<CopyIdentifierChip value={identity.taxpayerId}");
    expect(page).toContain("carnet-bordereau");
  });

  it("le suivi de dossier est un billet et un itinéraire d'étapes", () => {
    const tracking = read("client/src/pages/DossierTracking.tsx");
    expect(tracking).toContain("route-ticket");
    expect(tracking).toContain('className="itinerary"');
    expect(tracking).toContain('aria-current={step.state === "current" ? "step" : undefined}');
  });

  it("la feuille de style est importée et sans mouvement en boucle", () => {
    expect(read("client/src/App.tsx")).toContain('import "./styles/carnetSerie26.css";');
    const css = read("client/src/styles/carnetSerie26.css");
    expect(css).not.toMatch(/animation\s*:/);
    expect(css).not.toContain("infinite");
    expect(css).toContain(".dark .carnet-stamp");
  });
});
