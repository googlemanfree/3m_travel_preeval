import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { lookupVerification } from "../services/documentVerification";
import { createJinkoSearchRateLimiter } from "./jinkoHotelSearch";

/** Vérification publique d'un reçu ou d'un protocole par son code : limitée à 20 essais par minute et par adresse. */
const limiter = createJinkoSearchRateLimiter(20, 60_000);

function clientKey(request: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string | undefined } }) {
  const forwarded = request.headers["x-forwarded-for"];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return `docverify:${value?.split(",")[0]?.trim() || request.socket?.remoteAddress || "anonymous"}`;
}

export const documentVerificationRouter = router({
  verify: publicProcedure.input(z.object({ code: z.string().trim().min(4).max(40) })).query(async ({ input, ctx }) => {
    const gate = limiter.check(clientKey(ctx.req as never));
    if (!gate.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Trop d'essais : réessayez dans ${gate.retryAfterSeconds} s.` });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Service indisponible, réessayez plus tard." });
    return lookupVerification(db, input.code);
  }),
});
