import { useEffect, useRef, useState } from "react";
import { useParams, useSearch } from "wouter";
import { trpc } from "@/lib/trpc";
import { CinetPaySheet, PaymentPageMessage, type OnlinePaymentStatus } from "@/components/CinetPaySheet";
import { recallPaymentEmail, rememberPaymentEmail } from "@/lib/flightPaymentLink";
import PaymentFallbackPanel from "@/components/PaymentFallbackPanel";

const CINETPAY_SDK_URL = "https://cdn.cinetpay.com/seamless/main.js";

/** Charge le SDK CinetPay une seule fois (absent de index.html) ; réutilise le script s'il est déjà présent ou déjà chargé par une autre page. */
function loadCinetPaySdk(): Promise<void> {
  if ((window as any).CinetPay) return Promise.resolve();
  const existing = document.querySelector(`script[src="${CINETPAY_SDK_URL}"]`) as HTMLScriptElement | null;
  return new Promise((resolve, reject) => {
    if (existing) {
      if ((window as any).CinetPay) resolve();
      else existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("sdk_load_failed")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = CINETPAY_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("sdk_load_failed"));
    document.head.appendChild(script);
  });
}

export default function CinetPayFlightPayment() {
  const { requestId: requestIdParam } = useParams<{ requestId: string }>();
  const requestId = Number(requestIdParam);
  const linkEmail = new URLSearchParams(useSearch()).get("email") ?? "";
  const [email, setEmail] = useState(() => linkEmail || recallPaymentEmail(requestId));
  const [status, setStatus] = useState<OnlinePaymentStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkFailed, setSdkFailed] = useState(false);
  const [resumeMessage, setResumeMessage] = useState<string | null>(null);
  const transactionIdRef = useRef<string>("");

  // L'e-mail reçu dans le lien passe dans l'onglet, puis disparaît de l'adresse : la page reste utilisable après un rechargement.
  useEffect(() => {
    if (!linkEmail) return;
    setEmail(linkEmail);
    if (rememberPaymentEmail(requestId, linkEmail)) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [linkEmail, requestId]);

  useEffect(() => {
    loadCinetPaySdk().then(() => setSdkReady(true)).catch(() => { setSdkFailed(true); setErrorMessage("Le module de paiement n'a pas pu se charger. Rechargez la page ou utilisez un autre moyen ci-dessous."); });
  }, []);

  const validParams = Number.isInteger(requestId) && requestId > 0 && email.includes("@");
  const { data: info, isLoading, error: loadError, refetch } = trpc.cinetpayFlightPayment.getFlightOnlinePaymentInfo.useQuery(
    { requestId, candidateEmail: email },
    { enabled: validParams, retry: 1 }
  );

  const initiateMutation = trpc.cinetpayFlightPayment.initiateFlightOnlinePayment.useMutation();
  const verifyQuery = trpc.cinetpayFlightPayment.verifyFlightOnlinePaymentStatus.useQuery(
    { transactionId: transactionIdRef.current },
    { enabled: false }
  );

  const checkLast = trpc.cinetpayFlightPayment.checkLastFlightOnlinePayment.useMutation();

  // Page rechargée ou rouverte pendant un paiement : on propose d'abord de vérifier, jamais de payer une seconde fois.
  const pendingOnLoad = info?.status === "PENDING";
  useEffect(() => {
    if (pendingOnLoad) setStatus((current) => (current === "idle" ? "resume" : current));
  }, [pendingOnLoad]);

  const checkLastPayment = async () => {
    setStatus("verifying");
    setErrorMessage(null);
    const result = await checkLast.mutateAsync({ requestId, candidateEmail: email }).catch(() => null);
    if (result?.status === "SUCCESS") {
      await refetch();
      return;
    }
    if (result?.status === "NONE") {
      setStatus("idle");
      return;
    }
    if (result?.status === "FAILED") {
      setStatus("failed");
      setErrorMessage("CinetPay indique que ce paiement a été refusé : rien n’a été encaissé. Vous pouvez réessayer.");
      return;
    }
    setStatus("resume");
    setResumeMessage(result?.status === "PENDING"
      ? "CinetPay n’a pas encore confirmé de paiement. Si votre compte a été débité, ne payez pas à nouveau : revérifiez dans quelques minutes ou écrivez-nous."
      : "La vérification n’a pas abouti. Réessayez dans un instant, ou écrivez-nous avec votre référence.");
  };

  const verifyPayment = async () => {
    setStatus("verifying");
    const result = await verifyQuery.refetch().catch(() => null);
    setStatus(result?.data?.success && result.data.status === "SUCCESS" ? "success" : "unconfirmed");
  };

  const launchCinetPay = (transactionId: string, amount: number) => {
    const CinetPay = (window as any).CinetPay;
    const apikey = import.meta.env.VITE_CINETPAY_API_KEY;
    const siteId = import.meta.env.VITE_CINETPAY_SITE_ID;
    if (!apikey || !siteId) throw new Error("Le paiement en ligne n'est pas encore configuré. Contactez-nous sur WhatsApp.");

    CinetPay.setConfig({
      apikey,
      site_id: siteId,
      notify_url: `${window.location.origin}/api/cinetpay/webhook`,
      mode: import.meta.env.PROD ? "PRODUCTION" : "TEST",
    });

    // Le retour de CinetPay n'est qu'une indication côté client : la confirmation réelle revient au serveur
    // (verifyFlightOnlinePaymentStatus revérifie directement auprès de CinetPay avant de marquer quoi que ce soit).
    CinetPay.waitResponse((data: { status: string }) => {
      if (data.status === "REFUSED") {
        setStatus("failed");
        setErrorMessage("Paiement refusé. Vérifiez votre solde ou essayez un autre moyen de paiement.");
        return;
      }
      // Ni accepté ni refusé (Mobile Money en attente de validation, par exemple) : vérifier avant de reproposer un paiement.
      if (data.status !== "ACCEPTED") {
        setStatus("resume");
        return;
      }
      void verifyPayment();
    });

    setStatus("waiting");
    CinetPay.getCheckout({
      transaction_id: transactionId,
      amount,
      currency: "XAF",
      channels: "ALL",
      description: `Réservation de vol — ${info?.requestRef ?? ""}`,
      customer_name: info?.passengerName?.split(" ")[0] || "",
      customer_surname: info?.passengerName?.split(" ").slice(1).join(" ") || "",
      customer_email: email,
      customer_phone_number: "",
      customer_address: "N/A",
      customer_city: "Yaoundé",
      customer_country: "CM",
      customer_state: "CM",
      customer_zip_code: "00000",
    });
  };

  const handlePayment = async () => {
    const CinetPay = (window as any).CinetPay;
    if (!sdkReady || !CinetPay || typeof CinetPay.waitResponse !== "function") {
      setStatus("error");
      setErrorMessage("Le module de paiement n'a pas pu se charger. Rechargez la page et réessayez.");
      return;
    }
    setStatus("registering");
    setErrorMessage(null);
    try {
      const initiated = await initiateMutation.mutateAsync({ requestId, candidateEmail: email, expectedAmount: info?.amount ?? undefined });
      transactionIdRef.current = initiated.transactionId;
      setStatus("opening");
      launchCinetPay(initiated.transactionId, initiated.amount);
    } catch (err: any) {
      setErrorMessage(err?.message || "Une erreur est survenue lors de l'initialisation du paiement.");
      setStatus("error");
      void refetch();
    }
  };

  if (!validParams) return <PaymentPageMessage title="Lien de paiement incomplet">Ce lien ne contient pas les informations nécessaires. Utilisez celui reçu par e-mail, ou contactez-nous.</PaymentPageMessage>;
  if (isLoading) return <PaymentPageMessage loading title="Chargement de votre réservation…" />;
  if (loadError || !info) return <PaymentPageMessage title="Réservation introuvable">Vérifiez le lien reçu ou contactez notre équipe.</PaymentPageMessage>;
  if (info.status === "SUCCESS") return <PaymentPageMessage title="Paiement déjà confirmé">Votre réservation {info.requestRef} est réglée. Notre équipe prépare l'émission du billet.</PaymentPageMessage>;

  if (info.closedReason && !["waiting", "verifying", "unconfirmed"].includes(status)) return <PaymentPageMessage title="Paiement en ligne non ouvert"><span>{info.closedReason}</span> <span>Référence :</span> {info.requestRef}. <a href={`/suivi-vol?ref=${encodeURIComponent(info.requestRef)}`} className="mt-4 flex min-h-11 items-center justify-center font-bold underline underline-offset-4">Suivre ma réservation</a></PaymentPageMessage>;

  const difference = info.amount && info.quotedAmount ? info.amount - info.quotedAmount : 0;
  // Un écart de moins de 5 FCFA vient de l'arrondi exigé par CinetPay : inutile d'en parler.
  const fareNotice = Math.abs(difference) >= 5 && info.quotedAmount
    ? `Montant confirmé par un conseiller. Tarif relevé à votre demande : ${info.quotedAmount.toLocaleString("fr-FR")} FCFA (${difference > 0 ? "+" : "−"} ${Math.abs(difference).toLocaleString("fr-FR")} FCFA).`
    : null;

  return (
    <main className="px-4 py-10 md:py-14">
      <div className="mx-auto max-w-md">
        <CinetPaySheet
          title="Paiement du vol"
          referenceLabel="Réservation"
          reference={info.requestRef}
          amount={info.amount ? `${info.amount.toLocaleString("fr-FR")} FCFA` : "À confirmer"}
          lines={[
            ...(info.originCity || info.destinationCity ? [{ label: "Itinéraire", value: `${info.originCity} → ${info.destinationCity}` }] : []),
            { label: "E-mail", value: email },
          ]}
          status={status}
          errorMessage={errorMessage}
          successMessage="Paiement confirmé. Notre équipe prépare l’émission du billet."
          payLabel={sdkReady ? "Payer avec CinetPay" : sdkFailed ? "Paiement en ligne indisponible" : "Chargement du module de paiement…"}
          payDisabled={!sdkReady || !info.amount}
          onPay={handlePayment}
          notice={fareNotice}
          onVerifyAgain={() => void (status === "resume" ? checkLastPayment() : verifyPayment())}
          resumeMessage={resumeMessage}
          onLeaveWaiting={() => setStatus("resume")}
        />

        {!["verifying", "resume", "unconfirmed", "success"].includes(status) && (
          <div className="mt-6">
            <PaymentFallbackPanel
              reference={info.requestRef}
              kind="flight"
              amount={info.amount}
              currency="FCFA"
              name={info.passengerName || null}
              reason={status === "failed" || status === "error" ? "failed" : "alternatives"}
            />
          </div>
        )}
      </div>
    </main>
  );
}
