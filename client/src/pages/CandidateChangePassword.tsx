import { useState } from "react";
import { useLocation } from "wouter";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { resolveCandidateReturnPath } from "@/lib/candidateRedirect";

const LOGO_URL = "/logo-3m.webp";

/** Page affichée après un mot de passe provisoire donné par l'agence : le candidat choisit le sien avant d'entrer dans son espace. */
export default function CandidateChangePassword() {
  const [, navigate] = useLocation();
  const from = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("from") : null;
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const hasSession = typeof window !== "undefined" && Boolean(localStorage.getItem("3m_candidate_token"));

  const mutation = trpc.candidate.changePassword.useMutation({
    onSuccess: () => {
      try { localStorage.removeItem("3m_candidate_must_change_password"); } catch { /* stockage indisponible */ }
      toast.success("Votre mot de passe est enregistré.");
      navigate(resolveCandidateReturnPath(from));
    },
    onError: (error) => toast.error(error.message),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) { toast.error("Le mot de passe doit contenir au moins 8 caractères."); return; }
    if (!/[A-Z]/.test(password) || !/[0-9]/.test(password)) { toast.error("Le mot de passe doit contenir une majuscule et un chiffre."); return; }
    if (password !== confirm) { toast.error("Les mots de passe ne correspondent pas."); return; }
    mutation.mutate({ currentPassword: current, newPassword: password });
  }

  if (!hasSession) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4" style={{ background: "linear-gradient(135deg, #0f2460 0%, #1e3a8a 100%)" }}>
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center">
          <h1 className="mb-2 text-xl font-bold text-gray-900">Connexion nécessaire</h1>
          <p className="mb-6 text-sm text-gray-500">Connectez-vous avec le mot de passe provisoire reçu de l'agence pour en choisir un nouveau.</p>
          <Button className="w-full" onClick={() => navigate("/login")}>Aller à la connexion</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4" style={{ background: "linear-gradient(135deg, #0f2460 0%, #1e3a8a 50%, #2563eb 100%)" }} data-testid="candidate-change-password">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-gray-100 px-8 pb-6 pt-8 text-center">
          <img src={LOGO_URL} alt="3M TRAVEL AGENCY" className="mx-auto mb-4 h-14 w-14 rounded-full bg-white object-contain" />
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-blue-100"><Lock className="h-7 w-7 text-blue-600" /></div>
          <h1 className="text-2xl font-bold text-gray-900">Choisissez votre mot de passe</h1>
          <p className="mt-2 text-sm text-gray-500">Vous êtes entré avec un mot de passe provisoire donné par l'agence. Pour la sécurité de votre dossier, choisissez-en un que vous seul connaissez.</p>
        </div>
        <form onSubmit={submit} className="space-y-4 px-8 py-6">
          <div>
            <Label htmlFor="current-password">Mot de passe provisoire</Label>
            <Input id="current-password" type={show ? "text" : "password"} autoComplete="current-password" className="mt-1" value={current} onChange={(event) => setCurrent(event.target.value)} required />
          </div>
          <div>
            <Label htmlFor="new-password">Nouveau mot de passe</Label>
            <div className="relative mt-1">
              <Input id="new-password" type={show ? "text" : "password"} autoComplete="new-password" className="pr-10" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" aria-label={show ? "Masquer les mots de passe" : "Afficher les mots de passe"} onClick={() => setShow((value) => !value)}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-500">8 caractères minimum, avec une majuscule et un chiffre.</p>
          </div>
          <div>
            <Label htmlFor="confirm-password">Confirmer le nouveau mot de passe</Label>
            <Input id="confirm-password" type={show ? "text" : "password"} autoComplete="new-password" className="mt-1" value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
          </div>
          <Button type="submit" className="w-full" disabled={mutation.isPending}>{mutation.isPending ? "Enregistrement…" : "Enregistrer mon mot de passe"}</Button>
        </form>
      </div>
    </main>
  );
}
