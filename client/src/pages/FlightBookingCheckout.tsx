import { checkTraveler, lastTravelDateOf, type TravelerIssue } from "@shared/flightTravelerCheck";
import { useState } from "react";
import { useEffect } from "react";
import { useRoute } from "wouter";
import { Plane, Mail, Phone, MessageCircle, ArrowRight, CreditCard, Check, Download, Loader, Share2, CalendarPlus, Copy, Hotel, Car, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { useMultiServiceCart } from "@/contexts/MultiServiceCartContext";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { StepEscales } from "@/components/StepEscales";
import { FlightTripBar, FlightTripDetails } from "@/components/FlightTripSummary";
import { SuccessAnimation } from "@/components/SuccessAnimation";
import PassportScanUploader from "@/components/PassportScanUploader";
import { trpc } from "@/lib/trpc";
import { saveLastFlightBooking } from "@/data/flightDiscovery";
import { flightStatusLabel } from "@shared/flightRequestStatus";
import { cabinLabelFr, describeFlightLeg } from "@shared/flightLegDisplay";
import { baggageLines, buildFlightIcs, calendarRange, mergeBaggage, type ItineraryLeg } from "@shared/flightItinerary";
import "@/styles/carnetSerie27.css";
import "@/styles/carnetSerie36.css";
import "@/styles/carnetSerie37.css";

function formatXaf(amount: number) {
  return `${new Intl.NumberFormat("fr-FR").format(amount)} FCFA`;
}

const BOOKING_STEPS = ["Vol", "Passager", "Confirmation", "Demande envoyée"] as const;

type CheckoutFlight = ItineraryLeg & {
  id: string;
  airline: { name: string; code: string };
  flightNumber: string;
  origin: string;
  originCity: string;
  destination: string;
  destinationCity: string;
  departureDate: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  stops: number;
  cabinClass: string;
  totalPrice: number;
  currency: string;
};

type CheckoutSelection = {
  flight: CheckoutFlight;
  /** Aller-retour : vol retour choisi et tarif relevé de l'aller-retour complet avec ce retour. */
  returnFlight?: CheckoutFlight | null;
  quotedTotalPrice?: number;
  searchParams: { adults: number; children: number; infants: number };
  selectedAt: number;
};

function passengerSummary(params: { adults: number; children: number; infants: number }): string {
  const adults = Math.max(1, params.adults || 1);
  const parts = [`${adults} adulte${adults > 1 ? "s" : ""}`];
  if (params.children > 0) parts.push(`${params.children} enfant${params.children > 1 ? "s" : ""}`);
  if (params.infants > 0) parts.push(`${params.infants} bébé${params.infants > 1 ? "s" : ""}`);
  return parts.join(", ");
}

const DRAFT_KEY = "3m-flight-booking-draft";
/** Champs conservés dans l'onglet : jamais le numéro de passeport, ses dates ni la date de naissance. */
const DRAFT_FIELDS = ["fullName", "email", "phone", "nationality", "seatPreference", "mealPreference"] as const;

function readBookingDraft(): Partial<Record<(typeof DRAFT_FIELDS)[number], string>> {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(DRAFT_FIELDS.filter((field) => typeof parsed[field] === "string" && parsed[field]).map((field) => [field, String(parsed[field]).slice(0, 320)]));
  } catch {
    return {};
  }
}
function saveBookingDraft(form: Record<string, string>) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(Object.fromEntries(DRAFT_FIELDS.map((field) => [field, form[field] ?? ""])))); } catch { /* stockage refusé : le formulaire marche sans brouillon */ }
}
function clearBookingDraft() {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* rien à effacer */ }
}

function FieldIssue({ id, issue }: { id: string; issue?: TravelerIssue }) {
  if (!issue) return null;
  return <p id={id} role={issue.severity === "error" ? "alert" : "status"} className={`text-sm leading-5 ${issue.severity === "error" ? "text-red-700 dark:text-red-300" : "text-[#8a5a12] dark:text-[#efd38a]"}`} data-testid={id}>{issue.message}</p>;
}

