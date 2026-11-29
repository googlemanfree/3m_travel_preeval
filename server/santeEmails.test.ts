import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkDomainEmailAuth, emailHealthVerdict, type DnsResolver } from "./services/emailDeliverability";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const err = (code: string) => Object.assign(new Error(code), { code });

function resolver(records: { txt?: Record<string, string[][]>; mx?: Array<{ exchange: string; priority: number }>; cname?: Record<string, string[]> }): DnsResolver {
  return {
    resolveTxt: async (name) => { if (records.txt?.[name]) return records.txt[name]; throw err("ENODATA"); },
    resolveMx: async () => { if (records.mx) return records.mx; throw err("ENODATA"); },
    resolveCname: async (name) => { if (records.cname?.[name]) return records.cname[name]; throw err("ENODATA"); },
  };
}
const by = (checks: Awaited<ReturnType<typeof checkDomainEmailAuth>>, key: string) => checks.find((check) => check.key === key)!;

describe("contrôle de l'authentification du domaine d'envoi", () => {
  it("domaine sans aucun enregistrement : SPF, DKIM et DMARC introuvables, avec la marche à suivre", async () => {
    const checks = await checkDomainEmailAuth("exemple.com", { resolver: resolver({}) });
    expect(by(checks, "spf")).toMatchObject({ status: "missing" });
    expect(by(checks, "spf").advice).toContain("v=spf1");
    expect(by(checks, "dkim").status).toBe("missing");
    expect(by(checks, "dmarc")).toMatchObject({ status: "missing" });
    expect(by(checks, "mx").status).toBe("missing");
    expect(emailHealthVerdict(checks, 0, true)).toMatchObject({ level: "bad" });
    expect(emailHealthVerdict(checks, 0, true).message).toContain("SPF et DKIM");
  });

  it("domaine correct : SPF cohérent avec le fournisseur, DKIM trouvé, DMARC en place, MX présents", async () => {
    const checks = await checkDomainEmailAuth("exemple.com", {
      smtpHost: "smtp.gmail.com",
      resolver: resolver({
        txt: { "exemple.com": [["v=spf1 include:_spf.google.com ~all"]], "google._domainkey.exemple.com": [["v=DKIM1; k=rsa; p=MIGf"]], "_dmarc.exemple.com": [["v=DMARC1; p=quarantine; rua=mailto:a@exemple.com"]] },
        mx: [{ exchange: "aspmx.l.google.com", priority: 1 }],
      }),
    });
    expect(checks.map((check) => check.status)).toEqual(["ok", "ok", "ok", "ok"]);
    expect(emailHealthVerdict(checks, 2, true)).toMatchObject({ level: "good" });
  });

  it("signale un SPF qui ne mentionne pas le fournisseur, un SPF en double, un SPF ouvert à tous et un DMARC en simple surveillance", async () => {
    const wrongProvider = await checkDomainEmailAuth("exemple.com", { smtpHost: "smtp.sendgrid.net", resolver: resolver({ txt: { "exemple.com": [["v=spf1 include:_spf.google.com ~all"]] } }) });
    expect(by(wrongProvider, "spf")).toMatchObject({ status: "warning" });
    expect(by(wrongProvider, "spf").advice).toContain("include:sendgrid.net");
    const duplicate = await checkDomainEmailAuth("exemple.com", { resolver: resolver({ txt: { "exemple.com": [["v=spf1 include:a.com ~all"], ["v=spf1 include:b.com ~all"]] } }) });
    expect(by(duplicate, "spf").detail).toContain("2 enregistrements SPF");
    const open = await checkDomainEmailAuth("exemple.com", { resolver: resolver({ txt: { "exemple.com": [["v=spf1 +all"]] } }) });
    expect(by(open, "spf").status).toBe("warning");
    const monitoring = await checkDomainEmailAuth("exemple.com", { resolver: resolver({ txt: { "_dmarc.exemple.com": [["v=DMARC1; p=none"]] } }) });
    expect(by(monitoring, "dmarc")).toMatchObject({ status: "warning" });
  });

  it("une panne de lecture DNS est « non vérifiable », jamais « introuvable » : on ne conclut rien d'une erreur réseau", async () => {
    const down: DnsResolver = { resolveTxt: async () => { throw err("ESERVFAIL"); }, resolveMx: async () => { throw err("ESERVFAIL"); }, resolveCname: async () => { throw err("ESERVFAIL"); } };
    const checks = await checkDomainEmailAuth("exemple.com", { resolver: down });
    expect(by(checks, "spf").status).toBe("unknown");
    expect(by(checks, "dmarc").status).toBe("unknown");
    expect(by(checks, "mx").status).toBe("unknown");
  });

  it("verdict : SMTP absent, taux d'échec élevé et avertissements", async () => {
    expect(emailHealthVerdict([], 0, false)).toMatchObject({ level: "bad" });
    const ok = await checkDomainEmailAuth("exemple.com", { resolver: resolver({ txt: { "exemple.com": [["v=spf1 ~all"]], "default._domainkey.exemple.com": [["p=abc"]], "_dmarc.exemple.com": [["v=DMARC1; p=reject"]] }, mx: [{ exchange: "mx.exemple.com", priority: 5 }] }) });
    expect(emailHealthVerdict(ok, 35, true).message).toContain("35 %");
    expect(emailHealthVerdict(ok, 35, true).level).toBe("bad");
  });

  it("l'écran « Santé e-mails » et le test d'envoi sont branchés, protégés par la session administrateur et plafonnés", () => {
    const router = read("server/routers/adminEmailHealth.ts");
    expect((router.match(/requireValidAdminSession\(input\.sessionToken\)/g) ?? []).length).toBe(2);
    expect(router).toContain("TEST_LIMIT_PER_HOUR = 5");
    expect(read("server/routers.ts")).toContain("adminEmailHealth: adminEmailHealthRouter");
    expect(read("client/src/pages/AdminDashboard.tsx")).toContain('<TabsContent value="email-health"');
  });
});
