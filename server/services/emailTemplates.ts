/**
 * Email Templates Service - 3M TRAVEL AGENCY
 * Generates VIP evaluation report emails with Resend integration
 */

import { EMAIL_CARNET, emailFieldNote, emailRubric, renderBrandedEmailHtml } from "../../shared/brandHtml";

function esc(v: string | number | undefined | null): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface EvaluationEmailData {
  fullName: string;
  email: string;
  destination: string;
  score: number;
  status: string;
  strategy: string;
  strategyDescription: string;
  requiredDocuments: string[];
  folderId: string;
  pricingFormulas: {
    opening: number;
    formula1: number;
    formula2: number;
    formula3: number;
  };
  recommendation: string;
  nextSteps: string[];
}

/**
 * Lecture du score, sans promesse : un score décrit la solidité du profil vu par 3M, jamais une décision d'autorité,
 * d'employeur ou d'établissement (aucun « éligible », « garanti » ni « assuré » dans ce message).
 */
export function vipScoreReading(score: number): string {
  if (score >= 80) return "Profil solide pour la voie étudiée";
  if (score >= 60) return "Profil à renforcer sur certains points";
  return "Profil à consolider avant tout dépôt";
}

const formatFcfa = (amount: number) => `${Math.round(amount).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} FCFA`;

export function generateVIPEvaluationEmail(data: EvaluationEmailData): string {
  const reading = vipScoreReading(data.score);
  const li = (items: string[]) => items.map((item) => `<li style="margin:6px 0">${esc(item)}</li>`).join("");
  const row = (label: string, amount: number) =>
    `<tr><td style="padding:9px 0;border-bottom:1px dashed ${EMAIL_CARNET.rule};color:${EMAIL_CARNET.ink}">${esc(label)}</td><td style="padding:9px 0;border-bottom:1px dashed ${EMAIL_CARNET.rule};text-align:right;font-weight:bold;color:${EMAIL_CARNET.navy}">${esc(formatFcfa(amount))}</td></tr>`;
  const bodyHtml = `
<p style="margin:0 0 12px">Bonjour <strong>${esc(data.fullName)}</strong>,</p>
<p style="margin:0 0 12px">Notre équipe d'orientation a étudié votre CV pour votre projet vers <strong>${esc(data.destination)}</strong>. Voici notre lecture de votre profil et la marche à suivre que nous vous proposons.</p>
${emailRubric(1, "Lecture de votre profil")}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 8px"><tr>
<td style="padding:10px 16px;border:1px dashed ${EMAIL_CARNET.navy};border-radius:6px;font:normal 30px ${EMAIL_CARNET.serif};color:${EMAIL_CARNET.navy};white-space:nowrap">${esc(data.score)}<span style="font-size:15px;color:${EMAIL_CARNET.muted}"> / 100</span></td>
<td style="padding-left:14px;font:14px/1.5 ${EMAIL_CARNET.sans};color:${EMAIL_CARNET.ink}"><strong style="color:${EMAIL_CARNET.navy}">${esc(reading)}</strong>${data.status ? `<br><span style="color:${EMAIL_CARNET.muted}">${esc(data.status)}</span>` : ""}</td>
</tr></table>
${data.strategyDescription ? `<p style="margin:10px 0">${esc(data.strategyDescription)}</p>` : ""}
${emailFieldNote("Ce score est une appréciation interne de 3M à partir des informations transmises. Il ne prédit pas la décision : celle-ci appartient toujours à l'autorité, à l'employeur ou à l'établissement concerné.")}
${emailRubric(2, "Voie proposée")}
<p style="margin:0 0 8px"><strong>Voie étudiée :</strong> ${esc(data.strategy)}</p>
<p style="margin:0 0 8px"><strong>Ce que 3M prend en charge :</strong> la préparation d'un dossier complet et cohérent, la vérification de la conformité des pièces et le suivi des démarches. Ni contrat de travail, ni visa, ni accès à l'espace Schengen ne peuvent être garantis par une agence.</p>
${data.recommendation ? emailFieldNote(`<strong>Recommandation :</strong> ${esc(data.recommendation)}`) : ""}
${data.requiredDocuments.length ? `${emailRubric(3, "Pièces à préparer")}<ul style="margin:0;padding-left:20px">${li(data.requiredDocuments)}</ul><p style="margin:8px 0 0;font-size:13px;color:${EMAIL_CARNET.muted}">Certaines pièces peuvent devoir être légalisées (MINREX) ou traduites : nous vous le confirmons pièce par pièce.</p>` : ""}
${emailRubric(4, "Honoraires indicatifs")}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font:14px ${EMAIL_CARNET.sans}">
${row("Ouverture de dossier", data.pricingFormulas.opening)}
${row("Formule 1 · paiement en une fois", data.pricingFormulas.formula1)}
${row("Formule 2 · paiement échelonné", data.pricingFormulas.formula2)}
${row("Formule 3 · solde après décision", data.pricingFormulas.formula3)}
</table>
<p style="margin:8px 0 0;font-size:13px;color:${EMAIL_CARNET.muted}">Montants indicatifs, confirmés par écrit dans votre protocole avant tout paiement. Les frais des autorités (visa, biométrie, examens médicaux) ne sont pas inclus.</p>
${data.nextSteps.length ? `${emailRubric(5, "Prochaines étapes")}<ol style="margin:0;padding-left:20px">${li(data.nextSteps)}</ol>` : ""}`;
  return renderBrandedEmailHtml({
    title: `Votre bilan pour ${data.destination}`,
    reference: data.folderId,
    preheader: `${reading} · voie étudiée : ${data.strategy}`,
    bodyHtml,
    cta: { label: "Ouvrir mon espace et mon dossier", url: `https://www.3mtravelagency.com/mon-espace?dossier=${encodeURIComponent(data.folderId)}` },
    noteHtml: "Une question ? Répondez à cet e-mail ou écrivez-nous sur WhatsApp au +237 698 104 832 (le +237 620 996 045 reçoit les appels). Nous répondons aux heures d'ouverture de l'agence.",
  });
}

export async function sendEvaluationEmail(data: EvaluationEmailData, resendApiKey: string): Promise<boolean> {
  try {
    const htmlContent = generateVIPEvaluationEmail(data);

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'hello@3mtravelagency.com',
        to: data.email,
        subject: `Votre bilan pour ${data.destination} — dossier ${data.folderId}`,
        html: htmlContent,
        reply_to: 'hello@3mtravelagency.com',
      }),
    });

    if (!response.ok) {
      console.error('[Email] Resend error:', await response.text());
      return false;
    }

    console.log(`[Email] Évaluation envoyée — Dossier: ${data.folderId}`);
    return true;
  } catch (error) {
    console.error('[Email] Erreur lors de l\'envoi:', error);
    return false;
  }
}
