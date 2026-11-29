import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { readDocumentFolders, setDocumentFolder } from "../services/documentFolders";
import { requireValidAdminSession } from "./adminAuth";

/** Rangement manuel des pièces dans l'explorateur de fichiers, côté administrateur (même rangement que le candidat). */
const session = z.string().min(1).max(512);

export const adminDocumentFoldersRouter = router({
  get: publicProcedure.input(z.object({ sessionToken: session, scope: z.string().regex(/^[A-Za-z0-9_:-]{1,60}$/) })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    return { folders: await readDocumentFolders(db, input.scope) };
  }),

  set: publicProcedure
    .input(z.object({ sessionToken: session, scope: z.string().regex(/^[A-Za-z0-9_:-]{1,60}$/), fileKey: z.string().min(3).max(90), folder: z.string().max(30).nullable() }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      try {
        const folders = await setDocumentFolder(db, input.scope, input.fileKey, input.folder);
        const { recordAdminAuditFromContext } = await import("../services/adminAudit");
        await recordAdminAuditFromContext(ctx as any, { adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "document_folder_moved", category: "mutation", resourceType: "candidate", resourceId: input.scope, details: { fileKey: input.fileKey, folder: input.folder } });
        return { folders };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Rangement impossible." });
      }
    }),
});
