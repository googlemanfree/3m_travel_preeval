import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { Eye, EyeOff, LogIn, Mail, Lock, ArrowRight, Shield, X, BriefcaseBusiness, Building2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useResendCooldown } from "@/hooks/useResendCooldown";
import { usePasswordStrength } from "@/hooks/usePasswordStrength";
import { resolveCandidateReturnPath } from "@/lib/candidateRedirect";
import { useLanguage } from "@/contexts/LanguageContext";
import { CORRIDOR_ROUTES } from "@shared/talentCorridor";
import { setPageSeo } from "@/lib/pageSeo";
import { toast } from "sonner";

const LOGO_URL = "/logo-3m.webp";

function parsePreferredDestinations(raw: unknown): string[] | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string" && value.length > 0) : null;
  } catch {
    return null;
  }
}

export default function Login() {
  const [location, navigate] = useLocation();
  const { login } = useCandidateAuth();
  const { language } = useLanguage();
  const t = (fr: string, en: string) => language === "en" ? en : fr;
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showResendModal, setShowResendModal] = useState(false);
  const [resendEmail, setResendEmail] = useState("");
  const [resendSentTo, setResendSentTo] = useState<string | null>(null);
  const resendCooldown = useResendCooldown(resendEmail.trim() ? `verification:${resendEmail.trim().toLowerCase()}` : "");
  const [showForgotPasswordModal, setShowForgotPasswordModal] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const [modalAnnouncement, setModalAnnouncement] = useState("");
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const passwordStrength = usePasswordStrength(password, language);
  const closeResendModal = () => {
    setShowResendModal(false);
    setModalAnnouncement(t("Fenêtre de renvoi d’email fermée.", "Verification email dialog closed."));
  };
  const closeForgotPasswordModal = () => {
    setShowForgotPasswordModal(false);
    setModalAnnouncement(t("Fenêtre de réinitialisation du mot de passe fermée.", "Password reset dialog closed."));
  };
  const resendDialogRef = useFocusTrap(showResendModal, closeResendModal);
  const forgotDialogRef = useFocusTrap(showForgotPasswordModal, closeForgotPasswordModal);

  // Message d'avertissement si redirigé depuis une page protégée
  // Wouter retourne parfois uniquement le chemin. Lire la recherche native
  // garantit de conserver le dossier transmis par un lien e-mail.
  const queryString = typeof window !== "undefined"
    ? window.location.search
    : location.split("?")[1] ?? "";
  const params = new URLSearchParams(queryString);
  const redirected = params.get("redirect") === "1";
  const from = params.get("from") ?? "";
  const googleOAuthCallback = params.get("oauth") === "google";
  const googleOAuthError = params.get("oauth_error") === "google" || params.get("oauth_error") === "google_unavailable";
  const googleOAuthConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  type LoginResult = { token: string; mustChangePassword?: boolean; candidate: { id: number; fullName: string; email: string; avatarVerificationStatus?: string; preferredDestinations?: unknown; requiresPortrait?: boolean } };
  // Fin de connexion commune au mot de passe et au code : session enregistrée, puis portrait, changement de mot de passe ou espace.
  const completeLogin = (data: LoginResult) => {
      sessionStorage.removeItem("3m_candidate_token");
      sessionStorage.removeItem("3m_candidate_info");
      sessionStorage.removeItem("3m_candidate_session_expires_at");
      const storage = localStorage;
      const sessionExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
      storage.setItem("3m_candidate_token", data.token);
      storage.setItem("3m_candidate_session_expires_at", String(sessionExpiresAt));
      const candidateData = data.candidate as typeof data.candidate & { emailVerified?: boolean };
      storage.setItem("3m_candidate_info", JSON.stringify({
        id: candidateData.id,
        fullName: candidateData.fullName,
        email: candidateData.email,
        emailVerified: candidateData.emailVerified ?? true,
      }));
      login(data.token, {
        id: candidateData.id,
        fullName: candidateData.fullName,
        email: candidateData.email,
        emailVerified: candidateData.emailVerified ?? true,
        preferredDestinations: parsePreferredDestinations((candidateData as any).preferredDestinations),
      });
      // Mot de passe provisoire donné par l'agence : le candidat en choisit un nouveau avant d'entrer dans son espace.
      try {
        if ((data as { mustChangePassword?: boolean }).mustChangePassword) localStorage.setItem("3m_candidate_must_change_password", "1");
        else localStorage.removeItem("3m_candidate_must_change_password");
      } catch { /* stockage indisponible : le serveur reste la référence */ }
      if ((data as { mustChangePassword?: boolean }).mustChangePassword) {
        toast.info("Choisissez maintenant votre propre mot de passe.");
        navigate(`/changer-mot-de-passe${from ? `?from=${encodeURIComponent(from)}` : ""}`);
        return;
      }
      const candidateWithPortrait = data.candidate as typeof data.candidate & { avatarVerificationStatus?: string };
      if (candidateWithPortrait.avatarVerificationStatus !== "verified") {
        localStorage.setItem("candidateId", String(candidateData.id));
        toast.info("Un portrait humain vérifié est nécessaire pour activer votre espace.");
        navigate(`/complete-profile?email=${encodeURIComponent(candidateData.email)}${from ? `&from=${encodeURIComponent(from)}` : ""}`);
        return;
      }
      toast.success(`Bienvenue, ${data.candidate.fullName} !`);
      navigate(resolveCandidateReturnPath(from));
  };

  const loginMutation = trpc.candidate.login.useMutation({
    onSuccess: completeLogin,
    onError: (err) => {
      if (err.message === "EMAIL_VERIFICATION_REQUIRED") {
        setResendEmail(email);
        setShowResendModal(true);
        toast.error("Veuillez activer votre compte avec le lien reçu par e-mail avant de vous connecter.", { duration: 6000 });
      } else {
        toast.error(err.message);
      }
    },
  });

  // Connexion par code à 6 chiffres (e-mail ou WhatsApp), sans mot de passe.
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeRequestedFor, setCodeRequestedFor] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const requestCodeMutation = trpc.candidate.requestLoginCode.useMutation({
    onSuccess: (_data, variables) => {
      setCodeRequestedFor(variables && typeof variables === "object" ? variables.email : null);
      setCode("");
      toast.success(t("Si ce compte existe, un code vient d’être envoyé.", "If this account exists, a code has just been sent."), { description: t("Il est valable 10 minutes.", "It is valid for 10 minutes.") });
    },
    onError: (err) => toast.error(err.message),
  });
  const codeLoginMutation = trpc.candidate.loginWithCode.useMutation({
    onSuccess: completeLogin,
    onError: (err) => toast.error(err.message),
  });
  const cleanEmail = email.trim().toLowerCase();
  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

  const resendVerificationMutation = trpc.candidate.resendVerificationEmail.useMutation({
    onSuccess: (data) => {
      // La fenêtre reste ouverte : le candidat voit l'état de l'envoi, le délai avant un nouvel essai et les vérifications utiles.
      toast.success(t("Demande envoyée. Utilisez le dernier e-mail reçu et regardez aussi vos spams.", "Request sent. Use the latest email you receive and check your spam folder too."));
      setResendSentTo(resendEmail.trim());
      resendCooldown.markSent((data as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds);
    },
    onError: (err) => {
      toast.error(/trop de demandes/i.test(err.message) ? err.message : t("L’e-mail n’a pas pu partir pour le moment. Réessayez dans un instant.", "The email could not be sent right now. Please try again shortly."));
    },
  });

  const consumeGoogleOAuthMutation = trpc.candidate.consumeGoogleOAuth.useMutation({
    onSuccess: (data) => {
      sessionStorage.removeItem("3m_candidate_token");
      sessionStorage.removeItem("3m_candidate_info");
      sessionStorage.removeItem("3m_candidate_session_expires_at");
      const storage = localStorage;
      const sessionExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
      storage.setItem("3m_candidate_token", data.token);
      storage.setItem("3m_candidate_session_expires_at", String(sessionExpiresAt));
      storage.setItem("3m_candidate_info", JSON.stringify({
        id: data.candidate.id,
        fullName: data.candidate.fullName,
        email: data.candidate.email,
        emailVerified: true,
      }));
      login(data.token, {
        id: data.candidate.id,
        fullName: data.candidate.fullName,
        email: data.candidate.email,
        emailVerified: true,
      });
      if (data.candidate.requiresPortrait) {
        localStorage.setItem("candidateId", String(data.candidate.id));
        toast.info("Ajoutez maintenant votre portrait pour finaliser votre espace candidat.");
        navigate(`/complete-profile?email=${encodeURIComponent(data.candidate.email)}${from ? `&from=${encodeURIComponent(from)}` : ""}`);
        return;
      }
      toast.success(`Bienvenue, ${data.candidate.fullName} !`);
      navigate(resolveCandidateReturnPath(from));
    },
    onError: () => {
      toast.error("La connexion Google a expiré. Veuillez réessayer.");
      navigate("/login", { replace: true });
    },
  });

  useEffect(() => {
    setPageSeo({
      title: t("Connexion | 3M TRAVEL AGENCY", "Sign in | 3M TRAVEL AGENCY"),
      description: t(
        "Connexion à l’espace candidat 3M TRAVEL AGENCY. Agences et employeurs : utilisez les liens vers votre portail.",
        "Sign in to the 3M TRAVEL AGENCY candidate space. Agencies and employers: use the links to your portal.",
      ),
    });
  }, [language]);

  useEffect(() => {
    if (googleOAuthCallback && !consumeGoogleOAuthMutation.isPending && !consumeGoogleOAuthMutation.isSuccess) {
      consumeGoogleOAuthMutation.mutate();
    }
  }, [googleOAuthCallback, consumeGoogleOAuthMutation]);

  useEffect(() => {
    if (googleOAuthError) {
      toast.error("Connexion Google indisponible ou annulée. Réessayez dans quelques instants.");
    }
  }, [googleOAuthError]);

  function handleGoogleLogin() {
    if (!googleOAuthConfigured) {
      toast.info("La connexion Google sera disponible prochainement.");
      return;
    }
    setIsGoogleRedirecting(true);
    toast.info("Redirection sécurisée vers Google…");
    window.setTimeout(() => window.location.assign("/api/auth/google/start"), 80);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Veuillez renseigner votre email et mot de passe.");
      return;
    }
    loginMutation.mutate({ email, password });
  }

  function handleResendVerification(e: React.FormEvent) {
    e.preventDefault();
    if (!resendEmail) {
      toast.error("Veuillez renseigner votre adresse email.");
      return;
    }
    resendVerificationMutation.mutate({ email: resendEmail });
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6" style={{ background: "linear-gradient(135deg, #0f2460 0%, #1e3a8a 50%, #2563eb 100%)" }}>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{modalAnnouncement}</p>
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Header coloré */}
        <div className="bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] p-8 text-center text-white">
          <img src={LOGO_URL} alt="3M TRAVEL AGENCY" className="mx-auto mb-4 h-16 w-16 rounded-full bg-white shadow-lg object-contain" />
          <h1 className="text-2xl font-black">{t("Connexion", "Sign in")}</h1>
          <p className="text-blue-200 text-sm mt-1">{t("Espace candidat — accédez à votre dossier", "Candidate space — access your case")}</p>
        </div>

        <nav className="mx-6 mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-label={t("Choisir votre espace", "Choose your space")} data-testid="login-profile-choice">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("Vous êtes…", "You are…")}</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            <li className="flex items-center gap-2 font-semibold text-[#1E3A8A]">
              <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("Candidat — formulaire ci-dessous", "Candidate — form below")}
            </li>
            <li>
              <a href={CORRIDOR_ROUTES.agenciesLogin} className="inline-flex items-center gap-2 font-semibold text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2">
                <BriefcaseBusiness className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("Agence de placement — se connecter", "Placement agency — sign in")}
              </a>
            </li>
            <li>
              <a href={CORRIDOR_ROUTES.employersLogin} className="inline-flex items-center gap-2 font-semibold text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2">
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("Employeur — se connecter", "Employer — sign in")}
              </a>
            </li>
          </ul>
        </nav>

        {/* Bandeau d'alerte si redirigé depuis une page protégée */}
        {redirected && (
          <div className="mx-6 mt-4 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
            <span className="text-amber-500 text-lg leading-none mt-0.5">🔒</span>
            <div>
              <p className="text-amber-800 text-sm font-semibold">{t("Accès réservé aux membres", "Members-only access")}</p>
              <p className="text-amber-700 text-xs mt-0.5">
                {t("Connectez-vous ou créez un compte gratuit pour accéder à ce contenu.", "Sign in or create a free account to access this content.")}
              </p>
            </div>
          </div>
        )}

        {/* Formulaire */}
        <div className="p-5 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5" aria-busy={loginMutation.isPending}>
            <div>
              <Label htmlFor="email" className="text-sm font-semibold text-gray-700">{t("Adresse e-mail", "Email address")}</Label>
              <div className="relative mt-1">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="email"
                  type="email"
                  placeholder={t("votre@email.com", "you@example.com")}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="h-12 pl-10"
                  autoComplete="email"
                  required
                  maxLength={320}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="password" className="text-sm font-semibold text-gray-700">{t("Mot de passe", "Password")}</Label>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="h-12 pl-10 pr-12"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                />
                <button
                  type="button"
                  aria-label={showPassword ? t("Masquer le mot de passe", "Hide password") : t("Afficher le mot de passe", "Show password")}
                  onClick={() => setShowPassword(v => !v)}
                  className="touch-target absolute right-1 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              
              {/* Indicateur de force du mot de passe */}
              {password && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="mt-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-600">{t("Robustesse du mot de passe", "Password strength")}</span>
                    <span className="text-xs font-bold">{passwordStrength.message}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                    <motion.div
                      className={`h-full ${passwordStrength.color} transition-all`}
                      initial={{ width: 0 }}
                      animate={{ width: `${passwordStrength.percentage}%` }}
                      transition={{ duration: 0.3 }}
                    />
                  </div>
                  {passwordStrength.recommendations.length > 0 && (
                    <div className="text-xs text-gray-600 space-y-1">
                      {passwordStrength.recommendations.map((rec, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <span className="text-amber-500 mt-0.5">•</span>
                          <span>{rec}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </div>

            <Button
              type="submit"
              disabled={loginMutation.isPending}
              className="h-12 w-full bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] hover:from-[#2563EB] hover:to-[#1E3A8A] text-white font-bold rounded-xl transition-all active:scale-[0.98]"
            >
              {loginMutation.isPending ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  {t("Connexion…", "Signing in…")}
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <LogIn className="w-4 h-4" /> {t("Se connecter", "Sign in")} <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </Button>
          </form>

          {/* Connexion sans mot de passe : un code reçu par e-mail ou WhatsApp */}
          <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/50 p-3" data-testid="login-with-code">
            {!codeOpen ? (
              <button type="button" className="w-full text-sm font-semibold text-blue-800 hover:underline" onClick={() => setCodeOpen(true)} data-testid="login-code-open">
                {t("Pas de mot de passe ? Recevoir un code de connexion", "No password? Get a sign-in code")}
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-700">{t("Saisissez votre e-mail ci-dessus, puis choisissez où recevoir votre code à 6 chiffres.", "Enter your email above, then choose where to receive your 6-digit code.")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={!emailLooksValid || requestCodeMutation.isPending} onClick={() => requestCodeMutation.mutate({ email: cleanEmail, channel: "email" })} data-testid="login-code-email">
                    {t("Recevoir par e-mail", "Send by email")}
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={!emailLooksValid || requestCodeMutation.isPending} onClick={() => requestCodeMutation.mutate({ email: cleanEmail, channel: "whatsapp" })} data-testid="login-code-whatsapp">
                    {t("Recevoir par WhatsApp", "Send by WhatsApp")}
                  </Button>
                </div>
                {codeRequestedFor === cleanEmail && emailLooksValid && (
                  <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (/^\d{6}$/.test(code)) codeLoginMutation.mutate({ email: cleanEmail, code }); }}>
                    <Label htmlFor="login-code-input" className="text-sm font-semibold text-gray-700">{t("Code reçu", "Code received")}</Label>
                    <Input id="login-code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="••••••" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} className="h-12 text-center text-xl tracking-[0.5em]" />
                    <Button type="submit" className="h-11 w-full" disabled={code.length !== 6 || codeLoginMutation.isPending}>
                      {codeLoginMutation.isPending ? t("Connexion…", "Signing in…") : t("Me connecter avec ce code", "Sign in with this code")}
                    </Button>
                    <p className="text-xs text-slate-500">{t("Rien reçu ? Vérifiez vos spams ou redemandez un code dans une minute.", "Nothing received? Check your spam or ask again in a minute.")}</p>
                  </form>
                )}
              </div>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            onClick={() => navigate("/")}
            className="mt-3 w-full font-semibold text-[#1E3A8A] hover:bg-blue-50 hover:text-[#1E3A8A]"
          >
            ← {t("Retour à l’accueil", "Back to home")}
          </Button>

          {/* Se souvenir de moi + Mot de passe oublié + Renvoyer email */}
          <div className="mt-4 mb-2 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <label className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={e => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer"
              />
              <span className="text-sm text-gray-600">{t("Se souvenir de moi", "Remember me")}</span>
            </label>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm sm:justify-end">
              <button
                type="button"
                onClick={() => setShowResendModal(true)}
                className="text-[#2563EB] hover:underline font-medium transition-colors"
              >
                {t("Renvoyer l’e-mail", "Resend email")}
              </button>
              <button
                type="button"
                onClick={() => setShowForgotPasswordModal(true)}
                className="text-[#2563EB] hover:underline font-medium transition-colors"
              >
                {t("Mot de passe oublié ?", "Forgot password?")}
              </button>
              <button
                type="button"
                onClick={() => navigate("/assistance-acces")}
                className="text-[#2563EB] hover:underline font-medium transition-colors"
              >
                {t("Ancien e-mail inaccessible ?", "Lost access to your old email?")}
              </button>
            </div>
          </div>

          {/* Sécurité */}
          <div className="mt-4 flex items-center gap-2 text-xs text-gray-600 justify-center">
            <Shield className="w-3.5 h-3.5" />
            <span>{t("Connexion sécurisée — vos données sont chiffrées", "Secure sign-in — your data is encrypted")}</span>
          </div>

          {/* Séparateur */}
          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-gray-200" />
            <span className="text-xs text-gray-600 font-medium">{t("OU", "OR")}</span>
            <div className="flex-1 h-px bg-gray-200" />
          </div>

          {/* Google uniquement — Facebook retiré tant qu’il n’est pas ouvert */}
          <div className="group relative mb-3">
            <button
              type="button"
              disabled={!googleOAuthConfigured || consumeGoogleOAuthMutation.isPending || isGoogleRedirecting}
              aria-describedby={!googleOAuthConfigured ? "google-coming-soon" : undefined}
              aria-busy={isGoogleRedirecting || consumeGoogleOAuthMutation.isPending}
              onClick={handleGoogleLogin}
              className={`h-11 w-full flex items-center justify-center gap-2 px-4 border rounded-lg text-sm font-medium transition-colors ${googleOAuthConfigured ? "border-gray-300 text-gray-700 hover:bg-gray-50" : "border-gray-200 text-gray-500 opacity-60 cursor-not-allowed"}`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              {isGoogleRedirecting || consumeGoogleOAuthMutation.isPending ? (
                <><span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" aria-hidden="true" /> {t("Redirection Google…", "Redirecting to Google…")}</>
              ) : t("Continuer avec Google", "Continue with Google")}
            </button>
            {!googleOAuthConfigured && <span id="google-coming-soon" role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-10 mt-2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">{t("Bientôt disponible", "Coming soon")}</span>}
          </div>

          {(isGoogleRedirecting || consumeGoogleOAuthMutation.isPending) && (
            <div
              className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-3 text-blue-900"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span className="w-4 h-4 border-2 border-blue-300 border-t-blue-700 rounded-full animate-spin" aria-hidden="true" />
                <span>{consumeGoogleOAuthMutation.isPending ? t("Finalisation de votre espace candidat…", "Finishing your candidate space…") : t("Redirection sécurisée vers Google…", "Secure redirect to Google…")}</span>
              </div>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-blue-100"
                role="progressbar"
                aria-label={t("Progression de la connexion Google", "Google sign-in progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={consumeGoogleOAuthMutation.isPending ? 75 : 35}
              >
                <div className="h-full w-2/5 rounded-full bg-blue-600 transition-all duration-500" />
              </div>
              <p className="mt-1 text-xs text-blue-700">{t("Ne fermez pas cette fenêtre : votre profil et votre photo seront synchronisés après le retour.", "Do not close this window: your profile and photo will synchronise after you return.")}</p>
            </div>
          )}

          <div className="mt-6 text-center space-y-2">
            <p className="text-sm text-gray-500">
              {t("Pas encore de compte ?", "No account yet?")}{" "}
              <Link href="/register" className="text-[#2563EB] font-semibold hover:underline">
                {t("Créer mon compte", "Create my account")}
              </Link>
            </p>
          </div>
        </div>
      </motion.div>

      {/* Modale de renvoi d'email de vérification */}
      {showResendModal && (
        <motion.div
          ref={resendDialogRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={closeResendModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="resend-title"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] p-6 text-white flex items-center justify-between">
              <div>
                <h2 id="resend-title" className="text-xl font-bold">{t("Renvoyer l’e-mail", "Resend email")}</h2>
                <p className="text-blue-200 text-sm mt-1">{t("Nous vous enverrons un nouveau lien de vérification", "We will send you a new verification link")}</p>
              </div>
              <button
                type="button"
                aria-label={t("Fermer la fenêtre de renvoi d’e-mail", "Close verification email dialog")}
                onClick={closeResendModal}
                className="touch-target text-white hover:bg-white/20 p-1 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6">
              <form onSubmit={handleResendVerification} className="space-y-4" aria-busy={resendVerificationMutation.isPending}>
                <div>
                  <Label htmlFor="resend-email" className="text-sm font-semibold text-gray-700">
                    {t("Adresse e-mail", "Email address")}
                  </Label>
                  <div className="relative mt-2">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      id="resend-email"
                      type="email"
                      placeholder={t("votre@email.com", "you@example.com")}
                      value={resendEmail}
                      onChange={e => setResendEmail(e.target.value)}
                      className="pl-10"
                      autoComplete="email"
                      required
                      maxLength={320}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    {t("Saisissez l’adresse e-mail associée à votre compte. Nous vous enverrons un nouveau lien de vérification valable 24 heures.", "Enter the email address linked to your account. We will send a new verification link valid for 24 hours.")}
                  </p>
                </div>

                {resendSentTo && resendSentTo.toLowerCase() === resendEmail.trim().toLowerCase() ? (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status" data-testid="login-resend-status">
                    {t("Si un compte existe avec cette adresse, l’e-mail est parti. Cherchez « 3M TRAVEL AGENCY » (noreply@3mtravelagency.com), y compris dans les spams. Seul le dernier e-mail reçu fonctionne.", "If an account exists for this address, the email is on its way. Look for “3M TRAVEL AGENCY” (noreply@3mtravelagency.com), including in spam. Only the latest email you receive works.")}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  disabled={resendVerificationMutation.isPending || resendCooldown.secondsLeft > 0}
                  className="w-full bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] hover:from-[#2563EB] hover:to-[#1E3A8A] text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98] disabled:opacity-60"
                >
                  {resendVerificationMutation.isPending ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      {t("Envoi en cours…", "Sending…")}
                    </span>
                  ) : resendCooldown.secondsLeft > 0 ? (
                    <span className="flex items-center gap-2" aria-live="polite">
                      <Mail className="w-4 h-4" /> {t(`Renvoyer dans ${resendCooldown.secondsLeft} s`, `Resend in ${resendCooldown.secondsLeft} s`)}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Mail className="w-4 h-4" /> {t("Renvoyer l’e-mail", "Resend email")}
                    </span>
                  )}
                </Button>

                <Link href={`/verify-email-sent?email=${encodeURIComponent(resendEmail.trim().toLowerCase())}`} className="block text-center text-sm font-semibold text-blue-700 underline underline-offset-2" data-testid="login-email-help-link">
                  {t("Je ne reçois toujours rien : corriger mon adresse ou activer par WhatsApp", "Still nothing: fix my address or activate by WhatsApp")}
                </Link>

                <button
                  type="button"
                  onClick={closeResendModal}
                  className="w-full text-gray-600 hover:text-gray-800 font-medium py-2 rounded-lg transition-colors"
                >
                  {t("Annuler", "Cancel")}
                </button>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Modale pour réinitialiser le mot de passe */}
      {showForgotPasswordModal && (
        <motion.div
          ref={forgotDialogRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={closeForgotPasswordModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-title"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] p-6 text-white flex items-center justify-between">
              <div>
                <h2 id="forgot-title" className="text-xl font-bold">{t("Mot de passe oublié", "Forgot password")}</h2>
                <p className="text-blue-200 text-sm mt-1">{t("Nous vous enverrons un lien de réinitialisation", "We will send you a password reset link")}</p>
              </div>
              <button
                type="button"
                aria-label={t("Fermer la fenêtre de récupération", "Close password recovery dialog")}
                onClick={closeForgotPasswordModal}
                className="touch-target text-white hover:bg-white/20 p-1 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!forgotPasswordEmail) {
                    toast.error(t("Veuillez saisir votre adresse e-mail.", "Enter your email address."));
                    return;
                  }
                  // Ouvrir la page d’envoi réelle en conservant l’adresse saisie.
                  navigate(`/forgot-password?email=${encodeURIComponent(forgotPasswordEmail.trim().toLowerCase())}`);
                }}
                className="space-y-4"
              >
                <div>
                  <Label htmlFor="forgot-email" className="text-sm font-semibold text-gray-700">
                    {t("Adresse e-mail", "Email address")}
                  </Label>
                  <div className="relative mt-2">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      id="forgot-email"
                      type="email"
                      placeholder={t("votre@email.com", "you@example.com")}
                      value={forgotPasswordEmail}
                      onChange={e => setForgotPasswordEmail(e.target.value)}
                      className="pl-10"
                      autoComplete="email"
                      required
                      maxLength={320}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    {t("Saisissez l’adresse e-mail associée à votre compte. Nous vous enverrons un lien de réinitialisation valable 1 heure.", "Enter the email address linked to your account. We will send a password reset link valid for one hour.")}
                  </p>
                </div>

                <Button
                  type="submit"
                  className="w-full bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] hover:from-[#2563EB] hover:to-[#1E3A8A] text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98]"
                >
                  <span className="flex items-center gap-2">
                    <Mail className="w-4 h-4" />
                    {t("Envoyer le lien", "Send link")}
                  </span>
                </Button>

                <button
                  type="button"
                  onClick={closeForgotPasswordModal}
                  className="w-full text-gray-600 hover:text-gray-800 font-medium py-2 rounded-lg transition-colors"
                >
                  {t("Annuler", "Cancel")}
                </button>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </main>
  );
}
