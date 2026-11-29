/**
 * Contrôle de la délivrabilité des e-mails de l'agence : authentification du domaine expéditeur (SPF, DKIM, DMARC, MX) et journal des échecs.
 * Un e-mail d'activation qui n'arrive pas chez les candidats Gmail vient presque toujours d'une authentification manquante ou mal alignée ;
 * ce contrôle dit lequel des points est en cause, sans rien deviner : un enregistrement introuvable est signalé comme tel, jamais supposé.
 */
import dns from "node:dns/promises";
import { desc, gte } from "drizzle-orm";
import { emailDeliveryLogs } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type DnsStatus = "ok" | "warning" | "missing" | "unknown";
export type DnsCheck = { key: "spf" | "dkim" | "dmarc" | "mx"; label: string; status: DnsStatus; detail: string; record: string | null; advice: string | null };

export type DnsResolver = {
  resolveTxt: (name: string) => Promise<string[][]>;
  resolveMx: (name: string) => Promise<Array<{ exchange: string; priority: number }>>;
  resolveCname: (name: string) => Promise<string[]>;
};
const systemResolver: DnsResolver = { resolveTxt: (name) => dns.resolveTxt(name), resolveMx: (name) => dns.resolveMx(name), resolveCname: (name) => dns.resolveCname(name) };

/** Sélecteurs DKIM les plus courants chez les fournisseurs d'e-mail : le bon sélecteur est celui de VOTRE fournisseur (indiqué dans son tableau de bord). */
export const COMMON_DKIM_SELECTORS = ["google", "default", "selector1", "selector2", "s1", "s2", "k1", "k2", "mail", "dkim", "smtp", "resend", "mandrill", "brevo", "mxvault", "zoho", "ovh", "protonmail"];

/** Fournisseurs d'envoi reconnus à partir de l'hôte SMTP, avec la mention SPF attendue. */
const SPF_PROVIDERS: Array<{ host: RegExp; name: string; include: string }> = [
  { host: /gmail|google/i, name: "Google Workspace / Gmail", include: "_spf.google.com" },
  { host: /office365|outlook|microsoft/i, name: "Microsoft 365", include: "spf.protection.outlook.com" },
  { host: /sendgrid/i, name: "SendGrid", include: "sendgrid.net" },
  { host: /sendinblue|brevo/i, name: "Brevo", include: "sendinblue.com" },
  { host: /mailgun/i, name: "Mailgun", include: "mailgun.org" },
  { host: /amazonaws|\bses\b/i, name: "Amazon SES", include: "amazonses.com" },
  { host: /zoho/i, name: "Zoho Mail", include: "zoho.com" },
  { host: /resend/i, name: "Resend", include: "amazonses.com" },
];

const flat = (records: string[][]) => records.map((chunks) => chunks.join(""));
const safe = async <T,>(task: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; code: string }> => {
  try { return { ok: true, value: await task() }; } catch (error) { return { ok: false, code: String((error as { code?: string })?.code ?? "ERROR") }; }
};
const notFound = (code: string) => code === "ENODATA" || code === "ENOTFOUND";

