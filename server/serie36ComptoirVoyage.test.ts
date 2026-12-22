import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StepEscales } from "../client/src/components/StepEscales";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = (name: string) => read(`client/src/pages/${name}.tsx`);
const css = read("client/src/styles/carnetSerie36.css");

describe("Effets série 36 : comptoir voyage au style carnet", () => {
  it("les étapes d'un formulaire sont des escales, avec l'étape en cours annoncée aux lecteurs d'écran", () => {
    const html = renderToStaticMarkup(createElement(StepEscales, { steps: ["Projet", "Pays", "Contact"], current: 2, label: "Étape 2 sur 3" }));
    expect(html).toContain('aria-label="Étape 2 sur 3"');
    expect(html.match(/data-state="(done|current|todo)"/g)).toEqual(['data-state="done"', 'data-state="current"', 'data-state="todo"']);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(page("ConsultationBooking")).toContain("<StepEscales steps={BOOKING_STEPS}");
    expect(page("AssuranceInscription")).toContain("<StepEscales steps={INSURANCE_STEPS}");
  });

  it("les choix annoncent leur état et ne reposent pas sur la seule couleur", () => {
    for (const name of ["ConsultationBooking", "Tourism"]) {
      const source = page(name);
      expect(source.match(/desk-choice/g)?.length, name).toBe(2);
      expect(source.match(/aria-pressed=/g)?.length, name).toBe(2);
      expect(source, name).toMatch(/<Check className=/);
    }
  });

  it("le trajet d'un vol dessine ses escales ; les couleurs vert, orange, rouge et le bleu vif ont disparu", () => {
    const flights = page("Flights");
    expect(flights).toContain('className="leg-route"');
    expect(flights).toContain('className="leg-route__stop"');
    expect(flights).not.toContain("stopColor");
    expect(flights).not.toMatch(/#2563EB|#1E3A8A|#0F2A6B|#020C3B/i);
    expect(flights).not.toMatch(/Sparkles|blur-3xl|backdrop-blur-(md|sm|2xl)/);
  });

  it("le suivi d'une réservation est une fiche avec itinéraire", () => {
    const source = page("SuiviVol");
    expect(source).toContain("trip-sheet__stub");
    expect(source).toContain('className="itinerary mt-6"');
  });

  it("tourisme : trois formules, trois photos différentes", () => {
    const photos = Array.from(page("Tourism").matchAll(/photo: "([^"]+)"/g), (match) => match[1]);
    expect(new Set(photos).size).toBe(3);
  });

  it("procédures : plus d'émojis ni de cartes qui se soulèvent ; évaluer est orange", () => {
    const source = page("ProceduresAdvanced");
    expect(source).not.toMatch(/💼|🎓|✈️/);
    expect(source).not.toMatch(/hover:-translate-y/);
    expect(source.match(/bg-orange-700[^"]*">Évaluer mon projet/g)).toHaveLength(3);
  });

  it("aucun mouvement en boucle, et les tracés respectent les deux réglages de réduction", () => {
    expect(css).not.toContain("infinite");
    expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(css).toContain("html.motion-disabled .leg-route::before { animation: none; }");
  });
});
