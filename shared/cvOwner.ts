/**
 * Le CV déposé est-il celui du candidat du dossier ? Lecture du NOM en tête du CV, comparé à celui du dossier.
 * Module pur (aucune donnée n'est conservée : seul le verdict l'est). Un doute ne bloque rien : il demande une vérification humaine.
 */

export type CvOwnerStatus = "match" | "mismatch" | "unknown" | "unreadable";
export type CvOwnerVerdict = { status: CvOwnerStatus; headerName: string | null };

const fold = (value: string) => value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’‘`´]/g, "'");
const tokensOf = (value: string) => fold(value).split(/[^a-z0-9]+/).filter((token) => token.length >= 3);

/** Mots d'un CV qui ne sont pas un nom de personne (titres de rubriques, métiers fréquents). */
const NOT_PERSON_WORDS = new Set([
  "curriculum", "vitae", "cv", "resume", "profil", "profile", "contact", "contacts", "experience", "experiences", "formation", "formations", "competences", "education", "langues", "langue",
  "ingenieur", "ingenieure", "technicien", "technicienne", "comptable", "gestionnaire", "directeur", "directrice", "assistant", "assistante", "developpeur", "developpeuse", "infirmier", "infirmiere",
  "chauffeur", "electricien", "plombier", "maçon", "macon", "soudeur", "mecanicien", "agent", "chef", "responsable", "manager", "genie", "civil", "informatique", "gestion", "commerce", "marketing",
  "objectif", "objectifs", "centres", "interet", "interets", "references", "reference", "diplomes", "diplome", "stage", "stages", "projet", "professionnel", "professionnelle", "personnel", "personnelle",
  "informations", "information", "etat", "civil", "adresse", "telephone", "email", "date", "naissance", "nationalite", "sexe", "lieu", "page", "madame", "monsieur", "mademoiselle",
]);

/** Ligne qui ressemble à un nom de personne : 2 à 5 mots composés de lettres, sans mot de rubrique ni métier. */
function personNameFrom(line: string): string | null {
  const cleaned = line.replace(/^(?:nom(?: et pr[ée]noms?)?|name|full name|candidat(?:e)?)\s*:\s*/i, "").replace(/^(?:monsieur|madame|mademoiselle|mme|mlle|mr|mrs|ms|m\.)\s+/i, "").trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return null;
  if (!words.every((word) => /^[A-Za-zÀ-ÖØ-öø-ÿ'’-]{2,}$/.test(word))) return null;
  if (words.some((word) => NOT_PERSON_WORDS.has(fold(word)))) return null;
  return words.join(" ");
}

export function cvOwnerVerdict(text: string, fullName: string): CvOwnerVerdict {
  const own = tokensOf(fullName);
  const clean = String(text ?? "").replace(/\r/g, "");
  if (own.length === 0 || clean.replace(/\s+/g, " ").trim().length < 120) return { status: "unreadable", headerName: null };
  const head = fold(clean.slice(0, 4000));
  if (own.some((token) => new RegExp(`(^|[^a-z0-9])${token}([^a-z0-9]|$)`).test(head))) return { status: "match", headerName: null };
  const lines = clean.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 12);
  for (const line of lines) {
    const name = personNameFrom(line);
    if (name) return { status: "mismatch", headerName: name };
  }
  // le nom du candidat n'apparaît pas et aucun autre nom n'est identifiable : doute, pas accusation
  return { status: "unknown", headerName: null };
}
