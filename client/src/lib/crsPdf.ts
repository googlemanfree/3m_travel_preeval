import { CRS_GRID_VERSION, CRS_SOURCE, CRS_TOTAL_MAX, type CrsBreakdown } from "@shared/crsScore";
import { resultSections } from "@/lib/crsResultModel";
import { applyLetterhead, letterheadLayout, type LetterheadOptions } from "@shared/brandLetterhead";
import { loadClientBrandLogo } from "@/lib/brandLogo";
import { CRS_HISTORY_SOURCE, LATEST_INVITATION_ROUNDS, LATEST_ROUNDS_VERIFIED_AT } from "@/data/crsHistoricalRounds";

/**
 * Export PDF du résultat de la calculatrice CRS Canada : mêmes sections, mêmes libellés et mêmes points que l'écran
 * (`resultSections`), produit localement dans le navigateur — aucune réponse n'est envoyée à un serveur.
 * Police par défaut de jsPDF (WinAnsi) : on évite l'espace fine insécable (U+202F) de `toLocaleString("fr-FR")`.
 */
export type CrsPdfInput = {
  breakdown: CrsBreakdown;
  withSpouse: boolean;
  levers: Array<{ label: string; gain: number }>;
  /** Date d'édition (injectable pour les tests). */
  generatedAt?: Date;
};

const plainNumber = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

export function crsPdfFileName(date: Date = new Date()): string {
  const iso = date.toISOString().slice(0, 10);
  return `score-crs-canada-${iso}.pdf`;
}

