import { useState, useRef } from "react";
import { shrinkImageForUpload } from "@/lib/shrinkImage";
import { Camera, CheckCircle2, Loader, RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { verifyHumanPortrait } from "@/lib/portraitVerification";

interface Props {
  fullName: string;
  avatarUrl?: string | null;
  size?: "md" | "lg";
  editable?: boolean;
  onUpdated?: (url: string, meta?: { passportPhotoDeposited?: boolean }) => void;
  email?: string;
  /** Dossier visa travail actif : dépôt obligatoire, remplace la photo de profil. */
  passportPhotoRequired?: boolean;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "?";
}

/** Messages Zod / tRPC parfois renvoyés en JSON brut — on affiche la première anomalie lisible. */
function uploadErrorMessage(error: unknown): string {
  const message = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : "";
  if (!message) return "Erreur lors de la mise à jour de la photo.";
  if (message.trim().startsWith("[")) {
    try {
      const issues = JSON.parse(message) as Array<{ path?: Array<string | number>; message?: string }>;
      const first = issues[0];
      if (first?.message) {
        const field = (first.path ?? []).join(".");
        if (field.includes("avatarUrl") || field.includes("portraitVerificationToken")) {
          return first.message;
        }
        return first.message;
      }
    } catch {
      // message non JSON
    }
  }
  if (/invalid_format|too_big|too_small/i.test(message)) {
    return "La photo n’a pas pu être enregistrée. Reprenez une photo type passeport puis réessayez.";
  }
  return message;
}

/** E-mail du compte connecté (enregistré à la connexion) : repli quand le composant parent ne le fournit pas. */
function storedCandidateEmail(): string {
  try {
    const info = JSON.parse(localStorage.getItem("3m_candidate_info") ?? "{}") as { email?: string };
    return typeof info.email === "string" ? info.email : "";
  } catch {
    return "";
  }
}

export default function CandidateAvatar({
  fullName,
  avatarUrl,
  size = "lg",
  editable = false,
  onUpdated,
  email,
  passportPhotoRequired = false,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [successHint, setSuccessHint] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const updateAvatarMutation = trpc.candidate.updateAvatar.useMutation();
  const utils = trpc.useUtils();

  const dimension = size === "lg" ? "w-24 h-24 text-2xl" : "w-12 h-12 text-sm";
  const actionLabel = passportPhotoRequired ? "Déposer ma photo type passeport" : "Reprendre ma photo";
  const ariaLabel = passportPhotoRequired ? "Déposer une photo type passeport" : "Reprendre la photo de profil";

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      setError("Merci de choisir une image.");
      return;
    }
    if (picked.size > 40 * 1024 * 1024) {
      setError("Cette image est trop lourde (40 Mo maximum).");
      return;
    }
    setError("");
    setSuccessHint("");
    // Photo de téléphone : réduite avant l'envoi (le serveur refuse au-delà de 5 Mo).
    const file = await shrinkImageForUpload(picked);
    const accountEmail = email || storedCandidateEmail();
    if (!accountEmail) {
      setError("Impossible de retrouver l'adresse e-mail de votre compte. Reconnectez-vous puis réessayez.");
      return;
    }
    setUploading(true);
    setError("Analyse du portrait en cours…");
    try {
      const verification = await verifyHumanPortrait(file);
      if (!verification.accepted) throw new Error(verification.reason);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("fileType", "photo_identite");
      formData.append("email", accountEmail.trim().toLowerCase());
      formData.append("captureMethod", "gallery");

      const res = await fetch("/api/candidate/upload-public", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.fileUrl !== "string" || typeof data.portraitVerificationToken !== "string") {
        throw new Error(data.error || "Échec de l'envoi sécurisé de la photo.");
      }

      const result = await updateAvatarMutation.mutateAsync({
        avatarUrl: data.fileUrl,
        portraitVerificationToken: data.portraitVerificationToken,
      });
      setError("");
      const deposited = Boolean((result as { passportPhotoDeposited?: boolean }).passportPhotoDeposited);
      setSuccessHint(
        deposited || passportPhotoRequired
          ? "Photo type passeport enregistrée — elle remplace votre photo de profil."
          : "Portrait enregistré",
      );
      await Promise.all([
        utils.candidate.getProfile.invalidate(),
        utils.candidate.getClientDashboardSummary.invalidate(),
      ]);
      onUpdated?.(result.avatarUrl, { passportPhotoDeposited: deposited });
    } catch (err: unknown) {
      setError(uploadErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="relative inline-block">
      <div
        className={`${dimension} rounded-full overflow-hidden bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold ring-4 shadow-md ${
          passportPhotoRequired ? "ring-amber-300" : "ring-white"
        }`}
        data-testid="candidate-avatar"
        data-passport-required={passportPhotoRequired ? "true" : "false"}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt={fullName} className="w-full h-full object-cover" />
        ) : (
          <span>{getInitials(fullName)}</span>
        )}
      </div>

      {editable && (
        <>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            aria-label={ariaLabel}
            className={`absolute bottom-0 right-0 text-white rounded-full w-8 h-8 flex items-center justify-center shadow-md transition-colors ${
              passportPhotoRequired ? "bg-amber-600 hover:bg-amber-700" : "bg-blue-600 hover:bg-blue-700"
            }`}
            data-testid="candidate-avatar-upload"
          >
            {uploading ? <Loader className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
          </button>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={handleFileSelect} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className={`mt-2 inline-flex items-center gap-1 text-xs font-semibold hover:underline disabled:cursor-wait disabled:opacity-60 ${
              passportPhotoRequired ? "text-amber-800" : "text-blue-700"
            }`}
            data-testid="candidate-avatar-upload-label"
          >
            {uploading ? <Loader className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {uploading ? "Vérification en cours…" : actionLabel}
          </button>
          {!uploading && !error && (successHint || avatarUrl) && (
            <span className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              {successHint || "Portrait enregistré"}
            </span>
          )}
        </>
      )}

      {error && <p className="mt-1 max-w-56 text-xs leading-relaxed text-red-600" role="status" aria-live="polite">{error}</p>}
    </div>
  );
}
