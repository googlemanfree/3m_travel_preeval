import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOT_SEEN_AFTER_HOURS, nextStep, packageDelivery, sortTimeline, timelineFromAudit } from "../shared/dossierTimeline";
import { PROTOCOL_RELANCE_MAX, buildProtocolRelanceMessage, planProtocolRelance } from "../shared/protocolRelance";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const DAY = 24 * 60 * 60 * 1000;
const sent = new Date("2026-11-01T10:00:00.000Z");
const at = (days: number) => new Date(sent.getTime() + days * DAY);
const row = { packageSentAt: sent.toISOString(), signed: false, paymentConfirmed: true, reachable: true };

describe("relance automatique du protocole non signé", () => {
  it("cadence J+2, J+5, J+10", () => {
    expect(planProtocolRelance(row, undefined, at(1))).toEqual({ due: false, reason: "too_early" });
    expect(planProtocolRelance(row, undefined, at(2))).toEqual({ due: true, step: 1 });
    expect(planProtocolRelance(row, { count: 1, at: at(2).toISOString() }, at(4))).toEqual({ due: false, reason: "too_early" });
    expect(planProtocolRelance(row, { count: 1, at: at(2).toISOString() }, at(5))).toEqual({ due: true, step: 2 });
    expect(planProtocolRelance(row, { count: 2, at: at(5).toISOString() }, at(10))).toEqual({ due: true, step: 3 });
  });
  it("s'arrête : signé, 3 relances faites, trop ancien, paiement non confirmé, jamais envoyé", () => {
    expect(planProtocolRelance({ ...row, signed: true }, undefined, at(3))).toEqual({ due: false, reason: "signed" });
    expect(planProtocolRelance(row, { count: PROTOCOL_RELANCE_MAX, at: at(10).toISOString() }, at(20))).toEqual({ due: false, reason: "max_reached" });
    expect(planProtocolRelance(row, undefined, at(60))).toEqual({ due: false, reason: "too_old" });
    expect(planProtocolRelance({ ...row, paymentConfirmed: false }, undefined, at(3))).toEqual({ due: false, reason: "not_paid" });
    expect(planProtocolRelance({ ...row, packageSentAt: null }, undefined, at(3))).toEqual({ due: false, reason: "not_sent" });
  });
  it("48 h minimum après une relance, manuelle ou automatique", () => {
    expect(planProtocolRelance(row, { count: 0, at: at(2.5).toISOString() }, at(3))).toEqual({ due: false, reason: "cooldown" });
  });
  it("messages sobres, avec le lien de signature, sans promesse de résultat", () => {
    for (const step of [1, 2, 3] as const) {
      const message = buildProtocolRelanceMessage({ step, firstName: "Aïcha", dossierNumber: "3M-2026-00042", signUrl: "https://x.test/mon-espace?section=signatures" });
      expect(message.whatsapp).toContain("https://x.test/mon-espace?section=signatures");
      expect(message.body).toContain("3M-2026-00042");
      expect(message.body).not.toMatch(/garantit (?:le|un|votre) (?:visa|emploi)/i);
      expect(message.body + message.whatsapp).not.toContain("COMPTE");
    }
    expect(buildProtocolRelanceMessage({ step: 3, firstName: "", dossierNumber: "", signUrl: "u" }).body).toContain("dernier message automatique");
  });
  it("le service est branché : minuteur, heures de bureau, relance manuelle prise en compte, coupure par variable", () => {
    const service = read("./services/protocolRelance.ts");
    expect(service).toContain("isWithinSendWindow");
    expect(service).toContain("agreement_signature_reminder_sent");
    expect(service).toContain("PROTOCOL_RELANCE_AUTO");
    expect(read("./_core/index.ts")).toContain("startProtocolRelanceAuto()");
  });
});

