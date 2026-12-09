/**
 * Peinture du papier à en-tête sur un PDF (bandeaux JPEG en base64, ~265 Ko compressés) : à n'importer que là où un PDF est produit.
 * Les constantes, la mise en page (letterheadLayout) et les e-mails vivent dans brandHtml.ts, réexportés ici pour ne rien changer aux appelants.
 */

import { LETTERHEAD_COMPACT_JPEG, LETTERHEAD_FOOTER_JPEG, LETTERHEAD_HEADER_FOCUS_JPEG, LETTERHEAD_HEADER_JPEG } from "./brandLetterheadAssets";
import { BRAND_COLORS, MARGIN_LEFT, MARGIN_RIGHT, NB, NG, NR, PAGE_W, frenchDateLabel, type LetterheadOptions, type PdfLike } from "./brandHtml";

export * from "./brandHtml";

/**
 * Bandeaux du papier à en-tête v3 (logo, nom, services, vagues, pied de page) : images générées par docs/brand/v3/build-assets.py
 * à partir du même dessin que le papier vierge (PDF/Word). Seul le texte variable est écrit ici.
 */
function drawBand(doc: PdfLike, dataUri: string, alias: string, y: number, height: number) {
  try {
    doc.addImage(dataUri, "JPEG", 0, y, PAGE_W, height, alias, "FAST");
  } catch {
    /* le décor ne doit jamais empêcher la production du document */
  }
}

function drawWatermark(doc: PdfLike, options: LetterheadOptions) {
  if (!options.logoDataUri || options.watermark === false || typeof doc.GState !== "function" || typeof doc.setGState !== "function") return;
  try {
    doc.setGState(new doc.GState({ opacity: 0.065 }));
    doc.addImage(options.logoDataUri, options.logoFormat ?? "PNG", 38, 88, 134, 134, "brand-logo", "FAST");
  } catch {
    /* le filigrane est un décor : jamais bloquant */
  } finally {
    try { doc.setGState(new doc.GState({ opacity: 1 })); } catch { /* ignore */ }
  }
}

function drawFirstPageHeader(doc: PdfLike, options: LetterheadOptions) {
  const focus = options.serviceFocus?.trim();
  drawBand(doc, focus ? LETTERHEAD_HEADER_FOCUS_JPEG : LETTERHEAD_HEADER_JPEG, focus ? "3m-letterhead-header-focus" : "3m-letterhead-header", 0, 44);
  if (focus) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(NR, NG, NB);
    doc.text(focus, 48.3, 31.6);
  }

  if (!options.documentKind) return;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(NR, NG, NB);
  doc.text(options.documentKind.toUpperCase(), MARGIN_LEFT, 54);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(BRAND_COLORS.muted[0], BRAND_COLORS.muted[1], BRAND_COLORS.muted[2]);
  const english = options.locale === "en";
  if (options.reference) doc.text(`${english ? "Ref.: " : "Réf. : "}${options.reference}`, MARGIN_RIGHT, 51.5, { align: "right" });
  doc.text(`${english ? "Yaoundé, " : "Yaoundé, le "}${options.dateLabel || frenchDateLabel()}`, MARGIN_RIGHT, 56, { align: "right" });
  doc.setDrawColor(BRAND_COLORS.blue[0], BRAND_COLORS.blue[1], BRAND_COLORS.blue[2]);
  doc.setLineWidth(0.6);
  doc.line(MARGIN_LEFT, 60, MARGIN_LEFT + 28, 60);
  let y = 66;
  doc.setFontSize(9.5);
  doc.setTextColor(BRAND_COLORS.ink[0], BRAND_COLORS.ink[1], BRAND_COLORS.ink[2]);
  if (options.recipient) {
    doc.setFont("helvetica", "bold");
    doc.text("À l’attention de :", MARGIN_LEFT, y);
    doc.setFont("helvetica", "normal");
    doc.text(String(options.recipient).slice(0, 90), MARGIN_LEFT + 33, y);
    y += 6;
  }
  if (options.subject) {
    doc.setFont("helvetica", "bold");
    doc.text("Objet :", MARGIN_LEFT, y);
    doc.setFont("helvetica", "normal");
    doc.text(String(options.subject).slice(0, 100), MARGIN_LEFT + 33, y);
  }
}

function drawCompactHeader(doc: PdfLike, options: LetterheadOptions) {
  drawBand(doc, LETTERHEAD_COMPACT_JPEG, "3m-letterhead-compact", 0, 28);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(BRAND_COLORS.muted[0], BRAND_COLORS.muted[1], BRAND_COLORS.muted[2]);
  const right = [options.documentKind ? options.documentKind.toUpperCase() : "", options.reference ? `${options.locale === "en" ? "Ref.: " : "Réf. : "}${options.reference}` : ""].filter(Boolean).join("  ·  ");
  if (right) doc.text(right, MARGIN_RIGHT, 23.6, { align: "right" });
}

function drawFooter(doc: PdfLike, page: number, total: number) {
  drawBand(doc, LETTERHEAD_FOOTER_JPEG, "3m-letterhead-footer", 252, 45);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  doc.setTextColor(BRAND_COLORS.muted[0], BRAND_COLORS.muted[1], BRAND_COLORS.muted[2]);
  doc.text(`Page ${page} / ${total}`, MARGIN_RIGHT, 277.6, { align: "right" });
}

/** À appeler une fois tout le contenu écrit : peint le papier à en-tête sur chaque page. */
export function applyLetterhead(doc: PdfLike, options: LetterheadOptions = {}): void {
  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    drawWatermark(doc, options);
    if (page === 1) drawFirstPageHeader(doc, options);
    else drawCompactHeader(doc, options);
    drawFooter(doc, page, total);
  }
}