export async function checkDomainEmailAuth(domain: string, options: { smtpHost?: string | null; resolver?: DnsResolver } = {}): Promise<DnsCheck[]> {
  const resolver = options.resolver ?? systemResolver;
  const checks: DnsCheck[] = [];

  // SPF
  const spfRaw = await safe(() => resolver.resolveTxt(domain));
  if (spfRaw.ok === false) {
    checks.push({ key: "spf", label: "SPF (qui a le droit d'envoyer pour le domaine)", status: notFound(spfRaw.code) ? "missing" : "unknown", detail: notFound(spfRaw.code) ? "Aucun enregistrement TXT trouvé sur le domaine." : `Lecture DNS impossible (${spfRaw.code}).`, record: null, advice: notFound(spfRaw.code) ? `Ajoutez un enregistrement TXT SPF sur ${domain} qui inclut votre fournisseur d'envoi, par exemple « v=spf1 include:<fournisseur> ~all ».` : null });
  } else {
    const spf = flat(spfRaw.value).filter((record) => /^v=spf1\b/i.test(record));
    if (spf.length === 0) checks.push({ key: "spf", label: "SPF (qui a le droit d'envoyer pour le domaine)", status: "missing", detail: "Aucun enregistrement SPF (v=spf1) sur le domaine.", record: null, advice: `Ajoutez un enregistrement TXT SPF sur ${domain} qui inclut votre fournisseur d'envoi : sans lui, Gmail et d'autres messageries classent ou rejettent vos e-mails.` });
    else if (spf.length > 1) checks.push({ key: "spf", label: "SPF (qui a le droit d'envoyer pour le domaine)", status: "warning", detail: `${spf.length} enregistrements SPF : c'est invalide, les récepteurs ignorent alors SPF.`, record: spf.join("  |  "), advice: "Fusionnez-les en un seul enregistrement « v=spf1 … » (une seule ligne, un seul « all » à la fin)." });
    else {
      const record = spf[0];
      const provider = options.smtpHost ? SPF_PROVIDERS.find((item) => item.host.test(options.smtpHost as string)) : undefined;
      if (/[\s]\+all\b|[\s]\?all\b/i.test(record)) checks.push({ key: "spf", label: "SPF (qui a le droit d'envoyer pour le domaine)", status: "warning", detail: "L'enregistrement SPF autorise tout le monde (+all ou ?all).", record, advice: "Terminez par « ~all » (ou « -all ») pour que SPF protège réellement le domaine." });
      else if (provider && !record.toLowerCase().includes(provider.include)) checks.push({ key: "spf", label: "SPF (qui a le droit d'envoyer pour le domaine)", status: "warning", detail: `L'envoi passe par ${provider.name} mais le SPF ne mentionne pas « ${provider.include} ».`, record, advice: `Ajoutez « include:${provider.include} » à l'enregistrement SPF (avant le « all » final).` });
      else checks.push({ key: "spf", label: "SPF (qui a le droit d'envoyer pour le domaine)", status: "ok", detail: provider ? `SPF présent et cohérent avec ${provider.name}.` : "SPF présent. Vérifiez qu'il inclut bien le fournisseur de votre serveur SMTP.", record, advice: null });
    }
  }

  // DKIM (sélecteurs courants)
  const found: string[] = [];
  for (const selector of COMMON_DKIM_SELECTORS) {
    const name = `${selector}._domainkey.${domain}`;
    const txt = await safe(() => resolver.resolveTxt(name));
    if (txt.ok && flat(txt.value).some((record) => /v=DKIM1|k=rsa|p=/i.test(record))) { found.push(selector); continue; }
    const cname = await safe(() => resolver.resolveCname(name));
    if (cname.ok && cname.value.length > 0) found.push(selector);
  }
  checks.push(found.length > 0
    ? { key: "dkim", label: "DKIM (signature des e-mails)", status: "ok", detail: `Signature DKIM trouvée (sélecteur : ${found.join(", ")}).`, record: null, advice: null }
    : { key: "dkim", label: "DKIM (signature des e-mails)", status: "missing", detail: `Aucune signature DKIM trouvée parmi les sélecteurs courants (${COMMON_DKIM_SELECTORS.slice(0, 6).join(", ")}…).`, record: null, advice: "Activez DKIM chez votre fournisseur d'e-mail et publiez l'enregistrement qu'il indique (le sélecteur est propre à chaque fournisseur : s'il en utilise un inhabituel, ce contrôle ne peut pas le trouver — vérifiez dans son tableau de bord)." });

  // DMARC
  const dmarc = await safe(() => resolver.resolveTxt(`_dmarc.${domain}`));
  const dmarcRecord = dmarc.ok ? flat(dmarc.value).find((record) => /^v=DMARC1\b/i.test(record)) : undefined;
  const dmarcCode = dmarc.ok === false ? dmarc.code : null;
  if (!dmarcRecord) checks.push({ key: "dmarc", label: "DMARC (politique en cas d'échec)", status: dmarcCode && !notFound(dmarcCode) ? "unknown" : "missing", detail: dmarcCode && !notFound(dmarcCode) ? `Lecture DNS impossible (${dmarcCode}).` : "Aucun enregistrement DMARC.", record: null, advice: `Ajoutez un enregistrement TXT « _dmarc.${domain} » commençant par « v=DMARC1; p=none; rua=mailto:<votre adresse> » pour démarrer, puis durcissez la politique quand SPF et DKIM sont corrects.` });
  else {
    const policy = /(?:^|;)\s*p=([a-z]+)/i.exec(dmarcRecord)?.[1]?.toLowerCase() ?? "none";
    checks.push({ key: "dmarc", label: "DMARC (politique en cas d'échec)", status: policy === "none" ? "warning" : "ok", detail: policy === "none" ? "DMARC présent en surveillance seulement (p=none)." : `DMARC présent (politique : ${policy}).`, record: dmarcRecord, advice: policy === "none" ? "C'est un bon départ. Une fois SPF et DKIM validés, passez à p=quarantine puis p=reject." : null });
  }

  // MX (adresse de réponse hello@)
  const mx = await safe(() => resolver.resolveMx(domain));
  checks.push(mx.ok && mx.value.length > 0
    ? { key: "mx", label: "MX (réception des réponses sur hello@)", status: "ok", detail: `${mx.value.length} serveur(s) de réception : ${mx.value.sort((a, b) => a.priority - b.priority).slice(0, 3).map((item) => item.exchange).join(", ")}.`, record: null, advice: null }
    : { key: "mx", label: "MX (réception des réponses sur hello@)", status: mx.ok === false && !notFound(mx.code) ? "unknown" : "missing", detail: "Aucun serveur de réception (MX) trouvé : les réponses des candidats à hello@ ne seraient pas reçues.", record: null, advice: "Vérifiez la configuration MX du domaine chez votre hébergeur d'e-mail." });
  return checks;
}

