import { Toaster } from "@/components/ui/sonner";
import React from "react";
import { lazyRoutePage, lazyWithTimeout } from "./lib/lazyWithTimeout";
import { TooltipProvider } from "@/components/ui/tooltip";
const NotFound = lazyWithTimeout(() => import("./pages/NotFound"));
import { Route, Switch, Redirect, useLocation } from "wouter";
import { captureReferralCodeFromUrl } from "./lib/referral";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AnimationPreferencesProvider } from "./contexts/AnimationPreferencesContext";
import { FontSizePreferencesProvider } from "./contexts/FontSizePreferencesContext";
import { LanguageProvider } from "./contexts/LanguageContext";
import CookieConsent from "./components/CookieConsent";
import SkipToContent, { MAIN_CONTENT_ID } from "./components/SkipToContent";
import AuthGuard from "./components/AuthGuard";
import { useCandidateAuth } from "./hooks/useCandidateAuth";
import { installContactTracking } from "./lib/contactTracking";
import SessionLoader from "./components/SessionLoader";
import Home from "./pages/Home";
const AdminClientMessenger = lazyWithTimeout(() => import("./components/AdminClientMessenger"));
const EnHome = lazyWithTimeout(() => import("./pages/EnHome"));
const CountryDetailPage = lazyRoutePage(() => import("./pages/CountryDetailPage"));
const Flights = lazyRoutePage(() => import("./pages/Flights"));
const Register = lazyRoutePage(() => import("./pages/Register"));
const Login = lazyWithTimeout(() => import("./pages/Login"));
const SupprimerMonCompte = lazyRoutePage(() => import("./pages/SupprimerMonCompte"));
const VerifyEmail = lazyWithTimeout(() => import("./pages/VerifyEmail"));
const VerifyEmailLink = lazyRoutePage(() => import("./pages/VerifyEmailLink"));
const VerifyEmailSent = lazyWithTimeout(() => import("./pages/VerifyEmailSent"));
const ConfirmEmailChange = lazyWithTimeout(() => import("./pages/ConfirmEmailChange"));
const AccessRecoveryRequest = lazyWithTimeout(() => import("./pages/AccessRecoveryRequest"));
const CompleteProfile = lazyWithTimeout(() => import("./pages/CompleteProfile"));
const ForgotPassword = lazyWithTimeout(() => import("./pages/ForgotPassword"));
const ResetPassword = lazyWithTimeout(() => import("./pages/ResetPassword"));
const CandidateChangePassword = lazyWithTimeout(() => import("./pages/CandidateChangePassword"));
const OpenDossier = lazyWithTimeout(() => import("./pages/OpenDossier"));
const PaymentSuccess = lazyWithTimeout(() => import("./pages/PaymentSuccess"));
const PaymentFailed = lazyWithTimeout(() => import("./pages/PaymentFailed"));
const VerifyApplicationEmail = lazyRoutePage(() => import("./pages/VerifyApplicationEmail"));
const AdminConsultationRequests = lazyWithTimeout(() => import("./pages/AdminConsultationRequests"));
const AdminsList = lazyWithTimeout(() => import("./pages/AdminsList"));
const SuperAdminDashboard = lazyWithTimeout(() => import("./pages/SuperAdminDashboard"));
const CandidatesManager = lazyWithTimeout(() => import("./pages/CandidatesManager"));
const AdminBilansAutomatises = lazyWithTimeout(() => import("./pages/AdminBilansAutomatises"));
const AdminDataCoherence = lazyWithTimeout(() => import("./pages/AdminDataCoherence"));
const AdminDocuments = lazyWithTimeout(() => import("./pages/AdminDocuments"));
const AdminAccompagnement = lazyWithTimeout(() => import("./pages/AdminAccompagnement"));
const AdminAgencyDossiers = lazyWithTimeout(() => import("./pages/AdminAgencyDossiers"));
const AdminDossierVerification = lazyWithTimeout(() => import("./pages/AdminDossierVerification"));
const AdminUsersManagement = lazyWithTimeout(() => import("./pages/AdminUsersManagement"));
const AdminAddDossier = lazyWithTimeout(() => import("./pages/AdminAddDossier"));
const AdminDocumentVerification = lazyWithTimeout(() => import("./pages/AdminDocumentVerification").then((module) => ({ default: module.AdminDocumentVerification })));
const AdminProcedures = lazyWithTimeout(() => import("./pages/AdminProcedures"));
const AdminDestinationMedia = lazyWithTimeout(() => import("./pages/AdminDestinationMedia"));
const AdminMediaLibrary = lazyWithTimeout(() => import("./pages/AdminMediaLibrary"));
const AdminUserDetails = lazyWithTimeout(() => import("./pages/AdminUserDetails"));
const VisaEtudes = lazyRoutePage(() => import("./pages/VisaEtudes"));
const VisaTravail = lazyRoutePage(() => import("./pages/VisaTravail"));
// Canada : page publique critique — un chunk lazy manquant (cache SW / déploiement) laissait autrefois /canada en
// écran blanc. Elle est désormais préchargée avant le premier rendu (voir INITIAL_ROUTE_PRELOADS et lazyRoutePage).
const Canada = lazyRoutePage(() => import("./pages/Canada"));
const CanadaCrsPage = lazyWithTimeout(() => import("./pages/CanadaCrsPage"));
const Schengen = lazyRoutePage(() => import("./pages/Schengen"));
const Formation = lazyRoutePage(() => import("./pages/Formation"));
const AfriqueCentrale = lazyRoutePage(() => import("./pages/AfriqueCentrale"));
const CniPasseport = lazyRoutePage(() => import("./pages/CniPasseport"));
// Pages de contenu chargées à la demande : hors du lot d'entrée, et leur <html lang> n'est plus écrasé par LanguageProvider au montage.
const Faq = lazyWithTimeout(() => import("./pages/Faq"));
const VerifierAgence = lazyWithTimeout(() => import("./pages/VerifierAgence"));
const VerifierDocument = lazyWithTimeout(() => import("./pages/VerifierDocument"));
const GuidesHub = lazyWithTimeout(() => import("./pages/GuidesHub"));
const EnFaq = lazyWithTimeout(() => import("./pages/EnFaq"));
const HireAfricanTalentFr = lazyWithTimeout(() => import("./pages/HireAfricanTalent").then((m) => ({ default: m.HireAfricanTalentFr })));
const HireAfricanTalentEn = lazyWithTimeout(() => import("./pages/HireAfricanTalent").then((m) => ({ default: m.HireAfricanTalentEn })));
const VerifiedPartners = lazyWithTimeout(() => import("./pages/VerifiedPartners"));
const ApplicationMobile = lazyWithTimeout(() => import("./pages/ApplicationMobile"));
const PreEvaluation = lazyWithTimeout(() => import("./pages/PreEvaluation"));
const AlerteArnaque = lazyWithTimeout(() => import("./pages/AlerteArnaque"));
const EnVerifyAgency = lazyWithTimeout(() => import("./pages/EnVerifyAgency"));
const EnPricing = lazyWithTimeout(() => import("./pages/EnPricing"));
const EnContact = lazyWithTimeout(() => import("./pages/EnContact"));
const EnProcedures = lazyWithTimeout(() => import("./pages/EnProcedures"));
const GuidePage = lazyWithTimeout(() => import("./pages/GuidePage"));
const JobOffersPublic = lazyWithTimeout(() => import("./pages/JobOffersPublic"));
const UniversityPartners = lazyWithTimeout(() => import("./pages/UniversityPartners"));
const UniversityPartnerSpace = lazyWithTimeout(() => import("./pages/UniversityPartnerSpace"));
const TrustProof = lazyWithTimeout(() => import("./pages/TrustProof"));
const OurProofs = lazyWithTimeout(() => import("./pages/OurProofs"));
const EnFreeAssessment = lazyWithTimeout(() => import("./pages/EnFreeAssessment"));
const JobOfferDetailPage = lazyWithTimeout(() => import("./pages/JobOffersPublic").then((module) => ({ default: module.JobOfferDetailPage })));
const Services = lazyRoutePage(() => import("./pages/Services"));
const Paiement = lazyWithTimeout(() => import("./pages/Paiement"));
const SuiviVol = lazyWithTimeout(() => import("./pages/SuiviVol"));
const ProcedureLuxembourg = lazyWithTimeout(() => import("./pages/ProcedureLuxembourg"));
const ProcedureAllemagneFormation = lazyWithTimeout(() => import("./pages/ProcedureAllemagneFormation"));
const ProcedureAutricheSuisseFormation = lazyWithTimeout(() => import("./pages/ProcedureAutricheSuisseFormation"));
const DestinationFormationPage = lazyWithTimeout(() => import("./pages/DestinationFormationPage"));
const DestinationsHub = lazyRoutePage(() => import("./pages/DestinationsHub"));
const EvisaRequestForm = lazyWithTimeout(() => import("./pages/EvisaRequestForm"));
const EvaluationResult = lazyWithTimeout(() => import("./pages/EvaluationResult"));
const Ressources = lazyWithTimeout(() => import("./pages/Ressources"));
const ResourceCountryPage = lazyWithTimeout(() => import("./pages/ResourceCountryPage"));
const CountryGuides = lazyWithTimeout(() => import("./pages/CountryGuides"));
const CountryGuide = lazyWithTimeout(() => import("./pages/CountryGuide"));
const DocumentChecklistTool = lazyWithTimeout(() => import("./pages/DocumentChecklistTool"));
const MobilityOrientationTool = lazyWithTimeout(() => import("./pages/MobilityOrientationTool"));
const BudgetSimulatorTool = lazyWithTimeout(() => import("./pages/BudgetSimulatorTool"));
const WhatsNew = lazyWithTimeout(() => import("./pages/WhatsNew"));
const ProcedureResourceGuide = lazyWithTimeout(() => import("./pages/ProcedureResourceGuide"));
const Fiches = lazyWithTimeout(() => import("./pages/Fiches"));
const TranslationOrder = lazyWithTimeout(() => import("./pages/TranslationOrder"));
const AssuranceInscription = lazyWithTimeout(() => import("./pages/AssuranceInscription"));
const Evisa = lazyRoutePage(() => import("./pages/Evisa"));
const EvisaDemande = lazyWithTimeout(() => import("./pages/EvisaDemande"));
const About = lazyRoutePage(() => import("./pages/About"));
const Contact = lazyRoutePage(() => import("./pages/Contact"));
const PolitiqueConfidentialite = lazyWithTimeout(() => import("./pages/PolitiqueConfidentialite"));
const DossierConfirmation = lazyWithTimeout(() => import("./pages/DossierConfirmation"));
const ConditionsUtilisation = lazyWithTimeout(() => import("./pages/ConditionsUtilisation"));
const MentionsLegales = lazyWithTimeout(() => import("./pages/MentionsLegales"));
const Accessibility = lazyWithTimeout(() => import("./pages/Accessibility"));
const Sitemap = lazyWithTimeout(() => import("./pages/Sitemap"));
const ServiceStatus = lazyWithTimeout(() => import("./pages/ServiceStatus"));
const EmployerPortal = lazyWithTimeout(() => import("./pages/EmployerPortal"));
const PartnerInvitationActivation = lazyWithTimeout(() => import("./pages/PartnerInvitationActivation"));
const PlacementPartnerPortal = lazyWithTimeout(() => import("./pages/PlacementPartnerPortal"));
const Partnership = lazyWithTimeout(() => import("./pages/Partnership"));
const PartnershipSignature = lazyWithTimeout(() => import("./pages/PartnershipSignature"));
const ConventionSignature = lazyWithTimeout(() => import("./pages/ConventionSignature"));
const VisaPartnerSpace = lazyWithTimeout(() => import("./pages/VisaPartnerSpace"));
const PartnershipSpace = lazyWithTimeout(() => import("./pages/PartnershipSpace"));
const PartnersHub = lazyRoutePage(() => import("./pages/PartnersHub"));
const AdminEvaluation = lazyWithTimeout(() => import("./pages/AdminEvaluation"));
const AdminLogin = lazyWithTimeout(() => import("./pages/AdminLogin"));
const AdminChangePasswordRequired = lazyWithTimeout(() => import("./pages/AdminChangePasswordRequired"));
const AdminEvaluations = lazyWithTimeout(() => import("./pages/AdminEvaluations"));
const Tourism = lazyRoutePage(() => import("./pages/Tourism"));
// Le dock est un composant global affiché sur les pages publiques. Un import
// dynamique de ce module provoquait parfois un échec de chunk sur les aperçus
// déjà ouverts après une mise à jour ; l’import statique garde le dock fiable
// tout en conservant son montage différé après le premier paint ci-dessous.
import { FloatingToolsDock } from "./components/FloatingToolsDock";
const ConfirmEmail = lazyRoutePage(() => import("./pages/ConfirmEmail"));
const SubmitDocuments = lazyWithTimeout(() => import("./pages/SubmitDocuments"));
const HowItWorks = lazyRoutePage(() => import("./pages/HowItWorks"));
const EvisaDetailPage = lazyWithTimeout(() => import("./pages/EvisaDetailPage"));
const DocumentCompliancePage = lazyWithTimeout(() => import("./pages/DocumentCompliancePage"));
const PaymentErrorPage = lazyWithTimeout(() => import("./pages/PaymentErrorPage"));
const ConsultationBooking = lazyWithTimeout(() => import("./pages/ConsultationBooking"));
const DossierTracking = lazyWithTimeout(() => import("./pages/DossierTracking"));
const MultiServiceCart = lazyWithTimeout(() => import("./pages/MultiServiceCart"));
const FlightBookingCheckout = lazyWithTimeout(() => import("./pages/FlightBookingCheckout"));
// Pages publiques critiques : hors du lot d’entrée, mais préchargées avant le premier rendu React quand on arrive
// directement dessus (le pré-rendu SEO et l’indicateur de démarrage restent affichés pendant ce temps), et préchargées
// pendant les temps morts sinon. Voir INITIAL_ROUTE_PRELOADS ci-dessous et lazyRoutePage.
import { MultiServiceCartProvider } from "./contexts/MultiServiceCartContext";
import { OfficeContactProvider } from "./contexts/OfficeContactContext";
import { FloatingWidgetsPreferencesProvider, useFloatingWidgetsPreferences } from "./contexts/FloatingWidgetsPreferencesContext";
import { HighContrastProvider } from "./contexts/HighContrastContext";

