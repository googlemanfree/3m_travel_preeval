import { useState, useEffect, useRef } from 'react';
import { useParams } from 'wouter';
import { trpc } from '@/lib/trpc';
import { CinetPaySheet, PaymentPageMessage, type OnlinePaymentStatus } from '@/components/CinetPaySheet';
import PaymentFallbackPanel from '@/components/PaymentFallbackPanel';
import { DEFAULT_OPENING_FEE_XAF } from '@shared/openingFee';

const PAYMENT_CURRENCY = 'XAF';

export default function CinetPayPayment() {
  const { dossierNumber } = useParams<{ dossierNumber: string }>();
  const onlineSelectionConfirmed = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('payment') === 'online';
  const [status, setStatus] = useState<OnlinePaymentStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const transactionIdRef = useRef<string>('');
  const paymentAmountRef = useRef<number>(DEFAULT_OPENING_FEE_XAF);

  const { data: application, isLoading, error: loadError } = trpc.application.getApplicationByDossierNumber.useQuery(
    { dossierNumber: dossierNumber || '' },
    { enabled: !!dossierNumber, retry: 1 }
  );

  const initiateMutation = trpc.payment.initiateFolderPayment.useMutation();
  const confirmPaymentMutation = trpc.payment.confirmPayment.useMutation();

  /** Le retour de CinetPay n'est qu'une indication : seul le serveur, qui revérifie auprès de CinetPay, confirme le paiement. */
  const verifyPayment = async () => {
    setStatus('verifying');
    try {
      const result = await confirmPaymentMutation.mutateAsync({ transactionId: transactionIdRef.current, dossierNumber: dossierNumber || '' });
      setStatus(result.success ? 'success' : 'unconfirmed');
    } catch {
      setStatus('unconfirmed');
    }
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
      mode: import.meta.env.PROD ? 'PRODUCTION' : 'TEST',
    });

    CinetPay.waitResponse((data: { status: string }) => {
      if (data.status === 'ACCEPTED') {
        void verifyPayment();
      } else if (data.status === 'REFUSED') {
        setStatus('failed');
        setErrorMessage("Paiement refusé. Vérifiez votre solde ou essayez un autre moyen de paiement.");
      } else {
        setStatus('failed');
        setErrorMessage("Le paiement n'a pas abouti. Vous pouvez réessayer.");
      }
    });

    setStatus('waiting');
    CinetPay.getCheckout({
      transaction_id: transactionId,
      amount,
      currency: PAYMENT_CURRENCY,
      channels: 'ALL',
      description: `Frais d'ouverture de dossier — ${dossierNumber}`,
      customer_name: application?.fullName?.split(' ')[0] || '',
      customer_surname: application?.fullName?.split(' ').slice(1).join(' ') || '',
      customer_email: application?.email || '',
      customer_phone_number: application?.whatsappNumber || '',
      customer_address: 'N/A',
      customer_city: 'Yaoundé',
      customer_country: 'CM',
      customer_state: 'CM',
      customer_zip_code: '00000',
    });
  };

  const handleCinetPayPayment = async () => {
    if (!application) return;

    const CinetPay = (window as any).CinetPay;
    if (!CinetPay || typeof CinetPay.waitResponse !== 'function') {
      setStatus('error');
      setErrorMessage("Le module de paiement n'a pas pu se charger. Rechargez la page et réessayez.");
      return;
    }

    setStatus('registering');
    setErrorMessage(null);

    try {
      // Étape 1 : enregistrer la transaction côté serveur → obtenir le vrai transactionId
      const initiated = await initiateMutation.mutateAsync({
        dossierNumber: dossierNumber || '',
        email: application.email,
        fullName: application.fullName || '',
        whatsappNumber: application.whatsappNumber || undefined,
      });

      transactionIdRef.current = initiated.transactionId;
      paymentAmountRef.current = initiated.amount;

      setStatus('opening');

      // Étape 2 : lancer CinetPay avec le transactionId officiel
      launchCinetPay(initiated.transactionId, initiated.amount);
    } catch (err: any) {
      console.error('Erreur CinetPay:', err);
      setErrorMessage(err.message || "Une erreur est survenue lors de l'initialisation du paiement.");
      setStatus('error');
    }
  };

  if (isLoading) return <PaymentPageMessage loading title="Chargement de votre dossier…" />;

  if (loadError || !application) {
    return (
      <PaymentPageMessage title="Dossier introuvable">
        Le numéro de dossier « {dossierNumber} » n'a pas pu être trouvé. Vérifiez le lien reçu ou contactez notre équipe.
      </PaymentPageMessage>
    );
  }

  const amount = application.paymentAmount ?? DEFAULT_OPENING_FEE_XAF;

  return (
    <main className="px-4 py-10 md:py-14">
      <div className="mx-auto max-w-md">
        <CinetPaySheet
          title="Paiement du dossier"
          referenceLabel="Dossier"
          reference={dossierNumber ?? ''}
          amount={`${amount.toLocaleString('fr-FR')} ${PAYMENT_CURRENCY}`}
          lines={[{ label: 'Candidat', value: application.fullName ?? '' }, { label: 'E-mail', value: application.email }]}
          status={status}
          errorMessage={errorMessage}
          notice={onlineSelectionConfirmed ? 'Paiement en ligne sélectionné. Votre paiement sécurisé est prêt.' : null}
          successMessage="Paiement confirmé. Vous pouvez maintenant soumettre vos documents."
          payLabel="Payer avec CinetPay"
          onPay={handleCinetPayPayment}
          onVerifyAgain={() => void verifyPayment()}
        />

        {/* Autres moyens (virement, dépôt Mobile Money, agence) ; mis en avant si le paiement en ligne échoue, retirés dès qu'un paiement est accepté */}
        {!['verifying', 'unconfirmed', 'success'].includes(status) && (
          <div className="mt-6">
            <PaymentFallbackPanel
              reference={dossierNumber}
              kind="dossier"
              amount={amount}
              name={application.fullName}
              reason={status === 'failed' || status === 'error' ? 'failed' : 'alternatives'}
            />
          </div>
        )}
      </div>
    </main>
  );
}
