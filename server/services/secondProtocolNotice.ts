import { SECOND_AGREEMENT_PROTOCOL_VERSION } from "../../shared/secondAgreementProtocol";

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** E-mail « Sélection confirmée — Protocole N°02 » (dossiers en ligne et dossiers d'agence). Les valeurs sont échappées ici. */
export function buildSecondProtocolNoticeHtml(input: { fullName: string; dossierNumber: string; employer: string; position: string; siteUrl: string }): string {
  const safeName = escapeHtml(input.fullName);
  const safeDossier = escapeHtml(input.dossierNumber);
  const safeEmployer = escapeHtml(input.employer);
  const safePosition = escapeHtml(input.position);
  const siteUrl = input.siteUrl;
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#eef2f7;padding:24px;font-family:Arial,sans-serif"><div style="max-width:640px;margin:auto;background:#fff;border-radius:18px;overflow:hidden"><div style="background:#0f2460;color:#fff;padding:28px;text-align:center"><strong style="font-size:22px">3M TRAVEL AGENCY</strong><p style="margin:8px 0 0;color:#dbeafe">Sélection confirmée — Protocole N°02</p></div><div style="padding:30px;color:#1f2937"><p>Bonjour ${safeName},</p><p>Votre dossier <strong>${safeDossier}</strong> a été retenu pour une proposition concrète :</p><ul><li>Employeur / partenaire : <strong>${safeEmployer}</strong></li><li>Poste / projet : <strong>${safePosition}</strong></li></ul><p>Connectez-vous à votre espace client pour lire et signer le Protocole d’accord N°02 (formules tarifaires selon destination, sans garantie de résultat).</p><p style="text-align:center;margin:28px 0"><a href="${siteUrl}/mon-espace" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;border-radius:9px;padding:13px 24px;font-weight:bold">Signer le Protocole N°02</a></p><p style="font-size:12px;color:#64748b">Version ${SECOND_AGREEMENT_PROTOCOL_VERSION}. Les décisions finales restent celles des autorités et partenaires compétents.</p></div><div style="border-top:2px solid #f1f5f9;padding:18px;text-align:center;color:#64748b;font-size:11px">3M TRAVEL AGENCY — Yaoundé · hello@3mtravelagency.com</div></div></body></html>`;
}
