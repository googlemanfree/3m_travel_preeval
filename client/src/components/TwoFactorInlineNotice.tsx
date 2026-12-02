import { ShieldAlert } from "lucide-react";
import { Link } from "wouter";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";

/**
 * Rappel placé à côté d'une action sensible de caisse (clôture, annulation, remboursement) quand le compte connecté n'a pas la double authentification.
 * Il n'empêche rien : il informe, avec le lien pour l'activer. Tant que l'état n'est pas connu, ou si la vérification échoue, rien ne s'affiche
 * (jamais un faux avertissement).
 */
export default function TwoFactorInlineNotice({ action }: { action: string }) {
  const sessionToken = getAdminSessionToken() ?? "";
  const status = trpc.adminAuth.twoFactorStatus.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, refetchOnWindowFocus: false, staleTime: 5 * 60_000 });
  if (!status.data || status.data.enabled !== false) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950" data-testid="two-factor-inline-notice">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <span>
        La double authentification n'est pas activée sur votre compte, alors que « {action} » modifie la caisse.{" "}
        <Link href="/admin/securite" className="font-semibold underline">Activer maintenant</Link>
      </span>
    </p>
  );
}
