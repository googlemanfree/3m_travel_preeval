/**
 * Service d'évaluation IA — Analyse de CV avec OpenAI
 * Extraction de texte PDF, analyse IA, génération de rapport personnalisé
 */

import { canonicalEducationLevel, canonicalEmploymentStatus, canonicalExperience, canonicalLanguageLevel, extractCVFieldsHeuristic, mergeCvFields } from "./cvExtractionFallback";
import { invokeLLM } from "./_core/llm";

// Import dynamique pour éviter les dépendances manquantes

// Types pour l'évaluation IA
export interface AIEvaluationResult {
  success: boolean;
  report?: string;
  scores?: {
    destination: string;
    score: number;
    recommendation: string;
  }[];
  error?: string;
}

/** Extrait le texte de toutes les pages ou d’un sous-ensemble explicite d’un PDF. */
export async function extractTextFromPDF(pdfBuffer: Buffer, selectedPages?: number[]): Promise<string> {
  try {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: pdfBuffer });
    try {
      const data = await parser.getText(selectedPages?.length ? { partial: selectedPages } : undefined);
      return data.text;
    } finally {
      await parser.destroy();
    }
  } catch (err) {
    console.error("[PDF Extract] Error:", err);
    throw new Error("Impossible d'extraire le texte du PDF");
  }
}

/** Retourne le nombre de pages d’un PDF sans stocker le fichier. */
export async function getPdfPageCount(pdfBuffer: Buffer): Promise<number> {
  try {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: pdfBuffer });
    try {
      return (await parser.getInfo()).total;
    } finally {
      await parser.destroy();
    }
  } catch (err) {
    console.error("[PDF Inspect] Error:", err);
    throw new Error("Impossible de lire les pages du PDF");
  }
}

/**
 * Génère un rapport d'évaluation IA basé sur le CV
 * Utilise OpenAI pour analyser le profil et générer des recommandations
 */
