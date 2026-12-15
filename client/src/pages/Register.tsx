import { readAcquisition } from "@/lib/acquisition";
import { useState, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, UserPlus, Mail, User, Lock, ArrowRight, CheckCircle, Loader, AlertCircle, Phone, Globe2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { PortraitCapture, PortraitCaptureResult } from "@/components/PortraitCapture";
import { toast } from "sonner";
import { MAX_PREFERRED_DESTINATIONS, REGISTRATION_PROJECT_TYPES, getCandidateDestinationOption, getDestinationFormProfile, type RegistrationProjectField } from "@shared/candidateDestinationOptions";
import { CV_ACCEPT_ATTRIBUTE, CV_REQUIRED_AT_REGISTRATION, cvProblemForFile } from "@shared/evaluationCv";
import { evaluationRequiresCv } from "@shared/evaluationVisaCv";
import { DestinationPicker } from "@/components/CountryPicker";
import { preloadFaceModel } from "@/lib/portraitVerification";
import { readRegisterPrefill, registrationProjectTypeFromEvaluation } from "@/lib/registerPrefill";

const LOGO_URL = "/logo-3m.webp";
const REGISTER_DRAFT_KEY = "3m_register_draft";

// Listes courtes pour les questions de projet (facultatives) proposées selon le pays et le type de projet.
const EDUCATION_LEVEL_OPTIONS = ["Baccalauréat", "Formation professionnelle / BTS", "Licence / Bachelor", "Master", "Doctorat", "Autre"];
const EMPLOYMENT_STATUS_OPTIONS = ["Salarié(e)", "Indépendant(e) / entrepreneur", "Étudiant(e)", "Sans emploi", "Autre"];
const PROJECT_SELECT_CLASS = "mt-1 h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-300 disabled:opacity-60";

function getPasswordStrength(password: string): { score: number; label: string; color: string; rules: { ok: boolean; text: string }[] } {
  const rules = [
    { ok: password.length >= 8,          text: "8 caractères minimum" },
    { ok: /[A-Z]/.test(password),         text: "1 lettre majuscule" },
    { ok: /[0-9]/.test(password),         text: "1 chiffre" },
    { ok: /[^A-Za-z0-9]/.test(password),  text: "1 caractère spécial" },
  ];
  const score = rules.filter(r => r.ok).length;
  const configs = [
    { label: "Très faible", color: "#ef4444" },
    { label: "Faible",      color: "#f97316" },
    { label: "Moyen",       color: "#eab308" },
    { label: "Fort",        color: "#22c55e" },
    { label: "Très fort",   color: "#16a34a" },
  ];
  return { score, ...configs[score], rules };
}

export default function Register() {
  const [, navigate] = useLocation();
  // useLocation() de wouter ne renvoie que le chemin : la redirection « ?from= » se lit avec useSearch().
  const search = useSearch();
  const params = new URLSearchParams(search);
  const from = params.get("from") ?? "";
  const googleOAuthConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const { login } = useCandidateAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);
  const [isFormValid, setIsFormValid] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [portrait, setPortrait] = useState<PortraitCaptureResult | null>(null);
  const [portraitConsent, setPortraitConsent] = useState(false);
  const [isUploadingPortrait, setIsUploadingPortrait] = useState(false);
  const [duplicateConflict, setDuplicateConflict] = useState<string | null>(null);
  const [registrationCv, setRegistrationCv] = useState<File | null>(null);
  const [registrationCvError, setRegistrationCvError] = useState<string | null>(null);
  // Coordonnées déjà saisies dans l’évaluation gratuite (envoyée sans compte) : reprises une seule fois.
  const [evaluationPrefill] = useState(readRegisterPrefill);
  const [form, setForm] = useState({
    fullName: evaluationPrefill.fullName ?? "",
    email: evaluationPrefill.email ?? "",
    phone: evaluationPrefill.phone ?? "",
    nationality: evaluationPrefill.nationality ?? "",
    password: "",
    confirmPassword: "",
    evaluationAlreadyCompleted: (evaluationPrefill.email ? "yes" : "no") as "yes" | "no",
    // Destination : paramètre « ?destination= » d’abord, sinon le pays choisi dans l’évaluation gratuite.
    preferredDestinations: ((): string[] => { const wanted = (new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("destination") || evaluationPrefill.destination)?.trim(); return wanted && getCandidateDestinationOption(wanted) ? [getCandidateDestinationOption(wanted)!.name] : []; })(),
    // Projet déjà choisi dans l'évaluation gratuite (études, travail, visite) : repris pour ne pas le redemander.
    visaType: registrationProjectTypeFromEvaluation(evaluationPrefill.projectType),
    educationLevel: "",
    employmentStatus: "",
    languageLevel: "",
  });
  // Brouillon : sur mobile, ouvrir la caméra ou une autre application peut recharger la page et faire perdre toute la saisie.
  // Les mots de passe, le portrait et le CV ne sont jamais conservés.
  const [draftRestored, setDraftRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(REGISTER_DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as { savedAt?: number; form?: Partial<typeof form> };
        if (draft.savedAt && Date.now() - draft.savedAt < 24 * 60 * 60 * 1000 && draft.form) {
          const { password: _password, confirmPassword: _confirm, ...safe } = draft.form as Record<string, unknown>;
          setForm((current) => ({ ...current, ...(safe as Partial<typeof form>) }));
          setDraftRestored(true);
        } else {
          localStorage.removeItem(REGISTER_DRAFT_KEY);
        }
      }
    } catch { /* stockage indisponible : aucun brouillon */ }
  }, []);
  useEffect(() => {
    try {
      const { password: _password, confirmPassword: _confirm, ...safe } = form;
      const hasContent = Object.values(safe).some((value) => (Array.isArray(value) ? value.length > 0 : value !== "" && value !== "no"));
      if (hasContent) localStorage.setItem(REGISTER_DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), form: safe }));
    } catch { /* stockage indisponible */ }
  }, [form]);

  const isFullNameInvalid = form.fullName.length > 0 && form.fullName.trim().length < 2;
  const cleanEmail = form.email.trim().toLowerCase();
  const isEmailInvalid = cleanEmail.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const passwordStrength = getPasswordStrength(form.password);
  // Mêmes conditions que le serveur : 8 caractères, une majuscule, un chiffre (le caractère spécial reste un plus, pas une obligation).
  const isPasswordInvalid = form.password.length > 0 && !(form.password.length >= 8 && /[A-Z]/.test(form.password) && /[0-9]/.test(form.password));
  const isConfirmationInvalid = form.confirmPassword.length > 0 && form.password !== form.confirmPassword;
  // Le formulaire s'adapte au pays principal : questions de projet en plus quand le site a un
  // guide détaillé, version courte sinon. Seuls les champs affichés sont envoyés.
  const primaryDestination = form.preferredDestinations[0];
  const primaryDestinationOption = primaryDestination ? getCandidateDestinationOption(primaryDestination) : undefined;
  const destinationProfile = getDestinationFormProfile(primaryDestination, form.visaType);
  const projectFields: Record<RegistrationProjectField, string> = {
    visaType: form.visaType,
    educationLevel: form.educationLevel,
    employmentStatus: form.employmentStatus,
    languageLevel: form.languageLevel,
  };
  const visibleProjectFields = Object.fromEntries(
    destinationProfile.extraFields
      .map((field) => [field, projectFields[field].trim()] as const)
      .filter(([, value]) => value.length > 0),
  ) as Partial<Record<RegistrationProjectField, string>>;
  const workVisaRequiresCv = evaluationRequiresCv(form.visaType);
  const missingRegistrationRequirements = [
    !form.fullName.trim() ? "votre nom complet" : null,
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ? "une adresse e-mail valide" : null,
    form.phone.trim().length < 8 ? "un numéro WhatsApp avec indicatif" : null,
    form.password.length < 8 || !/[A-Z]/.test(form.password) || !/[0-9]/.test(form.password) ? "un mot de passe conforme" : null,
    form.password !== form.confirmPassword ? "la confirmation du mot de passe" : null,
    form.preferredDestinations.length === 0 ? "au moins une destination" : null,
    workVisaRequiresCv && !registrationCv ? "votre CV (obligatoire pour visa travail)" : null,
    !portrait ? "un portrait vérifié" : null,
    !portraitConsent ? "le consentement pour le portrait" : null,
  ].filter((value): value is string => Boolean(value));

  function handleGoogleRegister() {
    if (!googleOAuthConfigured) {
      toast.info("La connexion Google sera disponible prochainement.");
      return;
    }
    setIsGoogleRedirecting(true);
    toast.info("Redirection sécurisée vers Google…");
    window.setTimeout(() => window.location.assign("/api/auth/google/start"), 80);
  }

  // Valider le formulaire en temps réel
  useEffect(() => {
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
    const passwordValid = form.password.length >= 8 && /[A-Z]/.test(form.password) && /[0-9]/.test(form.password);
    const passwordMatch = form.password === form.confirmPassword;
    const isValid = form.fullName && form.email && emailValid && form.password && passwordValid && passwordMatch && form.preferredDestinations.length > 0;
    setIsFormValid(isValid as boolean);
  }, [form, portrait]);

  // Le modèle de vérification du portrait se télécharge pendant la saisie : la photo est ensuite contrôlée instantanément.
  useEffect(() => {
    const idle = (window as unknown as { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    const handle = idle ? idle(() => preloadFaceModel(), { timeout: 4000 }) : window.setTimeout(preloadFaceModel, 2500);
    return () => { if (!idle) window.clearTimeout(handle); };
  }, []);

  const duplicatePreflightMutation = trpc.candidate.checkRegistrationDuplicate.useMutation();

  const registerMutation = trpc.candidate.register.useMutation({
    onSuccess: (data) => {
      // Afficher l'animation de succès
      setShowSuccessAnimation(true);
      // Conserver uniquement le nécessaire pour terminer le profil sécurisé.
      try { localStorage.removeItem(REGISTER_DRAFT_KEY); } catch { /* stockage indisponible */ }
      localStorage.setItem("registrationEmail", cleanEmail);
      localStorage.setItem("candidateId", String(data.candidateId));
      localStorage.setItem("registrationEvaluationDeclaration", form.evaluationAlreadyCompleted);
      // Aucun JWT candidat n’est créé avant la validation du lien d’activation.
      sessionStorage.removeItem("3m_candidate_token");
      const activationEmailSent = data.activationEmailSent !== false;
      toast[activationEmailSent ? "success" : "warning"](
        activationEmailSent
          ? "Compte créé ! Consultez votre boîte e-mail pour l’activer."
          : "Compte créé. Utilisez le renvoi sécurisé si l’e-mail n’arrive pas.",
      );
      window.setTimeout(() => {
        navigate(`/verify-email-sent?email=${encodeURIComponent(cleanEmail)}${activationEmailSent ? "" : "&sent=0"}${from ? `&from=${encodeURIComponent(from)}` : ""}`);
      }, 1600);
    },
    onError: (err) => {
      const message = err.message || "Erreur lors de la création du compte.";
      if (message.includes("Création bloquée") || message.includes("existe déjà") || message.includes("doublon")) {
        setDuplicateConflict(message);
        toast.error("Création bloquée : un compte existant correspond à ces informations.");
      } else {
        toast.error(message);
      }
    },
  });

  const registrationBusy = registerMutation.isPending || isUploadingPortrait || showSuccessAnimation;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (registerMutation.isPending || isUploadingPortrait || showSuccessAnimation) {
      return;
    }
    if (!form.fullName || !form.email || !form.password) {
      toast.error("Veuillez remplir tous les champs obligatoires.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error("Veuillez saisir une adresse e-mail valide.");
      return;
    }
    if (form.password.length < 8) {
      toast.error("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (!/[A-Z]/.test(form.password)) {
      toast.error("Le mot de passe doit contenir au moins une lettre majuscule.");
      return;
    }
    if (!/[0-9]/.test(form.password)) {
      toast.error("Le mot de passe doit contenir au moins un chiffre.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      toast.error("Les mots de passe ne correspondent pas.");
      return;
    }
    if (form.preferredDestinations.length === 0) {
      toast.error("Sélectionnez au moins une destination de préférence.");
      return;
    }
    if (form.phone.trim().length < 8) {
      toast.error("Indiquez un numéro WhatsApp avec l’indicatif pays (canal principal de suivi).");
      return;
    }
    if (!portrait) {
      toast.error("Un portrait humain vérifié est obligatoire pour finaliser l’inscription.");
      return;
    }
    if (!portraitConsent) {
      toast.error("Confirmez le consentement pour l’usage du portrait avant de continuer.");
      return;
    }

    try {
      const preflight = await duplicatePreflightMutation.mutateAsync({ fullName: form.fullName, email: cleanEmail });
      if (preflight.hasDuplicate) {
        const message = preflight.message ?? "Un compte ou dossier proche existe déjà.";
        setDuplicateConflict(message);
        toast.error("Création bloquée avant le téléversement du portrait.");
        return;
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de vérifier les doublons.");
      return;
    }

    if (evaluationRequiresCv(form.visaType)) {
      if (!registrationCv) {
        setRegistrationCvError(CV_REQUIRED_AT_REGISTRATION);
        toast.error(CV_REQUIRED_AT_REGISTRATION);
        return;
      }
      const cvProblem = cvProblemForFile(registrationCv);
      if (cvProblem) {
        setRegistrationCvError(cvProblem);
        toast.error(cvProblem);
        return;
      }
    }

    setIsUploadingPortrait(true);
    try {
      const uploadForm = new FormData();
      uploadForm.append("file", portrait.file);
      uploadForm.append("fileType", "photo_identite");
      uploadForm.append("email", cleanEmail);
      uploadForm.append("captureMethod", portrait.method);
      const response = await fetch("/api/candidate/upload-public", { method: "POST", body: uploadForm });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.portraitVerificationToken !== "string" || typeof result.fileUrl !== "string") {
        throw new Error(result.error || "La vérification sécurisée du portrait a échoué.");
      }
      sessionStorage.setItem("registrationAvatarUrl", result.fileUrl);
      let cvBase64: string | undefined;
      let cvFileName: string | undefined;
      if (registrationCv) {
        cvBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Lecture du CV impossible"));
          reader.readAsDataURL(registrationCv);
        });
        cvFileName = registrationCv.name;
      }
      registerMutation.mutate({
        fullName: form.fullName.trim(),
        email: cleanEmail,
        password: form.password,
        portraitVerificationToken: result.portraitVerificationToken,
        evaluationAlreadyCompleted: form.evaluationAlreadyCompleted === "yes",
        preferredDestinations: form.preferredDestinations,
        phone: form.phone.trim(),
        nationality: form.nationality || undefined,
        ...visibleProjectFields,
        cvBase64,
        cvFileName,
        acquisition: readAcquisition(),
      });
    } catch (error) {
      const offline = error instanceof TypeError || (error instanceof Error && /failed to fetch|network|load failed/i.test(error.message));
      toast.error(offline
        ? "Connexion instable : la photo n’a pas pu être envoyée. Vos informations sont conservées, vérifiez votre connexion puis appuyez de nouveau sur « Créer mon compte »."
        : error instanceof Error ? error.message : "Impossible d’envoyer le portrait.");
    } finally {
      setIsUploadingPortrait(false);
    }
  }

  return (
    <main className="min-h-screen flex bg-3m-chart">
      {/* Panneau gauche — Branding */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-center items-center p-12 text-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-20 left-10 w-72 h-72 rounded-full bg-white blur-3xl" />
          <div className="absolute bottom-20 right-10 w-96 h-96 rounded-full bg-[#7cb9e8] blur-3xl" />
        </div>
        <div className="relative z-10 text-center max-w-md">
          <img src={LOGO_URL} alt="3M TRAVEL AGENCY" className="mx-auto mb-6 h-24 w-24 rounded-full bg-white shadow-2xl object-contain" />
          <h1 className="text-4xl font-black mb-4">Votre Espace Candidat</h1>
          <p className="text-blue-200 text-lg mb-8">Créez votre compte et suivez l'avancement de votre dossier d'immigration en temps réel.</p>
          <div className="space-y-4 text-left">
            {[
              { icon: CheckCircle, text: "Suivi en temps réel de votre dossier" },
              { icon: CheckCircle, text: "Upload sécurisé de vos documents" },
              { icon: CheckCircle, text: "Messagerie directe avec votre conseiller" },
              { icon: CheckCircle, text: "Notifications à chaque étape clé" },
            ].map((item, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 + i * 0.1 }}
                className="flex items-center gap-3"
              >
                <item.icon className="w-5 h-5 text-green-400 flex-shrink-0" />
                <span className="text-blue-100">{item.text}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      {/* Panneau droit — Formulaire */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
          className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-5 sm:p-8"
        >
          {/* Header */}
          <div className="text-center mb-8">
            <div className="w-14 h-14 bg-gradient-to-br from-[#1E3A8A] to-[#2563EB] rounded-2xl flex items-center justify-center mx-auto mb-4">
              <UserPlus className="w-7 h-7 text-white" />
            </div>
            <h2 className="text-2xl font-black text-gray-900">Inscription</h2>
            <p className="text-gray-500 text-sm mt-1">Rejoignez l'espace candidat 3M TRAVEL AGENCY</p>
          </div>

          {draftRestored && (
            <p className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900" role="status" data-testid="register-draft-restored">
              Nous avons retrouvé vos informations saisies précédemment. Ressaisissez seulement votre mot de passe, votre CV et votre portrait.
            </p>
          )}
          <form onSubmit={handleSubmit} noValidate className="space-y-4" aria-busy={registerMutation.isPending || isUploadingPortrait || showSuccessAnimation}>
            {/* Nom complet */}
            <div>
              <Label htmlFor="fullName" className="text-sm font-semibold text-gray-700">Nom complet *</Label>
              <div className="relative mt-1">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="fullName"
                  placeholder="Jean Dupont"
                  value={form.fullName}
                  onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))}
                  autoComplete="name"
                  aria-invalid={isFullNameInvalid}
                  aria-describedby={isFullNameInvalid ? "fullName-error" : undefined}
                  className={`h-12 pl-10 ${isFullNameInvalid ? "border-red-400 focus-visible:ring-red-500" : ""}`}
                  required
                  maxLength={255}
                  disabled={registerMutation.isPending || showSuccessAnimation}
                />
              </div>
              <AnimatePresence>
                {isFullNameInvalid && (
                  <motion.p id="fullName-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="mt-1 text-xs text-red-700" role="alert">
                    Indiquez votre nom complet (au moins 2 caractères).
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* Email */}
            <div>
              <Label htmlFor="email" className="text-sm font-semibold text-gray-700">Email *</Label>
              <div className="relative mt-1">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="email"
                  type="email"
                  placeholder="jean@exemple.com"
                  value={form.email}
                  onChange={e => {
                    setDuplicateConflict(null);
                    setForm(f => ({ ...f, email: e.target.value }));
                  }}
                  autoComplete="email"
                  aria-invalid={isEmailInvalid}
                  aria-describedby={isEmailInvalid ? "email-error" : undefined}
                  className={`h-12 pl-10 ${isEmailInvalid ? "border-red-400 focus-visible:ring-red-500" : ""}`}
                  required
                  maxLength={320}
                  disabled={registerMutation.isPending || showSuccessAnimation}
                />
              </div>
              {/* Indicateur de validation email */}
              <AnimatePresence>
                {isEmailInvalid && (
                  <motion.div
                    id="email-error"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="flex items-center gap-2 p-2 mt-1 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs"
                    role="alert"
                  >
                    <AlertCircle className="w-3 h-3 flex-shrink-0" />
                    Email invalide
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {duplicateConflict && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                    role="alert"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
                      <div>
                        <p className="font-semibold">Création bloquée : un compte ou dossier proche existe déjà.</p>
                        <p className="mt-1">{duplicateConflict}</p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1"><Link href="/login" className="inline-flex font-semibold text-blue-700 underline">Accéder à la connexion</Link><Link href="/forgot-password" className="inline-flex font-semibold text-blue-700 underline">Mot de passe oublié ?</Link></div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Téléphone WhatsApp — obligatoire (canal principal) */}
            <div>
              <Label htmlFor="phone" className="text-sm font-semibold text-gray-700">Téléphone / WhatsApp *</Label>
              <div className="relative mt-1">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="phone"
                  type="tel"
                  placeholder="+237 6XX XXX XXX"
                  value={form.phone}
                  onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                  autoComplete="tel"
                  className="h-12 pl-10"
                  maxLength={50}
                  required
                  disabled={registerMutation.isPending || showSuccessAnimation}
                />
              </div>
              <p className="mt-1 text-xs text-gray-500">WhatsApp est notre canal principal de suivi. Incluez l’indicatif pays (ex. +237).</p>
            </div>

            {/* Nationalité — optionnel */}
            <div>
              <Label htmlFor="nationality" className="text-sm font-semibold text-gray-700">Nationalité <span className="text-gray-600 font-normal">(optionnel)</span></Label>
              <div className="relative mt-1">
                <Globe2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="nationality"
                  type="text"
                  placeholder="Camerounaise, Ivoirienne…"
                  value={form.nationality}
                  onChange={e => setForm(f => ({ ...f, nationality: e.target.value }))}
                  autoComplete="country-name"
                  className="h-12 pl-10"
                  maxLength={100}
                  disabled={registerMutation.isPending || showSuccessAnimation}
                />
              </div>
            </div>

            {/* Mot de passe */}
            <div>
              <Label htmlFor="password" className="text-sm font-semibold text-gray-700">Mot de passe * <span className="text-gray-600 font-normal">(8 car. min.)</span></Label>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  autoComplete="new-password"
                  aria-invalid={isPasswordInvalid}
                  aria-describedby={form.password ? "password-strength" : undefined}
                  className={`h-12 pl-10 pr-12 ${isPasswordInvalid ? "border-red-400 focus-visible:ring-red-500" : ""}`}
                  required
                  maxLength={128}
                  disabled={registerMutation.isPending || showSuccessAnimation}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                  onClick={() => setShowPassword(v => !v)}
                  className="touch-target absolute right-1 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {/* Indicateur de force du mot de passe */}
              {form.password && (() => {
                const strength = passwordStrength;
                return (
                  <div id="password-strength" className="mt-2" role="status" aria-live="polite">
                    <div className="flex gap-1 mb-1">
                      {[1, 2, 3, 4].map(i => (
                        <div key={i} className="flex-1 h-1.5 rounded-full transition-all duration-300"
                          style={{ background: i <= strength.score ? strength.color : "#e5e7eb" }} aria-hidden="true" />
                      ))}
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold" style={{ color: strength.color }}>{strength.label}</span>
                    </div>
                    {isPasswordInvalid && <p className="mt-1 text-xs text-red-700">Il faut au moins 8 caractères, dont une majuscule et un chiffre.</p>}
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                      {strength.rules.map(rule => (
                        <span key={rule.text} className={`text-xs flex items-center gap-1 ${
                          rule.ok ? "text-green-700" : "text-gray-600"
                        }`}>
                          <CheckCircle className={`w-3 h-3 ${rule.ok ? "text-green-500" : "text-gray-300"}`} />
                          {rule.text}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Confirmation du mot de passe */}
            <div>
              <Label htmlFor="confirmPassword" className="text-sm font-semibold text-gray-700">Confirmer le mot de passe *</Label>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={form.confirmPassword}
                  onChange={e => setForm(f => ({ ...f, confirmPassword: e.target.value }))}
                  autoComplete="new-password"
                  aria-invalid={isConfirmationInvalid}
                  aria-describedby={isConfirmationInvalid ? "confirmPassword-error" : undefined}
                  className={`h-12 pl-10 pr-12 ${isConfirmationInvalid ? "border-red-400 focus-visible:ring-red-500" : ""}`}
                  required
                  maxLength={128}
                  disabled={registerMutation.isPending || showSuccessAnimation}
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? "Masquer la confirmation du mot de passe" : "Afficher la confirmation du mot de passe"}
                  onClick={() => setShowConfirmPassword(v => !v)}
                  className="touch-target absolute right-1 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {/* Indicateur de correspondance */}
              <AnimatePresence>
                {isConfirmationInvalid && (
                  <motion.div
                    id="confirmPassword-error"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="flex items-center gap-2 p-2 mt-1 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs"
                    role="alert"
                  >
                    <AlertCircle className="w-3 h-3 flex-shrink-0" />
                    Les mots de passe ne correspondent pas
                  </motion.div>
                )}
              </AnimatePresence>
            </div>



            {/* Destination(s) de préférence — obligatoire */}
            <fieldset className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4">
              <legend className="px-1 text-sm font-bold text-slate-800">Destination(s) de préférence *</legend>
              <p className="mt-1 text-xs leading-5 text-slate-600">Choisissez jusqu'à {MAX_PREFERRED_DESTINATIONS} pays parmi tous les pays du monde : votre espace, vos documents à fournir et votre score d'éligibilité seront adaptés à ce choix. Le premier pays choisi est votre destination principale.</p>
              <div className="mt-3">
                <DestinationPicker
                  id="register-destinations"
                  value={form.preferredDestinations}
                  onChange={(names) => setForm((prev) => ({ ...prev, preferredDestinations: names }))}
                  disabled={registrationBusy}
                />
              </div>
              {form.preferredDestinations.length === 0 && <p className="mt-3 text-xs font-medium text-violet-800">Sélectionnez au moins une destination pour continuer.</p>}

              {primaryDestinationOption && (
                <div className="mt-4 rounded-xl border border-violet-200 bg-white p-3" role="group" aria-labelledby="registration-project-title">
                  <p id="registration-project-title" className="text-sm font-bold text-slate-800">Votre projet pour {primaryDestinationOption.name} <span className="font-normal text-slate-500">(facultatif)</span></p>
                  <p className="mt-1 text-xs leading-5 text-slate-600" role="status">{destinationProfile.message}</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {destinationProfile.extraFields.includes("visaType") && (
                      <div>
                        <Label htmlFor="register-visa-type" className="text-xs font-semibold text-slate-700">Type de projet</Label>
                        <select
                          id="register-visa-type"
                          value={form.visaType}
                          onChange={(event) => {
                            setForm((prev) => ({ ...prev, visaType: event.target.value }));
                            if (!evaluationRequiresCv(event.target.value)) {
                              setRegistrationCv(null);
                              setRegistrationCvError(null);
                            }
                          }}
                          disabled={registrationBusy}
                          className={PROJECT_SELECT_CLASS}
                        >
                          <option value="">Je ne sais pas encore</option>
                          {REGISTRATION_PROJECT_TYPES.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      </div>
                    )}
                    {destinationProfile.extraFields.includes("educationLevel") && (
                      <div>
                        <Label htmlFor="register-education-level" className="text-xs font-semibold text-slate-700">Niveau d’études</Label>
                        <select id="register-education-level" value={form.educationLevel} onChange={(event) => setForm((prev) => ({ ...prev, educationLevel: event.target.value }))} disabled={registrationBusy} className={PROJECT_SELECT_CLASS}>
                          <option value="">Non précisé</option>
                          {EDUCATION_LEVEL_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      </div>
                    )}
                    {destinationProfile.extraFields.includes("employmentStatus") && (
                      <div>
                        <Label htmlFor="register-employment-status" className="text-xs font-semibold text-slate-700">Situation professionnelle</Label>
                        <select id="register-employment-status" value={form.employmentStatus} onChange={(event) => setForm((prev) => ({ ...prev, employmentStatus: event.target.value }))} disabled={registrationBusy} className={PROJECT_SELECT_CLASS}>
                          <option value="">Non précisée</option>
                          {EMPLOYMENT_STATUS_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      </div>
                    )}
                    {destinationProfile.extraFields.includes("languageLevel") && (
                      <div>
                        <Label htmlFor="register-language-level" className="text-xs font-semibold text-slate-700">Niveau de langue</Label>
                        <Input id="register-language-level" value={form.languageLevel} onChange={(event) => setForm((prev) => ({ ...prev, languageLevel: event.target.value }))} placeholder={destinationProfile.languageHint} maxLength={100} disabled={registrationBusy} className="mt-1 h-11 bg-white" />
                      </div>
                    )}
                  </div>
                  {workVisaRequiresCv && (
                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3" data-testid="registration-cv-required">
                      <Label htmlFor="register-cv" className="text-xs font-bold uppercase tracking-wide text-amber-900">CV obligatoire — visa travail</Label>
                      <p className="mt-1 text-xs leading-5 text-amber-950">Quel que soit le pays, le CV est la pièce clé pour finaliser votre évaluation. PDF, JPG ou PNG, 5 Mo maximum.</p>
                      <Input
                        id="register-cv"
                        type="file"
                        accept={CV_ACCEPT_ATTRIBUTE}
                        disabled={registrationBusy}
                        className="mt-2 bg-white"
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null;
                          if (!file) {
                            setRegistrationCv(null);
                            setRegistrationCvError(CV_REQUIRED_AT_REGISTRATION);
                            return;
                          }
                          const problem = cvProblemForFile(file);
                          setRegistrationCvError(problem);
                          setRegistrationCv(problem ? null : file);
                        }}
                      />
                      {registrationCv && !registrationCvError && (
                        <p className="mt-2 text-xs font-semibold text-emerald-800">CV sélectionné : {registrationCv.name}</p>
                      )}
                      {registrationCvError && <p className="mt-2 text-xs font-medium text-rose-700" role="alert">{registrationCvError}</p>}
                    </div>
                  )}
                </div>
              )}
            </fieldset>

            {/* Portrait humain obligatoire */}
            <fieldset className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
              <legend className="px-1 text-sm font-bold text-slate-800">Évaluation déjà effectuée ?</legend>
              <p className="mt-1 text-xs leading-5 text-slate-600">Avez-vous déjà reçu une évaluation de 3M TRAVEL AGENCY par e-mail ou directement en agence ?</p>
              <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Évaluation déjà effectuée">
                {([
                  ["yes", "Oui, reçue par e-mail ou en agence"],
                  ["no", "Non, à effectuer"],
                ] as const).map(([value, label]) => {
                  const selected = form.evaluationAlreadyCompleted === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setForm((current) => ({ ...current, evaluationAlreadyCompleted: value }))}
                      disabled={registerMutation.isPending || isUploadingPortrait || showSuccessAnimation}
                      className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${selected ? "border-blue-700 bg-blue-700 text-white" : "border-blue-200 bg-white text-blue-800 hover:bg-blue-100"}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {form.evaluationAlreadyCompleted === "yes" ? <p className="mt-3 text-xs font-medium text-amber-800">Votre évaluation sera déclarée dans votre espace, puis vérifiée manuellement par notre équipe avant toute mise à jour officielle du dossier.</p> : <p className="mt-3 text-xs font-medium text-blue-900">Après l’activation de votre compte, l’évaluation guidée correspondant à votre projet s’ouvrira directement.</p>}
            </fieldset>

            {/* Portrait humain obligatoire */}
            <PortraitCapture
              disabled={registerMutation.isPending || isUploadingPortrait || showSuccessAnimation}
              onVerified={setPortrait}
            />
            <label className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-sm text-slate-700" data-testid="portrait-consent">
              <input
                type="checkbox"
                className="mt-1"
                checked={portraitConsent}
                onChange={(event) => setPortraitConsent(event.target.checked)}
                disabled={registerMutation.isPending || isUploadingPortrait || showSuccessAnimation}
                aria-describedby="portrait-consent-help"
              />
              <span id="portrait-consent-help">
                J’accepte que mon portrait soit collecté pour vérifier mon identité, sécuriser mon espace candidat et, uniquement avec mon accord ultérieur, préparer un profil anonymisé destiné à des organisations vérifiées.
                Conservation : pendant le traitement du dossier, puis jusqu’à 5 ans après clôture (voir la{" "}
                <Link href="/politique-confidentialite" className="font-semibold text-blue-700 underline underline-offset-2">
                  politique de confidentialité
                </Link>
                ). Le portrait n’est pas publié ni partagé automatiquement.
              </span>
            </label>

            {/* Bouton */}
            <motion.div
              initial={{ opacity: 1 }}
              animate={{ opacity: showSuccessAnimation ? 0 : 1 }}
              transition={{ duration: 0.3 }}
            >
              <Button
                type="submit"
                disabled={registerMutation.isPending || duplicatePreflightMutation.isPending || isUploadingPortrait || showSuccessAnimation}
                aria-describedby="registration-submit-help"
                className="h-12 w-full bg-[#0a2b5c] hover:bg-[#061a36] text-white font-bold rounded-xl transition-all active:scale-[0.98] mt-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {registerMutation.isPending || duplicatePreflightMutation.isPending || isUploadingPortrait ? (
                  <span className="flex items-center justify-center gap-2" role="status" aria-live="polite" aria-atomic="true">
                    <motion.span
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                      aria-hidden="true"
                    >
                      <Loader className="w-4 h-4" />
                    </motion.span>
                    <motion.span
                      animate={{ opacity: [0.55, 1, 0.55] }}
                      transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
                    >{duplicatePreflightMutation.isPending ? "Vérification des doublons..." : isUploadingPortrait ? "Vérification et envoi du portrait..." : "Création de votre espace en cours..."}</motion.span>
                  </span>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    <UserPlus className="w-4 h-4" /> Inscription <ArrowRight className="w-4 h-4" />
                  </span>
                )}
              </Button>
              {!registerMutation.isPending && !duplicatePreflightMutation.isPending && !isUploadingPortrait && !showSuccessAnimation && missingRegistrationRequirements.length > 0 && (
                <p id="registration-submit-help" className="mt-2 text-center text-xs text-slate-600" aria-live="polite">
                  Pour continuer, renseignez {missingRegistrationRequirements.join(", ")}.
                </p>
              )}
              <AnimatePresence initial={false}>
                {(registerMutation.isPending || isUploadingPortrait) && (
                  <motion.div
                    initial={{ opacity: 0, scaleX: 0.7 }}
                    animate={{ opacity: 1, scaleX: 1 }}
                    exit={{ opacity: 0, scaleX: 0.7 }}
                    transition={{ duration: 0.2 }}
                    className="mt-2 h-1 origin-left overflow-hidden rounded-full bg-blue-100"
                    role="progressbar"
                    aria-label="Création du compte en cours"
                    aria-valuetext={isUploadingPortrait ? "Vérification du portrait et envoi en cours" : "Création de l’espace client en cours"}
                  >
                    <motion.div
                      className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#7CB9E8] via-[#2563EB] to-[#1E3A8A]"
                      animate={{ x: ["-120%", "280%"] }}
                      transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
              {(registerMutation.isPending || isUploadingPortrait) && <p className="mt-2 text-center text-xs text-slate-500" aria-live="polite">Veuillez patienter sans actualiser la page.</p>}
            </motion.div>

            {/* Séparateur */}
            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-gray-200" />
              <span className="text-xs text-gray-600 font-medium">OU</span>
              <div className="flex-1 h-px bg-gray-200" />
            </div>

            {/* Connexion Google — Facebook retiré tant qu’il n’est pas ouvert */}
            <div className="group relative">
              <button
                type="button"
                disabled={!googleOAuthConfigured || isGoogleRedirecting}
                aria-describedby={!googleOAuthConfigured ? "register-google-coming-soon" : undefined}
                aria-busy={isGoogleRedirecting}
                onClick={handleGoogleRegister}
                className={`h-11 w-full flex items-center justify-center gap-2 px-4 border rounded-lg text-sm font-medium transition-colors ${googleOAuthConfigured ? "border-gray-300 text-gray-700 hover:bg-gray-50" : "border-gray-200 text-gray-500 opacity-60 cursor-not-allowed"}`}
              >
                {isGoogleRedirecting ? <Loader className="w-4 h-4 animate-spin" aria-hidden="true" /> : <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>}
                {isGoogleRedirecting ? "Redirection Google..." : "Continuer avec Google"}
              </button>
              {!googleOAuthConfigured && <span id="register-google-coming-soon" role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-10 mt-2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">Bientôt disponible</span>}
            </div>
          </form>

          {/* Animation de succès */}
          <AnimatePresence>
            {showSuccessAnimation && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-6 backdrop-blur-sm"
                role="status"
                aria-live="polite"
              >
                <motion.div
                  initial={{ opacity: 0, y: 16, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                  className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-2xl"
                >
                  <motion.div
                    initial={{ scale: 0.65, rotate: -12 }}
                    animate={{ scale: [0.65, 1.12, 1], rotate: [-12, 4, 0] }}
                    transition={{ duration: 0.55, ease: [0.23, 1, 0.32, 1] }}
                    className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50"
                  >
                    <CheckCircle className="h-12 w-12 text-emerald-600" />
                  </motion.div>
                  <motion.h2 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }} className="mt-5 text-xl font-bold text-slate-900">Compte créé avec succès</motion.h2>
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.28 }} className="mt-2 text-sm leading-6 text-slate-600">Votre espace personnel est prêt. Confirmez votre adresse e-mail pour y accéder en toute sécurité.</motion.p>
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.38 }} className="mt-5 flex items-center justify-center gap-2 text-xs font-semibold text-blue-700">
                    <Loader className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Redirection vers la confirmation e-mail…
                  </motion.div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-6 text-center">
            <p className="text-sm text-gray-500">
              Déjà un compte ?{" "}
              <Link href="/login" className="text-[#2563EB] font-semibold hover:underline">
                Se connecter
              </Link>
            </p>
            <p className="text-xs text-gray-600 mt-3">
              <Link href="/" className="hover:underline">← Retour à l'accueil</Link>
            </p>
          </div>
        </motion.div>
      </div>
    </main>
  );
}
