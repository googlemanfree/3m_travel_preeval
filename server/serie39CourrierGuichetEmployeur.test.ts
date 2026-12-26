import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../client/src/${path}`, import.meta.url), "utf8");

describe("série 39 : activation, paiement de secours, aide passeport, espace employeur", () => {
  it("la page d'activation n'annonce jamais un e-mail envoyé quand le premier envoi a échoué", () => {
    const page = read("pages/VerifyEmailSent.tsx");
    expect(page).toContain("firstSendFailed && !sentAt");
    expect(page).toContain("n’est pas encore parti");
    expect(page).not.toContain("vient de vous être envoyé. Veuillez");
  });

  it("le cachet postal n'apparaît qu'avec une heure d'envoi confirmée", () => {
    const help = read("components/EmailDeliveryHelp.tsx");
    expect(help.indexOf("{sentAt ? (")).toBeGreaterThan(-1);
    expect(help.indexOf('className="postmark"')).toBeGreaterThan(help.indexOf("{sentAt ? ("));
    expect(help.indexOf('className="postmark"')).toBeLessThan(help.indexOf("{errorMessage ? ("));
  });

  it("l'aide passeport s'ouvre au clavier et sans emoji", () => {
    const widget = read("components/PassportAssistanceWidget.tsx");
    expect(widget).toContain("aria-expanded={isOpen}");
    expect(widget).toContain("aria-controls={panelId}");
    expect(widget).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("le suivi des besoins se lit sans tableau à faire défiler", () => {
    const overview = read("components/PartnerOverview.tsx");
    expect(overview).not.toMatch(/<table|overflow-x-auto|\(s\)/);
    expect(overview).toContain('className="need-route"');
  });

  it("les critères repliés de la CVthèque restent signalés quand ils sont actifs", () => {
    const search = read("components/PartnerCvtheque.tsx");
    expect(search).toContain('data-testid="cvtheque-more-filters"');
    expect(search).toContain("moreCount > 0");
  });

  it("un seul mouvement, joué une fois et coupé si la personne réduit les animations", () => {
    const css = read("styles/carnetSerie39.css");
    expect(css).not.toContain("infinite");
    expect(css.match(/@keyframes/g)).toHaveLength(1);
    expect(css).toContain("prefers-reduced-motion: no-preference");
    expect(css).toContain("html.motion-disabled .postmark");
  });
});