export async function generateAIEvaluationReport(
  cvText: string,
  candidateName: string,
  destination: string,
  openaiApiKey?: string
): Promise<string> {
  // Si pas de clé OpenAI, retourner un rapport par défaut
  if (!openaiApiKey) {
    return generateDefaultEvaluationReport(candidateName, destination, cvText);
  }

  try {
    // Importer OpenAI dynamiquement pour éviter les dépendances manquantes
    const { OpenAI } = await import("openai");
    const openai = new OpenAI({ apiKey: openaiApiKey });

    const systemPrompt = `Tu es l'ingénieur en évaluation migratoire de 3M GROUP SARL (PDG: Aureol DONFACK).
Ta mission est d'analyser le texte du CV fourni et de rédiger le rapport officiel d'évaluation au format TEXTE BRUT (plain text) strict, en séparant chaque section par un tiret (-).

Consignes de notation et de structure :
- Analyse le profil, le nom du candidat et ses compétences.
- Évalue la destination initiale (${destination}) : attribue un score entre 50 et 60/100 en expliquant les blocages légaux/ministériels de 2026 (contingentement, bilinguisme, ADEM, salaire social minimum).
- Recommande les destinations fortes (Pologne: 95/100 pour la rapidité / Canada: 90/100 pour la Résidence Permanente).
- Inclus la synthèse des scores visuelle avec barres (████), le tableau des critères (Formation/25, Expérience/25, Langues/20, Secteur/20, Ajustement/10).
- Mentionne les points forts, points de vigilance, le cadre juridique, les frais d'ouverture obligatoires et non remboursables (leur montant dépend du type de profil et sera confirmé par écrit par l'agence avant tout paiement : n'annonce jamais de montant précis), la liste des pièces justificatives, le suivi WhatsApp (698 104 832) et les étapes immédiates.
- N'utilise aucun formatage Markdown (pas de **, pas de #, pas de code blocks). Uniquement du texte brut lisible directement dans un e-mail.

Signature obligatoire :
Cordialement,

Aureol DONFACK - PDG
3M GROUP SARL
Yaoundé, Cameroun
+237 698 104 832 | hello@3mtravelagency.com
RCCM CM-NSI-01-2026-B13-01038 | NIU: M092618996818Q

"Votre mobilité, notre expertise. Votre réussite, notre mission."`;

    const completion = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Voici le contenu du CV du candidat ${candidateName} à évaluer :\n\n${cvText}`,
        },
      ],
      temperature: 0.7,
      max_tokens: 2000,
    });

    const report = completion.choices[0].message.content;
    if (!report) {
      throw new Error("Pas de réponse de l'IA");
    }

    return report;
  } catch (err) {
    console.error("[AI Evaluation] OpenAI error:", err);
    // Retourner un rapport par défaut en cas d'erreur
    return generateDefaultEvaluationReport(candidateName, destination, cvText);
  }
}

/**
 * Génère un rapport d'évaluation par défaut (sans OpenAI)
 * Basé sur l'analyse simple du CV
 */
function generateDefaultEvaluationReport(
  candidateName: string,
  destination: string,
  cvText: string
): string {
  // Analyser le CV pour extraire des informations
  const hasExperience = /expérience|experience|travail|emploi|poste|position/i.test(cvText);
  const hasLanguages = /langue|language|english|français|french|allemand|german|espagnol|spanish/i.test(cvText);
  const hasEducation = /diplôme|diploma|licence|master|bac|baccalauréat|université|university/i.test(cvText);

  const experienceScore = hasExperience ? 18 : 12;
  const languageScore = hasLanguages ? 16 : 10;
  const educationScore = hasEducation ? 20 : 15;
  const sectorScore = 14;
  const ageScore = 7;
  const totalScore = experienceScore + languageScore + educationScore + sectorScore + ageScore;

  const destinationScore = Math.max(50, Math.min(75, totalScore - 10));

  return `Rapport d'Évaluation Professionnelle — 3M TRAVEL AGENCY

Bonjour ${candidateName},

Nous avons le plaisir de vous transmettre les conclusions de notre comité d'admission concernant l'analyse approfondie de votre dossier de candidature pour notre programme de mobilité internationale.

---

SYNTHÈSE DES SCORES PAR DESTINATION

🇵🇱 POLOGNE     |  ████████████████████████████████  |  95 / 100  |  (DOSSIER EXCELLENT)
🇨🇦 CANADA      |  ████████████████████████████████  |  90 / 100  |  (DOSSIER RECOMMANDÉ)
🇩🇪 ALLEMAGNE   |  ████████████████████████          |  75 / 100  |  (DOSSIER ADMISSIBLE)
🇱🇺 LUXEMBOURG  |  ████████████████                  |  ${destinationScore} / 100  |  (ÉLIGIBILITÉ MODÉRÉE)

---

TABLEAU ANALYTIQUE DES CRITÈRES DE SÉLECTION

- Formation (/25) : ${educationScore} / 25
- Expérience Professionnelle (/25) : ${experienceScore} / 25
- Compétences Linguistiques (/20) : ${languageScore} / 20
- Secteur en Demande (/20) : ${sectorScore} / 20
- Ajustement Marché & Métier (/10) : ${ageScore} / 10

SCORE TOTAL : ${totalScore} / 100

---

RECOMMANDATION STRATÉGIQUE

Destination recommandée : Pologne
Score : 95/100 (DOSSIER EXCELLENT)

Notre analyse stratégique identifie la Pologne comme offrant les meilleures perspectives pour votre profil, avec des procédures simplifiées et des opportunités réelles d'établissement ou de résidence permanente.

---

CADRE JURIDIQUE ET ENGAGEMENT

Nos démarches s'effectuent en stricte conformité avec les lois sur l'immigration. Notre rôle se limite à l'ingénierie documentaire, au conseil technique, à la préparation rigoureuse de votre dossier administratif et à la mise en relation avec les opportunités du marché. L'octroi final des visas et permis de travail reste la compétence souveraine des autorités étatiques.

---

FRAIS D'OUVERTURE DE DOSSIER

Pour acter votre choix d'orientation, initier les démarches de prospection et déclencher le montage technique de votre livret d'immigration par nos experts, le règlement des frais d'ouverture obligatoires, dont le montant dépend de votre profil et vous est confirmé par écrit avant tout paiement, est requis. Ces frais techniques courent l'audit initial, le traitement documentaire et sont non remboursables en toutes circonstances.

---

PIÈCES JUSTIFICATIVES À FOURNIR

1. Copie couleur très lisible du Passeport (validité supérieure à 18 mois) et de la CNI.
2. Diplômes certifiés conformes et relevés de notes universitaires/académiques.
3. Certificats et attestations de travail signés par vos différents employeurs.
4. Extrait de casier judiciaire (de moins de 3 mois) et Acte de naissance.
5. CV actualisé au format international et photos d'identité numériques aux normes.

---

DISPOSITIF DE SUIVI INTERNATIONAL

Grâce à notre infrastructure numérique interconnectée, vous pouvez valider et suivre l'avancement de l'ensemble de vos démarches directement depuis notre plateforme ou à distance via notre canal d'assistance WhatsApp (698 104 832).

---

PROCHAINES ÉTAPES IMMÉDIATES

1. Confirmation de votre stratégie de traitement (Maintien strict sur la destination initiale ou bascule sur les destinations recommandées).
2. Règlement des frais d'ouverture de dossier (montant selon votre profil, confirmé par écrit avant tout paiement) directement en ligne sur notre plateforme.
3. Téléversement de vos pièces justificatives numériques pour l'audit de conformité immédiat.

---

Ne laissez pas les barrières administratives ralentir votre potentiel. Fixez votre stratégie là où vos compétences sont attendues au prix fort. Nos équipes sont prêtes à déployer toute notre expertise pour votre succès.

---

Cordialement,

Aureol DONFACK - PDG
3M GROUP SARL
Yaoundé, Cameroun
+237 698 104 832 | hello@3mtravelagency.com
RCCM CM-NSI-01-2026-B13-01038 | NIU: M092618996818Q

"Votre mobilité, notre expertise. Votre réussite, notre mission."`;
}

/** Champs du formulaire pouvant être pré-remplis à partir d'un CV.
 * Les informations d'identité, de famille, de destination et les déclarations
 * sensibles restent toujours à la saisie et à la validation du candidat. */
export interface CVExtractedFields {
  educationLevel?: "bac" | "bac2" | "licence" | "master" | "doctorat";
  diplomaTitle?: string;
  graduationYear?: string;
  fieldOfStudy?: string;
  employmentStatus?: "employe" | "independant" | "sans_emploi" | "etudiant";
  currentJobTitle?: string;
  yearsOfExperience?: "0-1" | "1-3" | "3-5" | "5-10" | "10+";
  industrySector?: string;
  mainTasks?: string;
  frenchLevel?: "natif" | "c1_c2" | "b2" | "b1" | "debutant";
  englishLevel?: "natif" | "c1_c2" | "b2" | "b1" | "debutant";
  languageTestsTaken?: string;
}

const EDUCATION_LEVELS = new Set(["bac", "bac2", "licence", "master", "doctorat"]);
const EMPLOYMENT_STATUSES = new Set(["employe", "independant", "sans_emploi", "etudiant"]);
const EXPERIENCE_RANGES = new Set(["0-1", "1-3", "3-5", "5-10", "10+"]);
const LANGUAGE_LEVELS = new Set(["natif", "c1_c2", "b2", "b1", "debutant"]);

function asSafeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, maxLength) : undefined;
}

/** Normalise et filtre toute réponse IA avant de l'exposer au formulaire. */
export function normalizeCVExtractedFields(raw: unknown): CVExtractedFields {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  // Variantes d'écriture acceptées (« Licence », « C1 », « 5-10 ans ») : elles étaient jetées en silence, d'où « aucune information ».
  const educationLevel = canonicalEducationLevel(source.educationLevel);
  const employmentStatus = canonicalEmploymentStatus(source.employmentStatus);
  const yearsOfExperience = canonicalExperience(source.yearsOfExperience);
  const frenchLevel = canonicalLanguageLevel(source.frenchLevel);
  const englishLevel = canonicalLanguageLevel(source.englishLevel);

  return {
    ...(educationLevel && EDUCATION_LEVELS.has(educationLevel) ? { educationLevel: educationLevel as CVExtractedFields["educationLevel"] } : {}),
    ...(asSafeText(source.diplomaTitle, 180) ? { diplomaTitle: asSafeText(source.diplomaTitle, 180) } : {}),
    ...(asSafeText(source.graduationYear, 4)?.match(/^\d{4}$/) ? { graduationYear: asSafeText(source.graduationYear, 4) } : {}),
    ...(asSafeText(source.fieldOfStudy, 160) ? { fieldOfStudy: asSafeText(source.fieldOfStudy, 160) } : {}),
    ...(employmentStatus && EMPLOYMENT_STATUSES.has(employmentStatus) ? { employmentStatus: employmentStatus as CVExtractedFields["employmentStatus"] } : {}),
    ...(asSafeText(source.currentJobTitle, 160) ? { currentJobTitle: asSafeText(source.currentJobTitle, 160) } : {}),
    ...(yearsOfExperience && EXPERIENCE_RANGES.has(yearsOfExperience) ? { yearsOfExperience: yearsOfExperience as CVExtractedFields["yearsOfExperience"] } : {}),
    ...(asSafeText(source.industrySector, 160) ? { industrySector: asSafeText(source.industrySector, 160) } : {}),
    ...(asSafeText(source.mainTasks, 420) ? { mainTasks: asSafeText(source.mainTasks, 420) } : {}),
    ...(frenchLevel && LANGUAGE_LEVELS.has(frenchLevel) ? { frenchLevel: frenchLevel as CVExtractedFields["frenchLevel"] } : {}),
    ...(englishLevel && LANGUAGE_LEVELS.has(englishLevel) ? { englishLevel: englishLevel as CVExtractedFields["englishLevel"] } : {}),
    ...(asSafeText(source.languageTestsTaken, 160) ? { languageTestsTaken: asSafeText(source.languageTestsTaken, 160) } : {}),
  };
}

/**
 * Extrait uniquement les informations explicitement écrites dans un CV pour
 * aider le candidat à pré-remplir le formulaire. Aucun champ absent n'est
 * deviné et aucune donnée n'est persistée pendant cette étape.
 */
export async function extractCVFieldsForForm(cvText: string): Promise<CVExtractedFields> {
  return (await extractCVFieldsWithStatus(cvText)).fields;
}

/** Comme extractCVFieldsForForm, en indiquant si l'analyse IA a répondu (sinon seule la lecture directe du texte est appliquée). */
export async function extractCVFieldsWithStatus(cvText: string): Promise<{ fields: CVExtractedFields; aiAvailable: boolean }> {
  const excerpt = cvText.replace(/\0/g, "").trim().slice(0, 24_000);
  if (!excerpt) return { fields: {}, aiAvailable: true };
  const direct = extractCVFieldsHeuristic(excerpt);

  try {
    const response = await invokeLLM({
      model: "gpt-5-mini",
      maxTokens: 1_200,
      messages: [
        {
          role: "system",
          content: "Extrais seulement les informations explicitement indiquées dans ce CV. Ne déduis jamais de niveau de langue, d'expérience, de diplôme ou de statut. Retourne null pour tout champ absent. Ne renvoie aucune donnée personnelle, familiale, de contact, de visa ou de destination. Valeurs autorisées : educationLevel = bac | bac2 | licence | master | doctorat ; employmentStatus = employe | independant | sans_emploi | etudiant ; yearsOfExperience = 0-1 | 1-3 | 3-5 | 5-10 | 10+ ; frenchLevel et englishLevel = natif | c1_c2 | b2 | b1 | debutant.",
        },
        { role: "user", content: excerpt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "cv_form_prefill",
          strict: true,
          schema: {
            type: "object",
            properties: {
              educationLevel: { type: ["string", "null"] }, diplomaTitle: { type: ["string", "null"] }, graduationYear: { type: ["string", "null"] }, fieldOfStudy: { type: ["string", "null"] },
              employmentStatus: { type: ["string", "null"] }, currentJobTitle: { type: ["string", "null"] }, yearsOfExperience: { type: ["string", "null"] }, industrySector: { type: ["string", "null"] }, mainTasks: { type: ["string", "null"] },
              frenchLevel: { type: ["string", "null"] }, englishLevel: { type: ["string", "null"] }, languageTestsTaken: { type: ["string", "null"] },
            },
            required: ["educationLevel", "diplomaTitle", "graduationYear", "fieldOfStudy", "employmentStatus", "currentJobTitle", "yearsOfExperience", "industrySector", "mainTasks", "frenchLevel", "englishLevel", "languageTestsTaken"],
            additionalProperties: false,
          },
        },
      },
    });
    const content = response.choices[0]?.message?.content;
    const ai = normalizeCVExtractedFields(typeof content === "string" ? JSON.parse(content) : {});
    return { fields: mergeCvFields(ai, direct), aiAvailable: true };
  } catch (error) {
    console.error("[CV Prefill] Analyse structurée indisponible, lecture directe du texte appliquée", error instanceof Error ? error.message : "erreur inconnue");
    return { fields: direct, aiAvailable: false };
  }
}

/**
 * Lit un CV image sans le stocker et extrait les mêmes champs non sensibles que
 * le flux PDF. Le modèle reçoit l'image uniquement côté serveur ; la réponse
 * reste filtrée par normalizeCVExtractedFields avant tout affichage.
 */
export async function extractCVFieldsFromImage(imageDataUrl: string): Promise<CVExtractedFields> {
  if (!/^data:image\/(png|jpeg);base64,/i.test(imageDataUrl)) return {};

  try {
    const response = await invokeLLM({
      model: "gemini-3-flash-preview",
      maxTokens: 1_200,
      messages: [
        {
          role: "system",
          content: "Lis ce CV image. Extrais seulement les informations explicitement visibles qui correspondent aux champs académiques, professionnels et linguistiques demandés. Ne déduis rien, ne renvoie aucune donnée d’identité, de contact, familiale, médicale, de visa ou de destination. Utilise null pour tout champ absent.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: "OCR du CV pour pré-remplissage vérifiable du formulaire." },
            { type: "image_url", image_url: { url: imageDataUrl, detail: "high" } },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "cv_image_form_prefill",
          strict: true,
          schema: {
            type: "object",
            properties: {
              educationLevel: { type: ["string", "null"] }, diplomaTitle: { type: ["string", "null"] }, graduationYear: { type: ["string", "null"] }, fieldOfStudy: { type: ["string", "null"] },
              employmentStatus: { type: ["string", "null"] }, currentJobTitle: { type: ["string", "null"] }, yearsOfExperience: { type: ["string", "null"] }, industrySector: { type: ["string", "null"] }, mainTasks: { type: ["string", "null"] },
              frenchLevel: { type: ["string", "null"] }, englishLevel: { type: ["string", "null"] }, languageTestsTaken: { type: ["string", "null"] },
            },
            required: ["educationLevel", "diplomaTitle", "graduationYear", "fieldOfStudy", "employmentStatus", "currentJobTitle", "yearsOfExperience", "industrySector", "mainTasks", "frenchLevel", "englishLevel", "languageTestsTaken"],
            additionalProperties: false,
          },
        },
      },
    });
    const content = response.choices[0]?.message?.content;
    return normalizeCVExtractedFields(typeof content === "string" ? JSON.parse(content) : {});
  } catch (error) {
    console.error("[CV OCR] Analyse image indisponible", error instanceof Error ? error.message : "erreur inconnue");
    return {};
  }
}
