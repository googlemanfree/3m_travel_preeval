import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CONVENTION_PLACEHOLDER,
  CONVENTION_SIGNING_DECLARATIONS,
  buildConventionText,
  conventionIssueProblem,
  conventionReference,
  conventionSigningState,
  defaultFinancialTerms,
} from "../shared/partnerConvention";

/** Conventions B2B : modèle, contrôles d'émission, parcours émission → signature → contresignature contre un registre simulé. */
const state = vi.hoisted(() => ({
  rows: [] as any[],
  events: [] as any[],
  emails: [] as any[],
  notified: [] as any[],
  stored: [] as Array<{ key: string; bytes: Buffer }>,
  universityUpdates: [] as any[],
}));

vi.mock("./services/partnerConventionStore", () => ({
  ensurePartnerConventionTables: async () => undefined,
  insertConvention: async (_db: unknown, input: any) => {
    const id = state.rows.length + 1;
    state.rows.push({ id, ...input, status: "issued", createdAt: new Date("2026-12-11T10:00:00Z"), partnerSignedAt: null, partnerSignatureName: null, partnerSignatureIp: null, partnerSignatureKey: null, partnerSignedPdfKey: null, countersignedAt: null, countersignedBy: null, finalPdfKey: null, cancelledAt: null, cancelReason: null });
    return id;
  },
  loadConvention: async (_db: unknown, id: number) => state.rows.find((row) => row.id === id) ?? null,
  loadConventionByToken: async (_db: unknown, hash: string) => state.rows.find((row) => row.signTokenHash === hash) ?? null,
  listConventions: async () => state.rows.slice().reverse(),
  findOpenConventionForSource: async (_db: unknown, kind: string, sourceId: number) => state.rows.find((row) => row.kind === kind && row.sourceId === sourceId && ["issued", "partner_signed", "active"].includes(row.status)) ?? null,
  setConventionText: async (_db: unknown, id: number, text: string, fingerprint: string) => { Object.assign(state.rows.find((row) => row.id === id), { conventionText: text, fingerprint }); },
  updateConventionIfStatus: async (_db: unknown, id: number, expected: string, values: any) => {
    const row = state.rows.find((item) => item.id === id);
    if (!row || row.status !== expected) return false;
    Object.assign(row, values);
    return true;
  },
  logConventionEvent: async (_db: unknown, conventionId: number, kind: string, summary: string) => { state.events.push({ conventionId, kind, summary }); },
  listConventionEvents: async (_db: unknown, id: number) => state.events.filter((event) => event.conventionId === id),
}));
vi.mock("./db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => { const chain: any = { where: () => chain, orderBy: () => chain, limit: () => chain, then: (done: (rows: any[]) => unknown) => done([{ status: "in_review" }]) }; return chain; } }),
    update: () => ({ set: (values: any) => ({ where: async () => { state.universityUpdates.push(values); } }) }),
  }),
}));
vi.mock("./routers/adminAuth", () => ({ requireValidAdminSession: async () => ({ id: 1, email: "direction@3mtravelagency.com" }) }));
vi.mock("./routers/adminNotifications", () => ({ notifyAdmins: async (input: any) => { state.notified.push(input); } }));
vi.mock("./_core/email", () => ({ sendEmail: async (mail: any) => { state.emails.push(mail); return { success: true }; } }));
vi.mock("./storage", () => ({
  storagePut: async (key: string, bytes: Buffer) => { state.stored.push({ key, bytes }); return { key, url: `https://storage.test/${key}` }; },
  storageGetSignedUrl: async (key: string) => `https://storage.test/${key}?signed=1`,
}));

import { CONVENTION_REFERENCE_MARKER, partnerConventionRouter } from "./routers/partnerConvention";
import { partnershipProvider } from "./services/partnershipProtocol";

const provider = partnershipProvider();
const party = { name: "Lux Recrutement SA", country: "Luxembourg", representativeName: "Claire Weber", representativeRole: "Directrice", email: "claire@lux-recrutement.lu" };
const terms = (financialTerms: string) => ({ financialTerms, termMonths: 12, noticeDays: 30 });