// Garde d'administration (cloche, double authentification) chargée avec les pages admin : jamais dans le premier chargement public.
const AdminGuard = lazyRoutePage(() => import("./components/AdminGuard"));
const Tarifs = lazyWithTimeout(() => import("./pages/Tarifs"));
const Avis = lazyWithTimeout(() => import("./pages/Avis"));
const OfficialSources = lazyWithTimeout(() => import("./pages/OfficialSources"));
const Blog = lazyWithTimeout(() => import("./pages/Blog"));
const StudyDestinationArticle = lazyWithTimeout(() => import("./pages/StudyDestinationArticle"));
const EvaluationSpace = lazyWithTimeout(() => import("./pages/EvaluationSpace"));
const AdminDashboard = lazyWithTimeout(() => import("./pages/AdminDashboard"));
const AdminClientSpaceLivePreview = lazyWithTimeout(() => import("./pages/AdminClientSpaceLivePreview"));
const AdminSecurityTotp = lazyWithTimeout(() => import("./pages/AdminSecurityTotp"));
const AdminEmailCenter = lazyWithTimeout(() => import("./pages/AdminEmailCenter"));
const AdminEmailSettings = lazyWithTimeout(() => import("./pages/AdminEmailSettings"));
const FlightAgentDashboard = lazyWithTimeout(() => import("./pages/FlightAgentDashboard"));
const AmbassadorProgram = lazyWithTimeout(() => import("./pages/AmbassadorProgram"));
const CinetPayPayment = lazyWithTimeout(() => import("./pages/CinetPayPayment"));
const CinetPayFlightPayment = lazyWithTimeout(() => import("./pages/CinetPayFlightPayment"));
const PaymentMethodSelection = lazyWithTimeout(() => import("./pages/PaymentMethodSelection"));
const PaymentAgencyConfirmation = lazyWithTimeout(() => import("./pages/PaymentAgencyConfirmation"));
const AdminCustomerReviews = lazyWithTimeout(() => import("./pages/AdminCustomerReviews"));
const AdminInsuranceRequests = lazyWithTimeout(() => import("./pages/AdminInsuranceRequests"));
const AdminAccessRecovery = lazyWithTimeout(() => import("./pages/AdminAccessRecovery"));
import { useSessionTimeout } from "./_core/hooks/useSessionTimeout";
import Navbar from "./components/Navbar";
import { FooterLegal } from "./components/FooterLegal";
import PageTransition from "./components/PageTransition";
import PageLoadingFallback from "./components/PageLoadingFallback";
import ChunkReloadNotice from "./components/ChunkReloadNotice";
import NavigationProgress from "./components/NavigationProgress";
import ScrollRevealManager from "./components/ScrollRevealManager";
import DomTranslationBridge from "./i18n/DomTranslationBridge";
import ReadingProgress from "./components/ReadingProgress";
import MotionPreferenceBridge from "./components/MotionPreferenceBridge";
import PwaStatusNotice from "./components/PwaStatusNotice";
import ApiConnectionFallback from "./components/ApiConnectionFallback";
import "./styles/carnetSerie24.css";
import "./styles/carnetSerie25.css";
import "./styles/carnetSerie26.css";
import "./styles/carnetSerie32.css";
import "./styles/carnetSerie33.css";

