import { useEffect, useRef, useState } from "react";
import { useParams, useSearch } from "wouter";
import { trpc } from "@/lib/trpc";
import { CinetPaySheet, PaymentPageMessage, type OnlinePaymentStatus } from "@/components/CinetPaySheet";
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
  const email = new URLSearchParams(useSearch()).get("email") ?? "";
  const [status, setStatus] = useState<OnlinePaymentStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const transactionIdRef = useRef<string>("");

  useEffect(() => {
    loadCinetPaySdk().then(() => setSdkReady(true)).catch(() => setErrorMessage("Le module de paiement n'a pas pu se charger. Rechargez la page ou utilisez un autre moyen ci-dessous."));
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
      if (data.status !== "ACCEPTED") {
        setStatus("failed");
        setErrorMessage(data.status === "REFUSED" ? "Paiement refusé. Vérifiez votre solde ou essayez un autre moyen de paiement." : "Le paiement n'a pas abouti. Vous pouvez réessayer.");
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
      const initiated = await initiateMutation.mutateAsync({ requestId, candidateEmail: email });
      transactionIdRef.current = initiated.transactionId;
      setStatus("opening");
      launchCinetPay(initiated.transactionId, initiated.amount);
    } catch (err: any) {
      setErrorMessage(err?.message || "Une erreur est survenue lors de l'initialisation du paiement.");
      setStatus("error");
    }
  };

  if (!validParams) return <PaymentPageMessage title="Lien de paiement incomplet">Ce lien ne contient pas les informations nécessaires. Utilisez celui reçu par e-mail, ou contactez-nous.</PaymentPageMessage>;
  if (isLoading) return <PaymentPageMessage loading title="Chargement de votre réservation…" />;
  if (loadError || !info) return <PaymentPageMessage title="Réservation introuvable">Vérifiez le lien reçu ou contactez notre équipe.</PaymentPageMessage>;
  if (info.status === "SUCCESS") return <PaymentPageMessage title="Paiement déjà confirmé">Votre réservation {info.requestRef} est réglée. Notre équipe prépare l'émission du billet.</PaymentPageMessage>;

  return (
    <main className="px-4 py-10 md:py-14">
      <div className="mx-auto max-w-md">
        <CinetPaySheet
          title="Paiement du vol"
          referenceLabel="Réservation"
          reference={info.requestRef}
          amount={info.amount ? `${info.amount.toLocaleString("fr-FR")} ${info.currency}` : "À confirmer"}
          lines={[
            ...(info.originCity || info.destinationCity ? [{ label: "Itinéraire", value: `${info.originCity} → ${info.destinationCity}` }] : []),
            { label: "E-mail", value: email },
          ]}
          status={status}
          errorMessage={errorMessage}
          successMessage="Paiement confirmé. Notre équipe prépare l’émission du billet."
          payLabel={sdkReady ? "Payer avec CinetPay" : "Chargement du module de paiement…"}
          payDisabled={!sdkReady || !info.amount}
          onPay={handlePayment}
          onVerifyAgain={() => void verifyPayment()}
        />

        {!["verifying", "unconfirmed", "success"].includes(status) && (
          <div className="mt-6">
            <PaymentFallbackPanel
              reference={info.requestRef}
              kind="flight"
              amount={info.amount}
              name={info.passengerName || null}
              reason={status === "failed" || status === "error" ? "failed" : "alternatives"}
            />
          </div>
        )}
      </div>
    </main>
  );
}