describe("modèle de convention", () => {
  it("employeur : objet recrutement, contact candidat via 3M, conditions financières saisies, durée et préavis", () => {
    const text = buildConventionText({ kind: "employer", reference: "3M-CONV-2026-0001", issuedAt: new Date("2026-12-11T10:00:00Z"), provider, party, terms: terms("Honoraires de 3 000 EUR par candidat retenu, payables à 30 jours.") });
    expect(text).toContain("Article 1 — Objet");
    expect(text).toContain("passer par 3M pour toute prise de contact avec un candidat");
    expect(text).toContain("Honoraires de 3 000 EUR par candidat retenu");
    expect(text).toContain("durée de 12 mois");
    expect(text).toContain("préavis de 30 jours");
    expect(text).toContain("3M-CONV-2026-0001");
    expect(text).not.toMatch(/garanti/i);
  });

  it("établissement : objet admission, jamais d'admission présentée comme acquise", () => {
    const text = buildConventionText({ kind: "university", reference: "R", issuedAt: new Date(), provider, party, terms: terms("Aucune rémunération.") });
    expect(text).toContain("admission comme acquise avant la décision de l'établissement");
    expect(text).toContain("programmes, rentrées, frais de scolarité et pièces exigées");
  });

  it("la proposition financière ne fixe aucun montant : il reste « [à préciser » et l'émission est refusée tant qu'il reste", () => {
    for (const kind of ["employer", "university"] as const) expect(defaultFinancialTerms(kind).toLowerCase()).toContain(CONVENTION_PLACEHOLDER);
    expect(defaultFinancialTerms("employer")).toContain("gratuit");
    const text = buildConventionText({ kind: "employer", reference: "R", issuedAt: new Date(), provider, party, terms: terms(defaultFinancialTerms("employer")) });
    expect(conventionIssueProblem({ text, contactEmail: party.email, contactName: party.representativeName, partyName: party.name, termMonths: 12, noticeDays: 30 })).toContain("à préciser");
  });

  it("contrôles d'émission : e-mail, signataire, durée, préavis, longueur", () => {
    const text = buildConventionText({ kind: "employer", reference: "R", issuedAt: new Date(), provider, party, terms: terms("Forfait convenu : 2 000 EUR.") });
    const ok = { text, contactEmail: party.email, contactName: party.representativeName, partyName: party.name, termMonths: 12, noticeDays: 30 };
    expect(conventionIssueProblem(ok)).toBeNull();
    expect(conventionIssueProblem({ ...ok, contactEmail: "pas-un-email" })).toContain("e-mail");
    expect(conventionIssueProblem({ ...ok, termMonths: 0 })).toContain("durée");
    expect(conventionIssueProblem({ ...ok, noticeDays: 365 })).toContain("préavis");
    expect(conventionIssueProblem({ ...ok, text: "trop court" })).toContain("trop court");
  });

  it("référence et état de signature", () => {
    expect(conventionReference(7, "2026-12-11T10:00:00Z")).toBe("3M-CONV-2026-0007");
    const now = new Date("2026-12-11T12:00:00Z");
    expect(conventionSigningState({ status: "issued", signTokenExpiresAt: new Date("2026-12-20") }, now)).toBe("ready");
    expect(conventionSigningState({ status: "issued", signTokenExpiresAt: new Date("2026-12-01") }, now)).toBe("expired");
    expect(conventionSigningState({ status: "partner_signed", signTokenExpiresAt: null }, now)).toBe("signed");
    expect(conventionSigningState({ status: "cancelled", signTokenExpiresAt: new Date("2026-12-20") }, now)).toBe("unavailable");
    expect(CONVENTION_SIGNING_DECLARATIONS).toHaveLength(3);
  });
});

