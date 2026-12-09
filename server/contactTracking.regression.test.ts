import { describe, expect, it } from "vitest";
import { classifyContactHref } from "../client/src/lib/contactTracking";

describe("mesure des prises de contact", () => {
  it("reconnaît les canaux de contact et les boutons d’évaluation", () => {
    expect(classifyContactHref("https://wa.me/237698104832?text=Bonjour")).toEqual({ name: "contact_whatsapp_click", channel: "whatsapp" });
    expect(classifyContactHref("tel:+237620996045")?.name).toBe("contact_phone_click");
    expect(classifyContactHref("mailto:hello@3mtravelagency.com")?.name).toBe("contact_email_click");
    expect(classifyContactHref("/#evaluation-multi")?.name).toBe("evaluation_cta_click");
    expect(classifyContactHref("/?project=travail#evaluation-multi")?.name).toBe("evaluation_cta_click");
    expect(classifyContactHref("/evaluation?project=etudes&destination=France")?.name).toBe("evaluation_cta_click");
    expect(classifyContactHref("/consultation")?.name).toBe("consultation_cta_click");
  });

  it("ignore la navigation ordinaire et les sites externes", () => {
    expect(classifyContactHref("/procedures/france")).toBeNull();
    expect(classifyContactHref("/evaluations-archive")).toBeNull();
    expect(classifyContactHref("https://france-visas.gouv.fr")).toBeNull();
    expect(classifyContactHref("")).toBeNull();
  });
});
