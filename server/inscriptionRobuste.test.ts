import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publicUploadClientKey } from "./routers/candidateUpload";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("inscription : portrait, e-mail et dépôts", () => {
  it("le plafond de dépôt se mesure par visiteur (x-forwarded-for), pas par adresse du proxy partagée par tout le site", () => {
    const behindProxy = { headers: { "x-forwarded-for": "41.202.10.7, 10.0.0.1" }, ip: "10.0.0.1", socket: { remoteAddress: "10.0.0.1" } } as never;
    const other = { headers: { "x-forwarded-for": "105.12.3.4" }, ip: "10.0.0.1", socket: { remoteAddress: "10.0.0.1" } } as never;
    expect(publicUploadClientKey(behindProxy)).toBe("ip:41.202.10.7");
    expect(publicUploadClientKey(other)).not.toBe(publicUploadClientKey(behindProxy));
    expect(publicUploadClientKey({ headers: {}, ip: "9.9.9.9", socket: {} } as never)).toBe("ip:9.9.9.9");
  });

  it("le dépôt public ne bloque plus sur un widget anti-robot que le site n'affiche pas, et répond en JSON aux fichiers trop lourds", () => {
    const upload = read("server/routers/candidateUpload.ts");
    expect(upload).toContain("if (!token) return true;");
    expect(upload).toContain("LIMIT_FILE_SIZE");
    expect(upload).toContain("PUBLIC_UPLOAD_PER_EMAIL");
    expect(upload).not.toContain("current.count >= 8");
  });

  it("un candidat connecté n'a pas à ressaisir son e-mail pour son portrait", () => {
    const upload = read("server/routers/candidateUpload.ts");
    expect(upload).toContain('req.headers.authorization?.startsWith("Bearer ")');
    expect(upload).toContain("n'a pas été transmise avec la photo");
    expect(read("client/src/pages/CompleteProfile.tsx")).toContain('localStorage.getItem("registrationEmail")');
    expect(read("client/src/components/CandidateAvatar.tsx")).toContain("storedCandidateEmail()");
  });

  it("l'e-mail est nettoyé (espaces, majuscules) à l'inscription, à la connexion et au renvoi du lien", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("verifyPortraitProof(input.portraitVerificationToken, normalizedEmail)");
    expect(candidate.match(/z\.string\(\)\.trim\(\)\.toLowerCase\(\)\.email\(\)/g)?.length).toBeGreaterThanOrEqual(3);
    const register = read("client/src/pages/Register.tsx");
    expect(register).toContain("const cleanEmail = form.email.trim().toLowerCase();");
    expect(register).toContain('uploadForm.append("email", cleanEmail);');
  });

  it("les photos de téléphone lourdes sont acceptées (réduites) et la galerie n'ouvre plus forcément la caméra", () => {
    const capture = read("client/src/components/PortraitCapture.tsx");
    expect(capture).not.toContain('capture="user"');
    expect(capture).toContain("40 * 1024 * 1024");
    expect(read("client/src/lib/shrinkImage.ts")).toContain("maxSide = 1280");
  });

  it("le formulaire d'ouverture de dossier envoie la bonne catégorie et lit la réponse du serveur", () => {
    const form = read("client/src/components/FullDossierForm.tsx");
    expect(form).toContain('formData.append("fileType", SERVER_UPLOAD_TYPES[docType] ?? "other")');
    expect(form).toContain("data.fileUrl ?? data.url");
    expect(form).not.toContain('formData.append("type", docType)');
  });

  it("la saisie est conservée en brouillon (sans mot de passe) et le mot de passe est jugé selon la vraie règle", () => {
    const register = read("client/src/pages/Register.tsx");
    expect(register).toContain("REGISTER_DRAFT_KEY");
    expect(register).toContain("password: _password, confirmPassword: _confirm");
    expect(register).toContain("!(form.password.length >= 8 && /[A-Z]/.test(form.password) && /[0-9]/.test(form.password))");
  });

  it("un lien d'activation expiré n'invite plus à recréer un compte déjà existant", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).not.toContain("Veuillez créer un nouveau compte.");
    expect(candidate).toContain("Votre compte existe déjà : saisissez votre adresse");
  });
});