export type FailureSummary = { reason: string; count: number; lastAt: string; example: string };

/** Échecs d'envoi des 7 derniers jours, regroupés par cause, avec le volume envoyé / échoué par jour. */
export async function summarizeEmailLogs(db: Db, now: Date = new Date()) {
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const rows = await db.select({ status: emailDeliveryLogs.status, error: emailDeliveryLogs.errorDetails, recipient: emailDeliveryLogs.recipientEmail, createdAt: emailDeliveryLogs.createdAt })
    .from(emailDeliveryLogs).where(gte(emailDeliveryLogs.createdAt, since)).orderBy(desc(emailDeliveryLogs.createdAt)).limit(5000);
  const days = new Map<string, { sent: number; failed: number }>();
  const reasons = new Map<string, FailureSummary>();
  for (const row of rows) {
    const day = new Date(row.createdAt as Date).toISOString().slice(0, 10);
    const entry = days.get(day) ?? { sent: 0, failed: 0 };
    if (row.status === "sent") entry.sent += 1; else entry.failed += 1;
    days.set(day, entry);
    if (row.status !== "sent") {
      // Cause = message d'erreur sans adresses ni numéros variables.
      const reason = String(row.error ?? "Erreur inconnue").replace(/[\w.+-]+@[\w.-]+/g, "<adresse>").replace(/\d{3,}/g, "#").slice(0, 140);
      const existing = reasons.get(reason);
      if (existing) existing.count += 1; else reasons.set(reason, { reason, count: 1, lastAt: new Date(row.createdAt as Date).toISOString(), example: String(row.recipient).replace(/^(.).*(@.*)$/, "$1***$2") });
    }
  }
  const sent = rows.filter((row) => row.status === "sent").length;
  return {
    since: since.toISOString(), sent, failed: rows.length - sent,
    failureRate: rows.length ? Math.round(((rows.length - sent) / rows.length) * 100) : 0,
    perDay: Array.from(days.entries()).sort(([a], [b]) => b.localeCompare(a)).map(([day, value]) => ({ day, ...value })),
    reasons: Array.from(reasons.values()).sort((a, b) => b.count - a.count).slice(0, 10),
  };
}

/** Verdict en une phrase, d'après les contrôles et le taux d'échec. */
export function emailHealthVerdict(checks: DnsCheck[], failureRate: number, smtpConfigured: boolean): { level: "good" | "warning" | "bad"; message: string } {
  if (!smtpConfigured) return { level: "bad", message: "Le serveur d'e-mail (SMTP) n'est pas configuré : aucun e-mail ne peut partir." };
  const missing = checks.filter((check) => check.status === "missing" && (check.key === "spf" || check.key === "dkim")).map((check) => check.key.toUpperCase());
  if (missing.length > 0) return { level: "bad", message: `${missing.join(" et ")} introuvable${missing.length > 1 ? "s" : ""} : Gmail et d'autres messageries risquent de classer en spam ou de rejeter vos e-mails. C'est la première chose à corriger.` };
  if (failureRate >= 20) return { level: "bad", message: `${failureRate} % des envois des 7 derniers jours ont échoué : voir les causes ci-dessous.` };
  if (checks.some((check) => check.status === "warning")) return { level: "warning", message: "L'authentification est présente mais incomplète : voir les points à améliorer." };
  return { level: "good", message: "L'authentification du domaine est en place et les envois récents passent." };
}