describe("accusé de réception du lot reçu + protocole", () => {
  const now = new Date("2026-11-10T10:00:00.000Z");
  it("états : envoyé, vu, non vu après 24 h, en échec, signé, pas envoyé", () => {
    const base = { sentAt: "2026-11-10T08:00:00.000Z", failedAt: null, seen: false, signed: false };
    expect(packageDelivery(base, now).state).toBe("sent");
    expect(packageDelivery({ ...base, seen: true }, now).state).toBe("seen");
    expect(packageDelivery({ ...base, sentAt: new Date(now.getTime() - (NOT_SEEN_AFTER_HOURS + 1) * 3600_000).toISOString() }, now).state).toBe("not_seen");
    expect(packageDelivery({ ...base, failedAt: "2026-11-10T09:00:00.000Z" }, now).state).toBe("failed");
    expect(packageDelivery({ ...base, failedAt: "2026-11-09T09:00:00.000Z" }, now).state).toBe("sent");
    expect(packageDelivery({ ...base, signed: true }, now).state).toBe("signed");
    expect(packageDelivery({ sentAt: null, failedAt: null, seen: false, signed: false }, now).state).toBe("not_sent");
  });
});

describe("chronologie du dossier", () => {
  it("libelle les actions connues et trie du plus récent au plus ancien", () => {
    const events = sortTimeline(timelineFromAudit([
      { action: "confirmed", createdAt: "2026-11-01T10:00:00.000Z", adminName: "a@x" },
      { action: "receipt_protocol_sent", createdAt: "2026-11-01T10:05:00.000Z" },
      { action: "ledger_payment_added", createdAt: "2026-11-03T10:00:00.000Z", details: "versement n°1" },
      { action: "inconnue", createdAt: "2026-11-02T10:00:00.000Z" },
    ]));
    expect(events.map((event) => event.kind)).toEqual(["ledger_payment_added", "inconnue", "receipt_protocol_sent", "confirmed"]);
    expect(events[0].label).toBe("Versement complémentaire enregistré");
    expect(events[1].label).toContain("inconnue");
  });
  it("fusionne les doublons exacts", () => {
    const one = { action: "confirmed", createdAt: "2026-11-01T10:00:00.000Z" };
    expect(sortTimeline(timelineFromAudit([one, one]))).toHaveLength(1);
  });
  it("prochaine étape selon l'état du dossier", () => {
    const delivery = (state: "sent" | "not_seen" | "failed") => ({ state, label: "", tone: "info" as const });
    expect(nextStep({ paymentConfirmed: false, packageSentAt: null, protocolSigned: false, balance: 0, delivery: delivery("sent") }).label).toMatch(/Confirmer le paiement/);
    expect(nextStep({ paymentConfirmed: true, packageSentAt: null, protocolSigned: false, balance: 0, delivery: delivery("sent") }).label).toMatch(/Envoyer/);
    expect(nextStep({ paymentConfirmed: true, packageSentAt: "x", protocolSigned: false, balance: 0, delivery: delivery("failed") }).label).toMatch(/renvoyer/);
    expect(nextStep({ paymentConfirmed: true, packageSentAt: "x", protocolSigned: false, balance: 0, delivery: delivery("not_seen") })).toMatchObject({ owner: "agence" });
    expect(nextStep({ paymentConfirmed: true, packageSentAt: "x", protocolSigned: false, balance: 0, delivery: delivery("sent") })).toMatchObject({ owner: "candidat" });
    expect(nextStep({ paymentConfirmed: true, packageSentAt: "x", protocolSigned: true, balance: 5000, delivery: delivery("sent") }).label).toMatch(/solde/);
    expect(nextStep({ paymentConfirmed: true, packageSentAt: "x", protocolSigned: true, balance: 0, delivery: delivery("sent") }).owner).toBe("aucune");
  });
  it("écrans branchés : onglet Historique, badge d'accusé dans la liste, requête chronologie", () => {
    expect(read("../client/src/components/AdminReceiptProtocolEditor.tsx")).toContain('data-testid="editor-tab-timeline"');
    expect(read("../client/src/components/AdminDossierTimeline.tsx")).toContain("timeline-next-step");
    expect(read("../client/src/components/AdminContractsReceiptsDesk.tsx")).toContain("row-delivery-");
    expect(read("./routers/adminPaymentLedger.ts")).toContain("loadDossierTimeline");
    expect(read("./routers/adminCandidateManagement.ts")).toContain("loadPackageDeliveries");
  });
});
