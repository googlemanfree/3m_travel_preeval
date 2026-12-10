import { describe, expect, it, vi } from "vitest";
import { preloadRouteForPath, routePatternMatches } from "../client/src/lib/lazyWithTimeout";

describe("préchargement de la page d'arrivée", () => {
  it("reconnaît les routes exactes et paramétrées, barre finale tolérée", () => {
    expect(routePatternMatches("/canada", "/canada")).toBe(true);
    expect(routePatternMatches("/canada", "/canada/")).toBe(true);
    expect(routePatternMatches("/destinations/:countryId", "/destinations/luxembourg")).toBe(true);
    expect(routePatternMatches("/destinations", "/destinations/luxembourg")).toBe(false);
    expect(routePatternMatches("/destinations/:countryId", "/destinations")).toBe(false);
    expect(routePatternMatches("/procedures", "/")).toBe(false);
  });

  it("précharge seulement la page correspondant à l'URL", async () => {
    const canada = { preload: vi.fn(() => Promise.resolve()) };
    const contact = { preload: vi.fn(() => Promise.resolve()) };
    await preloadRouteForPath([["/canada", canada], ["/contact", contact]], "/contact", 1000);
    expect(contact.preload).toHaveBeenCalledTimes(1);
    expect(canada.preload).not.toHaveBeenCalled();
  });

  it("n'attend jamais plus que le plafond, même si le module ne répond pas", async () => {
    vi.useFakeTimers();
    try {
      const stuck = { preload: () => new Promise<void>(() => undefined) };
      let done = false;
      const pending = preloadRouteForPath([["/flights", stuck]], "/flights", 12_000).then(() => {
        done = true;
      });
      await vi.advanceTimersByTimeAsync(11_999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("démarre immédiatement quand l'URL n'a pas de page préchargée (accueil)", async () => {
    await expect(preloadRouteForPath([["/canada", { preload: () => new Promise<void>(() => undefined) }]], "/", 12_000)).resolves.toBeUndefined();
  });
});
