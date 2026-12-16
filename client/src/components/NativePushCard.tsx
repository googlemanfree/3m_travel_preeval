import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { enableNativePush, nativePushAvailable, pushPermissionState } from "@/lib/nativePush";
import { trpc } from "@/lib/trpc";

/**
 * « Alertes de suivi » : visible uniquement dans l'application mobile. Le système ne demande l'autorisation qu'après l'appui sur
 * le bouton (jamais au lancement). Quand l'autorisation est déjà accordée, l'appareil se réenregistre en silence pour suivre
 * le renouvellement du jeton.
 */
export default function NativePushCard() {
  const [state, setState] = useState<"unavailable" | "granted" | "denied" | "prompt" | "prompt-with-rationale">("unavailable");
  const register = trpc.devicePush.register.useMutation();

  const activate = useCallback(async (prompt: boolean) => {
    const result = await enableNativePush(async (token, platform) => {
      try {
        await register.mutateAsync({ token, platform });
        if (prompt) toast.success("Alertes activées sur cet appareil.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Activation impossible pour le moment.");
      }
    }, { prompt });
    setState(result);
    if (prompt && result === "denied") toast.message("Les notifications sont refusées. Vous pouvez les autoriser dans les réglages du téléphone.");
  }, [register]);

  useEffect(() => {
    if (!nativePushAvailable()) return;
    void pushPermissionState().then((current) => {
      setState(current);
      if (current === "granted") void activate(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!nativePushAvailable() || state === "unavailable") return null;

  return (
    <Card className="border-slate-200 p-5" data-testid="native-push-card">
      <h2 className="flex items-center gap-2 text-base font-black text-slate-950"><Bell className="h-4 w-4 text-blue-700" aria-hidden="true" />Alertes de suivi</h2>
      <p className="mt-1 text-sm text-slate-600">
        {state === "granted"
          ? "Les alertes sont activées : vous êtes prévenu sur ce téléphone quand votre dossier change d’étape."
          : "Soyez prévenu sur ce téléphone quand votre dossier change d’étape. Aucune publicité, uniquement le suivi de votre dossier."}
      </p>
      {state !== "granted" && (
        <button type="button" disabled={register.isPending} onClick={() => void activate(true)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-black text-white disabled:opacity-60" data-testid="native-push-enable">
          <Bell className="h-4 w-4" aria-hidden="true" />Activer les alertes
        </button>
      )}
    </Card>
  );
}
