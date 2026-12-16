import React from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Mail, ArrowRight, MessageCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import EmailDeliveryHelp from "@/components/EmailDeliveryHelp";
import { useResendCooldown } from "@/hooks/useResendCooldown";
import { readCooldownEnd } from "@/lib/emailDeliveryHelp";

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

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md"
      >
        <Card className="p-8 bg-white shadow-xl">
          {/* Icon */}
          {/* Enveloppe immobile : elle palpitait en boucle tant que la page restait ouverte. */}
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: 0.1 }}
            className="flex justify-center mb-6"
          >
            <div className="bg-blue-100 p-4 rounded-full">
              <Mail className="w-12 h-12 text-blue-600" />
            </div>
          </motion.div>

          {/* Title */}
          <h1 className="text-3xl font-bold text-center text-gray-900 mb-4">
            Vérifiez votre email
          </h1>

          {/* Description */}
          <p className="text-center text-gray-600 mb-6">
            Un email de confirmation vient de vous être envoyé. Veuillez cliquer sur le lien dans votre boîte de réception pour activer votre compte.
          </p>

          {/* Steps */}
          <div className="space-y-4 mb-8 bg-blue-50 p-6 rounded-lg">
            <div className="flex gap-4">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-600 text-white font-bold">
                  1
                </div>
              </div>
              <div>
                <p className="font-semibold text-gray-900">Ouvrez votre email</p>
                <p className="text-sm text-gray-600">Vérifiez votre boîte de réception</p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-600 text-white font-bold">
                  2
                </div>
              </div>
              <div>
                <p className="font-semibold text-gray-900">Cliquez sur le lien</p>
                <p className="text-sm text-gray-600">Confirmez votre adresse email</p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center h-8 w-8 rounded-full bg-blue-600 text-white font-bold">
                  3
                </div>
              </div>
              <div>
                <p className="font-semibold text-gray-900">{requiresEvaluation ? "Commencez votre évaluation" : "Accédez à votre espace"}</p>
                <p className="text-sm text-gray-600">{requiresEvaluation ? "Le formulaire guidé adapté à votre projet s’ouvrira après l’activation." : "Votre déclaration d’évaluation sera visible puis vérifiée par l’équipe."}</p>
              </div>
            </div>
          </div>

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
            <form className="mb-6 space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4" data-testid="correct-email-form" onSubmit={(event) => { event.preventDefault(); correctMutation.mutate({ email: email.trim().toLowerCase(), password: correctPassword, newEmail: newEmail.trim().toLowerCase() }); }}>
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
            <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4" data-testid="whatsapp-activation">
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

          {/* Buttons */}
          <div className="space-y-3">
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setLocation(loginPath)}
              className="w-full border-2 border-blue-600 text-blue-600 hover:bg-blue-50 font-bold py-3 px-6 rounded-lg transition flex items-center justify-center gap-2"
            >
              Accéder à la connexion
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>

          {/* Info */}
          <p className="text-center text-sm text-gray-500 mt-6">
            Le lien de confirmation est valable 24 heures.
          </p>
        </Card>
      </motion.div>
    </main>
  );
}
