/**
 * Comptes de test créés par l'équipe pour essayer les parcours (signature, paiements, second protocole) sans toucher à de vraies données.
 * Ils sont reconnus par une adresse STRICTE « test.<6 caractères>@example.invalid » (domaine réservé, jamais livrable : aucun e-mail réel ne part).
 * Exclus des compteurs (isTestRecord les reconnaît déjà), archivables en un clic, jamais supprimés.
 */
export const TEST_EMAIL_PATTERN = /^test\.[0-9a-f]{6}@example\.invalid$/;
export const TEST_ACCOUNT_LIMIT_PER_HOUR = 5;

export const isManagedTestEmail = (email: string | null | undefined): boolean => TEST_EMAIL_PATTERN.test(String(email ?? "").trim().toLowerCase());

export function buildTestIdentity(stamp: string): { email: string; fullName: string } {
  const clean = stamp.toLowerCase().replace(/[^0-9a-f]/g, "").padEnd(6, "0").slice(0, 6);
  return { email: `test.${clean}@example.invalid`, fullName: `Test Candidat ${clean.toUpperCase()}` };
}

/** Mot de passe provisoire lisible, sans caractères ambigus (0/O, 1/l/I) : affiché une seule fois à l'équipe. */
export function buildTemporaryPassword(randomBytes: Uint8Array): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 12; i += 1) out += alphabet[randomBytes[i % randomBytes.length] % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}