export default function FlightBookingCheckout() {
  const [, params] = useRoute<{ flightId: string }>("/flight-booking/:flightId");
  const { toast } = useToast();
  const { addItem } = useMultiServiceCart();
  const [selection] = useState<CheckoutSelection | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = sessionStorage.getItem("3m-selected-flight");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CheckoutSelection;
      const isRecent = Number.isFinite(parsed.selectedAt) && Date.now() - parsed.selectedAt < 30 * 60 * 1000;
      return parsed.flight?.id === params?.flightId && isRecent ? parsed : null;
    } catch {
      return null;
    }
  });
  const selectedFlight = selection?.flight;
  const returnFlight = selection?.returnFlight ?? null;
  const quotedTotalPrice = typeof selection?.quotedTotalPrice === "number" ? selection.quotedTotalPrice : selectedFlight?.totalPrice;
  const hasSelectedFlight = Boolean(selectedFlight);
  const [submitted, setSubmitted] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [dossierRef, setDossierRef] = useState("");
  const [friendEmail, setFriendEmail] = useState("");
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [isTicketExporting, setIsTicketExporting] = useState(false);
  const [passportScanId, setPassportScanId] = useState<number | null>(null);
  const [bookingSubmitError, setBookingSubmitError] = useState<string | null>(null);
  const createRequestMutation = trpc.flightBooking.createRequest.useMutation({
    onSuccess: (result) => {
      setDossierRef(result.requestRef);
      setBookingSubmitError(null);
      setShowConfirmModal(false);
      setSubmitted(true);
      const routeLabel = selectedFlight
        ? `${selectedFlight.originCity || selectedFlight.origin} → ${selectedFlight.destinationCity || selectedFlight.destination}`
        : "";
      saveLastFlightBooking({
        requestId: result.requestId,
        requestRef: result.requestRef,
        email: formData.email,
        status: result.status,
        createdAt: Date.now(),
        routeLabel,
        quotedTotalPrice: quotedTotalPrice ?? selectedFlight?.totalPrice,
      });
      toast({ title: "Demande transmise à l'agence", description: `${result.requiresAccountActivation ? "Votre demande est enregistrée. Créez ou activez votre espace client pour suivre son évolution. " : ""}Référence ${result.requestRef}. Le tarif et la disponibilité seront revalidés par un agent.` });
    },
    onError: (error) => {
      const message = error.message || "Réessayez ou contactez l'agence.";
      setBookingSubmitError(message);
      toast({ title: "Transmission impossible", description: message, variant: "destructive" });
    },
  });
  const currentStep = submitted ? 4 : showConfirmModal ? 3 : 2;

  const [formData, setFormData] = useState(() => ({
    fullName: "",
    email: "",
    phone: "",
    passportNumber: "",
    passportExpiry: "",
    nationality: "Camerounaise",
    dateOfBirth: "",
    seatPreference: "Hublot",
    mealPreference: "Standard",
    frequentFlyer: "",
    ...readBookingDraft(),
  }));
  const [checkedFields, setCheckedFields] = useState<ReadonlySet<string>>(new Set());

  // Une page rechargée ou un retour en arrière ne fait plus tout ressaisir. Le passeport et la naissance ne sont jamais conservés.
  useEffect(() => {
    if (submitted) clearBookingDraft();
    else saveBookingDraft(formData);
  }, [formData, submitted]);

  const travelerIssues = checkTraveler(formData, { lastTravelDate: selectedFlight ? lastTravelDateOf({ ...selectedFlight, returnFlight }) : null, today: new Date() })
    // Dates facultatives à ce stade : on contrôle ce qui est saisi, on ne réclame pas ce qui manque.
    .filter((issue) => String(formData[issue.field as keyof typeof formData] ?? "").trim() !== "");
  const issueFor = (field: string) => (checkedFields.has(field) ? travelerIssues.find((issue) => issue.field === field) : undefined);
  const markChecked = (event: React.FocusEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    if (value) setCheckedFields((current) => new Set(current).add(name));
  };
  const fieldProps = (field: string) => {
    const issue = issueFor(field);
    return { onBlur: markChecked, "aria-invalid": issue?.severity === "error" || undefined, "aria-describedby": issue ? `${field}-issue` : undefined };
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSelectedFlight) {
      toast({ title: "Vol introuvable", description: "Retournez aux résultats et sélectionnez un vol avant de continuer.", variant: "destructive" });
      return;
    }
    if (!formData.fullName || !formData.email || !formData.passportNumber) {
      toast({ title: "Informations incomplètes", description: "Veuillez renseigner votre nom, e-mail et numéro de passeport.", variant: "destructive" });
      return;
    }
    setCheckedFields(new Set(["fullName", "passportNumber", "passportExpiry", "dateOfBirth"]));
    // Un passeport à renouveler n'empêche pas la demande (il peut être remplacé avant l'émission) ; une saisie illisible, si.
    const blocking = travelerIssues.find((issue) => issue.severity === "error" && issue.field !== "passportExpiry");
    if (blocking) {
      document.getElementById(blocking.field)?.focus();
      toast({ title: "À corriger", description: blocking.message, variant: "destructive" });
      return;
    }
    setShowConfirmModal(true);
  };

  const handleFinalSubmit = () => {
    if (!selectedFlight) {
      toast({ title: "Vol introuvable", description: "Retournez aux résultats et sélectionnez un vol.", variant: "destructive" });
      return;
    }
    setBookingSubmitError(null);
    createRequestMutation.mutate({
      flightId: selectedFlight.id,
      flightData: { ...selectedFlight, returnFlight, quotedTotalPrice } as unknown as Record<string, unknown>,
      // Adultes + enfants (facturés par le fournisseur) et bébés (non facturés : le conseiller chiffre leur billet) : le serveur en déduit les passeports à recueillir.
      passengerData: [{ ...(formData as unknown as Record<string, unknown>), passportScanId, travelers: Math.max(1, (selection?.searchParams.adults ?? 1) + (selection?.searchParams.children ?? 0)), infants: selection?.searchParams.infants ?? 0 }],
    });
  };

  const whatsappNumber = "237694292843";
  const agencyEmail = "hello@3mtravelagency.com";
  const agencyPhone = "+237 694 29 28 43";
  const destinationLabel = selectedFlight?.destinationCity || (typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("destination") || "votre destination"
    : "votre destination");
  const destinationKey = destinationLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "destination";
  const shareLink = typeof window !== "undefined" ? window.location.href : "https://www.3mtravelagency.com/flights";

  const shareText = `✈️ Ma demande de réservation 3M TRAVEL AGENCY\nRéf Dossier: ${dossierRef}\nPassager: ${formData.fullName}\nVol: ${selectedFlight?.flightNumber || params?.flightId || "REF"}\nItinéraire: ${selectedFlight?.originCity || selectedFlight?.origin || "Départ"} → ${selectedFlight?.destinationCity || selectedFlight?.destination || "Destination"}\nTarif relevé (à confirmer par un conseiller): ${selectedFlight ? formatXaf(quotedTotalPrice ?? selectedFlight.totalPrice) : "à confirmer"}\nContact Agence: +237 694 29 28 43`;

  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(shareText)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent("https://www.3mtravelagency.com")}&text=${encodeURIComponent(shareText)}`;
  const smsUrl = `sms:?body=${encodeURIComponent(shareText)}`;
  const mailtoUrl = `mailto:${agencyEmail}?subject=${encodeURIComponent(`Réservation Vol 3M TRAVEL AGENCY - Réf ${dossierRef}`)}&body=${encodeURIComponent(shareText)}`;
  const telUrl = `tel:${whatsappNumber}`;

  const handleSendRecapToFriend = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const recipient = friendEmail.trim();
    if (!recipient) return;
    const subject = `Récapitulatif de vol 3M TRAVEL AGENCY - ${dossierRef}`;
    const body = `${shareText}\n\nLien de l’itinéraire : ${shareLink}`;
    window.location.href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    toast({ title: "E-mail préparé", description: "Votre application de messagerie va ouvrir le récapitulatif pour votre proche." });
  };

  const handleCopyItineraryLink = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setIsLinkCopied(true);
      toast({ title: "Lien copié", description: "Le lien de votre itinéraire est prêt à être partagé." });
      window.setTimeout(() => setIsLinkCopied(false), 2200);
    } catch {
      toast({ title: "Copie impossible", description: "Utilisez le partage WhatsApp, Telegram ou SMS pour transmettre l’itinéraire.", variant: "destructive" });
    }
  };

  const handleAddHotelSuggestion = () => {
    addItem({ id: `hotel-${destinationKey}`, serviceType: "hotel", title: `Hôtel à ${destinationLabel}`, subtitle: "Recherche d’hébergement selon vos dates", price: 0, currency: "FCFA", priceStatus: "on_request", metadata: { destination: destinationLabel, dossierRef } });
    toast({ title: "Hôtel ajouté", description: `La recherche d’un hôtel à ${destinationLabel} a été ajoutée au panier.` });
  };

  const handleAddVehicleSuggestion = () => {
    addItem({ id: `vehicle-${destinationKey}`, serviceType: "vehicle", title: `Véhicule à ${destinationLabel}`, subtitle: "Location avec retrait à organiser", price: 0, currency: "FCFA", priceStatus: "on_request", metadata: { destination: destinationLabel, dossierRef } });
    toast({ title: "Location ajoutée", description: `La recherche d’un véhicule à ${destinationLabel} a été ajoutée au panier.` });
  };

  const handleAddToGoogleCalendar = () => {
    if (!selectedFlight) {
      toast({ title: "Vol introuvable", description: "Sélectionnez un vol avant d’ajouter un événement au calendrier.", variant: "destructive" });
      return;
    }
    const title = encodeURIComponent(`Vol ${selectedFlight.airline.name} — ${selectedFlight.flightNumber}`);
    const details = encodeURIComponent(`Demande de réservation 3M TRAVEL AGENCY.\nPassager: ${formData.fullName}\nRéférence: ${dossierRef}`);
    const location = encodeURIComponent(`${selectedFlight.originCity} → ${selectedFlight.destinationCity}`);
    const range = calendarRange(selectedFlight);
    if (!range) {
      toast({ title: "Date du vol illisible", description: "Un conseiller vous communiquera la date exacte de votre vol.", variant: "destructive" });
      return;
    }
    const dates = `${range.start}/${range.end}`;
    const googleUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&location=${location}&dates=${dates}`;
    window.open(googleUrl, "_blank");
  };

  const handleDownloadIcs = () => {
    if (!selectedFlight) {
      toast({ title: "Vol introuvable", description: "Sélectionnez un vol avant de télécharger l’événement calendrier.", variant: "destructive" });
      return;
    }
    const icsContent = buildFlightIcs({ reference: dossierRef, legs: returnFlight ? [selectedFlight, returnFlight] : [selectedFlight], now: new Date() });

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Vol_3M_Travel_${dossierRef}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast({ title: "Calendrier téléchargé", description: "Le fichier .ics a été enregistré pour votre application de calendrier." });
  };


  const handleDownloadTicketPdf = async () => {
    if (!selectedFlight || isTicketExporting) return;
    setIsTicketExporting(true);
    try {
      const { default: JsPDF } = await import("jspdf");
      const pdf = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const navy = [7, 26, 54] as const;
      const gold = [138, 90, 18] as const;
      const ink = [31, 41, 55] as const;
      // Les polices de base de jsPDF n'ont ni la flèche ni l'espace fine des montants.
      const plain = (value: string) => value.replace(/→/g, "-").replace(/[\u202f\u00a0]/g, " ").replace(/’/g, "'");
      let y = 0;
      const write = (value: string, options: { size?: number; bold?: boolean; color?: readonly [number, number, number]; gap?: number } = {}) => {
        pdf.setFont("helvetica", options.bold ? "bold" : "normal");
        pdf.setFontSize(options.size ?? 10);
        pdf.setTextColor(...(options.color ?? ink));
        const rows = pdf.splitTextToSize(plain(value), 174) as string[];
        const height = rows.length * (options.size ?? 10) * 0.46;
        if (y + height > 282) { pdf.addPage(); y = 20; }
        pdf.text(rows, 18, y);
        y += height + (options.gap ?? 1.5);
      };
      const rubric = (label: string) => {
        y += 4;
        if (y > 262) { pdf.addPage(); y = 20; }
        pdf.setDrawColor(228, 220, 203);
        pdf.line(18, y - 5, 192, y - 5);
        write(label.toUpperCase(), { size: 9, bold: true, color: gold, gap: 2.5 });
      };
      pdf.setFillColor(...navy);
      pdf.rect(0, 0, 210, 34, "F");
      y = 14;
      write("3M TRAVEL AGENCY", { size: 16, bold: true, color: [255, 255, 255], gap: 2 });
      write("Récapitulatif provisoire de demande de vol. Ce document n'est pas un billet.", { color: [239, 211, 138] });
      y = 44;
      write(`Référence ${dossierRef}`, { size: 13, bold: true, color: navy });
      write(`Émis le ${new Date().toLocaleDateString("fr-FR")}`);
      for (const [title, leg] of [["Vol aller", selectedFlight], ...(returnFlight ? [["Vol retour", returnFlight] as const] : [])] as Array<readonly [string, CheckoutFlight]>) {
        const text = describeFlightLeg(leg);
        rubric(title);
        write(text.route, { size: 12, bold: true, color: navy });
        write(text.when);
        write(`${text.carrier}. ${text.details}`);
        for (const stop of leg.stopDetails ?? []) write(`Escale à ${stop.airportName || stop.airport} : ${stop.duration} d'attente`);
      }
      rubric("Voyage");
      write(`Classe : ${cabinLabelFr(selectedFlight.cabinClass)}`);
      if (selection) write(`Voyageurs : ${passengerSummary(selection.searchParams)}`);
      for (const line of baggageLines(mergeBaggage(selectedFlight.baggage, returnFlight?.baggage, Boolean(returnFlight)))) write(`${line.label} : ${line.value}`);
      write(`Tarif relevé${returnFlight ? " aller-retour" : ""}, à confirmer : ${formatXaf(quotedTotalPrice ?? selectedFlight.totalPrice)}`, { size: 12, bold: true, color: navy });
      rubric("Passager");
      write(formData.fullName, { bold: true });
      write([formData.email, formData.phone].filter(Boolean).join(" · "));
      write(`Passeport ${formData.passportNumber.toUpperCase()}, nationalité ${formData.nationality || "non renseignée"}, naissance ${formData.dateOfBirth || "non renseignée"}`);
      rubric("À savoir");
      write("Le tarif, les places, les bagages et les conditions sont revalidés par 3M TRAVEL AGENCY avant tout paiement ou toute émission.");
      write("hello@3mtravelagency.com · +237 694 29 28 43");
      pdf.save(`Demande_vol_3M_${dossierRef}.pdf`);
      toast({ title: "PDF téléchargé", description: "Votre récapitulatif provisoire a été généré avec succès." });
    } catch (error) {
      console.error("Erreur lors du téléchargement du billet PDF", error);
      toast({ title: "Téléchargement impossible", description: "Veuillez réessayer ou contacter l’agence.", variant: "destructive" });
    } finally {
      setIsTicketExporting(false);
    }
  };

  const totalText = selectedFlight ? formatXaf(quotedTotalPrice ?? selectedFlight.totalPrice) : "À confirmer";
  const passengersText = selection ? passengerSummary(selection.searchParams) : null;
  const showTripBar = Boolean(selectedFlight) && !submitted;

  return (
    <div className={`min-h-screen flex flex-col ${showTripBar ? "has-trip-bar" : ""}`}>
      <main className="flex-1 px-4 py-10 md:py-14">
        <div className="mx-auto max-w-5xl">
          <div className="mb-8 text-center">
            <p className="section-kicker justify-center"><Plane className="h-4 w-4" aria-hidden="true" /> Réservation de vol</p>
            <h1 className="mt-3 text-3xl font-semibold text-slate-900 md:text-4xl">Finalisation de votre vol</h1>
              <p className="mt-2 text-sm text-slate-600">Renseignez les informations officielles de votre passeport et préparez votre demande de réservation.</p>
              {!hasSelectedFlight && (
                <div className="mx-auto mt-4 max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900" role="alert">
                  Aucun vol sélectionné n’a été retrouvé sur cet appareil. <a href="/flights" className="underline">Retourner aux résultats</a> pour choisir un vol.
                </div>
              )}
          </div>

          <StepEscales steps={BOOKING_STEPS} current={currentStep} label={`Étape ${currentStep} sur ${BOOKING_STEPS.length}`} className="mx-auto mb-10 max-w-2xl" testId="booking-steps" />

          {!submitted ? (
            <form onSubmit={handleOpenConfirm} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className={`pay-sheet space-y-6 p-5 md:p-8 ${!hasSelectedFlight ? "opacity-70" : ""}`}>
                <h2 className="text-xl font-semibold text-slate-900">
                  Passager et passeport
                </h2>

                <PassportScanUploader onExtractedData={(data, scanId) => {
                  setFormData((previous) => ({
                    ...previous,
                    fullName: [data.givenNames, data.surname].filter(Boolean).join(" ").trim() || previous.fullName,
                    passportNumber: data.passportNumber || previous.passportNumber,
                    nationality: data.nationality || previous.nationality,
                    dateOfBirth: data.dateOfBirth || previous.dateOfBirth,
                    passportExpiry: data.expiryDate || previous.passportExpiry,
                  }));
                  setPassportScanId(scanId);
                }} />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="fullName" className="text-xs font-bold uppercase tracking-wider text-slate-600">Nom complet (selon passeport) *</Label>
                    <Input id="fullName" name="fullName" autoComplete="name" value={formData.fullName} onChange={handleChange} {...fieldProps("fullName")} placeholder="Ex : DONFACK AUREOL" required maxLength={255} className="h-12 rounded-xl" />
                    <FieldIssue id="fullName-issue" issue={issueFor("fullName")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-slate-600">Adresse E-mail *</Label>
                    <Input id="email" name="email" type="email" inputMode="email" autoComplete="email" value={formData.email} onChange={handleChange} placeholder="exemple@gmail.com" required maxLength={320} className="h-12 rounded-xl" />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="phone" className="text-xs font-bold uppercase tracking-wider text-slate-600">Téléphone / WhatsApp *</Label>
                    <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" value={formData.phone} onChange={handleChange} placeholder="+237 6XX XXX XXX" required maxLength={50} className="h-12 rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="nationality" className="text-xs font-bold uppercase tracking-wider text-slate-600">Nationalité</Label>
                    <Input id="nationality" name="nationality" autoComplete="country-name" value={formData.nationality} onChange={handleChange} placeholder="Camerounaise" maxLength={100} className="h-12 rounded-xl" />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="passportNumber" className="text-xs font-bold uppercase tracking-wider text-slate-600">N° de Passeport *</Label>
                    <Input id="passportNumber" name="passportNumber" value={formData.passportNumber} onChange={handleChange} {...fieldProps("passportNumber")} placeholder="CC123456" required maxLength={64} className="h-12 rounded-xl font-mono uppercase" />
                    <FieldIssue id="passportNumber-issue" issue={issueFor("passportNumber")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="passportExpiry" className="text-xs font-bold uppercase tracking-wider text-slate-600">Expiration Passeport</Label>
                    <Input id="passportExpiry" name="passportExpiry" type="date" value={formData.passportExpiry} onChange={handleChange} {...fieldProps("passportExpiry")} className="h-12 rounded-xl" />
                    <FieldIssue id="passportExpiry-issue" issue={issueFor("passportExpiry")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="dateOfBirth" className="text-xs font-bold uppercase tracking-wider text-slate-600">Date de Naissance</Label>
                    <Input id="dateOfBirth" name="dateOfBirth" type="date" value={formData.dateOfBirth} onChange={handleChange} {...fieldProps("dateOfBirth")} className="h-12 rounded-xl" />
                    <FieldIssue id="dateOfBirth-issue" issue={issueFor("dateOfBirth")} />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3 pt-2 border-t border-slate-100">
                  <div className="space-y-2">
                    <Label htmlFor="seatPreference" className="text-xs font-bold uppercase tracking-wider text-slate-600">Préférence de siège</Label>
                    <select id="seatPreference" name="seatPreference" value={formData.seatPreference} onChange={(e) => setFormData({ ...formData, seatPreference: e.target.value })} className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800">
                      <option value="Hublot">Hublot</option>
                      <option value="Couloir">Couloir</option>
                      <option value="Milieu">Milieu</option>
                      <option value="Sortie de secours">Sortie de secours (+ espace jambes)</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="mealPreference" className="text-xs font-bold uppercase tracking-wider text-slate-600">Préférence de repas</Label>
                    <select id="mealPreference" name="mealPreference" value={formData.mealPreference} onChange={(e) => setFormData({ ...formData, mealPreference: e.target.value })} className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800">
                      <option value="Standard">Standard</option>
                      <option value="Halal">Halal</option>
                      <option value="Végétarien">Végétarien</option>
                      <option value="Kasher">Kasher</option>
                      <option value="Diététique / Sans sel">Diététique / Sans sel</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="frequentFlyer" className="text-xs font-bold uppercase tracking-wider text-slate-600">Programme de fidélité (SkyTeam / Autre)</Label>
                    <Input id="frequentFlyer" name="frequentFlyer" value={formData.frequentFlyer} onChange={handleChange} placeholder="Ex : AF123456789" maxLength={50} className="h-12 rounded-xl font-mono" />
                  </div>
                </div>

                <Button type="submit" disabled={!hasSelectedFlight} className="h-12 w-full rounded-lg bg-orange-700 font-bold text-white hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50">
                  Vérifier et confirmer la réservation <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>

              <aside className="trip-sheet h-fit lg:sticky lg:top-24" aria-label="Récapitulatif du vol">
                <div className="trip-sheet__stub">
                  <p className="text-sm font-semibold text-[#efd38a]">Récapitulatif du vol</p>
                  {selectedFlight && <p className="trip-sheet__route">{selectedFlight.originCity || selectedFlight.origin}<span className="font-sans"> → </span>{selectedFlight.destinationCity || selectedFlight.destination}</p>}
                </div>
                <div className="space-y-4 p-5">
                <FlightTripDetails flight={selectedFlight} returnFlight={returnFlight} total={totalText} passengers={passengersText} />

                <div className="field-note rounded-lg p-3 text-xs">
                  <p className="font-bold">Programme 3M Rewards</p>
                  <p className="mt-1 leading-relaxed">
                    Vous allez gagner <strong>+100 points</strong> fidélité avec cet achat. <span className="block mt-0.5">Le crédit effectif sera disponible sur votre compte dès l'émission validée et confirmée par l'agence.</span>
                  </p>
                </div>

                {selection?.selectedAt && <p className="text-xs leading-5 text-slate-600" data-testid="fare-seen-at"><span>Vol choisi à</span> {new Date(selection.selectedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}<span>. Les tarifs changent vite : envoyez votre demande sans trop attendre.</span></p>}
                <p className="text-xs leading-5 text-slate-600">Le tarif affiché doit être revalidé par l’agence avant l’émission du billet électronique.</p>
                </div>
              </aside>
            </form>
          ) : (
            <div className="pay-sheet mx-auto max-w-xl p-5 text-center sm:p-8" data-testid="flight-booking-success">
              <SuccessAnimation />
              <h2 className="text-2xl font-semibold text-slate-900">Demande de réservation envoyée</h2>
              <p className="mt-2 text-sm text-slate-600">
                Référence <span className="font-mono font-bold text-blue-700">{dossierRef}</span>
                <span className="mt-1 block text-xs font-semibold text-blue-800">{flightStatusLabel("pending_review")}</span>
              </p>

              <ol className="itinerary my-6 text-left text-sm leading-6 text-slate-700" data-testid="flight-booking-pipeline">
                <li data-state="done"><span className="itinerary__stop" aria-hidden="true">1</span><span><strong>Demande reçue</strong> — un conseiller vérifie disponibilité et tarif relevé (aucun prix inventé).</span></li>
                <li data-state="todo"><span className="itinerary__stop" aria-hidden="true">2</span><span><strong>Paiement en attente</strong> — après revalidation, réglez en ligne (CinetPay) ou via Mobile Money / agence.</span></li>
                <li data-state="todo"><span className="itinerary__stop" aria-hidden="true">3</span><span><strong>Émission du billet</strong> — uniquement après confirmation du paiement par l’agence (jamais automatique).</span></li>
              </ol>

              <div className="field-note mb-4 rounded-lg p-4 text-left text-sm" data-testid="flight-payment-pending-hint">
                <p className="flex items-center gap-1.5 font-black"><Clock3 className="h-4 w-4" aria-hidden="true" /> Paiement : pas encore exigible</p>
                <p className="mt-1 leading-5">Le statut passera à « En attente de paiement » lorsqu’un conseiller aura confirmé le montant exact. Le paiement en ligne s’ouvrira alors dans le suivi de votre réservation ; Mobile Money, virement et agence restent possibles.</p>
              </div>

              <div className="mb-6 grid gap-2">
                <a href={`/suivi-vol?ref=${encodeURIComponent(dossierRef)}`} data-testid="track-flight-link" className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#0a2b5c] p-3 text-sm font-bold text-white transition hover:bg-[#071a36]">
                  Suivre ma demande et renseigner les passeports
                </a>
                <a href={`/paiement?ref=${encodeURIComponent(dossierRef)}&type=vol`} data-testid="how-to-pay" className="desk-action">
                  <CreditCard className="h-4 w-4" aria-hidden="true" /> Comment payer ? Mobile Money, virement ou agence
                </a>
                <a href="/flights" data-testid="back-to-flights" className="desk-action">
                  Retour aux vols — retrouver votre dossier
                </a>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="desk-action">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" /> WhatsApp
                </a>
                <a href={mailtoUrl} className="desk-action">
                  <Mail className="h-5 w-5" aria-hidden="true" /> E-mail
                </a>
                <a href={telUrl} className="desk-action">
                  <Phone className="h-5 w-5" aria-hidden="true" /> Téléphone
                </a>
              </div>

              <div className="mt-6 space-y-3">
                <Button onClick={handleDownloadTicketPdf} disabled={isTicketExporting} className="h-12 w-full rounded-lg bg-[#0a2b5c] font-bold text-white hover:bg-[#071a36] disabled:cursor-not-allowed disabled:opacity-60" aria-busy={isTicketExporting}>
                  {isTicketExporting ? <Loader className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {isTicketExporting ? "Génération du PDF…" : "Télécharger mon récapitulatif de demande (PDF)"}
                </Button>

                {/* Section Partage social direct */}
                <div className="rounded-lg border border-[#10233f]/15 p-4">
                  <p className="mb-2 flex items-center justify-center gap-1.5 text-sm font-bold text-slate-700">
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Partager mon récapitulatif
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="desk-action">
                      WhatsApp
                    </a>
                    <a href={telegramUrl} target="_blank" rel="noopener noreferrer" className="desk-action">
                      Telegram
                    </a>
                    <a href={smsUrl} className="desk-action">
                      SMS
                    </a>
                  </div>
                </div>

                {/* Envoi du récapitulatif à un proche */}
                <form onSubmit={handleSendRecapToFriend} className="rounded-lg border border-[#10233f]/15 p-4 text-left">
                  <Label htmlFor="friendEmail" className="mb-2 block text-sm font-bold text-slate-700">Envoyer le récapitulatif à un proche</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input id="friendEmail" type="email" value={friendEmail} onChange={(event) => setFriendEmail(event.target.value)} placeholder="proche@exemple.com" required maxLength={320} className="h-11 min-w-0 flex-1 rounded-xl border-blue-200 bg-white" />
                    <Button type="submit" className="h-11 rounded-xl bg-blue-700 px-4 font-bold text-white hover:bg-blue-800 sm:shrink-0">
                      <Mail className="mr-2 h-4 w-4" /> Envoyer
                    </Button>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-600">Votre application e-mail s’ouvrira avec le récapitulatif et le lien de l’itinéraire préremplis.</p>
                </form>

                {/* Suggestions auxiliaires adaptées à la destination */}
                <section className="rounded-lg border border-[#10233f]/15 p-4 text-left" aria-labelledby="auxiliary-suggestions-title">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p id="auxiliary-suggestions-title" className="text-sm font-bold text-slate-700">Complétez votre voyage</p>
                      <p className="mt-1 text-xs text-slate-600">Options auxiliaires pour {destinationLabel}, à confirmer par l’agence.</p>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-[#8a5a12]">Sur demande</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button type="button" variant="outline" onClick={handleAddHotelSuggestion} className="desk-action h-auto min-h-16 justify-start whitespace-normal px-3 py-2 text-left">
                      <Hotel className="h-5 w-5 shrink-0" />
                      <span><span className="block">Hôtel à {destinationLabel}</span><span className="mt-0.5 block text-xs font-medium text-slate-600">Demander une disponibilité</span></span>
                    </Button>
                    <Button type="button" variant="outline" onClick={handleAddVehicleSuggestion} className="desk-action h-auto min-h-16 justify-start whitespace-normal px-3 py-2 text-left">
                      <Car className="h-5 w-5 shrink-0" />
                      <span><span className="block">Véhicule à {destinationLabel}</span><span className="mt-0.5 block text-xs font-medium text-slate-600">Demander une disponibilité</span></span>
                    </Button>
                  </div>
                </section>

                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Button type="button" variant="outline" onClick={handleCopyItineraryLink} className="h-11 rounded-xl border-slate-300 font-bold text-slate-800 hover:bg-slate-100">
                    {isLinkCopied ? <Check className="mr-2 h-4 w-4 text-emerald-600" /> : <Copy className="mr-2 h-4 w-4 text-blue-600" />}
                    {isLinkCopied ? "Lien copié" : "Copier le lien"}
                  </Button>
                  <span className="flex items-center justify-center px-3 text-center text-xs font-semibold text-slate-600" aria-live="polite">
                    {isLinkCopied ? "Prêt à partager" : "Partage rapide de l’itinéraire"}
                  </span>
                </div>

                {/* Section Ajout au calendrier */}
                <div className="grid grid-cols-2 gap-3">
                  <Button onClick={handleAddToGoogleCalendar} variant="outline" className="h-11 rounded-xl border-slate-300 font-bold text-slate-800 hover:bg-slate-100 text-xs sm:text-sm">
                    <CalendarPlus className="mr-1.5 h-4 w-4" /> Google Agenda
                  </Button>
                  <Button onClick={handleDownloadIcs} variant="outline" className="h-11 rounded-xl border-slate-300 font-bold text-slate-800 hover:bg-slate-100 text-xs sm:text-sm">
                    <CalendarPlus className="mr-1.5 h-4 w-4" /> Apple Calendar
                  </Button>
                </div>

                <div className="pt-2">
                  <a href="/" className="text-sm font-bold text-blue-600 hover:underline">← Retour à l'accueil</a>
                </div>
              </div>
            </div>
          )}

          {selectedFlight && showTripBar && <FlightTripBar flight={selectedFlight} returnFlight={returnFlight} total={totalText} passengers={passengersText} />}

          {/* Fenêtre modale de confirmation */}
          <Dialog open={showConfirmModal} onOpenChange={(open) => { if (!open) { setBookingSubmitError(null); setShowConfirmModal(false); } }}>
            <DialogContent aria-labelledby="booking-confirmation-title" className="max-h-[90vh] overflow-y-auto border-[#e0d4ba] bg-[#fffdf8] sm:max-w-lg dark:border-slate-700 dark:bg-[#0d1b2e]">
              <DialogTitle id="booking-confirmation-title" className="carnet-title pr-8 text-xl text-slate-900 dark:text-slate-50">Vérifiez avant d’envoyer</DialogTitle>
              <dl>
                {selectedFlight && <div className="pay-line"><dt>Aller</dt><dd>{describeFlightLeg(selectedFlight).when}</dd></div>}
                {returnFlight && <div className="pay-line"><dt>Retour</dt><dd>{describeFlightLeg(returnFlight).when}</dd></div>}
                <div className="pay-line"><dt>Passager</dt><dd>{formData.fullName}</dd></div>
                <div className="pay-line"><dt>E-mail</dt><dd>{formData.email}</dd></div>
                <div className="pay-line"><dt>Téléphone</dt><dd>{formData.phone}</dd></div>
                <div className="pay-line"><dt>Passeport</dt><dd className="uppercase">{formData.passportNumber}</dd></div>
                {travelerIssues.filter((issue) => issue.field === "passportExpiry").map((issue) => <p key={issue.message} className="my-2 text-sm font-medium text-[#8a5a12] dark:text-[#efd38a]" data-testid="confirm-passport-warning">{issue.message}</p>)}
                <div className="pay-line"><dt>Nationalité</dt><dd>{formData.nationality}</dd></div>
                <div className="pay-line"><dt>Tarif relevé, à confirmer</dt><dd className="text-lg">{selectedFlight ? formatXaf(quotedTotalPrice ?? selectedFlight.totalPrice) : "À confirmer"}</dd></div>
              </dl>
              <DialogDescription className="text-sm leading-6 text-slate-700 dark:text-slate-300">Vous envoyez une demande, pas un paiement. L’agence revalide le tarif et les places avant toute émission.</DialogDescription>
              <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={() => { setBookingSubmitError(null); setShowConfirmModal(false); }} className="h-12 flex-1 rounded-lg">Modifier</Button>
                <Button type="button" onClick={handleFinalSubmit} disabled={createRequestMutation.isPending} className="h-12 flex-1 rounded-lg bg-[#0a2b5c] font-bold text-white hover:bg-[#071a36] disabled:opacity-60">
                  {createRequestMutation.isPending ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                  {createRequestMutation.isPending ? "Transmission…" : "Confirmer"}
                </Button>
              </div>
              {bookingSubmitError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{bookingSubmitError}</p>}
            </DialogContent>
          </Dialog>
        </div>
      </main>
    </div>
  );
}