describe("parcours émission → signature → contresignature", () => {
  const sessionToken = "s".repeat(40);
  const caller = () => partnerConventionRouter.createCaller({ req: { headers: {}, socket: { remoteAddress: "10.0.0.5" } } } as any);

  beforeEach(() => {
    state.rows = []; state.events = []; state.emails = []; state.notified = []; state.stored = []; state.universityUpdates = [];
  });

  const issue = async (overrides: Record<string, unknown> = {}) => {
    const draft = await caller().adminDraft({ sessionToken, kind: "university", partyName: "Université de Test", partyCountry: "CA", contactName: "Jean Admissions", contactRole: "Directeur", contactEmail: "admissions@univ.test", termMonths: 24, noticeDays: 60, financialTerms: "Aucune rémunération de 3M par l'établissement." });
    expect(draft.text).toContain(CONVENTION_REFERENCE_MARKER);
    return caller().adminIssue({ sessionToken, kind: "university", sourceId: 4, partyName: "Université de Test", partyCountry: "CA", contactName: "Jean Admissions", contactRole: "Directeur", contactEmail: "admissions@univ.test", termMonths: 24, noticeDays: 60, text: draft.text, ...overrides });
  };
  const tokenFromEmail = () => /token=([A-Za-z0-9_-]+)/.exec(state.emails[0].html)![1];

  it("émet : référence insérée dans le texte figé, lien envoyé, demande de l'établissement passée en « convention en préparation »", async () => {
    const result = await issue();
    expect(result.reference).toBe("3M-CONV-2026-0001");
    expect(state.rows[0].conventionText).toContain("3M-CONV-2026-0001");
    expect(state.rows[0].conventionText).not.toContain(CONVENTION_REFERENCE_MARKER);
    expect(state.rows[0].fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(state.emails[0].to).toBe("admissions@univ.test");
    expect(state.emails[0].html).toContain("/conventions/signature?token=");
    expect(state.universityUpdates[0]).toMatchObject({ status: "agreement_in_progress" });
  });

  it("refuse une deuxième convention ouverte pour la même organisation", async () => {
    await issue();
    await expect(issue()).rejects.toThrow(/déjà ouverte/);
  });

  it("signature puis contresignature : PDF signé stocké, équipe prévenue, exemplaire final envoyé ; une seconde signature est refusée", async () => {
    await issue();
    const token = tokenFromEmail();
    const view = await caller().getForSigning({ token });
    expect(view.state).toBe("ready");
    expect(view.text).toContain("Article 4 — Conditions financières");
    await expect(caller().sign({ token, signatureName: "Jean Admissions", declarations: [true, false, true] })).rejects.toThrow(/trois déclarations/);
    const signed = await caller().sign({ token, signatureName: "Jean Admissions", declarations: [true, true, true] });
    expect(signed.reference).toBe("3M-CONV-2026-0001");
    expect(state.rows[0].status).toBe("partner_signed");
    expect(state.stored.some((item) => item.key.endsWith("convention-signee-partenaire.pdf") && item.bytes.subarray(0, 5).toString() === "%PDF-")).toBe(true);
    expect(state.notified[0].title).toContain("à contresigner");
    await expect(caller().sign({ token, signatureName: "Jean Admissions", declarations: [true, true, true] })).rejects.toThrow(/déjà été signée/);

    const done = await caller().adminCountersign({ sessionToken, id: 1 });
    expect(done.ok).toBe(true);
    expect(state.rows[0].status).toBe("active");
    expect(state.rows[0].countersignedBy).toBe("direction@3mtravelagency.com");
    const final = state.emails.at(-1);
    expect(final.subject).toContain("en vigueur");
    expect(final.attachments[0].filename).toBe("convention-3M-CONV-2026-0001-signee.pdf");
  });

  it("texte altéré après émission : signature refusée (empreinte)", async () => {
    await issue();
    state.rows[0].conventionText += " clause ajoutée";
    await expect(caller().sign({ token: tokenFromEmail(), signatureName: "Jean Admissions", declarations: [true, true, true] })).rejects.toThrow(/ne peut pas être vérifié/);
  });

  it("annulation avec motif : le lien ne permet plus de signer ; une convention en vigueur ne s'annule pas", async () => {
    await issue();
    const token = tokenFromEmail();
    await expect(caller().adminCancel({ sessionToken, id: 1, reason: "court" })).rejects.toThrow();
    await caller().adminCancel({ sessionToken, id: 1, reason: "Conditions renégociées avec l'établissement" });
    expect(state.rows[0].status).toBe("cancelled");
    await expect(caller().getForSigning({ token })).rejects.toThrow(/pas valide/);
  });
});

describe("branchements", () => {
  const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8");
  it("routeur, page de signature, écran admin et coquille privée", () => {
    expect(read("server/routers.ts")).toContain("partnerConvention: partnerConventionRouter");
    expect(read("client/src/App.tsx")).toContain('<Route path={"/conventions/signature"} component={ConventionSignature} />');
    expect(read("client/src/pages/AdminDashboard.tsx")).toContain("<AdminPartnerConventions sessionToken={sessionToken} />");
    expect(read("server/publicPrerender.ts")).toContain('"/conventions/signature": privateShell(');
  });
});
