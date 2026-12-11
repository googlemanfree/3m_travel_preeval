import { jsPDF } from "jspdf";
import { applyLetterhead, letterheadLayout, type LetterheadOptions } from "../../shared/brandLetterhead";
import { loadBrandLogo } from "./brandLogo";

/**
 * Fiche d'archive d'un dossier (PDF sur papier à en-tête) : sections « libellé : valeur » et listes.
 * Document INTERNE : il accompagne l'export ZIP du dossier pour l'archivage ; il n'est jamais transmis à un employeur.
 */
export type ArchiveSheetSection = { title: string; rows?: Array<[string, string]>; lines?: string[]; empty?: string };
export type ArchiveSheet = { reference: string; candidateName: string; generatedAt: Date; generatedBy: string | null; sections: ArchiveSheetSection[] };

const clean = (value: string) => String(value ?? "").replace(/[\u0000-\u001F]/g, " ").replace(/[  ]/g, " ").trim();

export async function buildArchiveSheetPdf(sheet: ArchiveSheet): Promise<Buffer> {
  const logo = await loadBrandLogo().catch(() => null);
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri,
    logoFormat: logo?.format,
    documentKind: "Fiche d'archive du dossier",
    reference: clean(sheet.reference),
    dateLabel: sheet.generatedAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" }),
    recipient: clean(sheet.candidateName),
  };
  const layout = letterheadLayout(letterhead);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const left = layout.marginLeft;
  const width = layout.contentWidth;
  let y = layout.firstPageTop;
  const ensure = (needed: number) => {
    if (y + needed > layout.contentBottom) {
      pdf.addPage();
      y = layout.nextPageTop;
    }
  };
  const write = (text: string, x: number, maxWidth: number, lineHeight = 4.6) => {
    for (const line of pdf.splitTextToSize(clean(text), maxWidth) as string[]) {
      ensure(lineHeight);
      pdf.text(line, x, y);
      y += lineHeight;
    }
  };

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  write("Document interne et confidentiel, établi pour l'archivage du dossier. Ne pas transmettre à un employeur ou à un tiers : les coordonnées du candidat n'y sont destinées qu'à 3M.", left, width, 4);
  y += 2;

  for (const section of sheet.sections) {
    ensure(14);
    y += 2;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 36, 96);
    pdf.text(clean(section.title), left, y);
    pdf.setDrawColor(203, 213, 225);
    pdf.line(left, y + 1.5, left + width, y + 1.5);
    y += 6;
    pdf.setFontSize(9);
    pdf.setTextColor(31, 41, 55);
    const hasContent = (section.rows?.length ?? 0) + (section.lines?.length ?? 0) > 0;
    if (!hasContent) {
      pdf.setFont("helvetica", "italic");
      pdf.setTextColor(100, 116, 139);
      write(section.empty ?? "Aucune information enregistrée.", left, width);
      pdf.setTextColor(31, 41, 55);
      continue;
    }
    for (const [label, value] of section.rows ?? []) {
      const top = y;
      pdf.setFont("helvetica", "bold");
      write(`${label}`, left, 52);
      const afterLabel = y;
      y = top;
      pdf.setFont("helvetica", "normal");
      write(value || "—", left + 55, width - 55);
      y = Math.max(y, afterLabel) + 0.6;
    }
    pdf.setFont("helvetica", "normal");
    for (const line of section.lines ?? []) write(`• ${line}`, left + 2, width - 2);
  }

  y += 4;
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  write(`Fiche générée le ${sheet.generatedAt.toLocaleString("fr-FR", { timeZone: "Africa/Douala" })}${sheet.generatedBy ? ` par ${sheet.generatedBy}` : ""}, à partir des données enregistrées sur la plateforme 3M à cette date.`, left, width, 3.8);

  applyLetterhead(pdf, letterhead);
  return Buffer.from(pdf.output("arraybuffer"));
}
