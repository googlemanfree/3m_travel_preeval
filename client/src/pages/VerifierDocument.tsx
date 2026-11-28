import { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { trpc } from "@/lib/trpc";
import type { VerificationView } from "@shared/documentVerification";
import { setPageSeo } from "@/lib/pageSeo";

const TITLE = "Vérifier un reçu ou un protocole | 3M TRAVEL AGENCY";
const DESCRIPTION = "Contrôlez qu'un reçu ou un protocole d'accord a bien été émis par 3M TRAVEL AGENCY, grâce au code imprimé sur le document.";

const initialCode = () => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("code") ?? "");

export default function VerifierDocument() {
  const [input, setInput] = useState(initialCode);
  const [code, setCode] = useState(initialCode);
  useEffect(() => {
    setPageSeo({ title: TITLE, description: DESCRIPTION });
  }, []);
  const query = trpc.documentVerification.verify.useQuery({ code }, { enabled: code.trim().length >= 4, retry: false, refetchOnWindowFocus: false });
  const result = query.data as VerificationView | undefined;

  return (
    <ServicePageShell
      eyebrow="Confiance · Authenticité des documents"
      title="Vérifier un reçu ou un protocole"
      introduction="Chaque reçu et chaque protocole d'accord émis par 3M TRAVEL AGENCY porte un code et un QR code. Saisissez le code pour contrôler que le document est authentique."
      primaryHref="/contact"
      primaryLabel="Nous contacter"
    >
      <ServiceSection title="Contrôler un document">
        <form className="flex max-w-xl flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setCode(input); }} data-testid="verify-document-form">
          <Input value={input} onChange={(event) => setInput(event.target.value.toUpperCase())} placeholder="3MV-XXXX-XXXX" maxLength={40} aria-label="Code de vérification" data-testid="verify-document-code" className="w-64 font-mono" />
          <Button type="submit" disabled={input.trim().length < 4 || query.isFetching}>Vérifier</Button>
        </form>

        {query.isError && <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert">{query.error.message}</p>}

        {result && result.valid === false && (
          <div className="mt-4 flex gap-3 rounded-lg border border-rose-300 bg-rose-50 p-4 text-rose-950" role="status" data-testid="verify-document-invalid">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="text-sm">{result.reason === "invalid_format" ? "Ce code n'a pas le bon format (exemple : 3MV-K7P2-9QWX)." : "Aucun document ne correspond à ce code. Vérifiez la saisie ; si le code est exact, ce document n'a pas été émis par l'agence : ne payez rien et contactez-nous."}</p>
          </div>
        )}

        {result && result.valid === true && (
          <div className={`mt-4 rounded-lg border p-4 ${result.revoked ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-300 bg-emerald-50 text-emerald-950"}`} role="status" data-testid="verify-document-valid">
            <p className="flex items-center gap-2 font-semibold">
              {result.revoked ? <ShieldAlert className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
              {result.revoked ? "Document émis puis annulé par l'agence" : "Document authentique, émis par 3M TRAVEL AGENCY"}
            </p>
            <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
              <dt className="font-semibold">Type</dt><dd>{result.kindLabel}</dd>
              <dt className="font-semibold">Émis le</dt><dd>{new Date(result.issuedAt).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "Africa/Douala" })}</dd>
              <dt className="font-semibold">Titulaire</dt><dd className="font-mono">{result.holder}</dd>
              <dt className="font-semibold">Dossier</dt><dd className="font-mono">{result.dossier}</dd>
              {result.amount && (<><dt className="font-semibold">Montant</dt><dd>{Math.round(result.amount.value).toLocaleString("fr-FR")} {result.amount.currency}</dd></>)}
            </dl>
            <p className="mt-3 flex items-start gap-2 text-xs"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />Pour votre protection, seuls le nom masqué et le numéro de dossier partiel sont affichés. Comparez-les avec votre document.</p>
          </div>
        )}
      </ServiceSection>
    </ServicePageShell>
  );
}
