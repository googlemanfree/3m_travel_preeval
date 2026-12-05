import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMPANY_CONTACTS, digitalWhatsAppUrl } from "../client/src/lib/companyContacts";

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("calculateur CRS : numéro WhatsApp depuis la source unique", () => {
  it("le calculateur n'écrit plus le numéro en dur et passe par digitalWhatsAppUrl", () => {
    const src = read("client/src/components/CrsOfficialCalculator.tsx");
    expect(src).not.toMatch(/wa\.me\/\d/);
    expect(src).toContain("digitalWhatsAppUrl(");
  });

  it("le lien produit reste celui du WhatsApp Yaoundé, message encodé", () => {
    const url = digitalWhatsAppUrl("Score CRS 473");
    expect(url).toBe(`${COMPANY_CONTACTS.yaounde.whatsappUrl}?text=Score%20CRS%20473`);
    expect(url.startsWith("https://wa.me/237698104832?text=")).toBe(true);
  });
});