const FlightFavorites = lazyWithTimeout(() => import("./pages/FlightFavorites"));
const AdminAIEvaluationDashboard = lazyWithTimeout(() => import("./pages/AdminAIEvaluationDashboard"));
const Admin = lazyWithTimeout(() => import("./pages/Admin"));
const ProceduresAdvanced = lazyRoutePage(() => import("./pages/ProceduresAdvanced"));
const CountryComparisonPage = lazyWithTimeout(() => import("./pages/CountryComparisonPage"));
const EvisasAdvanced = lazyWithTimeout(() => import("./pages/EvisasAdvanced"));
const Evaluation = lazyWithTimeout(() => import("./pages/Evaluation"));
const PrimeJourney = lazyWithTimeout(() => import("./pages/PrimeJourney"));
const Community = lazyWithTimeout(() => import("./pages/Community"));
const AdminDigitalServices = lazyWithTimeout(() => import("./pages/AdminDigitalServices"));

/**
 * /evaluation : évaluation complète pour un candidat connecté ; un visiteur sans
 * compte est conduit vers l’évaluation gratuite de l’accueil (envoi sans compte),
 * en conservant projet, destination et paramètres de campagne.
 */
function EvaluationEntry() {
  const { isAuthenticated } = useCandidateAuth();
  if (isAuthenticated) {
    return (
      <AuthGuard message="Vous devez créer un compte pour faire votre évaluation.">
        <Evaluation />
      </AuthGuard>
    );
  }
  const search = typeof window === "undefined" ? "" : window.location.search;
  return <Redirect to={`/${search}#evaluation-multi`} />;
}

