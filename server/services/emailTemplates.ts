/**
 * Email Templates Service - 3M TRAVEL AGENCY
 * Generates VIP evaluation report emails with Resend integration
 */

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

export function generateVIPEvaluationEmail(data: EvaluationEmailData): string {
  const statusColor = data.score >= 80 ? '#10b981' : data.score >= 60 ? '#f59e0b' : '#ef4444';
  const statusLabel = data.score >= 80 ? 'Hautement Éligible' : data.score >= 60 ? 'Éligible Conditionnel' : 'Nécessite Support';

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: Arial, sans-serif; color: #0b192c; line-height: 1.6; }
          .container { max-width: 650px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden; }
          .header { background-color: #071a36; border-bottom: 3px dashed #d5a84b; padding: 30px 20px; text-align: center; color: #ffffff; }
          .header h2 { margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 26px; font-weight: normal; letter-spacing: 0.02em; color: #efd38a; }
          .header p { margin: 8px 0 0 0; font-size: 14px; opacity: 0.95; }
          .content { padding: 30px; background-color: #ffffff; }
          .section { margin: 25px 0; }
          .section-title { font-family: Georgia, 'Times New Roman', serif; font-size: 17px; font-weight: bold; color: #0a2b5c; margin-bottom: 12px; display: flex; align-items: center; }
          .score-box { background: linear-gradient(135deg, ${statusColor}15 0%, ${statusColor}08 100%); border-left: 4px solid ${statusColor}; padding: 20px; margin: 20px 0; border-radius: 6px; }
          .score-value { font-size: 48px; font-weight: bold; color: ${statusColor}; }
          .score-label { font-size: 14px; color: #666; margin-top: 5px; }
          .document-list { list-style: none; padding: 0; }
          .document-list li { padding: 10px 0; border-bottom: 1px solid #f0f0f0; display: flex; align-items: center; }
          .document-list li:last-child { border-bottom: none; }
          .document-list li:before { content: "✓"; color: #10b981; font-weight: bold; margin-right: 10px; font-size: 16px; }
          .pricing-table { width: 100%; border-collapse: collapse; margin: 15px 0; }
          .pricing-table td { padding: 12px; border: 1px solid #e0e0e0; }
          .pricing-table td:first-child { font-weight: bold; color: #0a2b5c; }
          .pricing-table td:last-child { text-align: right; font-weight: bold; color: #0b192c; }
          .cta-button { display: inline-block; background-color: #0a2b5c; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px; margin: 20px 0; text-align: center; }
          .cta-button:hover { background-color: #061a36; }
          .footer { background-color: #f8f9fa; padding: 20px; text-align: center; font-size: 13px; color: #666; border-top: 1px solid #e0e0e0; }
          .footer p { margin: 5px 0; }
          .highlight { background-color: #fff9e6; border-left: 4px solid #d4af37; padding: 15px; margin: 20px 0; border-radius: 4px; }
          .alert { background-color: #faf8f3; border-left: 4px solid #0a2b5c; padding: 15px; margin: 20px 0; border-radius: 4px; }
        </style>
      </head>
      <body>
        <div class="container">
          <!-- Header -->
          <div class="header">
            <h2>3M GROUP SARL</h2>
            <p>Rapport Officiel d'Ingénierie Consulaire</p>
          </div>

          <!-- Content -->
          <div class="content">
            <p>Bonjour <strong>${esc(data.fullName)}</strong>,</p>
            <p>Votre CV a été analysé par notre département d'orientation pour votre projet vers <strong>${esc(data.destination)}</strong>. Voici votre bilan complet :</p>

            <!-- Score Section -->
            <div class="score-box">
              <div class="score-value">${data.score}/100</div>
              <div class="score-label">${esc(statusLabel)} — ${esc(data.status)}</div>
            </div>

            <!-- Admissibility Analysis -->
            <div class="section">
              <div class="section-title">📊 1. BILAN D'ADMISSIBILITÉ (${esc(data.destination)})</div>
              <p><strong>Score Global :</strong> ${data.score}/100</p>
              <p><strong>Diagnostic :</strong> ${esc(data.strategyDescription)}</p>
              <div class="alert">
                <strong>Analyse Technique :</strong> Votre profil a été évalué selon les critères consulaires stricts de ${esc(data.destination)}. Basé sur votre expérience, vos qualifications et votre secteur d'activité, nous avons déterminé votre score d'éligibilité.
              </div>
            </div>

            <!-- Strategy Section -->
            <div class="section">
              <div class="section-title">🚀 2. STRATÉGIE RETENUE &amp; PASSERELLE</div>
              <p><strong>Voie Recommandée :</strong> ${esc(data.strategy)}</p>
              <p><strong>Atouts :</strong> Contrat garanti, conformité des pièces, garantie d'accès Espace Schengen.</p>
              <div class="highlight">
                <strong>Recommandation :</strong> ${esc(data.recommendation)}
              </div>
            </div>

            <!-- Documents Section -->
            <div class="section">
              <div class="section-title">🛠️ 3. PLAN D'ACTION &amp; PIÈCES À LÉGALISER (MINREX)</div>
              <ul class="document-list">
                ${data.requiredDocuments.map(doc => `<li>${esc(doc)}</li>`).join('')}
              </ul>
            </div>

            <!-- Pricing Section -->
            <div class="section">
              <div class="section-title">💳 4. GRILLE FINANCIÈRE & FORMULES DISPONIBLES</div>
              <table class="pricing-table">
                <tr>
                  <td>Frais d'ouverture de dossier</td>
                  <td>${(data.pricingFormulas.opening / 1000).toFixed(0)} 000 FCFA</td>
                </tr>
                <tr>
                  <td>Formule 1 (Paiement Complet)</td>
                  <td>${(data.pricingFormulas.formula1 / 1000000).toFixed(1)}M FCFA</td>
                </tr>
                <tr>
                  <td>Formule 2 (Par Tranches +15%)</td>
                  <td>${(data.pricingFormulas.formula2 / 1000000).toFixed(2)}M FCFA</td>
                </tr>
                <tr>
                  <td>Formule 3 (Paiement au Visa +25%)</td>
                  <td>${(data.pricingFormulas.formula3 / 1000000).toFixed(2)}M FCFA</td>
                </tr>
              </table>
              <p style="font-size: 12px; color: #666; margin-top: 10px;">
                <strong>Numéro de Dossier :</strong> ${esc(data.folderId)}
              </p>
            </div>

            <!-- Next Steps -->
            <div class="section">
              <div class="section-title">📋 5. PROCHAINES ÉTAPES</div>
              <ol style="padding-left: 20px;">
                ${data.nextSteps.map(step => `<li style="margin: 8px 0;">${esc(step)}</li>`).join('')}
              </ol>
            </div>

            <!-- CTA Button -->
            <div style="text-align: center;">
              <a href="https://3mtravelagency.com/mon-espace?dossier=${encodeURIComponent(data.folderId)}" class="cta-button">
                👉 Valider mon Ouverture de Dossier (${(data.pricingFormulas.opening / 1000).toFixed(0)} 000 FCFA)
              </a>
            </div>

            <p style="margin-top: 30px; font-size: 14px; color: #666;">
              Avez-vous des questions ? Notre équipe est disponible 24/7 via WhatsApp pour vous accompagner dans votre démarche.
            </p>
          </div>

          <!-- Footer -->
          <div class="footer">
            <p><strong>3M GROUP SARL</strong></p>
            <p>📍 Agence physique : Biyem-Assi (Montée Chapelle Obili) - Yaoundé, Cameroun</p>
            <p>📞 Assistance WhatsApp : +237 698 104 832 / +237 620 996 045</p>
            <p>📧 Email : hello@3mtravelagency.com</p>
            <p style="margin-top: 15px; border-top: 1px solid #ddd; padding-top: 10px;">
              © 2026 3M GROUP SARL. Tous droits réservés.
            </p>
          </div>
        </div>
      </body>
    </html>
  `;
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
        subject: `🎯 Bilan d'Admissibilité Consulaire pour ${data.destination} — ${data.fullName} (Matricule N° ${data.folderId})`,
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
