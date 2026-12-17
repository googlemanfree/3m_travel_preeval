import { useState, useRef, useEffect } from "react";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import jsPDF from "jspdf";
import QRCode from "qrcode";
import { applyLetterhead, letterheadLayout, serviceFocusLabel, type LetterheadOptions } from "@shared/brandLetterhead";
import { loadClientBrandLogo } from "@/lib/brandLogo";

interface PaymentReceiptProps {
  dossierNumber: string;
  candidateName: string;
  email: string;
  destination: string;
  amount: number;
  currency: string;
  transactionId: string;
  paymentDate: Date;
  paymentMethod?: string;
}


export default function PaymentReceipt({
  dossierNumber,
  candidateName,
  email,
  destination,
  amount,
  currency,
  transactionId,
  paymentDate,
  paymentMethod = "CinetPay",
}: PaymentReceiptProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [qrCode, setQrCode] = useState<string>("");

  const receiptRef = useRef<HTMLElement>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);

  // Générer le code QR
  useEffect(() => {
    const generateQR = async () => {
      try {
        // Créer les données du QR code
        const qrData = `3M-PAYMENT|${dossierNumber}|${transactionId}|${amount}|${currency}|${paymentDate.toISOString()}`;
        
        // Générer le code QR en tant que data URL
        const qrDataUrl = await QRCode.toDataURL(qrData, {
          width: 200,
          margin: 1,
          color: {
            dark: "#071a36",
            light: "#ffffff",
          },
        });
        
        setQrCode(qrDataUrl);
      } catch (err) {
        console.error("Error generating QR code:", err);
      }
    };

    generateQR();
  }, [dossierNumber, transactionId, amount, currency, paymentDate]);

  const downloadPDF = async () => {
    setIsDownloading(true);
    try {
      // Reçu produit directement sur le papier à en-tête officiel (texte net, imprimable, mêmes mentions que le reçu envoyé par e-mail).
      const logo = await loadClientBrandLogo();
      const letterhead: LetterheadOptions = {
        logoDataUri: logo?.dataUri,
        logoFormat: logo?.format,
        documentKind: "Reçu de paiement",
        reference: dossierNumber,
        dateLabel: paymentDate.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
        recipient: candidateName,
        serviceFocus: serviceFocusLabel("visa", destination),
      };
      const layout = letterheadLayout(letterhead);
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const left = layout.marginLeft;
      let y = layout.firstPageTop + 4;

      pdf.setFillColor(243, 246, 251);
      pdf.roundedRect(left, y - 5, layout.contentWidth, 46, 3, 3, "F");
      const rows: Array<[string, string]> = [
        ["Dossier", dossierNumber],
        ["Client", candidateName],
        ["E-mail", email],
        ["Destination", destination],
        ["Transaction", transactionId],
      ];
      pdf.setFontSize(10);
      rows.forEach(([label, value]) => {
        pdf.setFont("helvetica", "bold");
        pdf.setTextColor(30, 41, 59);
        pdf.text(label, left + 6, y + 2);
        pdf.setFont("helvetica", "normal");
        pdf.text(String(value), left + 40, y + 2, { maxWidth: 100 });
        y += 8;
      });
      if (qrCode) {
        try {
          pdf.addImage(qrCode, "PNG", left + layout.contentWidth - 38, layout.firstPageTop + 1, 32, 32);
        } catch {
          /* le QR est un complément : jamais bloquant */
        }
      }

      y += 8;
      pdf.setFillColor(236, 253, 245);
      pdf.setDrawColor(16, 185, 129);
      pdf.roundedRect(left, y, layout.contentWidth, 24, 3, 3, "FD");
      pdf.setTextColor(6, 95, 70);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(15);
      pdf.text(`Paiement confirmé : ${new Intl.NumberFormat("fr-FR").format(amount).replace(/[  ]/g, " ")} ${currency}`, left + 6, y + 10);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.text(`Le ${paymentDate.toLocaleString("fr-FR")} · ${paymentMethod}`, left + 6, y + 18);

      y += 34;
      pdf.setTextColor(71, 85, 105);
      pdf.setFontSize(9);
      const notice = "Ce reçu est une preuve officielle de votre paiement. Conservez-le avec les échanges et justificatifs du dossier. Les décisions d’employeurs, d’agences partenaires et d’autorités restent indépendantes de 3M TRAVEL AGENCY.";
      (pdf.splitTextToSize(notice, layout.contentWidth) as string[]).forEach((line) => {
        pdf.text(line, left, y);
        y += 4.6;
      });

      applyLetterhead(pdf, letterhead);
      pdf.save(`Reçu_Paiement_${dossierNumber}.pdf`);
    } catch (err) {
      console.error("Error generating PDF:", err);
    } finally {
      setIsDownloading(false);
    }
  };

  const shareReceipt = async () => {
    setIsSharing(true);
    try {
      const text = `Paiement reçu pour mon dossier 3M TRAVEL AGENCY ${dossierNumber}. Montant: ${amount} ${currency}. Transaction ID: ${transactionId}`;

      if (navigator.share) {
        await navigator.share({
          title: "Reçu de Paiement 3M TRAVEL AGENCY",
          text: text,
        });
      } else {
        // Fallback: copier dans le presse-papiers
        // Pas de boîte d'alerte : le bouton affiche « Référence copiée ».
        await navigator.clipboard.writeText(text);
        setShareCopied(true);
      }
    } catch (err) {
      console.error("Error sharing:", err);
    } finally {
      setIsSharing(false);
    }
  };

  const formattedAmount = `${new Intl.NumberFormat("fr-FR").format(amount).replace(/[\u202f\u00a0]/g, " ")} ${currency}`;
  const formattedDate = paymentDate.toLocaleDateString("fr-FR", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const rows: Array<[string, string]> = [
    ["Titulaire", candidateName],
    ["E-mail", email],
    ["Destination", destination],
    ["Moyen de paiement", paymentMethod],
    ["Transaction", transactionId],
    ["Date de réception", formattedDate],
  ];

  // Reçu à l'écran : bordereau de carnet à souches (bord perforé, tampon « Reçu », lignes pointillées), sans dégradé ni animation.
  return (
    <div className="space-y-4 text-left" data-testid="payment-receipt">
      <article ref={receiptRef} className="carnet-bordereau">
        <header className="carnet-bordereau__head">
          <div className="min-w-0">
            <p className="carnet-bordereau__ref">Reçu de paiement · {dossierNumber}</p>
            <h2 className="carnet-title mt-1 text-xl text-slate-950 sm:text-2xl">Frais d’ouverture de dossier</h2>
            <p className="mt-1 text-xs text-slate-600">3M TRAVEL AGENCY · Yaoundé</p>
          </div>
          <span className="carnet-stamp" data-tone="paid" aria-hidden="true">Reçu</span>
        </header>
        <dl className="px-5 py-3 text-sm sm:px-6">
          {rows.map(([label, value]) => (
            <div key={label} className="carnet-bordereau__line flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
              <dt className="text-slate-600">{label}</dt>
              <dd className={`min-w-0 break-all text-right font-semibold text-slate-900 ${label === "Transaction" ? "font-mono text-xs" : ""}`}>{value}</dd>
            </div>
          ))}
          <div className="carnet-bordereau__total flex items-baseline justify-between gap-4 pt-3">
            <dt className="text-xs font-black uppercase tracking-[0.14em] text-slate-700">Montant reçu</dt>
            <dd className="carnet-bordereau__sum">{formattedAmount}</dd>
          </div>
        </dl>
        <footer className="carnet-bordereau__foot flex items-center gap-4 px-5 py-4 sm:px-6">
          {qrCode && <img src={qrCode} alt="Code QR de vérification du reçu" width={84} height={84} className="h-[84px] w-[84px] shrink-0 rounded border border-slate-200 bg-white p-1" />}
          <p className="text-xs leading-5 text-slate-600">
            Le code reprend le numéro de dossier, la transaction et le montant : l’agence peut ainsi vérifier ce reçu. Conservez-le avec les justificatifs de votre dossier.
          </p>
        </footer>
      </article>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button onClick={downloadPDF} disabled={isDownloading} className="min-h-11 flex-1 bg-[#0a2b5c] font-bold text-white hover:bg-[#061a36]">
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          {isDownloading ? "Préparation du PDF…" : "Télécharger le reçu (PDF)"}
        </Button>
        <Button onClick={shareReceipt} disabled={isSharing} variant="outline" className="min-h-11 flex-1 border-slate-300 bg-white font-bold text-slate-800 hover:bg-[#faf8f3]">
          <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
          {shareCopied ? "Référence copiée" : isSharing ? "Partage…" : "Partager la référence"}
        </Button>
      </div>
    </div>
  );
}