/**
 * Pages publiques préchargées : celle de l’URL d’arrivée avant le premier rendu (main.tsx), les autres quand le navigateur
 * est inactif. Une route absente de cette liste fonctionne quand même : elle affiche simplement « Chargement… » le temps
 * de télécharger sa page, comme les autres pages différées.
 */
export const INITIAL_ROUTE_PRELOADS = [
  ["/register", Register],
  ["/signup", Register],
  ["/confirm-email", ConfirmEmail],
  ["/verify-email-link", VerifyEmailLink],
  ["/verify-application-email", VerifyApplicationEmail],
  ["/flights", Flights],
  ["/evisa", Evisa],
  ["/about", About],
  ["/contact", Contact],
  ["/partenaires", PartnersHub],
  ["/en/partners", PartnersHub],
  ["/how-it-works", HowItWorks],
  ["/canada", Canada],
  ["/schengen", Schengen],
  ["/etudes", VisaEtudes],
  ["/travail", VisaTravail],
  ["/formation", Formation],
  ["/afrique-centrale", AfriqueCentrale],
  ["/cni-passeport", CniPasseport],
  ["/services", Services],
  ["/procedures", ProceduresAdvanced],
  ["/destinations", DestinationsHub],
  ["/destinations/:countryId", CountryDetailPage],
  ["/procedures/:countryId", CountryDetailPage],
  ["/en/destinations/:countryId", CountryDetailPage],
  ["/en/procedures/:countryId", CountryDetailPage],
  ["/tourisme", Tourism],
] as const;

