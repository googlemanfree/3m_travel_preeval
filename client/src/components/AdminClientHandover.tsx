import { useMemo, useState } from "react";
import { Check, Copy, FileUp, KeyRound, MessageCircle, Trash2 } from "lucide-react";
import { impliedFileType } from "@shared/fileCoherence";
import { isImage, prepareFileForUpload } from "@/lib/prepareUpload";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";

export const HANDOVER_FILE_TYPES = [
  ["passeport", "Passeport"],
  ["cv", "CV"],
  ["diplome", "Diplôme"],
  ["releve_notes", "Relevé de notes"],
  ["photo", "Photo d’identité"],
  ["extrait_naissance", "Acte de naissance"],
  ["casier_judiciaire", "Casier judiciaire"],
  ["justificatif_domicile", "Justificatif de domicile"],
  ["justificatif_paiement", "Justificatif de paiement"],
  ["document_remis_main_propre", "Remis en main propre (décharge)"],
  ["autre", "Autre"],
] as const;
type HandoverFileType = (typeof HANDOVER_FILE_TYPES)[number][0];
type AllowedMime = "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | "application/msword" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const ALLOWED_MIME = new Set<string>(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);

const toDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/** Message prêt à envoyer au client : identifiant, mot de passe provisoire, lien de connexion. */
export function buildCredentialsMessage(input: { fullName: string; loginEmail: string; password: string; url: string; expiresAt?: string }) {
  const until = input.expiresAt ? new Date(input.expiresAt).toLocaleDateString("fr-FR") : null;
  return [
    `Bonjour ${input.fullName},`,
    "",
    "Votre espace candidat 3M TRAVEL AGENCY est ouvert.",
    `Lien : ${input.url}`,
    `Identifiant : ${input.loginEmail}`,
    `Mot de passe provisoire : ${input.password}`,
    "",
    `À votre première connexion, choisissez votre propre mot de passe${until ? ` (le mot de passe provisoire est valable jusqu’au ${until})` : ""}.`,
    "Ne partagez ce message avec personne.",
  ].join("\n");
}

type Item = { file: File; fileType: HandoverFileType };

export type HandoverResult = {
  fullName: string;
  whatsapp: string;
  folderCode: string;
  dossierId: number;
  linkedCandidateId: number | null;
  clientAccessUrl: string;
  clientCredentials: { loginEmail: string; temporaryPassword: string; expiresAt: string } | null;
};

