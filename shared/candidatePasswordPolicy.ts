/** Règle de mot de passe d'un compte candidat (identique à « mot de passe oublié ») et format du mot de passe provisoire donné par l'agence. */
export const CANDIDATE_PASSWORD_MIN_LENGTH = 8;
export const TEMPORARY_PASSWORD_VALID_DAYS = 7;

export function candidatePasswordError(password: string): string | null {
  if (password.length < CANDIDATE_PASSWORD_MIN_LENGTH) return `Le mot de passe doit contenir au moins ${CANDIDATE_PASSWORD_MIN_LENGTH} caractères.`;
  if (password.length > 128) return "Le mot de passe est trop long (128 caractères maximum).";
  if (!/[A-Z]/.test(password) || !/[0-9]/.test(password)) return "Le mot de passe doit contenir une majuscule et un chiffre.";
  return null;
}

// Sans caractères ambigus (0/O, 1/l/I) : le mot de passe est souvent dicté par téléphone ou écrit sur WhatsApp.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** « 3M- » + 8 caractères tirés au hasard : toujours une majuscule, une minuscule et un chiffre. */
export function generateTemporaryPassword(randomInt: (max: number) => number): string {
  const pick = (set: string) => set[randomInt(set.length)];
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let body = "";
    for (let i = 0; i < 8; i += 1) body += pick(ALPHABET);
    if (/[A-Z]/.test(body) && /[a-z]/.test(body) && /[0-9]/.test(body)) return `3M-${body}`;
  }
  return "3M-Vf7kQm2Xp";
}
