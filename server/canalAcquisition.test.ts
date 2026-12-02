import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acquisitionFromReferrer, parseAcquisition } from "../shared/acquisition";

describe("canal d'arrivée : site d'origine quand le lien ne dit rien", () => {
  const own = "www.3mtravelagency.com";
  it("reconnaît Facebook, Instagram et WhatsApp, y compris les sous-domaines et les redirections", () => {
    expect(acquisitionFromReferrer("https://l.facebook.com/l.php?u=https%3A%2F%2Fexemple", own)).toEqual({ source: "facebook", campaign: "site:l.facebook.com" });
    expect(acquisitionFromReferrer("https://m.facebook.com/", own)?.source).toBe("facebook");
    expect(acquisitionFromReferrer("https://www.instagram.com/p/abc/", own)?.source).toBe("facebook");
    expect(acquisitionFromReferrer("https://api.whatsapp.com/send?text=x", own)?.source).toBe("whatsapp");
    expect(acquisitionFromReferrer("https://wa.me/237600000000", own)?.source).toBe("whatsapp");
  });
  it("classe les moteurs de recherche en « autre » avec leur nom, et un autre site avec son nom de domaine", () => {
    expect(acquisitionFromReferrer("https://www.google.cm/search?q=visa", own)).toEqual({ source: "other", campaign: "recherche:google" });
    expect(acquisitionFromReferrer("https://duckduckgo.com/", own)).toEqual({ source: "other", campaign: "recherche:duckduckgo" });
    expect(acquisitionFromReferrer("https://blog.exemple.org/article?id=12&email=a@b.c", own)).toEqual({ source: "other", campaign: "site:blog.exemple.org" });
  });
  it("ne conserve jamais l'adresse complète (données personnelles possibles) : seulement le nom du site", () => {
    const result = acquisitionFromReferrer("https://blog.exemple.org/article?id=12&email=a@b.c#frag", own);
    expect(JSON.stringify(result)).not.toMatch(/email|article|a@b\.c|frag|https?:/);
  });
  it("ne devine rien : vide, illisible ou site de l'agence lui-même donnent « aucun canal »", () => {
    expect(acquisitionFromReferrer("", own)).toBeNull();
    expect(acquisitionFromReferrer(undefined, own)).toBeNull();
    expect(acquisitionFromReferrer("pas une adresse", own)).toBeNull();
    expect(acquisitionFromReferrer("https://www.3mtravelagency.com/faq", own)).toBeNull();
    expect(acquisitionFromReferrer("https://3mtravelagency.com/", own)).toBeNull();
    expect(acquisitionFromReferrer("https://fr.3mtravelagency.com/", own)).toBeNull();
  });
  it("l'adresse du lien garde la priorité sur le site d'origine", () => {
    expect(parseAcquisition("?utm_source=whatsapp&utm_campaign=noel")).toEqual({ source: "whatsapp", campaign: "noel" });
    const client = readFileSync("client/src/lib/acquisition.ts", "utf8");
    expect(client).toContain("parseAcquisition(window.location.search) ?? acquisitionFromReferrer(document.referrer, window.location.hostname)");
  });
});