/** Construit le document (sans l'enregistrer) : séparé du téléchargement pour pouvoir être vérifié en test. */
export async function buildCrsPdf(input: CrsPdfInput) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const { breakdown, withSpouse, levers } = input;
  const date = input.generatedAt ?? new Date();
  const doc = new JsPDF({ unit: "mm", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  // Papier à en-tête officiel de l'agence (logo, coordonnées légales, filigrane, pied de page) : peint sur chaque page APRÈS le contenu.
  const logo = await loadClientBrandLogo();
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri,
    logoFormat: logo?.format,
    documentKind: "Estimation du score CRS",
    subject: CRS_GRID_VERSION.statement,
    serviceFocus: "Immigration Canada · Entrée express",
    dateLabel: date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
  };
  const layout = letterheadLayout(letterhead);
  const margin = layout.marginLeft;
  const lastY = (fallback: number) => (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
  const ensureSpace = (y: number, needed: number) => {
    if (y + needed > layout.contentBottom) {
      doc.addPage();
      return layout.nextPageTop;
    }
    return y;
  };
  const tableMargin = { left: layout.marginLeft, right: width - layout.marginRight, top: layout.nextPageTop, bottom: 297 - layout.contentBottom };

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Note totale du SCG", margin, layout.firstPageTop + 4);
  doc.setFontSize(28);
  doc.setTextColor(30, 64, 175);
  doc.text(`${plainNumber(breakdown.total)} / ${plainNumber(CRS_TOTAL_MAX)}`, layout.marginRight, layout.firstPageTop + 6, { align: "right" });

  let y = layout.firstPageTop + 14;
  for (const section of resultSections(breakdown, withSpouse)) {
    y = ensureSpace(y, 60);
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(section.title, margin, y);
    autoTable(doc, {
      startY: y + 2,
      body: [
        ...section.lines.map((line) => [line.sub ? `      ${line.label}` : line.label, String(line.points)]),
        [{ content: section.subtotalLabel, styles: { fontStyle: "bold", fillColor: [226, 236, 250] } }, { content: String(section.subtotal), styles: { fontStyle: "bold", fillColor: [226, 236, 250] } }],
      ],
      theme: "grid",
      margin: tableMargin,
      styles: { fontSize: 9, cellPadding: 2.2, textColor: [15, 23, 42] },
      columnStyles: { 0: { cellWidth: "auto" }, 1: { cellWidth: 22, halign: "right" } },
    });
    y = lastY(y + 30) + 9;
  }

  y = ensureSpace(y, 30);
  doc.setFillColor(15, 48, 95);
  doc.rect(margin, y, layout.contentWidth, 11, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Note totale du SCG", margin + 3, y + 7.3);
  doc.text(`${plainNumber(breakdown.total)} / ${plainNumber(CRS_TOTAL_MAX)}`, layout.marginRight - 3, y + 7.3, { align: "right" });
  y += 20;

  if (breakdown.labourMarketSource === "job_offer") {
    y = ensureSpace(y, 30);
    doc.setTextColor(71, 85, 105);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const note = doc.splitTextToSize(
      `Pour le facteur d’intégration sur le marché du travail, l’offre d’emploi (${breakdown.jobOfferPoints} points) vaut plus que votre expérience canadienne (${breakdown.canadianExperience + breakdown.highWageExperience} points) : IRCC retient la plus élevée.`,
      layout.contentWidth,
    );
    doc.text(note, margin, y);
    y += note.length * 4.2 + 4;
  }

  if (levers.length > 0) {
    y = ensureSpace(y, 50);
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Ce qui pourrait augmenter votre note", margin, y);
    autoTable(doc, {
      startY: y + 2,
      body: levers.map((lever) => [lever.label, `+${lever.gain} points`]),
      theme: "grid",
      margin: tableMargin,
      styles: { fontSize: 9, cellPadding: 2.2, textColor: [15, 23, 42] },
      columnStyles: { 1: { cellWidth: 30, halign: "right", fontStyle: "bold" } },
    });
    y = lastY(y + 25) + 5;
    doc.setTextColor(71, 85, 105);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("Écarts calculés avec la même grille : des simulations, pas des promesses. Seul IRCC fixe la note de chaque ronde d’invitations.", margin, y, { maxWidth: layout.contentWidth });
    y += 12;
  }

  // Derniers tirages par catégorie, avec la date de chaque tirage (même fichier que l'écran).
  const seenCategories = new Set<string>();
  const rounds = LATEST_INVITATION_ROUNDS.filter((round) => (seenCategories.has(round.category) ? false : (seenCategories.add(round.category), true)));
  y = ensureSpace(y, 45);
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Derniers tirages Entrée express, par catégorie", margin, y);
  autoTable(doc, {
    startY: y + 2,
    head: [["Catégorie", "Date du tirage", "Note minimale"]],
    body: rounds.map((round) => [`${round.type} (${round.roundNum})`, round.date, String(round.minScore)]),
    theme: "grid",
    margin: tableMargin,
    styles: { fontSize: 8.5, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 48, 95], textColor: [255, 255, 255] },
    columnStyles: { 2: { halign: "right", fontStyle: "bold" } },
  });
  y = lastY(y + 25) + 4;
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(`Relevé le ${new Date(LATEST_ROUNDS_VERIFIED_AT).toLocaleDateString("fr-FR")} (${CRS_HISTORY_SOURCE.url}). Des tirages plus récents ont pu avoir lieu ; le seuil PNP inclut les 600 points de la désignation.`, margin, y, { maxWidth: layout.contentWidth });
  y += 12;

  y = ensureSpace(y, 35);
  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const legal = doc.splitTextToSize(
    `Estimation indicative établie à partir de la grille publiée par IRCC (${CRS_SOURCE.url}), relue le ${new Date(CRS_SOURCE.verifiedAt).toLocaleDateString("fr-FR")}. Les niveaux de langue sont convertis avec les tranches de notes officielles. En cas de divergence avec le résultat du système électronique Entrée express, c’est ce dernier qui prévaut. Ce document ne constitue ni une invitation à présenter une demande ni une promesse de visa.`,
    layout.contentWidth,
  );
  doc.text(legal, margin, y);

  applyLetterhead(doc, letterhead);
  return doc;
}

/** Télécharge le PDF dans le navigateur. */
export async function downloadCrsPdf(input: CrsPdfInput): Promise<void> {
  const doc = await buildCrsPdf(input);
  doc.save(crsPdfFileName(input.generatedAt));
}