function Router() {
  // Gérer l'inactivité et la déconnexion automatique
  useSessionTimeout();
  return (
    <Switch>
      {/* Pages publiques (SANS authentification) */}
      <Route path={"/"} component={Home} />
      <Route path={"/en"} component={EnHome} />
      <Route path={"/en/faq"} component={EnFaq} />
      <Route path={"/en/verify-an-agency"} component={EnVerifyAgency} />
      <Route path={"/en/pricing"} component={EnPricing} />
      <Route path={"/en/contact"} component={EnContact} />
      <Route path={"/en/procedures"} component={EnProcedures} />
      {/* Évaluation gratuite en anglais : même formulaire que l'accueil, interface anglaise. */}
      <Route path={"/en/free-assessment"} component={EnFreeAssessment} />
      <Route path={"/en/outils/liste-de-pieces"} component={DocumentChecklistTool} />
      <Route path={"/en/outils/parcours-mobilite"} component={MobilityOrientationTool} />
      <Route path={"/en/outils/budget-mobilite"} component={BudgetSimulatorTool} />
      <Route path={"/en/canada/crs"} component={CanadaCrsPage} />
      <Route path={"/en/afrique-centrale"} component={AfriqueCentrale} />
      <Route path={"/en/application"} component={ApplicationMobile} />
      <Route path={"/en/accessibilite"} component={Accessibility} />
      <Route path={"/en/etudes"} component={VisaEtudes} />
      <Route path={"/en/travail"} component={VisaTravail} />
      <Route path={"/en/services"} component={Services} />
      <Route path={"/en/evisas"} component={EvisasAdvanced} />
      <Route path={"/register"} component={Register} />
      <Route path={"/signup"} component={Register} />
      <Route path={"/confirm-email"} component={ConfirmEmail} />
      <Route path={"/login"} component={Login} />
      <Route path={"/parcours"} component={PrimeJourney} />
      <Route path={"/3m-solutions"} component={Community} />
      <Route path={"/3m-digital"}>{() => <Redirect to="/3m-solutions" />}</Route>
      <Route path={"/communaute"}>{() => <Redirect to="/3m-solutions" />}</Route>
      <Route path={"/evaluation-canada"}>{() => <Redirect to="/evaluation?source=facebook&campaign=Canada" />}</Route>
      <Route path={"/evaluation"} component={EvaluationEntry} />
      <Route path={"/mon-espace"}>
        <AuthGuard message="Veuillez créer un compte ou vous connecter pour accéder à votre espace.">
          <EvaluationSpace />
        </AuthGuard>
      </Route>
      <Route path={"/verify-email"} component={VerifyEmail} />
      <Route path={"/verify-email-link"} component={VerifyEmailLink} />
      <Route path={"/verify-email-sent"} component={VerifyEmailSent} />
      <Route path={"/confirm-email-change"} component={ConfirmEmailChange} />
      <Route path={"/assistance-acces"} component={AccessRecoveryRequest} />
      <Route path={"/complete-profile"} component={CompleteProfile} />
      <Route path={"/forgot-password"} component={ForgotPassword} />
      <Route path={"/reset-password"} component={ResetPassword} />
      <Route path={"/changer-mot-de-passe"} component={CandidateChangePassword} />
      <Route path={"/payment/method-selection"} component={PaymentMethodSelection} />
      <Route path={"/payment/agency-confirmation"} component={PaymentAgencyConfirmation} />
      <Route path={"/payment/success"}>{() => <Redirect to="/payment-success" />}</Route>
      <Route path={"/payment/error"} component={PaymentErrorPage} />
      <Route path={"/payment/flight/:requestId"} component={CinetPayFlightPayment} />
      <Route path={"/payment/:dossierNumber"} component={CinetPayPayment} />
      <Route path={"/consultation"} component={ConsultationBooking} />
      <Route path={"/suivi/:token"} component={DossierTracking} />

      {/* Pages protégées — nécessitent un compte 3M TRAVEL AGENCY */}
      <Route path={"/flights"} component={Flights} />
      <Route path={"/billets"}>{() => <Redirect to="/flights" />}</Route>
      <Route path={"/3m-booking"}>{() => <Redirect to="/flights#3m-booking" />}</Route>
      <Route path={"/vols"}>{() => <Redirect to="/flights" />}</Route>
      <Route path={"/assurance"} component={AssuranceInscription} />
      <Route path={"/assurance-inscription"} component={AssuranceInscription} />
      <Route path={"/insurance"}>{() => <Redirect to="/assurance" />}</Route>
      {/* /evisa (annuaire historique) reste accessible ; /evisas est la surface principale. */}
      <Route path={"/evisa"} component={Evisa} />
      <Route path={"/evisa-demande"}>{() => <Redirect to="/evisas/request" />}</Route>
      <Route path={"/about"} component={About} />
      <Route path={"/contact"} component={Contact} />
      <Route path={"/politique-confidentialite"} component={PolitiqueConfidentialite} />
      <Route path={"/mentions-legales"} component={MentionsLegales} />
      <Route path={"/conditions-utilisation"} component={ConditionsUtilisation} />
      <Route path={"/supprimer-mon-compte"} component={SupprimerMonCompte} />
      <Route path={"/accessibilite"} component={Accessibility} />
      <Route path={"/plan-du-site"} component={Sitemap} />
      <Route path={"/etat-du-service"} component={ServiceStatus} />
      <Route path={"/partenaires"} component={PartnersHub} />
      <Route path={"/partenaires/activation"} component={PartnerInvitationActivation} />
      <Route path={"/partenariat"} component={Partnership} />
      <Route path={"/partenariat/signature"} component={PartnershipSignature} />
      <Route path={"/conventions/signature"} component={ConventionSignature} />
      <Route path={"/partenariat/espace"} component={PartnershipSpace} />
      <Route path={"/partenariat/dossiers"} component={VisaPartnerSpace} />
      <Route path={"/agences-placement"} component={PlacementPartnerPortal} />
      <Route path={"/employeurs"} component={EmployerPortal} />
      <Route path={"/traduction/order"} component={TranslationOrder} />
      {/* Entrée historique : l’espace client unique est désormais /mon-espace. */}
      <Route path={"/dashboard"}>{() => <Redirect to="/mon-espace" />}</Route>

      {/* Ouverture de dossier & paiement */}
      <Route path={"/open-dossier"}>
        <AuthGuard message="Vous devez créer un compte pour ouvrir un dossier.">
          <OpenDossier />
        </AuthGuard>
      </Route>
      <Route path={"/verify-application-email"} component={VerifyApplicationEmail} />
      <Route path={"/payment-success"} component={PaymentSuccess} />
      <Route path={"/payment-failed"} component={PaymentFailed} />
      <Route path={"/dossier-confirmation"} component={DossierConfirmation} />

      {/* Suivi de dossier candidat — unifié dans /mon-espace (onglet Dossier) pour éviter les doublons de suivi. */}
      <Route path={"/mon-dossier"}>{() => <Redirect to="/mon-espace?section=dossier" />}</Route>
      <Route path={"/suivi-client"}>{() => <Redirect to="/mon-espace?section=dossier" />}</Route>

      {/* Mon Espace Candidat — aliases historiques vers l’espace client unique. */}
      <Route path={"/candidate/login"}>{() => <Redirect to="/login" />}</Route>
      <Route path={"/mon-espace-candidat"}>{() => <Redirect to="/mon-espace" />}</Route>
      <Route path={"/my-space"}>{() => <Redirect to="/mon-espace" />}</Route>

      {/* Depot des documents */}
      <Route path={"/document-upload"}>{() => <Redirect to="/submit-documents" />}</Route>
      <Route path={"/submit-documents"}>
        <AuthGuard message="Vous devez créer un compte pour soumettre vos documents.">
          <SubmitDocuments />
        </AuthGuard>
      </Route>

      {/* Prise de rendez-vous en agence */}

      {/* Programme Ambassadeur */}
      <Route path={"/ambassador-program"} component={AmbassadorProgram} />

      {/* Générateur de CV */}
      <Route path={"/cv-generator"}>{() => <Redirect to="/services" />}</Route>

      {/* Résultat d'évaluation */}
      <Route path={"/evaluation-result"} component={EvaluationResult} />

      {/* Comment ca marche */}
      <Route path={"/how-it-works"} component={HowItWorks} />
      <Route path={"/canada"} component={Canada} />
      <Route path={"/canada/crs"} component={CanadaCrsPage} />
      <Route path={"/schengen"} component={Schengen} />
      <Route path={"/etudes"} component={VisaEtudes} />
      <Route path={"/visa-etudes"}>{() => <Redirect to="/etudes" />}</Route>
      <Route path={"/travail"} component={VisaTravail} />
      <Route path={"/visa-travail"}>{() => <Redirect to="/travail" />}</Route>
      <Route path={"/formation"} component={Formation} />
      <Route path={"/afrique-centrale"} component={AfriqueCentrale} />
      <Route path={"/cni-passeport"} component={CniPasseport} />
      <Route path={"/services"} component={Services} />
      <Route path={"/paiement"} component={Paiement} />
      <Route path={"/suivi-vol"} component={SuiviVol} />
      <Route path="/procedures" component={ProceduresAdvanced} />
      {/* Aliases legacy : certains anciens CTA utilisaient le singulier. */}
      <Route path="/procedure">{() => <Redirect to="/procedures" />}</Route>
      <Route path="/procedures/comparaison" component={CountryComparisonPage} />
      <Route path="/conformite-documents" component={DocumentCompliancePage} />
      <Route path="/procedures/canada">{() => <Redirect to="/canada" />}</Route>
      <Route path="/procedures/schengen">{() => <Redirect to="/schengen" />}</Route>
      <Route path={"/procedures/luxembourg"} component={ProcedureLuxembourg} />
      <Route path="/procedures/luxembourg-travail">{() => <Redirect to="/procedures/luxembourg" />}</Route>
      <Route path={"/procedures/allemagne-formation"} component={ProcedureAllemagneFormation} />
      <Route path={"/procedures/autriche-formation"} component={ProcedureAutricheSuisseFormation} />
      <Route path={"/procedures/suisse-formation"} component={ProcedureAutricheSuisseFormation} />
      <Route path="/destinations" component={DestinationsHub} />
      <Route path="/procedures/pays-bas">{() => <Redirect to="/procedures/pays-bas-travail" />}</Route>
      <Route path="/procedures/belgique">{() => <DestinationFormationPage slug="belgique" />}</Route>
      <Route path="/procedures/france">{() => <Redirect to="/procedures/france-travail" />}</Route>
      <Route path="/procedures/royaume-uni">{() => <Redirect to="/procedures/royaume-uni-travail" />}</Route>
      <Route path="/procedures/irlande">{() => <Redirect to="/procedures/irlande-travail" />}</Route>
      <Route path="/procedures/portugal">{() => <Redirect to="/procedures/portugal-travail" />}</Route>
      <Route path="/procedures/espagne">{() => <Redirect to="/procedures/espagne-travail" />}</Route>
      <Route path="/procedures/italie">{() => <Redirect to="/procedures/italie-travail" />}</Route>
      <Route path="/procedures/pologne">{() => <Redirect to="/procedures/pologne-travail" />}</Route>
      <Route path="/procedures/malte">{() => <Redirect to="/procedures/malte-travail" />}</Route>
      <Route path="/procedures/norvege">{() => <Redirect to="/procedures/norvege-travail" />}</Route>
      <Route path="/procedures/australie">{() => <Redirect to="/procedures/australie-travail" />}</Route>
      <Route path="/procedures/nouvelle-zelande">{() => <Redirect to="/procedures/nouvelle-zelande-travail" />}</Route>
      <Route path="/procedures/emirats">{() => <DestinationFormationPage slug="emirats" />}</Route>
      <Route path="/procedures/qatar">{() => <Redirect to="/procedures/qatar-travail" />}</Route>
      <Route path="/procedures/arabie-saoudite">{() => <DestinationFormationPage slug="arabie-saoudite" />}</Route>
      <Route path="/procedures/coree-du-sud">{() => <DestinationFormationPage slug="coree-du-sud" />}</Route>
      <Route path="/procedures/japon">{() => <DestinationFormationPage slug="japon" />}</Route>
      <Route path="/destinations/:countryId" component={CountryDetailPage} />
      <Route path="/procedures/:countryId" component={CountryDetailPage} />
      <Route path="/en/destinations/:countryId" component={CountryDetailPage} />
      <Route path="/en/procedures/:countryId" component={CountryDetailPage} />
      <Route path={"/procedures-complete"}>{() => <Redirect to="/procedures" />}</Route>
      <Route path={"/procedures-enhanced"}>{() => <Redirect to="/procedures" />}</Route>
      <Route path={"/procedures-advanced"}>{() => <Redirect to="/procedures" />}</Route>
      <Route path={"/evaluation-rapide"}>{() => <Redirect to="/#evaluation-multi" />}</Route>
      <Route path={"/evaluation-rapide-enhanced"}>{() => <Redirect to="/#evaluation-multi" />}</Route>
      <Route path={"/admin/dossiers"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDashboard />
        </AdminGuard>
      </Route>
      <Route path={"/admin/recuperation-acces"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminAccessRecovery />
        </AdminGuard>
      </Route>
      <Route path={"/admin/securite"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminSecurityTotp />
        </AdminGuard>
      </Route>
      <Route path={"/admin/emails"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminEmailCenter />
        </AdminGuard>
      </Route>
      <Route path={"/admin/email-settings"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminEmailSettings />
        </AdminGuard>
      </Route>
      <Route path={"/evaluation-primaire"}>{() => <Redirect to="/#evaluation-multi" />}</Route>
      <Route path={"/evaluation-rapide-enhanced"}>{() => <Redirect to="/#evaluation-multi" />}</Route>
      <Route path={"/simple-signup"}>{() => <Redirect to="/register" />}</Route>
      <Route path={"/schedule-agency"}>{() => <Redirect to="/contact" />}</Route>
      <Route path={"/evaluation-gratuite"}>{() => <Redirect to="/#evaluation-multi" />}</Route>
      <Route path={"/candidature"}>{() => <Redirect to="/#evaluation-multi" />}</Route>
      <Route path={"/tarif"}>{() => <Redirect to="/tarifs" />}</Route>
      <Route path={"/prix"}>{() => <Redirect to="/tarifs" />}</Route>
      <Route path={"/a-propos"}>{() => <Redirect to="/about" />}</Route>
      <Route path={"/apropos"}>{() => <Redirect to="/about" />}</Route>
      <Route path={"/qui-sommes-nous"}>{() => <Redirect to="/about" />}</Route>
      <Route path={"/nous-contacter"}>{() => <Redirect to="/contact" />}</Route>
      <Route path={"/contact-us"}>{() => <Redirect to="/contact" />}</Route>
      <Route path={"/rendez-vous"}>{() => <Redirect to="/consultation" />}</Route>
      <Route path={"/prendre-rendez-vous"}>{() => <Redirect to="/consultation" />}</Route>
      <Route path={"/inscription"}>{() => <Redirect to="/register" />}</Route>
      <Route path={"/connexion"}>{() => <Redirect to="/login" />}</Route>
      <Route path={"/visa-types"}>{() => <Redirect to="/procedures" />}</Route>
      {/* Prototypes historiques : redirigés vers l’espace client synchronisé. */}
      <Route path={"/mon-espace-enhanced"}>{() => <Redirect to="/mon-espace" />}</Route>
      <Route path={"/mon-espace-v2"}>{() => <Redirect to="/mon-espace" />}</Route>

      {/* Bibliothèque de ressources PDF + pages pays */}
      <Route path={"/ressources"} component={Ressources} />
      <Route path={"/ressources/:countrySlug"} component={ResourceCountryPage} />
      {/* Guides par pays issus du catalogue des parcours : publiés seulement après relecture des sources officielles. */}
      <Route path={"/pays"} component={CountryGuides} />
      <Route path={"/pays/:slug"} component={CountryGuide} />
      <Route path={"/outils/liste-de-pieces"} component={DocumentChecklistTool} />
      <Route path={"/outils/parcours-mobilite"} component={MobilityOrientationTool} />
      <Route path={"/outils/budget-mobilite"} component={BudgetSimulatorTool} />
      <Route path={"/quoi-de-neuf"} component={WhatsNew} />
      <Route path={"/guide-procedures"} component={ProcedureResourceGuide} />

      {/* Fiches détaillées par pays */}
      <Route path={"/fiches"} component={Fiches} />

      {/* Tarifs, Avis, Blog */}
      <Route path={"/tarifs"} component={Tarifs} />
      <Route path={"/sources-officielles"} component={OfficialSources} />
      <Route path={"/avis"} component={Avis} />
      <Route path={"/faq"} component={Faq} />
      <Route path={"/verifier-une-agence"} component={VerifierAgence} />
      <Route path={"/alerte-arnaque"} component={AlerteArnaque} />
      <Route path={"/pre-evaluation"} component={PreEvaluation} />
      <Route path={"/recruter-des-talents-africains"} component={HireAfricanTalentFr} />
      <Route path={"/en/hire-african-talent"} component={HireAfricanTalentEn} />
      <Route path={"/en/partners"} component={PartnersHub} />
      <Route path={"/partenaires-verifies"} component={VerifiedPartners} />
      <Route path={"/application"} component={ApplicationMobile} />
      <Route path={"/verifier-document"} component={VerifierDocument} />
      <Route path={"/guides"} component={GuidesHub} />
      <Route path={"/guides/:slug"} component={GuidePage} />
      {/* Offres d'emploi publiques : liste et poste, candidature directe sans compte. */}
      <Route path={"/offres-emploi"} component={JobOffersPublic} />
      <Route path={"/offres-emploi/:slug"} component={JobOfferDetailPage} />
      {/* Corridor d'admission : vitrine des universités partenaires validées et demande de partenariat des établissements. */}
      <Route path={"/universites-partenaires/suivi"} component={UniversityPartnerSpace} />
      <Route path={"/universites-partenaires"} component={UniversityPartners} />
      <Route path={"/en/partner-universities"} component={UniversityPartners} />
      {/* Preuves et confiance : identité vérifiable, méthode, résultats et partenaires publiés seulement avec accord écrit. */}
      <Route path={"/preuves-et-confiance"} component={TrustProof} />
      <Route path={"/en/proof-and-trust"} component={TrustProof} />
      <Route path={"/nos-preuves"} component={OurProofs} />
      <Route path={"/en/our-proofs"} component={OurProofs} />
      <Route path={"/blog"} component={Blog} />
      <Route path={"/blog/etudes/:slug"} component={StudyDestinationArticle} />
      <Route path={"/evisas"} component={EvisasAdvanced} />
      {/* Alias legacy e-design/e-visa : conserve les anciens liens sans dupliquer la page. */}
      <Route path={"/e-design"}>{() => <Redirect to="/evisas" />}</Route>
      <Route path={"/evisa/:evisaId"} component={EvisaDetailPage} />
      <Route path={"/evisas-enhanced"}>{() => <Redirect to="/evisas" />}</Route>
      <Route path={"/evisas-v3"}>{() => <Redirect to="/evisas" />}</Route>
      <Route path={"/evisas/request"}>
        <EvisaRequestForm />
      </Route>

      {/* Routes Hotels */}
      <Route path="/tourisme" component={Tourism} />
      <Route path="/hotels">{() => <Redirect to="/tourisme" />}</Route>

      {/* Traduction assermentée */}

      {/* Panneau admin — URL secrète d'accès */}
      <Route path={"/admin/access-secret"} component={AdminLogin} />
      <Route path={"/admin/login"} component={AdminLogin} />
      <Route path={"/admin/change-password"}>
        {() => {
          const sessionToken = typeof window !== "undefined"
            ? (localStorage.getItem("adminSessionToken") || sessionStorage.getItem("adminSessionToken") || "")
            : "";
          const adminEmail = typeof window !== "undefined"
            ? (sessionStorage.getItem("adminEmail") || localStorage.getItem("adminEmail") || "")
            : "";
          return (
            <AdminChangePasswordRequired
              sessionToken={sessionToken}
              adminEmail={adminEmail}
              onPasswordChanged={() => window.location.href = '/admin/dashboard'}
            />
          );
        }}
      </Route>
      <Route path={"/admin/dashboard"}>
        <AdminGuard message="Vous devez vous connecter en tant qu'administrateur pour accéder au tableau de bord.">
          <Admin />
        </AdminGuard>
      </Route>
      <Route path={"/admin/super-dashboard"}>
        <AdminGuard message="Accès réservé aux administrateurs de 3M TRAVEL AGENCY.">
          <SuperAdminDashboard />
        </AdminGuard>
      </Route>
      <Route path={"/admin/flight-requests"}>
        <AdminGuard message="Accès réservé aux agents et administrateurs de 3M TRAVEL AGENCY.">
          <FlightAgentDashboard />
        </AdminGuard>
      </Route>
      <Route path={"/admin/consultation-requests"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminConsultationRequests />
        </AdminGuard>
      </Route>
      <Route path={"/admin/digital-services"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDigitalServices />
        </AdminGuard>
      </Route>
      <Route path={"/admin/insurance-requests"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminInsuranceRequests />
        </AdminGuard>
      </Route>
      <Route path={"/admin/ai-evaluations"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminAIEvaluationDashboard />
        </AdminGuard>
      </Route>
      {/* Redirection /admin → / pour masquer l'existence du panneau */}
      <Route path={"/admin/apercu-espace-client"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminClientSpaceLivePreview />
        </AdminGuard>
      </Route>
      <Route path={"/admin"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDashboard />
        </AdminGuard>
      </Route>
      <Route path={"/admin/add-dossier"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminAddDossier />
        </AdminGuard>
      </Route>
      <Route path={"/admin/document-verification"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDocumentVerification />
        </AdminGuard>
      </Route>
      <Route path={"/admin/evaluation"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminEvaluation />
        </AdminGuard>
      </Route>
      <Route path={"/admin/accompagnement"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminAccompagnement />
        </AdminGuard>
      </Route>
      <Route path={"/admin/procedures"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminProcedures />
        </AdminGuard>
      </Route>
      <Route path={"/admin/destination-media"}>
        <AdminGuard>
          <AdminDestinationMedia />
        </AdminGuard>
      </Route>
      <Route path={"/admin/media-library"}>
        <AdminGuard>
          <AdminMediaLibrary />
        </AdminGuard>
      </Route>
      <Route path={"/admin/evaluations"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminEvaluations />
        </AdminGuard>
      </Route>
      <Route path={"/admin/documents"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDocuments />
        </AdminGuard>
      </Route>
      <Route path={"/admin/coherence"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDataCoherence />
        </AdminGuard>
      </Route>
      <Route path={"/admin/bilans"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminBilansAutomatises />
        </AdminGuard>
      </Route>
      <Route path={"/admin/candidates"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <CandidatesManager />
        </AdminGuard>
      </Route>
      <Route path={"/admin/admins"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminsList />
        </AdminGuard>
      </Route>
      <Route path={"/admin/users"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminUsersManagement />
        </AdminGuard>
      </Route>
      <Route path={"/admin/payment-validation"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDashboard />
        </AdminGuard>
      </Route>
      <Route path={"/admin/customer-reviews"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminCustomerReviews />
        </AdminGuard>
      </Route>
      {/* Ancien lien indexé : le parcours public canonique reste l’évaluation sur l’accueil. */}
      <Route path={"/submit-review"}>{() => <Redirect to="/?source=legacy-submit-review#evaluation-multi" />}</Route>
      <Route path={"/admin/users/:userId"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminUserDetails />
        </AdminGuard>
      </Route>
      <Route path={"/admin/agency-dossiers"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminAgencyDossiers />
        </AdminGuard>
      </Route>
      <Route path={"/admin/verifier-dossier"}>
        <AdminGuard message="Accès réservé aux administrateurs.">
          <AdminDossierVerification />
        </AdminGuard>
      </Route>

      {/* Ancien tableau de bord : redirection conservant les liens partagés. */}
      <Route path="/client-dashboard">{() => <Redirect to="/mon-espace" />}</Route>
      <Route path="/mes-vols-favoris">
        <AuthGuard message="Vous devez créer un compte pour gérer vos vols favoris.">
          <FlightFavorites />
        </AuthGuard>
      </Route>

      <Route path="/panier">
        <MultiServiceCart />
      </Route>
      <Route path="/flight-booking/:flightId">
        <FlightBookingCheckout />
      </Route>



      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

function AppShell() {
  const [location] = useLocation();
  const { widgetsVisible } = useFloatingWidgetsPreferences();
  // Les accès authentifiés sont vérifiés par les procédures serveur et les cookies
  // HttpOnly : aucune session ou identité n’est restaurée depuis le navigateur.
  const sessionRestored = true;
  const normalizedLocation = location.replace(/\/+$/, "") || "/";
  const pathnameOnly = normalizedLocation.split(/[?#]/, 1)[0] || "/";
  const isAccessRoute = ["/login", "/register", "/signup", "/evaluation", "/mon-espace", "/mon-dossier", "/document-upload", "/assistance-acces", "/confirm-email-change"].some(
    (path) => pathnameOnly === path,
  );
  const isAdminRoute = pathnameOnly === "/admin" || pathnameOnly.startsWith("/admin/");
  const showFloatingTools = widgetsVisible && !isAdminRoute && location !== "/contact" && !isAccessRoute;
  const showPublicFooter = !isAdminRoute;
  /** Messagerie clients sur toutes les pages de l'administration, sauf connexion et changement de mot de passe. */
  const showAdminMessenger = isAdminRoute && !["/admin/login", "/admin/access-secret", "/admin/change-password"].includes(pathnameOnly);
  // Mesure des contacts (WhatsApp, téléphone, e-mail, évaluation, formulaires) : un seul écouteur, après consentement.
  React.useEffect(() => installContactTracking(), []);
  /** Widgets flottants après le premier paint : ils ne doivent pas concurrencer le hero / le LCP. */
  const [floatingToolsReady, setFloatingToolsReady] = React.useState(false);
  React.useEffect(() => {
    if (!showFloatingTools) {
      setFloatingToolsReady(false);
      return;
    }
    let cancelled = false;
    const enable = () => {
      if (!cancelled) setFloatingToolsReady(true);
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      const idleId = idleWindow.requestIdleCallback(enable, { timeout: 2500 });
      return () => {
        cancelled = true;
        idleWindow.cancelIdleCallback?.(idleId);
      };
    }
    const timer = window.setTimeout(enable, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showFloatingTools]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    const scrollToTarget = () => {
      const rawHash = window.location.hash.slice(1);
      const targetId = rawHash ? decodeURIComponent(rawHash) : "";

      // Les routes et certains composants sont lazy-loadés : attendre deux
      // frames laisse le DOM et la transition de page se stabiliser avant de
      // calculer la position finale.
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const target = targetId ? document.getElementById(targetId) : null;
          if (target) {
            target.scrollIntoView({ behavior: "auto", block: "start" });
          } else {
            window.scrollTo({ top: 0, left: 0, behavior: "auto" });
          }
        });
      });
    };

    scrollToTarget();
    window.addEventListener("hashchange", scrollToTarget);

    return () => {
      window.removeEventListener("hashchange", scrollToTarget);
      window.history.scrollRestoration = previousRestoration;
    };
  }, [location]);

  React.useEffect(() => {
    captureReferralCodeFromUrl();
  }, []);

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <AnimationPreferencesProvider>
          <MotionPreferenceBridge>
          <FontSizePreferencesProvider>
            <LanguageProvider>
              <TooltipProvider>
                <OfficeContactProvider>
                  <MultiServiceCartProvider>
                  <SkipToContent />
                  <SessionLoader isLoading={!sessionRestored} />
                  <Toaster />
                  <ApiConnectionFallback />
                  <CookieConsent />
                  <ChunkReloadNotice />
                  <PwaStatusNotice />
                  {sessionRestored && (
                    <>
                      {/* Header global visible sur toutes les pages avec barre de progression de chargement */}
                      <NavigationProgress />
                      <ScrollRevealManager />
                      <DomTranslationBridge />
                      <ReadingProgress />
                      <Navbar />
                      {/* Contenu des pages avec transition douce entre les routes */}
                      <div id={MAIN_CONTENT_ID} tabIndex={-1} className={`app-content outline-none flex min-w-0 flex-1 flex-col ${!location.startsWith("/admin") ? "secondary-page-surface" : "admin-page-surface"}`}>
                        <PageTransition>
                          <React.Suspense fallback={<PageLoadingFallback />}>
                            <Router />
                          </React.Suspense>
                        </PageTransition>
                      </div>
                      {showPublicFooter && <FooterLegal />}
                      {showAdminMessenger && (
                        <React.Suspense fallback={null}>
                          <AdminClientMessenger />
                        </React.Suspense>
                      )}
                      {showFloatingTools && floatingToolsReady && (
                        <React.Suspense fallback={null}>
                          <FloatingToolsDock />
                        </React.Suspense>
                      )}
                    </>
                  )}
                  </MultiServiceCartProvider>
                </OfficeContactProvider>
              </TooltipProvider>
            </LanguageProvider>
          </FontSizePreferencesProvider>
          </MotionPreferenceBridge>
        </AnimationPreferencesProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <FloatingWidgetsPreferencesProvider>
      <HighContrastProvider>
        <AppShell />
      </HighContrastProvider>
    </FloatingWidgetsPreferencesProvider>
  );
}
