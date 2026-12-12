import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { buildApiNotFoundPayload } from "./apiJsonContract";
import { securityHeadersMiddleware } from "./securityHeaders";
import { registerOAuthRoutes } from "./oauth";
import { registerGoogleCandidateOAuthRoutes } from "../googleCandidateOAuth";
import { registerStorageProxy } from "./storageProxy";
import { registerCandidateUploadRoute, registerPublicUploadRoute } from "../routers/candidateUpload";
import { registerTestInstanceEntry } from "./testInstanceEntry";
import { registerAgencyDossierUploadRoute } from "../routers/agencyDossierUpload";
import { registerOpeningPaymentProofUploadRoute } from "../routers/openingPaymentProofUpload";
import { registerAdminMessageAttachmentUploadRoute } from "../routers/adminMessageAttachmentUpload";
import { registerAdminDossierExportRoute } from "../routers/adminDossierExport";
import { registerPublicHealthRoute } from "../publicHealth";
import { registerClientErrorRoute } from "./clientErrorReport";
import { registerCinetPayWebhook } from "../routers/cinetpayWebhook";
import { handleEvaluationJob } from "../scheduled/evaluationJob";
import { handleEvaluationBilanJob } from "../scheduled/evaluationBilanJob";
import { startBilanAutoWorker } from "../services/bilanAuto/runtime";
import { handleBilanEmailWebhook } from "../services/bilanAuto/emailWebhook";
import { handleComplianceMonthlyReportJob } from "../scheduled/complianceMonthlyReportJob";
import { handlePassportPendingWeeklyAlertJob } from "../scheduled/passportPendingWeeklyAlertJob";
import { handleExternalLinkCheckJob } from "../scheduled/externalLinkCheckJob";
import { handleDocumentReminderJob, handleReminderStop } from "../scheduled/documentReminderJob";
import { handleSignatureAndConfirmationRemindersJob } from "../scheduled/signatureAndConfirmationRemindersJob";
import { handlePilotageAutomationJob } from "../scheduled/pilotageAutomationJob";
import { handleAlertConfirm, handleAlertStop } from "../scheduled/flightPriceAlerts";
import { handleEvaluationReviewDeadlineAlertJob } from "../scheduled/evaluationReviewDeadlineAlertJob";
import { initEvaluationCron } from "../cron/evaluationCron";
import { initScheduledJobsCron } from "../cron/scheduledJobsCron";
import { startCountryGuidesRefresh } from "../services/countryGuidesSnapshot";
import { startPublicJobOffersRefresh } from "../services/jobOffersSnapshot";
import { requireCronSecret } from "./scheduledAuth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { applications, evaluationEmails } from "../../drizzle/schema";
import { and, eq, isNull } from "drizzle-orm";
import { verifyEvaluationEmailTrackingToken } from "../services/evaluationEmailCommunication";
import { startProcedureWorkflowAuto } from "../services/procedureWorkflow";
import { startProgressUpdateAuto } from "../services/clientCommunication";
import { startProtocolRelanceAuto } from "../services/protocolRelance";
import { startActivationRelanceAuto } from "../services/activationRelance";
import { startWeeklyReportAuto } from "../services/weeklyReport";
import { startConsultationRemindersAuto } from "../services/consultationSlots";
import { startCircuitDeadlineAuto } from "../services/procedureCircuit";
import { startDeliverablesFollowUpAuto } from "../services/agencyDeliverables";
import { backgroundJobsEnabled } from "../services/backgroundJobsSwitch";
import { startActivationGuard } from "../services/activationGuard";
import { startBilanAutoRelance } from "../services/bilanFollowUpActions";
import { recordBilanViewed } from "../services/bilanReceipts";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.use(securityHeadersMiddleware);
  // .click → .com (301) : évite le doublon SEO et les aperçus WhatsApp/Facebook obsolètes.
  app.use((req, res, next) => {
    const host = String(req.hostname || req.headers.host || "")
      .split(":")[0]
      .toLowerCase();
    if (host === "3mtravelagency.click" || host === "www.3mtravelagency.click") {
      const target = `https://www.3mtravelagency.com${req.originalUrl || "/"}`;
      res.set({ "Cache-Control": "public, max-age=86400" });
      return res.redirect(301, target);
    }
    return next();
  });
  // Configure body parser with larger size limit for file uploads
  // Webhook signé du fournisseur d'e-mail : corps brut requis pour vérifier la signature (déclaré avant express.json).
  app.post("/api/webhooks/bilan-email", express.raw({ type: "*/*", limit: "256kb" }), handleBilanEmailWebhook);
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  registerGoogleCandidateOAuthRoutes(app);
  registerCandidateUploadRoute(app);
  registerTestInstanceEntry(app);
  registerPublicUploadRoute(app);
  registerAgencyDossierUploadRoute(app);
  registerOpeningPaymentProofUploadRoute(app);
  registerAdminMessageAttachmentUploadRoute(app);
  registerAdminDossierExportRoute(app);
  registerPublicHealthRoute(app);
  registerClientErrorRoute(app);
  registerCinetPayWebhook(app);
  // Les anciennes routes /api/documents/{upload,download,list,delete} (documentsRoutes.ts) ne sont PLUS montées : elles
  // n'exigeaient aucune authentification (lecture, liste et suppression de pièces par simple code de dossier, dépôt
  // de fichiers par n'importe qui) et aucun écran ne les utilise. Les dépôts passent par les routes authentifiées
  // ci-dessus (candidat, agence, justificatif de paiement).
  // Scheduled jobs
  app.post("/api/scheduled/evaluation-job", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleEvaluationJob(req, res);
  });
  app.post("/api/scheduled/evaluation-bilan-job", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleEvaluationBilanJob(req, res);
  });
  app.post("/api/scheduled/compliance-monthly-report", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleComplianceMonthlyReportJob(req, res);
  });
  // Relances des pièces manquantes (J+3, J+7, J+14, 3 au maximum). Corps {"dryRun": true} : aperçu sans envoi.
  app.post("/api/scheduled/document-reminders", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleDocumentReminderJob(req, res);
  });
  // Rappels protocole N°01/N°02 + confirmation bilan (J+2, anti-doublon 3 j). Corps {"dryRun": true} : aperçu.
  app.post("/api/scheduled/signature-confirmation-reminders", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleSignatureAndConfirmationRemindersJob(req, res);
  });
  // Vague 2–3 : activation COMPTE→3M, relances pilotage, avance Kanban sûre. Corps {"dryRun": true} : aperçu.
  app.post("/api/scheduled/pilotage-automation", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handlePilotageAutomationJob(req, res);
  });
  // Compteur anonyme des ouvertures de fiches pays (tableau « Conversions par pays »), une par navigateur, pays et jour.
  app.post("/api/track/country-visit", express.text({ type: "text/plain", limit: "2kb" }), (req, res) => {
    void import("../services/countryVisitBeacon").then(({ handleCountryVisit }) => handleCountryVisit(req, res)).catch(() => { if (!res.headersSent) res.status(204).end(); });
  });
  // Désinscription des rappels (lien signé dans chaque e-mail de rappel).
  app.get("/api/reminders/stop", (req, res) => {
    void handleReminderStop(req, res);
  });
  // Alertes de tarif de vol : confirmation (double consentement) et suppression par lien à jeton secret.
  app.get("/api/flight-alerts/confirm", (req, res) => {
    void handleAlertConfirm(req, res);
  });
  app.get("/api/flight-alerts/stop", (req, res) => {
    void handleAlertStop(req, res);
  });
  app.post("/api/scheduled/passport-pending-weekly-alert", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handlePassportPendingWeeklyAlertJob(req, res);
  });
  app.post("/api/scheduled/external-link-check", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleExternalLinkCheckJob(req, res);
  });
  app.post("/api/scheduled/evaluation-review-deadline-alerts", (req, res) => {
    if (!requireCronSecret(req, res)) return;
    void handleEvaluationReviewDeadlineAlertJob(req, res);
  });
  app.get("/api/evaluation-email/open/:token.gif", async (req, res) => {
    const transparentGif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
    const emailId = verifyEvaluationEmailTrackingToken(req.params.token);
    if (emailId) {
      try {
        const db = await getDb();
        if (db) {
          const tracked = (await db.select({ id: evaluationEmails.id, evaluationId: evaluationEmails.evaluationId }).from(evaluationEmails).where(eq(evaluationEmails.id, emailId)).limit(1))[0];
          if (tracked) {
            const openedAt = new Date();
            await db.update(evaluationEmails).set({ openedAt }).where(and(eq(evaluationEmails.id, emailId), isNull(evaluationEmails.openedAt)));
            // Première ouverture seulement : alerte dans l'administration et e-mail à l'agence.
            await recordBilanViewed(db, tracked.evaluationId, "e-mail");
          }
        }
      } catch (error) {
        console.error("[Evaluation Email Tracking] Unable to record opening", error);
      }
    }
    res.status(200).set({ "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, private", Pragma: "no-cache" }).end(transparentGif);
  });
  // Initialize Cron Jobs
  try {
    await initEvaluationCron();
  } catch (error) {
    console.error("[Server] Erreur lors de l'initialisation du Cron Job:", error);
  }
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Ne jamais laisser un chemin tRPC non reconnu tomber dans le fallback SPA :
  // un document HTML commençant par <!doctype> ne peut pas être décodé par le client.
  // Ce garde-fou conserve un contrat JSON explicite pour les erreurs de routage.
  app.use("/api/trpc", (req, res) => {
    res.status(404).json(buildApiNotFoundPayload(req.path));
  });
  // Compatibilité legacy : cette URL doit continuer à ouvrir l’évaluation gratuite.
  // Le handler est enregistré avant Vite/statique afin que curl et le navigateur
  // reçoivent le même 301, quel que soit le mode de déploiement.
  app.get("/evaluation-primaire", (_req, res) => {
    res.set({ "Cache-Control": "public, max-age=3600" });
    return res.redirect(301, "/#evaluation-multi");
  });
  app.get("/evaluation-rapide-enhanced", (_req, res) => {
    res.set({ "Cache-Control": "public, max-age=3600" });
    return res.redirect(301, "/#evaluation-multi");
  });
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  // Instance de test seulement (RUN_MIGRATIONS=1) : base migrée et compte de test prêts AVANT d'accepter du trafic.
  try {
    const database = await getDb();
    if (database) {
      const { bootstrapTestInstance } = await import("../services/testInstanceBootstrap");
      await bootstrapTestInstance(database);
    }
  } catch (error) {
    console.error("[instance-de-test] préparation impossible :", error instanceof Error ? error.message : error);
  }
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // État du schéma au démarrage (une requête) : repère tout de suite une base vide ou non migrée.
    void getDb().then(async (database) => {
      if (!database) { console.warn("[db] aucune base configurée (DATABASE_URL absente)."); return; }
      try {
        const [rows] = (await database.execute(sql`SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()`)) as unknown as [Array<{ n: number | string }>];
        console.log(`[db] schéma : ${Number(rows?.[0]?.n ?? 0)} table(s).`);
      } catch (error) {
        console.warn("[db] état du schéma illisible :", error instanceof Error ? error.message : error);
      }
    });
    // Listes de pièces relues par les conseillers : rechargées toutes les minutes, sur toutes les instances.
    void import("../services/countryGridOverrides").then(({ startGridOverrideSync }) => startGridOverrideSync(getDb));
    // Offres d'emploi publiées : lues par le prérendu et le plan du site sur toutes les instances (lecture seule, légère).
    startPublicJobOffersRefresh();
    if (!backgroundJobsEnabled()) {
      console.log("[taches-automatiques] JOBS_ENABLED=off : aucune tâche automatique ni envoi planifié sur cette instance.");
      return;
    }
    initScheduledJobsCron(port);
    startCountryGuidesRefresh();
    startActivationGuard();
    startBilanAutoRelance();
    startProtocolRelanceAuto();
    startActivationRelanceAuto();
    startWeeklyReportAuto();
    startConsultationRemindersAuto();
    startCircuitDeadlineAuto();
    startDeliverablesFollowUpAuto();
    startProgressUpdateAuto();
    startProcedureWorkflowAuto();
    startBilanAutoWorker();
  });
}

startServer().catch(console.error);