export function AdminClientHandover({ sessionToken, result, onDone }: { sessionToken: string; result: HandoverResult; onDone: () => void }) {
  const { toast } = useToast();
  const upload = trpc.admin.uploadDocumentForCandidate.useMutation();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState(0);
  const [copied, setCopied] = useState<"msg" | "pwd" | null>(null);

  const creds = result.clientCredentials;
  const message = useMemo(
    () => (creds ? buildCredentialsMessage({ fullName: result.fullName, loginEmail: creds.loginEmail, password: creds.temporaryPassword, url: result.clientAccessUrl, expiresAt: creds.expiresAt }) : ""),
    [creds, result.fullName, result.clientAccessUrl],
  );

  const copy = async (text: string, which: "msg" | "pwd") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast({ title: "Copie impossible", description: "Sélectionnez le texte et copiez-le manuellement.", variant: "destructive" });
    }
  };

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    const next: Item[] = [];
    for (const original of Array.from(list)) {
      // Les photos de téléphone (souvent plus de 10 Mo) sont allégées avant le dépôt : rien n'est refusé à tort pour son poids.
      let file = original;
      if (isImage(original)) {
        const prepared = await prepareFileForUpload(original).catch(() => null);
        if (prepared && !prepared.error) {
          file = prepared.file;
          if (prepared.warnings.length) toast({ title: `« ${original.name} » : à vérifier`, description: prepared.warnings.join(" ") });
        }
      }
      if (!ALLOWED_MIME.has(file.type) || file.size > 10 * 1024 * 1024) {
        toast({ title: `« ${original.name} » ignoré`, description: "PDF, image ou Word, 10 Mo maximum.", variant: "destructive" });
        continue;
      }
      next.push({ file, fileType: (impliedFileType(file.name) as HandoverFileType | null) ?? "autre" });
    }
    setItems((current) => [...current, ...next]);
  };

  const submitAll = async () => {
    if (!items.length) return;
    setBusy(true);
    let done = 0;
    try {
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        await upload.mutateAsync({
          sessionToken,
          ...(result.linkedCandidateId ? { candidateId: result.linkedCandidateId } : { agencyDossierId: result.dossierId }),
          fileType: item.fileType,
          fileName: item.file.name,
          mimeType: item.file.type as AllowedMime,
          sizeBytes: item.file.size,
          dataUrl: await toDataUrl(item.file),
          // Un seul message au client, pour le dernier fichier.
          notify: index === items.length - 1,
        });
        done += 1;
        setUploaded(done);
      }
      toast({ title: `${done} document(s) soumis`, description: "Ils sont dans le dossier et visibles dans l’espace du client." });
      setItems([]);
    } catch (error) {
      setItems((current) => current.slice(done));
      toast({ title: "Dépôt interrompu", description: `${done} document(s) enregistré(s). ${error instanceof Error ? error.message : ""}`.trim(), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const whatsappHref = creds ? `https://wa.me/${result.whatsapp.replace(/[^\d]/g, "")}?text=${encodeURIComponent(message)}` : "";

  return (
    <div className="space-y-5" data-testid="admin-client-handover">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        Dossier <strong>{result.folderCode}</strong> créé{creds ? " et compte client ouvert" : ""}.
      </div>

      {creds ? (
        <section className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="Accès du client">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950"><KeyRound className="h-4 w-4" />Accès à remettre au client</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-600">Identifiant</dt><dd className="break-all font-mono">{creds.loginEmail}</dd>
            <dt className="text-slate-600">Mot de passe</dt>
            <dd className="font-mono font-bold" data-testid="handover-password">{creds.temporaryPassword}</dd>
            <dt className="text-slate-600">Valable jusqu’au</dt><dd>{new Date(creds.expiresAt).toLocaleDateString("fr-FR")}</dd>
          </dl>
          <p className="text-xs text-amber-900">Affiché une seule fois : il n’est pas envoyé par e-mail et n’est enregistré nulle part en clair. Le client devra choisir son propre mot de passe à la première connexion.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => copy(creds.temporaryPassword, "pwd")}>
              {copied === "pwd" ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copier le mot de passe
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => copy(message, "msg")}>
              {copied === "msg" ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copier le message complet
            </Button>
            <Button type="button" size="sm" asChild className="bg-green-600 text-white hover:bg-green-700">
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" />Envoyer par WhatsApp</a>
            </Button>
          </div>
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          Le client avait déjà un accès (ou un lien d’activation lui a été envoyé) : aucun mot de passe provisoire n’a été généré. Pour lui en donner un, utilisez « Réinitialiser le mot de passe » dans sa fiche.
        </p>
      )}

      <section className="space-y-3" aria-label="Documents remis par le candidat">
        <h3 className="flex items-center gap-2 text-sm font-bold text-blue-950"><FileUp className="h-4 w-4" />Soumettre les documents remis par le candidat</h3>
        <label className="block cursor-pointer rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 p-4 text-center text-sm text-blue-900 focus-within:ring-2 focus-within:ring-blue-500">
          Choisir ou glisser les fichiers (PDF, image, Word — 10 Mo max)
          <input type="file" multiple className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} />
        </label>
        {items.length > 0 && (
          <ul className="space-y-2">
            {items.map((item, index) => (
              <li key={`${item.file.name}-${index}`} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-sm">
                <span className="min-w-0 flex-1 truncate" title={item.file.name}>{item.file.name}</span>
                <select
                  aria-label={`Type de « ${item.file.name} »`}
                  value={item.fileType}
                  onChange={(event) => setItems((current) => current.map((entry, i) => (i === index ? { ...entry, fileType: event.target.value as HandoverFileType } : entry)))}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  {HANDOVER_FILE_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <button type="button" aria-label={`Retirer « ${item.file.name} »`} className="text-slate-500 hover:text-red-700" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 && (
          <Button type="button" onClick={submitAll} disabled={busy} className="bg-blue-700 text-white hover:bg-blue-800">
            {busy ? `Envoi… ${uploaded}/${items.length + uploaded}` : `Soumettre ${items.length} document(s)`}
          </Button>
        )}
        {uploaded > 0 && !busy && items.length === 0 && <p className="text-xs text-emerald-800">{uploaded} document(s) déjà soumis à ce dossier.</p>}
      </section>

      <div className="flex justify-end"><Button type="button" onClick={onDone}>Terminer</Button></div>
    </div>
  );
}
