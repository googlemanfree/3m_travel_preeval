import type { Express, Request, Response } from "express";
import multer from "multer";
import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { storagePut } from "../storage";
import { requireAdminTreatmentSession } from "./adminCandidateManagement";

/**
 * Pièce jointe d'un message envoyé au candidat depuis la fiche 360 (« Joindre un document »).
 * Le bouton appelait « /api/upload », une route jamais montée côté serveur : le dépôt échouait toujours.
 * Renvoie une adresse « /manus-storage/<clé> », acceptée ensuite par admin.sendCandidate360Message.
 */

interface MulterRequest extends Request {
  file?: Express.Multer.File;
}

export const MESSAGE_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;
const PDF_MIME_TYPES = new Set(["application/pdf", "application/x-pdf"]);
export const MESSAGE_ATTACHMENT_MIME_TYPES = new Set(["application/pdf", "application/x-pdf", "image/jpeg", "image/png"]);

const HTTP_STATUS: Record<string, number> = { UNAUTHORIZED: 401, FORBIDDEN: 403, BAD_REQUEST: 400, NOT_FOUND: 404 };

const upload = multer({
  // Les navigateurs envoient le nom du fichier en UTF-8 : lu en latin1 (défaut de multer), « pièces.pdf » devenait « piÃ¨ces.pdf ».
  defParamCharset: "utf8",
  storage: multer.memoryStorage(),
  limits: { fileSize: MESSAGE_ATTACHMENT_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, MESSAGE_ATTACHMENT_MIME_TYPES.has(file.mimetype)),
});

export function sanitizeAttachmentName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? "document";
  const safeName = baseName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  if (!safeName || safeName === "." || safeName === ".." || safeName.length > 160) throw new Error("Nom de fichier invalide");
  return safeName;
}

/** Le contenu doit correspondre au type déclaré (PDF « %PDF », JPEG, PNG). */
export function isExpectedAttachmentContent(mimeType: string, bytes: Uint8Array): boolean {
  const startsWith = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (PDF_MIME_TYPES.has(mimeType)) return startsWith(0x25, 0x50, 0x44, 0x46);
  if (mimeType === "image/jpeg") return startsWith(0xff, 0xd8, 0xff);
  if (mimeType === "image/png") return startsWith(0x89, 0x50, 0x4e, 0x47);
  return false;
}

function errorResponse(res: Response, error: unknown): void {
  if (error instanceof TRPCError) {
    res.status(HTTP_STATUS[error.code] ?? 500).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : "Erreur lors du dépôt de la pièce jointe";
  const status = /invalide|autorisé|correspond|taille|aucun fichier/i.test(message) ? 400 : 500;
  res.status(status).json({ error: message });
}

export function registerAdminMessageAttachmentUploadRoute(app: Express): void {
  app.post("/api/admin/candidate-message-attachment", (req: MulterRequest, res: Response) => {
    upload.single("file")(req, res, async (uploadError: unknown) => {
      try {
        if (uploadError) {
          const tooLarge = (uploadError as { code?: string })?.code === "LIMIT_FILE_SIZE";
          throw new Error(tooLarge ? "Taille de fichier non autorisée (15 Mo maximum)" : "Fichier invalide");
        }
        const sessionToken = typeof req.body?.sessionToken === "string" ? req.body.sessionToken : "";
        await requireAdminTreatmentSession(req.headers.cookie, sessionToken);
        const file = req.file;
        if (!file) throw new Error("Aucun fichier reçu : seuls les PDF, JPEG et PNG sont autorisés");
        if (file.size <= 0 || file.size > MESSAGE_ATTACHMENT_MAX_BYTES) throw new Error("Taille de fichier non autorisée (15 Mo maximum)");
        if (!MESSAGE_ATTACHMENT_MIME_TYPES.has(file.mimetype) || !isExpectedAttachmentContent(file.mimetype, file.buffer)) {
          throw new Error("Le contenu du fichier ne correspond pas au format déclaré (PDF, JPEG ou PNG attendu)");
        }
        const safeName = sanitizeAttachmentName(file.originalname);
        const key = `candidate-messages/attachments/${Date.now()}-${randomBytes(12).toString("hex")}-${safeName}`;
        const stored = await storagePut(key, file.buffer, file.mimetype);
        res.status(201).json({ success: true, url: stored.url, name: file.originalname.slice(0, 255) || safeName, mimeType: file.mimetype, size: file.size });
      } catch (error) {
        console.error("[AdminMessageAttachmentUpload] Error:", error);
        errorResponse(res, error);
      }
    });
  });
}
