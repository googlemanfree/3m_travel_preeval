import { useState } from "react";
import { Building2, Copy, GraduationCap, Mail } from "lucide-react";
import { toast } from "sonner";
import { containsContactDetails, MESSAGE_TEMPLATE_SCOPE_LABELS, type PartnerTemplateScope } from "@shared/messageTemplateScopes";
import { unresolvedVariables, type MessageVariables } from "@shared/messageVariables";
import { mailtoLink } from "@shared/followUpAlerts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RichTextEditor, richTextToPlainText } from "@/components/RichTextEditor";

const SUBJECTS: Record<PartnerTemplateScope, (variables: MessageVariables) => string> = {
  employer_message: (variables) => `3M TRAVEL AGENCY — profil ${variables.dossier || "candidat"}`,
  university_message: (variables) => `3M TRAVEL AGENCY — candidature ${variables.nom_complet || ""}`.trim(),
};

/** Texte brut fidèle aux paragraphes (pour le presse-papiers et la messagerie). */
function toPlainParagraphs(html: string): string {
  const withBreaks = html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6])>/gi, "\n\n").replace(/<li[^>]*>/gi, "• ");
  return richTextToPlainText(withBreaks.replace(/\n/g, "§§")).replace(/(?:\s*§§\s*){2,}/g, "\n\n").replace(/\s*§§\s*/g, "\n").trim();
}

/**
 * Réponses types aux employeurs / agences de placement et aux universités, en français ou en anglais, depuis la fiche 360.
 * Pour un employeur, le nom complet du candidat n'est pas proposé comme variable et tout e-mail ou numéro de téléphone (hors ceux de 3M)
 * bloque la copie : les coordonnées du candidat ne sont jamais transmises aux employeurs.
 */
export default function PartnerMessageDialog({ open, onOpenChange, sessionToken, variables }: { open: boolean; onOpenChange: (open: boolean) => void; sessionToken: string; variables: MessageVariables }) {
  const [audience, setAudience] = useState<PartnerTemplateScope>("employer_message");
  const [text, setText] = useState("");
  const audienceVariables: MessageVariables = audience === "employer_message" ? { dossier: variables.dossier, destination: variables.destination } : { nom_complet: variables.nom_complet, dossier: variables.dossier, destination: variables.destination };
  const plain = toPlainParagraphs(text);
  const unresolved = unresolvedVariables(text);
  const leaksContact = audience === "employer_message" && containsContactDetails(plain);
  const blocked = plain.length < 3 || unresolved.length > 0 || leaksContact;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plain);
      toast.success("Message copié : collez-le dans votre e-mail ou votre messagerie.");
    } catch {
      toast.error("La copie a été refusée par le navigateur : sélectionnez le texte et copiez-le à la main.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="partner-message-dialog">
        <DialogHeader>
          <DialogTitle>Réponse type à un partenaire</DialogTitle>
          <DialogDescription>Choisissez le destinataire, insérez un modèle français ou anglais, relisez, puis copiez le message ou ouvrez votre messagerie. Rien n’est envoyé automatiquement.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Destinataire">
          {(["employer_message", "university_message"] as const).map((scope) => (
            <Button key={scope} type="button" size="sm" variant={audience === scope ? "default" : "outline"} role="radio" aria-checked={audience === scope} data-testid={`partner-audience-${scope}`} onClick={() => { setAudience(scope); setText(""); }}>
              {scope === "employer_message" ? <Building2 className="mr-1 h-4 w-4" aria-hidden="true" /> : <GraduationCap className="mr-1 h-4 w-4" aria-hidden="true" />}
              {MESSAGE_TEMPLATE_SCOPE_LABELS[scope]}
            </Button>
          ))}
        </div>
        {audience === "employer_message" && (
          <p className="rounded-md bg-slate-50 p-2 text-xs text-slate-700">Le candidat est désigné par sa référence de profil. Son nom complet, son téléphone et son e-mail ne sont jamais communiqués à l’employeur : les échanges passent par 3M.</p>
        )}
        <RichTextEditor key={audience} label="Message" value={text} onChange={setText} minHeight="12rem" maxCharacters={6000} sessionToken={sessionToken} templateScope={audience} variables={audienceVariables} placeholder="Insérez un modèle ci-dessus ou rédigez votre message…" />
        {unresolved.length > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" role="alert" data-testid="partner-message-unresolved">
            Complétez ou retirez {unresolved.join(", ")} avant d’utiliser ce message{audience === "employer_message" && unresolved.includes("{{nom_complet}}") ? " (le nom complet du candidat n’est pas transmis aux employeurs)" : ""}.
          </p>
        )}
        {leaksContact && (
          <p className="rounded-md border border-rose-300 bg-rose-50 p-2 text-xs text-rose-900" role="alert" data-testid="partner-message-contact-blocked">
            Ce message contient une adresse e-mail ou un numéro de téléphone. Retirez-le : les coordonnées du candidat ne sont jamais transmises aux employeurs.
          </p>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Fermer</Button>
          <Button type="button" variant="outline" disabled={blocked} onClick={() => void copy()} data-testid="partner-message-copy"><Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copier le texte</Button>
          <Button type="button" asChild={!blocked} disabled={blocked} className="bg-blue-700 text-white hover:bg-blue-800">
            {blocked ? <span><Mail className="mr-2 h-4 w-4" aria-hidden="true" />Ouvrir ma messagerie</span> : <a href={mailtoLink(null, SUBJECTS[audience](audienceVariables), plain)} data-testid="partner-message-mailto"><Mail className="mr-2 h-4 w-4" aria-hidden="true" />Ouvrir ma messagerie</a>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
