import React from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import EmailDeliveryHelp from "@/components/EmailDeliveryHelp";
import { useResendCooldown } from "@/hooks/useResendCooldown";
import { maskEmail, readCooldownEnd } from "@/lib/emailDeliveryHelp";
import { EASE_OUT, MOTION_DURATION } from "@/lib/motionTokens";

export default function VerifyEmailSent() {
  const [, setLocation] = useLocation();
  const searchParams = new URLSearchParams(window.location.search);
  const [email, setEmail] = React.useState(searchParams.get("email") || localStorage.getItem("registrationEmail") || "");
  const from = searchParams.get("from");
  const requiresEvaluation = localStorage.getItem("registrationEvaluationDeclaration") !== "yes";
  const loginPath = `/login${from ? `?redirect=1&from=${encodeURIComponent(from)}` : ""}`;
  const registerPath = `/register${from ? `?from=${encodeURIComponent(from)}` : ""}`;
  const cooldownKey = email ? `verification:${email}` : "";
  const cooldown = useResendCooldown(cooldownKey);
  // `sent=0` : le serveur a créé le compte mais n'a pas réussi à expédier le premier e-mail (panne d'envoi).
  const firstSendFailed = searchParams.get("sent") === "0";
  const [sentAt, setSentAt] = React.useState<number | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(
    firstSendFailed ? "Votre compte est créé, mais le premier e-mail n’a pas pu partir. Cliquez sur « Renvoyer l’e-mail de confirmation »." : null
  );

  // L'inscription vient d'envoyer un premier e-mail : on laisse le temps à la boîte de le recevoir avant un nouvel envoi
  // (chaque envoi remplace le lien précédent). Si ce premier envoi a échoué, le bouton reste immédiatement disponible.
  React.useEffect(() => {
    if (!firstSendFailed && cooldownKey && readCooldownEnd(cooldownKey) === 0) cooldown.markSent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cooldownKey]);

  const resendMutation = trpc.candidate.resendVerificationEmail.useMutation({
    onSuccess: () => {
      setErrorMessage(null);
      setSentAt(Date.now());
      cooldown.markSent();
      toast.success("Nouvel e-mail envoyé. Utilisez le dernier message reçu.");
    },
    onError: error => {
      const tooMany = /trop de demandes/i.test(error.message);
      setErrorMessage(
        tooMany
          ? error.message
          : "L’e-mail n’a pas pu partir pour le moment. Réessayez dans un instant ou écrivez-nous sur WhatsApp."
      );
    },
  });

  const { login } = useCandidateAuth();
  const options = trpc.candidate.activationOptions.useQuery(undefined, { staleTime: 5 * 60_000, retry: false });

  // Adresse mal saisie : corrigée avec le mot de passe du compte, nouveau lien envoyé à la bonne adresse.
  const [showCorrect, setShowCorrect] = React.useState(false);
  const [correctPassword, setCorrectPassword] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const correctMutation = trpc.candidate.correctUnverifiedEmail.useMutation({
    onSuccess: (result) => {
      setEmail(result.email);
      try { localStorage.setItem("registrationEmail", result.email); } catch { /* stockage indisponible */ }
      window.history.replaceState(null, "", `/verify-email-sent?email=${encodeURIComponent(result.email)}`);
      setShowCorrect(false);
      setCorrectPassword("");
      setNewEmail("");
      setSentAt(result.emailSent ? Date.now() : null);
      setErrorMessage(result.emailSent ? null : "Adresse corrigée, mais le message n’a pas pu partir. Utilisez le code WhatsApp ci-dessous ou écrivez-nous.");
      toast[result.emailSent ? "success" : "warning"](result.emailSent ? `Adresse corrigée : un nouveau lien part vers ${result.email}.` : "Adresse corrigée.");
    },
    onError: (error) => toast.error(error.message),
  });

  // Code d'activation par WhatsApp (numéro donné à l'inscription) : repli quand l'e-mail n'arrive pas.
  const [codeRequested, setCodeRequested] = React.useState(false);
  const [code, setCode] = React.useState("");
  const requestCode = trpc.candidate.requestActivationCode.useMutation({
    onSuccess: () => { setCodeRequested(true); setCode(""); toast.success("Si votre numéro WhatsApp est enregistré, un code vient d’être envoyé (valable 10 minutes)."); },
    onError: (error) => toast.error(error.message),
  });
  const activate = trpc.candidate.activateWithCode.useMutation({
    onSuccess: (data) => {
      const candidate = data.candidate;
      try {
        localStorage.setItem("3m_candidate_token", data.token);
        localStorage.setItem("3m_candidate_session_expires_at", String(Date.now() + 24 * 60 * 60 * 1000));
        localStorage.setItem("3m_candidate_info", JSON.stringify({ id: candidate.id, fullName: candidate.fullName, email: candidate.email, destination: candidate.destination, dossierStatus: candidate.dossierStatus, emailVerified: true }));
      } catch { /* stockage indisponible */ }
      login(data.token, { id: candidate.id, fullName: candidate.fullName, email: candidate.email, destination: candidate.destination, dossierStatus: candidate.dossierStatus, emailVerified: true });
      toast.success("Compte activé. Bienvenue !");
      setLocation(candidate.evaluationDeclarationStatus === "not_declared" ? "/evaluation?onboarding=registration" : "/mon-espace");
    },
    onError: (error) => toast.error(error.message),
  });
  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const handleResendEmail = () => {
    if (!email) {
      toast.error("Adresse e-mail introuvable. Veuillez recommencer l’inscription.");
      setLocation(registerPath);
      return;
    }
    setErrorMessage(null);
    resendMutation.mutate({ email });
  };

  const masked = maskEmail(email);
  const stops = [
    { title: "Ouvrez votre messagerie", desc: "Cherchez le message de 3M TRAVEL AGENCY." },
    { title: "Touchez le lien reçu", desc: "Il active votre compte. Il est valable 24 heures." },
    requiresEvaluation
      ? { title: "Commencez votre évaluation", desc: "Le formulaire adapté à votre projet s’ouvre après l’activation." }
      : { title: "Accédez à votre espace", desc: "Votre déclaration d’évaluation sera visible puis vérifiée par l’équipe." },
  ];

  return (
    <main className="flex min-h-screen items-center justify-center bg-3m-chart px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: MOTION_DURATION.enter, ease: EASE_OUT }}
        className="w-full max-w-lg"
      >
        <div className="boarding-pass" data-testid="activation-boarding-pass">
          <div className="boarding-pass__stub">
            <h1 className="boarding-pass__title">{firstSendFailed && !sentAt ? "Votre compte est créé" : "Activez votre compte"}</h1>
            {/* Ne jamais annoncer un e-mail envoyé quand le premier envoi a échoué. */}
            <p className="boarding-pass__lead">
              {firstSendFailed && !sentAt
                ? "Il reste à confirmer votre adresse e-mail. Le lien d’activation n’est pas encore parti."
                : masked
                  ? <>Le lien d’activation est envoyé à <strong className="whitespace-nowrap text-white">{masked}</strong>.</>
                  : "Le lien d’activation est envoyé à l’adresse donnée à l’inscription."}
            </p>
          </div>
          <div className="boarding-pass__body">
          <ol className="itinerary mb-7 mt-1">
            {stops.map((stop, index) => (
              <li key={stop.title} data-state={index === 0 ? "current" : "todo"}>
                <span className="itinerary__stop" aria-hidden="true">{index + 1}</span>
                <p className="font-semibold text-slate-900">{stop.title}</p>
                <p className="text-sm leading-6 text-slate-600">{stop.desc}</p>
              </li>
            ))}
          </ol>

          {/* Renvoi, vérifications et aide : bloc commun avec « mot de passe oublié » */}
          <div className="mb-6">
            <EmailDeliveryHelp
              email={email}
              kind="verification"
              onResend={handleResendEmail}
              isSending={resendMutation.isPending}
              secondsLeft={cooldown.secondsLeft}
              sentAt={sentAt}
              errorMessage={errorMessage}
              onChangeEmail={() => setShowCorrect(true)}
            />
          </div>

          {showCorrect && (
            <form className="mb-6 space-y-3 desk-row p-4" data-testid="correct-email-form" onSubmit={(event) => { event.preventDefault(); correctMutation.mutate({ email: email.trim().toLowerCase(), password: correctPassword, newEmail: newEmail.trim().toLowerCase() }); }}>
              <p className="text-sm font-semibold text-gray-900">Corriger mon adresse e-mail</p>
              <p className="text-xs text-gray-600">Adresse actuelle : <strong>{email}</strong>. Saisissez la bonne adresse et votre mot de passe : un nouveau lien partira vers la nouvelle adresse.</p>
              <Input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} placeholder="Votre bonne adresse e-mail" autoComplete="email" required aria-label="Nouvelle adresse e-mail" />
              <Input type="password" value={correctPassword} onChange={(event) => setCorrectPassword(event.target.value)} placeholder="Votre mot de passe" autoComplete="current-password" required aria-label="Mot de passe" />
              <div className="flex gap-2">
                <Button type="submit" disabled={correctMutation.isPending || !newEmail.trim() || !correctPassword}>{correctMutation.isPending ? "Envoi…" : "Corriger et renvoyer le lien"}</Button>
                <Button type="button" variant="ghost" onClick={() => setShowCorrect(false)}>Annuler</Button>
              </div>
            </form>
          )}

          {options.data?.whatsapp && (
            <div className="mb-6 field-note p-4" data-testid="whatsapp-activation">
              <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />Toujours rien ? Activez votre compte par WhatsApp</p>
              <p className="mt-1 text-xs text-gray-600">Nous envoyons un code à 6 chiffres au numéro WhatsApp donné à l’inscription.</p>
              <Button type="button" variant="outline" className="mt-3" disabled={!emailLooksValid || requestCode.isPending} onClick={() => requestCode.mutate({ email: email.trim().toLowerCase() })} data-testid="whatsapp-code-request">
                {requestCode.isPending ? "Envoi…" : "Recevoir un code par WhatsApp"}
              </Button>
              {codeRequested && (
                <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); if (/^\d{6}$/.test(code)) activate.mutate({ email: email.trim().toLowerCase(), code }); }}>
                  <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Code à 6 chiffres" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} className="text-center text-xl tracking-[0.4em]" aria-label="Code reçu par WhatsApp" />
                  <Button type="submit" className="w-full" disabled={code.length !== 6 || activate.isPending}>{activate.isPending ? "Activation…" : "Activer mon compte"}</Button>
                </form>
              )}
            </div>
          )}

          <div className="border-t border-dashed border-[#10233f]/20 pt-4 text-center text-sm text-slate-700">
            Compte déjà activé ?{" "}
            <button type="button" onClick={() => setLocation(loginPath)} className="carnet-link inline-flex min-h-11 items-center font-bold">
              Se connecter
            </button>
          </div>
          </div>
        </div>
      </motion.div>
    </main>
  );
}
