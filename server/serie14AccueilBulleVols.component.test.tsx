// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

(globalThis as any).React = React;

vi.mock("@/components/FloatingActionMenu", () => ({ FloatingActionMenu: () => null }));
vi.mock("@/components/AiCopilotWidgetEnhanced", () => ({ default: () => null }));
vi.mock("@/components/SmartFlightAssistant", () => ({ SmartFlightAssistant: () => null }));

import { FloatingToolsDock } from "@/components/FloatingToolsDock";
import CookieConsent from "@/components/CookieConsent";
import { DeferredSection } from "@/components/DeferredSection";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.history.pushState({}, "", "/");
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as any;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("bulle des assistants et bandeau de cookies", () => {
  it("la bulle ne s'affiche pas tant que le bandeau de cookies est ouvert, puis apparaît une fois le choix fait", () => {
    render(<><CookieConsent /><FloatingToolsDock /></>);
    expect(document.body.classList.contains("cookie-banner-open")).toBe(true);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByTestId("floating-tools-hint")).toBeNull();
    fireEvent.click(screen.getByTestId("cookie-refuse"));
    expect(document.body.classList.contains("cookie-banner-open")).toBe(false);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(screen.getByTestId("floating-tools-hint")).toBeTruthy();
  });

  it("sans bandeau (choix déjà fait), la bulle s'affiche comme avant", () => {
    window.localStorage.setItem("3m-analytics-consent", "denied");
    render(<><CookieConsent /><FloatingToolsDock /></>);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(screen.getByTestId("floating-tools-hint")).toBeTruthy();
  });
});

describe("sections chargées à la demande : place réservée proche de la hauteur réelle", () => {
  it("DeferredSection réserve une hauteur différente sur téléphone et sur écran large", () => {
    const { container } = render(<DeferredSection minHeight={1800} minHeightMobile={2500}><div /></DeferredSection>);
    // Le contenu est rendu tout de suite (pas de lazy ici) : on contrôle donc la source du repli.
    expect(container).toBeTruthy();
    const source = read("client/src/components/DeferredSection.tsx");
    expect(source).toContain("--deferred-min-mobile");
    expect(source).toContain("deferred-section-reserve");
    const css = read("client/src/index.css");
    // Au niveau racine de la feuille de style (pas dans un bloc @media de mouvement réduit) : sinon la place n'est jamais réservée.
    expect(css).toMatch(/^\.deferred-section-reserve \{ min-height: var\(--deferred-min-mobile/m);
    expect(css).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.deferred-section-reserve\s*\{\s*min-height:\s*var\(--deferred-min,/);
  });

  it("l'accueil réserve les hauteurs mesurées (avis, FAQ vols, galerie, formulaire) et non plus 200 à 480 px", () => {
    const home = read("client/src/pages/Home.tsx");
    expect(home).toMatch(/minHeight=\{1800\} minHeightMobile=\{2500\}><ApprovedReviewsSection/);
    expect(home).toMatch(/minHeight=\{1450\} minHeightMobile=\{1870\}><FlightBookingFAQ/);
    expect(home).toMatch(/minHeight=\{247\} minHeightMobile=\{300\}><ProofGallerySection/);
    expect(home).toMatch(/minHeight=\{460\} minHeightMobile=\{490\}[^>]*><SimpleMultiProjectForm/);
  });

  it("le squelette des avis réserve la même hauteur que la section réservée (sinon 2 600 → 1 000 → 2 560 px à l'arrivée)", () => {
    const reviews = read("client/src/components/ApprovedReviewsSection.tsx");
    expect(reviews).toMatch(/REVIEWS_RESERVED_HEIGHT = \{ "--deferred-min-mobile": "2500px", "--deferred-min": "1800px" \}/);
    expect(reviews).toMatch(/className="deferred-section-reserve scroll-mt-24[^"]*" style=\{REVIEWS_RESERVED_HEIGHT\}[^>]*data-testid="approved-reviews-loading"/);
  });

  it("l'arrivée par /#evaluation-multi recale la position tant que la page bouge, sans voler le défilement de la personne", () => {
    const home = read("client/src/pages/Home.tsx");
    expect(home).toContain("new ResizeObserver");
    expect(home).toMatch(/behavior: "auto"/);
    for (const event of ["wheel", "touchstart", "keydown", "pointerdown"]) expect(home).toContain(`"${event}"`);
    expect(home).toContain("window.setTimeout(stop, 4000)");
  });
});

describe("liste de vols : huit offres d'abord, puis « Voir plus de vols »", () => {
  const flights = read("client/src/pages/Flights.tsx");
  it("n'affiche que les huit premières offres et propose d'en voir davantage", () => {
    expect(flights).toContain("const FLIGHTS_PAGE_SIZE = 8;");
    expect(flights).toContain("shownFlights.map((flight, index)");
    expect(flights).toContain('data-testid="flights-show-more"');
    expect(flights).toMatch(/Voir plus de vols \(\{hiddenFlightsCount\} autre/);
  });
  it("revient à huit offres quand le tri, les filtres ou la recherche changent", () => {
    expect(flights).toMatch(/useEffect\(\(\) => \{\s*setVisibleFlights\(FLIGHTS_PAGE_SIZE\);\s*\}, \[filterSignature\]\);/);
    expect(flights).toContain("${sortBy}|${maxStops}|");
  });
  it("le compteur « vols trouvés » reste celui de la liste complète", () => {
    expect(flights).toContain("{filtered.length}</span> vol");
  });
});
