import { describe, expect, it } from "vitest";
import { isJunkMessage } from "./messageQuality";

describe("messages vides ou de test", () => {
  it("détecte les frappes de test et les messages vides", () => {
    for (const junk of ["", "   ", "...", "ssssssssssssssssssssssssA", "aaaaaa", "test", "Test.", "<p>&nbsp;</p>", "asdfasdf", "xxxxxxx"]) expect(isJunkMessage(junk), junk).toBe(true);
  });
  it("laisse passer les vrais messages", () => {
    for (const ok of ["Bonjour, merci de déposer votre passeport.", "Votre rendez-vous est confirmé pour mardi à 10 h.", "OK, reçu, merci !", "Photo type passeport : fond blanc, sans lunettes."]) expect(isJunkMessage(ok), ok).toBe(false);
  });
});
