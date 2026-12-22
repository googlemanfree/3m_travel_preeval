import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { EASE_OUT, MOTION_DURATION } from "@/lib/motionTokens";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { toast } from "sonner";
import { SuccessAnimation } from "@/components/SuccessAnimation";
import EmailDeliveryHelp from "@/components/EmailDeliveryHelp";
import { useResendCooldown } from "@/hooks/useResendCooldown";
import "@/styles/carnetSerie27.css";
import "@/styles/carnetSerie36.css";
import "@/styles/carnetSerie37.css";

export default function VerifyEmailLink() {
  const [location, navigate] = useLocation();
  const { login } = useCandidateAuth();
  // wouter v3 expose le pathname via useLocation ; la query string doit être
  // lue depuis window.location.search pour conserver le token d’activation.
  const queryString = typeof window !== "undefined" ? window.location.search : location.split("?")[1] ?? "";
  const params = new URLSearchParams(queryString);
  const token = params.get("token")?.trim() ?? "";
  const redirect = params.get("redirect") ?? "/dashboard";
  const requestedRedirect = redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : null;

  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");
  const [candidateData, setCandidateData] = useState<any>(null);
  const [countdown, setCountdown] = useState(4);
  const [email, setEmail] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [resendSentAt, setResendSentAt] = useState<number | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const resendCooldown = useResendCooldown(email.trim() ? `verification:${email.trim().toLowerCase()}` : "");
  const [nextPath, setNextPath] = useState(redirect === "/dashboard" ? "/mon-espace" : redirect);
  const [requiresEvaluation, setRequiresEvaluation] = useState(false);
  const priorEvaluationRecognized = candidateData?.candidate?.evaluationDeclarationStatus === "validated";

  // Compte à rebours avant redirection
  useEffect(() => {
    if (status === "success" && countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    } else if (status === "success" && countdown === 0) {
      toast.info(requiresEvaluation ? "Redirection vers votre évaluation…" : "Redirection vers votre espace candidat…", {
        duration: 1200,
        description: requiresEvaluation ? "Complétez les informations adaptées à votre destination." : "Votre évaluation déclarée restera soumise à vérification humaine.",
      });
      navigate(nextPath);
    }
  }, [status, countdown, nextPath, requiresEvaluation, navigate]);

  const verifyMutation = trpc.candidate.verifyEmailLink.useMutation({
    onSuccess: (data) => {
      const candidate = data.candidate;
      const needsEvaluation = candidate?.evaluationDeclarationStatus === "not_declared";
      const priorEvaluationValidated = candidate?.evaluationDeclarationStatus === "validated";
      const destination = requestedRedirect ?? (needsEvaluation
        ? "/evaluation?onboarding=registration"
        : priorEvaluationValidated
          ? "/mon-espace?section=documents"
          : "/mon-espace");
      if (candidate && data.token) {
        const sessionExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
        localStorage.setItem("3m_candidate_token", data.token);
        localStorage.setItem("3m_candidate_session_expires_at", String(sessionExpiresAt));
        localStorage.setItem("3m_candidate_info", JSON.stringify({ id: candidate.id, fullName: candidate.fullName, email: candidate.email, destination: candidate.destination, dossierStatus: candidate.dossierStatus, emailVerified: true }));
        login(data.token, { id: candidate.id, fullName: candidate.fullName, email: candidate.email, destination: candidate.destination, dossierStatus: candidate.dossierStatus, emailVerified: true });
      }
      setStatus("success");
      setMessage("Email vérifié avec succès !");
      setCandidateData(data);
      setRequiresEvaluation(needsEvaluation);
      setNextPath(destination);
      toast.success("E-mail vérifié avec succès", {
        description: needsEvaluation ? "Votre compte est activé. L’évaluation guidée va s’ouvrir." : "Votre compte est activé. Votre espace va s’ouvrir.",
        duration: 3000,
      });
    },
    onError: (err) => {
      setStatus("error");
      setMessage(err.message || "Erreur lors de la vérification du lien.");
      toast.error(err.message);
    },
  });

  const resendMutation = trpc.candidate.resendVerificationEmail.useMutation({
    onSuccess: (data) => {
      setIsResending(false);
      setResendError(null);
      setResendSentAt(Date.now());
      resendCooldown.markSent((data as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds);
      toast.success("Si le compte existe, un nouveau lien d’activation a été envoyé. Utilisez le dernier e-mail reçu.");
    },
    onError: (error) => {
      setIsResending(false);
      setResendError(
        /trop de demandes/i.test(error.message)
          ? error.message
          : "Impossible de renvoyer le lien pour le moment. Réessayez dans un instant ou écrivez-nous sur WhatsApp."
      );
    },
  });

  const resendVerificationEmail = () => {
    if (!email.trim()) {
      toast.error("Veuillez entrer votre adresse email");
      return;
    }
    setIsResending(true);
    setResendError(null);
    resendMutation.mutate({ email: email.toLowerCase().trim() });
  };

  useEffect(() => {
    if (token) {
      verifyMutation.mutate({ token });
    } else {
      setStatus("error");
      setMessage("Lien de vérification invalide.");
    }
  }, [token]);

  const nextStops = [
    ...(requiresEvaluation ? [{ title: "Faites votre évaluation", desc: "Votre projet, votre destination et la procédure concernée." }] : []),
    { title: "Déposez vos documents", desc: "Passeport, diplômes et pièces demandées." },
    { title: "Suivez votre dossier", desc: "Chaque avancée apparaît dans votre espace." },
  ];
  const enter = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: MOTION_DURATION.enter, ease: EASE_OUT } };

  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <AnimatePresence mode="wait">
        {status === "loading" && (
          <motion.div key="loading" {...enter} className="pay-sheet w-full max-w-md p-8 text-center" role="status">
            <div className="route-loader route-loader--on-light mx-auto mb-6 w-44" aria-hidden="true" />
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">Vérification en cours</h1>
            <p className="mt-2 text-slate-700 dark:text-slate-300">Nous confirmons votre adresse e-mail.</p>
          </motion.div>
        )}

        {status === "success" && (
          <motion.div key="success" {...enter} className="trip-sheet w-full max-w-xl">
            <div className="trip-sheet__stub px-6 py-6 sm:px-8">
              <h1 className="text-3xl font-semibold text-white">Votre compte est activé</h1>
              <p className="mt-2 text-slate-200">
                {priorEvaluationRecognized
                  ? "Votre adresse est confirmée et votre évaluation déjà remise par l’équipe est reconnue. Vous pouvez accéder à votre dossier et déposer les pièces justificatives demandées."
                  : "Votre adresse e-mail est confirmée."}
              </p>
            </div>
            <div className="p-6 sm:p-8">
              <SuccessAnimation />
              <p className="text-center text-sm font-semibold text-slate-700 dark:text-slate-200">
                {requiresEvaluation ? "Votre évaluation s’ouvre dans" : "Votre espace s’ouvre dans"} <span className="tabular-nums">{countdown} s</span>
              </p>
              <div className="redirect-route mx-auto mb-6 mt-2 max-w-xs" aria-hidden="true" />
              <Button onClick={() => navigate(nextPath)} className="h-12 w-full rounded-lg bg-[#0a2b5c] text-base font-bold text-white hover:bg-[#071a36]">
                {requiresEvaluation ? "Commencer mon évaluation" : priorEvaluationRecognized ? "Accéder à mon dossier et mes pièces" : "Accéder à mon espace candidat"}
                <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
              </Button>
              <h2 className="mb-4 mt-8 text-lg font-semibold text-slate-900 dark:text-slate-50">La suite</h2>
              <ol className="itinerary">
                {nextStops.map((stop, index) => (
                  <li key={stop.title} data-state={index === 0 ? "current" : "todo"}>
                    <span className="itinerary__stop" aria-hidden="true">{index + 1}</span>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-50">{stop.title}</p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{stop.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </motion.div>
        )}

        {status === "error" && (
          <motion.div key="error" {...enter} className="pay-sheet w-full max-w-lg p-6 sm:p-8">
            <h1 className="text-3xl font-semibold text-slate-900 dark:text-slate-50">Ce lien ne fonctionne pas</h1>
            <p role="alert" className="mt-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />{message}
            </p>
            <p className="mt-4 text-sm leading-6 text-slate-700 dark:text-slate-300">Un lien d’activation est valable 24 heures et ne sert qu’une fois. Il peut aussi avoir été coupé par votre messagerie.</p>

            <h2 className="mt-7 text-lg font-semibold text-slate-900 dark:text-slate-50">Recevoir un nouveau lien</h2>
            <label htmlFor="resend-email" className="mt-3 block text-sm font-semibold text-slate-700 dark:text-slate-200">Votre adresse e-mail</label>
            <div className="mt-1 space-y-3">
              <input
                id="resend-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={320}
                className="h-12 w-full rounded-lg border border-slate-400 bg-white px-4 text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c] focus-visible:ring-offset-2"
              />
              <EmailDeliveryHelp
                email={email}
                kind="verification"
                onResend={resendVerificationEmail}
                isSending={isResending || resendMutation.isPending}
                secondsLeft={resendCooldown.secondsLeft}
                sentAt={resendSentAt}
                errorMessage={resendError}
              />
            </div>

            <div className="mt-6 grid gap-2 border-t-2 border-dashed border-[#10233f]/15 pt-6 sm:grid-cols-2">
              <button type="button" onClick={() => navigate("/login")} className="desk-action">Aller à la connexion</button>
              <button type="button" onClick={() => navigate("/register")} className="desk-action">Créer un compte</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
