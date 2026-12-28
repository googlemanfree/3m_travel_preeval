import { useState, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { CountrySelect } from "@/components/CountryPicker";
import { PortraitCapture, type PortraitCaptureResult } from "@/components/PortraitCapture";
import { getCandidateToken } from "@/hooks/useCandidateAuth";
import { resolveCandidateReturnPath } from "@/lib/candidateRedirect";
import { StepEscales } from "@/components/StepEscales";
import { stepSlide } from "@/lib/motionTokens";
import "@/styles/carnetSerie25.css";
import "@/styles/carnetSerie36.css";
import "@/styles/carnetSerie41.css";


const VISA_TYPES = [
  { value: "travail", label: "Visa de travail" },
  { value: "etudes", label: "Visa d'études" },
  { value: "residence", label: "Résidence permanente" },
  { value: "visiteur", label: "Visa de visiteur" },
  { value: "autre", label: "Autre" },
];
const STEP_LABELS = ["Pays", "Visa", "Métier", "Portrait"] as const;
const nextButton = "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] px-4 text-base font-bold text-white hover:bg-[#071a36] disabled:cursor-not-allowed disabled:opacity-60";
const backButton = "desk-line-action min-h-12 justify-center";

export default function CompleteProfile() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const [step, setStep] = useState(1);
  /** 1 = avance, -1 = retour : l'étape arrive du bon côté. */
  const [direction, setDirection] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarCaptureMethod, setAvatarCaptureMethod] = useState<PortraitCaptureResult["method"]>("gallery");
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [formData, setFormData] = useState({
    destination: "",
    visaType: "",
    occupation: "",
    avatarUrl: "",
  });

  // Récupérer l'email depuis les paramètres d'URL
  const params = new URLSearchParams(search);
  // E-mail : lien de connexion, sinon compte connecté, sinon e-mail saisi à l'inscription. Sans lui le portrait ne pouvait pas être enregistré.
  const email = (() => {
    const fromUrl = params.get("email")?.trim();
    if (fromUrl) return fromUrl;
    try {
      const info = JSON.parse(localStorage.getItem("3m_candidate_info") ?? "{}") as { email?: string };
      return info.email || localStorage.getItem("registrationEmail") || "";
    } catch {
      return "";
    }
  })();
  const from = params.get("from");
  // Un candidat déjà connecté qui arrive ici finalise son espace : ce n'est pas une inscription.
  const isSignedIn = Boolean(getCandidateToken());
  const returnPath = from ? resolveCandidateReturnPath(from) : "/mon-espace";

  useEffect(() => {
    // Récupère le portrait déjà validé à l'inscription. Sans compte ni session, on renvoie vers la CONNEXION, jamais vers l'inscription.
    const candidateId = localStorage.getItem("candidateId");
    const storedAvatarUrl = sessionStorage.getItem("registrationAvatarUrl");
    if (!isSignedIn && (!candidateId || !email)) {
      navigate("/login");
      return;
    }
    if (storedAvatarUrl) {
      setFormData((previous) => ({ ...previous, avatarUrl: storedAvatarUrl }));
      setAvatarPreview(storedAvatarUrl);
    }
  }, [email, isSignedIn, navigate]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSelectChange = (name: string, value: string) => {
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleContinue = () => {
    // L’étape 4 contient le portrait obligatoire : elle doit être affichée
    // avant de tenter l’enregistrement final du profil.
    if (step < 4) {
      setDirection(1);
      setStep(step + 1);
    } else {
      handleComplete();
    }
  };

  const goBack = () => {
    setDirection(-1);
    setStep((current) => Math.max(1, current - 1));
  };

  const updateAvatarMutation = trpc.candidate.updateAvatar.useMutation();

  const updateProfileMutation = trpc.candidate.updateProfile.useMutation({
    onSuccess: () => {
      setIsLoading(false);
      localStorage.removeItem("candidateId");
      if (isSignedIn) {
        toast.success("Votre espace est activé.");
        navigate(returnPath);
      } else {
        toast.success("Profil complété et photo de profil enregistrée ! Veuillez vous connecter.");
        navigate("/login");
      }
    },
    onError: (err) => {
      setIsLoading(false);
      toast.error(err.message || "Erreur lors de la mise à jour du profil.");
    },
  });

  const handlePortraitVerified = (result: PortraitCaptureResult) => {
    const { file, preview, method } = result;
    setAvatarCaptureMethod(method);
    setAvatarFile(file);
    setAvatarPreview(preview);
    toast.success("Portrait vérifié. Vous pouvez maintenant activer votre espace.");
  };

  const handleComplete = async () => {
    if (!avatarFile && !formData.avatarUrl) {
      toast.error("La photo de profil est obligatoire pour continuer.");
      return;
    }

    setIsLoading(true);
    let finalAvatarUrl = formData.avatarUrl;
    let portraitVerificationToken: string | null = null;

    if (avatarFile) {
      try {
        setIsUploadingAvatar(true);
        const uploadForm = new FormData();
        uploadForm.append("file", avatarFile);
        uploadForm.append("fileType", "photo_identite");
        uploadForm.append("email", email.trim().toLowerCase());
        uploadForm.append("captureMethod", avatarCaptureMethod);
        const token = getCandidateToken();
        const response = await fetch("/api/candidate/upload-public", { method: "POST", body: uploadForm, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || typeof result.fileUrl !== "string" || typeof result.portraitVerificationToken !== "string") {
          throw new Error(result.error || "Échec de l’upload sécurisé de la photo de profil.");
        }
        finalAvatarUrl = result.fileUrl;
        portraitVerificationToken = result.portraitVerificationToken;
      } catch (err) {
        console.error("Avatar upload error:", err);
        toast.error(err instanceof Error ? err.message : "Erreur lors de l'envoi de la photo de profil.");
        setIsLoading(false);
        setIsUploadingAvatar(false);
        return;
      } finally {
        setIsUploadingAvatar(false);
      }
    }

    if (portraitVerificationToken && finalAvatarUrl) {
      try {
        await updateAvatarMutation.mutateAsync({
          avatarUrl: finalAvatarUrl,
          portraitVerificationToken,
        });
      } catch (error) {
        setIsLoading(false);
        toast.error(error instanceof Error ? error.message : "Le portrait n’a pas pu être enregistré.");
        return;
      }
    }

    updateProfileMutation.mutate({
      preferredDestinations: [formData.destination],
      visaType: formData.visaType,
      employmentStatus: formData.occupation,
      ...(portraitVerificationToken && finalAvatarUrl ? { avatarUrl: finalAvatarUrl } : {}),
    });
  };

  const submitStep = (event: React.FormEvent) => {
    event.preventDefault();
    handleContinue();
  };
  const canContinue = step === 1 ? Boolean(formData.destination) : step === 2 ? Boolean(formData.visaType) : step === 3 ? Boolean(formData.occupation.trim()) : Boolean(avatarFile || formData.avatarUrl);

  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-3m-chart px-4 py-10">
      <div className="boarding-pass max-w-md">
        <div className="boarding-pass__stub">
          <p className="boarding-pass__code"><span>Étape</span> {step} <span>sur 4</span></p>
          <h1 className="boarding-pass__title">Finalisez votre espace</h1>
        </div>
        <form onSubmit={submitStep} className="overflow-hidden px-5 py-6 sm:px-8" noValidate>
        {isSignedIn && (
          <div role="status" data-testid="complete-profile-signed-in" className="mb-6 border-l-[3px] border-emerald-800 pl-3 text-sm leading-6 text-slate-800">
            <p className="font-bold">Vous êtes connecté{email ? ` avec ${email}` : ""}.</p>
            <p className="mt-1">Il reste une dernière étape pour activer votre espace : un portrait vérifié est obligatoire. Ce n’est pas une nouvelle inscription.</p>
          </div>
        )}
        <StepEscales steps={STEP_LABELS} current={step} label="Étapes du profil" className="mb-8" testId="complete-profile-steps" />

        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div key={step} custom={direction} variants={stepSlide} initial="enter" animate="center" exit="exit">
            {step === 1 && (
              <>
                <h2 className="text-2xl font-semibold text-[#0a2b5c]">Où souhaitez-vous aller ?</h2>
                <Label htmlFor="destination" className="mb-2 mt-5 block font-semibold text-slate-800">Pays de destination</Label>
                <CountrySelect id="destination" ariaLabel="Pays de destination" placeholder="Choisir une destination…" value={formData.destination} onChange={(country) => handleSelectChange("destination", country)} />
              </>
            )}

            {step === 2 && (
              <>
                <h2 className="text-2xl font-semibold text-[#0a2b5c]">Pour quel projet ?</h2>
                <Label htmlFor="visaType" className="mb-2 mt-5 block font-semibold text-slate-800">Type de visa</Label>
                <Select value={formData.visaType} onValueChange={(value) => handleSelectChange("visaType", value)}>
                  <SelectTrigger id="visaType" className="min-h-11 w-full">
                    <SelectValue placeholder="Choisir un type de visa…" />
                  </SelectTrigger>
                  <SelectContent>
                    {VISA_TYPES.map((visa) => (
                      <SelectItem key={visa.value} value={visa.value}>{visa.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}

            {step === 3 && (
              <>
                <h2 className="text-2xl font-semibold text-[#0a2b5c]">Que faites-vous aujourd’hui ?</h2>
                <Label htmlFor="occupation" className="mb-2 mt-5 block font-semibold text-slate-800">Profession actuelle</Label>
                <Input id="occupation" name="occupation" type="text" autoComplete="organization-title" maxLength={100} placeholder="Ex: Ingénieur, Infirmier, etc." value={formData.occupation} onChange={handleInputChange} className="min-h-11 w-full text-base" />
              </>
            )}

            {/* Étape 4: Photo de profil obligatoire */}
            {step === 4 && (
              <>
                <div className="mb-5 flex items-center gap-4">
                  {avatarPreview ? <img src={avatarPreview} alt="Aperçu de votre portrait" className="h-20 w-20 shrink-0 rounded-lg border border-[#10233f]/20 object-cover" /> : null}
                  <div>
                    <h2 className="text-2xl font-semibold text-[#0a2b5c]">Votre portrait</h2>
                    <p className="mt-1 text-sm leading-6 text-slate-700">Il est obligatoire et permet à votre conseiller de vous identifier.</p>
                  </div>
                </div>
            <div className="space-y-4" data-testid="complete-profile-portrait-action">
              {!avatarFile && !formData.avatarUrl && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
                  <p className="font-bold">Action requise pour continuer</p>
                  <p className="mt-1 leading-5">Prenez une photo de votre visage avec la caméra ou choisissez une image depuis votre téléphone. Le contrôle se fait avant l’envoi sécurisé.</p>
                </div>
              )}
              {formData.avatarUrl && !avatarFile && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">
                  <p className="font-semibold">Portrait déjà enregistré</p>
                  <p className="mt-1 text-xs leading-5">Vous pouvez continuer ou reprendre une photo si vous souhaitez la remplacer.</p>
                </div>
              )}
              <PortraitCapture
                disabled={isLoading || isUploadingAvatar}
                onVerified={handlePortraitVerified}
              />
              {avatarFile && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800" role="status">
                  ✓ {avatarFile.name} prêt pour l’activation
                </div>
              )}
            </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="mt-7 flex gap-3">
          {step > 1 ? <button type="button" onClick={goBack} disabled={isLoading} className={backButton}>Retour</button> : null}
          <button type="submit" disabled={!canContinue || isLoading} aria-busy={isLoading} className={nextButton}>
            {isLoading ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />Enregistrement…</> : step < 4 ? <>Continuer<ArrowRight className="h-5 w-5" aria-hidden="true" /></> : "Valider et terminer"}
          </button>
        </div>
        <p className="mt-6 border-t border-dashed border-[#10233f]/25 pt-4 text-xs leading-5 text-slate-600">Vous pourrez modifier ces informations dans votre profil.</p>
        </form>
      </div>
    </main>
  );
}
