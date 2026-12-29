import { ActiveFilterChips, DayStepper, FlightFiltersPanel, type FilterChip } from "@/components/FlightResultsTools";
import { DEPARTURE_SLOTS, MAX_TRAVELERS, STOP_LABELS, airlineOptions, clampPassengers, durationBounds, matchesTimeFilters, passengerParam, type DepartureSlot } from "@/data/flightFilters";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { baggageLines } from "@shared/flightItinerary";
import { BaggageRows, FlightItinerary } from "@/components/FlightItinerary";
import type { FlightBaggage } from "@shared/flightItinerary";
import "@/styles/carnetSerie36.css";
import { scrollBehavior } from "@/lib/motion";
import { AirportInput } from "@/components/AirportInput";
import { airportCodeFromParam, airportLabel, sameDeparture } from "@shared/airports";
import { createPortal } from "react-dom";
import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { EASE_OUT, MOTION_DURATION } from "@/lib/motionTokens";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Plane, ArrowLeftRight, Calendar, Users, ChevronDown, Search,
  Filter, X, ArrowRight, Clock, MapPin, Star, MessageCircle,
  Briefcase, Baby, ChevronLeft, ChevronRight, AlertCircle, Wifi,
  Luggage, RefreshCw, SlidersHorizontal, ShoppingBag, BedDouble, History, Trash2, Share2, FileText,
} from "lucide-react";
import { Link } from "wouter";
import { Mail, Check, Compass, Heart } from "lucide-react";
import { arrivalDayLabel, formatFlightDateFr } from "@shared/flightLegDisplay";
import { useToast } from "@/components/ui/use-toast";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { FlightQuoteRequest } from "@/components/FlightQuoteRequest";
import { useMultiServiceCart } from "@/contexts/MultiServiceCartContext";
import { ThreeMBookingExperience } from "@/components/ThreeMBookingExperience";
import { FlightBestOffers, FlightClientReviews, FlightLowerSections, FlightPopularRoutes, FlightSearchEmptyState, FlightSearchSkeleton, FlightServiceTabs, type BestOffer } from "@/components/FlightDiscoverySections";
import FlightReservationPendingBand from "@/components/FlightReservationPendingBand";
import { FARE_VIEW_LABELS, FareHighlights, QuoteTray } from "@/components/FlightFareTools";
import { averagePerTraveler, fareHighlights, type FareView } from "@/data/flightFares";
import { MAX_QUOTED_FLIGHTS, prefillFromOffer, prefillFromSearch, type QuoteIntent, type QuotePrefill, type QuotedFlight } from "@/data/flightQuote";
import { FlightBookingFAQ } from "@/components/FlightBookingFAQ";
import { digitalWhatsAppUrl } from "@/lib/companyContacts";

/** Mesure d'audience (Google Analytics s'il est chargé) : jamais de donnée personnelle dans les paramètres. */
function trackEvent(eventName: string, params?: Record<string, unknown>) {
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", eventName, params);
}
import { FLIGHT_STOP_OPTIONS, LAST_FLIGHT_SEARCH_KEY, MAX_RECENT_FLIGHT_SEARCHES, RECENT_FLIGHT_SEARCHES_KEY, parseLastFlightSearch, parseRecentFlightSearches, type FlightRoute, type LastFlightSearch, type RecentFlightSearch } from "@/data/flightDiscovery";

const recentSearchKey = (search: LastFlightSearch) => `${search.tripType}:${search.origin}:${search.destination}:${search.departureDate}:${search.returnDate}:${search.adults}:${search.children}:${search.infants}:${search.cabinClass}`;

function mergeRecentSearches(current: RecentFlightSearch[], search: LastFlightSearch): RecentFlightSearch[] {
  const next = [{ ...search, savedAt: Date.now() }, ...current.filter((item) => recentSearchKey(item) !== recentSearchKey(search))];
  return next.slice(0, MAX_RECENT_FLIGHT_SEARCHES);
}

function EmailSummaryButton({ flight, compact = false }: { flight: Flight; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { toast } = useToast();

  const sendEmailMutation = trpc.flights.sendFlightSummaryEmail.useMutation({
    onSuccess: () => {
      setSent(true);
      toast({ title: "E-mail envoyé !", description: "Le récapitulatif du vol a été envoyé à votre adresse." });
      setTimeout(() => { setOpen(false); setSent(false); }, 2000);
    },
    onError: (err) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    sendEmailMutation.mutate({
      email,
      flightDetails: {
        airlineName: flight.airline.name,
        flightNumber: flight.flightNumber,
        origin: flight.originCity || flight.origin,
        destination: flight.destinationCity || flight.destination,
        departureDate: flight.departureDate,
        departureTime: flight.departureTime,
        arrivalTime: flight.arrivalTime,
        duration: flight.duration,
        stops: flight.stops,
        cabinClass: flight.cabinClass,
        totalPrice: flight.totalPrice,
      },
    });
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label="Recevoir par e-mail"
        title="Recevoir par e-mail"
        className={`ease-pill border-blue-200 text-[#0a2b5c] hover:bg-blue-50 dark:text-blue-200 dark:hover:bg-blue-400/15 font-semibold text-xs rounded-xl w-full ${compact ? "px-2 py-1.5" : "px-4 py-1.5"}`}
      >
        <Mail className={compact ? "w-3.5 h-3.5" : "w-3.5 h-3.5 mr-1"} /> {!compact && "Recevoir par e-mail"}
      </Button>

      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/70 flex items-center justify-center p-4">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: MOTION_DURATION.step, ease: EASE_OUT }} className="bg-[#fffdf8] dark:bg-slate-950 rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 dark:border-white/10">
            <h3 className="font-bold text-slate-800 text-base mb-2">Recevoir le récapitulatif par e-mail</h3>
            <p className="text-xs text-slate-500 mb-4">Entrez votre adresse e-mail pour recevoir le récapitulatif de cette sélection (sans engagement).</p>
            
            <form onSubmit={handleSend} className="space-y-4">
              <input
                type="email"
                required
                aria-label="Adresse e-mail" placeholder="votre.email@exemple.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={320}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0a2b5c]/20"
              />
              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => setOpen(false)} className="rounded-xl text-xs">
                  Annuler
                </Button>
                <Button type="submit" disabled={sendEmailMutation.isPending || sent} className="bg-[#0a2b5c] text-white rounded-xl text-xs font-bold">
                  {sent ? <Check className="w-4 h-4 mr-1 text-emerald-400" /> : null}
                  {sent ? "Envoyé !" : sendEmailMutation.isPending ? "Envoi..." : "Envoyer"}
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </>
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────
export type FlightSegment = {
  airline: { code: string; name: string; logo: string; color: string; alliance?: string };
  flightNumber: string;
  origin: string; originName: string;
  destination: string; destinationName: string;
  departureDate: string;
  departureTime: string; arrivalTime: string;
  /** Détails donnés par la source pour cette étape ; absents sinon. */
  arrivalDate?: string; durationMinutes?: number; aircraft?: string; legroom?: string; overnight?: boolean; oftenDelayed?: boolean;
};

export type Flight = {
  id: string;
  airline: { code: string; name: string; logo: string; color: string; alliance?: string };
  flightNumber: string;
  origin: string; originCity: string;
  destination: string; destinationCity: string;
  departureDate: string;
  departureTime: string; arrivalTime: string;
  duration: string; durationMinutes: number;
  stops: number;
  stopDetails: { airport: string; airportName: string; duration: string; durationMinutes?: number; overnight?: boolean }[];
  /** Un segment réel par étape effectivement volée (correspondances interlignes comprises) ; jamais devinés. */
  segments?: FlightSegment[];
  cabinClass: string;
  arrivalDate?: string;
  /** Bagages annoncés avec le tarif relevé ; absent si la source n'en dit rien. */
  baggage?: FlightBaggage;
  /** Prix total en FCFA pour les voyageurs demandés (adultes + enfants), relevé auprès du fournisseur. */
  pricePerPax: number; totalPrice: number;
  pricedPassengers?: number;
  currency: string;
  /** Uniquement des informations fournies par la source : jamais de bagages, remboursabilité, places ou taxes supposés. */
  isLiveGoogleFlights?: boolean;
  /** Présent uniquement sur les vols aller d'une recherche aller-retour en direct : nécessaire
   * pour interroger ensuite les vraies options de vol retour (flights.searchReturnFlights). */
  departureToken?: string | null;
};

// ─── Constants ────────────────────────────────────────────────────────────────
export const CABIN_LABELS: Record<string, string> = {
  ECONOMY: "Économique",
  PREMIUM_ECONOMY: "Éco Premium",
  BUSINESS: "Affaires",
  FIRST: "Première",
};

export const TRIP_TYPES = [
  { value: "ONE_WAY", label: "Aller simple" },
  { value: "ROUND_TRIP", label: "Aller-Retour" },
  { value: "MULTI", label: "Multi-destinations" },
];

export function formatXAF(amount: number) {
  return new Intl.NumberFormat("fr-FR").format(amount) + " FCFA";
}

export function today() {
  return new Date().toISOString().split("T")[0];
}

export function minDate(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}

export function isValidIsoDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDaysToIsoDate(value: string, days: number) {
  const parsed = new Date(`${value}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

// ─── Passenger Selector ───────────────────────────────────────────────────────
export function PassengerSelector({
  adults, children, infants, cabinClass,
  onChange,
}: {
  adults: number; children: number; infants: number; cabinClass: string;
  onChange: (v: { adults: number; children: number; infants: number; cabinClass: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const total = adults + children + infants;

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const Counter = ({ label, sub, value, min, max, onInc, onDec }: {
    label: string; sub: string; value: number; min: number; max: number;
    onInc: () => void; onDec: () => void;
  }) => (
    <div className="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
      <div>
        <div className="text-sm font-semibold text-gray-800">{label}</div>
        <div className="text-xs text-gray-500">{sub}</div>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`Retirer : ${label}`} onClick={onDec} disabled={value <= min}
          className="w-11 h-11 rounded-full border-2 border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#0a2b5c] hover:text-[#0a2b5c] disabled:opacity-30 transition-colors font-bold">−</button>
        <span className="w-6 text-center font-bold text-[#0a2b5c]" aria-live="polite">{value}</span>
        <button type="button" aria-label={`Ajouter : ${label}`} onClick={onInc} disabled={value >= max}
          className="w-11 h-11 rounded-full border-2 border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#0a2b5c] hover:text-[#0a2b5c] disabled:opacity-30 transition-colors font-bold">+</button>
      </div>
    </div>
  );

  return (
    <div ref={ref} className="relative">
      <label className="block text-xs font-semibold text-[#0a2b5c] mb-1 uppercase tracking-wide">Passagers & Classe</label>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 border-2 border-gray-200 rounded-xl hover:border-[#0a2b5c] bg-white transition-colors text-sm font-medium"
      >
        <span className="flex items-center gap-2 truncate text-xs sm:text-sm">
          <Users className="w-4 h-4 text-[#0a2b5c] flex-shrink-0" />
          <span className="font-semibold text-gray-800">
            {adults} Ad.{children > 0 ? ` · ${children} Enf.` : ""}{infants > 0 ? ` · ${infants} Béb.` : ""}
          </span>
          <span className="text-gray-400">|</span>
          <span className="text-blue-700 font-bold">{CABIN_LABELS[cabinClass]}</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="absolute z-50 top-full mt-2 w-full bg-white border border-gray-200 rounded-2xl shadow-2xl p-4"
          >
            <Counter label="Adultes" sub="12 ans et plus" value={adults} min={1} max={Math.max(1, MAX_TRAVELERS - children - infants)}
              onInc={() => onChange({ adults: adults + 1, children, infants, cabinClass })}
              onDec={() => onChange(clampPassengers({ adults: adults - 1, children, infants, cabinClass }))} />
            <Counter label="Enfants" sub="2 à 11 ans" value={children} min={0} max={Math.max(0, MAX_TRAVELERS - adults - infants)}
              onInc={() => onChange({ adults, children: children + 1, infants, cabinClass })}
              onDec={() => onChange({ adults, children: children - 1, infants, cabinClass })} />
            <Counter label="Bébés" sub="Moins de 2 ans" value={infants} min={0} max={Math.max(0, Math.min(4, adults, MAX_TRAVELERS - adults - children))}
              onInc={() => onChange({ adults, children, infants: infants + 1, cabinClass })}
              onDec={() => onChange({ adults, children, infants: infants - 1, cabinClass })} />
            <p className="mt-2 text-xs leading-5 text-slate-600">Neuf voyageurs au plus par demande, et un bébé par adulte. Pour un groupe, demandez un devis.</p>
            <div className="mt-3">
              <div className="text-xs font-semibold text-[#0a2b5c] mb-2 uppercase tracking-wide">Classe de voyage</div>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(CABIN_LABELS).map(([val, lbl]) => (
                  <button key={val} type="button" aria-pressed={cabinClass === val} onClick={() => onChange({ adults, children, infants, cabinClass: val })}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border-2 transition-colors ${cabinClass === val ? "border-[#0a2b5c] bg-blue-50 text-[#0a2b5c]" : "border-gray-200 text-gray-600 hover:border-blue-300"}`}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const toQuotedFlight = (flight: Flight): QuotedFlight => ({
  id: flight.id,
  airline: flight.airline.name,
  flightNumber: flight.flightNumber,
  origin: `${flight.originCity} (${flight.origin})`,
  destination: `${flight.destinationCity} (${flight.destination})`,
  departureDate: flight.departureDate,
  departureTime: flight.departureTime,
  arrivalTime: `${flight.arrivalTime}${arrivalDayLabel(flight) ? ` (${arrivalDayLabel(flight)})` : ""}`,
  duration: flight.duration,
  stops: flight.stops,
  totalPrice: flight.totalPrice,
});

// ─── Flight Card ──────────────────────────────────────────────────────────────
const FLIGHTS_PAGE_SIZE = 8;

export function FlightCard({ flight, searchParams, servedFromCache, roundTrip = false, onChooseReturn, staggerIndex = 0, highlight, quoted = false, quoteFull = false, onToggleQuote, compact = false }: { flight: Flight; searchParams: any; servedFromCache: boolean; roundTrip?: boolean; onChooseReturn?: (flight: Flight) => void; staggerIndex?: number; highlight?: FareView; quoted?: boolean; quoteFull?: boolean; onToggleQuote?: (flight: Flight) => void; compact?: boolean }) {
  const [expanded, setExpanded] = useState(true);
  // Vue compacte choisie pour toute la liste ; chaque carte reste dépliable une par une.
  useEffect(() => setExpanded(!compact), [compact]);
  const { isAuthenticated } = useCandidateAuth();
  const { addItem } = useMultiServiceCart();
  const { toast } = useToast();
  const saveFavoriteMutation = trpc.flights.saveFavoriteFlight.useMutation({
    onSuccess: () => toast({ title: "Itinéraire enregistré", description: "Retrouvez ce vol dans votre espace client." }),
    onError: (error) => toast({ title: "Connexion requise", description: error.message, variant: "destructive" }),
  });

  const handleOpenCheckout = () => {
    trackEvent("booking_request_started", { flightId: flight.id });
    try {
      sessionStorage.setItem("3m-selected-flight", JSON.stringify({
        flight,
        quotedTotalPrice: flight.totalPrice,
        searchParams,
        selectedAt: Date.now(),
      }));
    } catch {
      toast({ title: "Sélection non conservée", description: "Veuillez rester sur cet appareil pendant la réservation.", variant: "destructive" });
    }
  };

  const handleAddToCart = () => {
    addItem({
      id: `flight-${flight.id}-${searchParams.adults}-${searchParams.children}-${searchParams.infants}`,
      serviceType: "flight",
      title: `${flight.airline.name} · ${flight.flightNumber}`,
      subtitle: `${flight.originCity} (${flight.origin}) → ${flight.destinationCity} (${flight.destination}) · ${flight.departureDate}`,
      price: flight.totalPrice,
      currency: flight.currency,
      priceStatus: "live",
      metadata: {
        departureTime: flight.departureTime,
        arrivalTime: flight.arrivalTime,
        duration: flight.duration,
        stops: flight.stops,
        cabinClass: flight.cabinClass,
        adults: searchParams.adults,
        children: searchParams.children,
        infants: searchParams.infants,
      },
    });
    toast({ title: "Vol ajouté au panier", description: "Tarif relevé en direct : un conseiller le confirme avant toute réservation ou paiement." });
  };

  const handleSaveFavorite = () => {
    if (!isAuthenticated) {
      toast({ title: "Connectez-vous pour sauvegarder", description: "Créez un compte ou connectez-vous pour retrouver vos itinéraires favoris." });
      window.location.href = "/login";
      return;
    }
    saveFavoriteMutation.mutate({ flight: flight as unknown as Record<string, unknown> });
  };

  function buildWhatsAppMsg() {
    const msg = `Bonjour 3M TRAVEL AGENCY, je souhaite réserver ce vol :\n\n✈️ *${flight.airline.name}* — Vol ${flight.flightNumber}\n📍 ${flight.originCity} (${flight.origin}) → ${flight.destinationCity} (${flight.destination})\n📅 Départ : ${flight.departureDate} à ${flight.departureTime}\n🕐 Arrivée : ${flight.arrivalTime} | Durée : ${flight.duration}\n🛑 Escales : ${flight.stops === 0 ? "Vol direct" : flight.stops + " escale(s)"}\n💺 Classe : ${CABIN_LABELS[flight.cabinClass]}\n👥 Passagers : ${searchParams.adults} adulte(s)${searchParams.children > 0 ? `, ${searchParams.children} enfant(s)` : ""}${searchParams.infants > 0 ? `, ${searchParams.infants} bébé(s)` : ""}\n💰 Tarif relevé : ${formatXAF(flight.totalPrice)}\n\nMerci de vérifier la disponibilité et le tarif, puis de me contacter pour finaliser la réservation.`;
    return `https://wa.me/237694292843?text=${encodeURIComponent(msg)}`;
  }

  // Une escale dessinée par correspondance (quatre au plus, pour garder la ligne lisible).
  const averagePrice = averagePerTraveler(flight.totalPrice, searchParams.adults + searchParams.children);
  const drawnStops = Math.max(0, Math.min(flight.stops || 0, 4));

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION_DURATION.enter, delay: Math.min(staggerIndex, 4) * 0.05, ease: EASE_OUT }}
      data-testid="flight-card"
      className="bg-[#fffdf8] dark:bg-slate-900 rounded-2xl border border-gray-200 hover:border-[#0a2b5c]/40 transition-colors overflow-hidden relative motion-reduce:animate-none"
    >
      {/* Provenance : dans le fil normal de la carte (jamais en survol du tarif, comme quand elles flottaient par-dessus). */}
      {/* Le badge « En direct de Google Flights » n'est plus affiché sur les cartes (la provenance reste indiquée au-dessus de la liste). */}
      {servedFromCache && (
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 bg-slate-50/70 px-4 py-1.5 md:px-5">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700"><RefreshCw className="w-3 h-3" /> Résultat en cache</span>
        </div>
      )}
      <div className="p-4 md:p-5">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          {/* Airline */}
          <div className="flex items-center gap-3 min-w-[140px]">
            <div data-testid="flight-card-airline-logo">
              <AirlineLogo airline={flight.airline} className="h-10 w-10 rounded-xl" />
            </div>
            <div>
              <div className="text-sm font-bold text-gray-800">{flight.airline.name}</div>
              <div className="text-xs text-gray-500 font-mono flex items-center gap-1">
                {flight.flightNumber}
                <span className="text-[9px] bg-blue-50 text-blue-700 px-1 py-0.2 rounded font-semibold">{flight.airline.alliance || "Autre"}</span>
              </div>
            </div>
          </div>

          {/* Route */}
          <div className="flex-1 flex items-center gap-3">
            <div className="text-center">
              <div className="text-xl font-black text-[#0a2b5c]">{flight.departureTime}</div>
              <div className="text-xs font-bold text-gray-600">{flight.origin}</div>
              <div className="text-xs text-gray-600">{flight.originCity}</div>
            </div>
            <div className="flex-1 flex flex-col items-center gap-1">
              <div className="text-xs text-gray-600">{flight.duration}</div>
              <div className="leg-route" aria-hidden="true" data-testid="flight-card-route">
                {Array.from({ length: drawnStops }, (_, i) => <span key={i} className="leg-route__stop" />)}
              </div>
              <span className="leg-stops" data-direct={flight.stops === 0}>
                {flight.stops === 0 ? "Direct" : `${flight.stops} escale${flight.stops > 1 ? "s" : ""}`}
                {flight.stops > 0 && flight.stopDetails?.length > 0 && ` · ${flight.stopDetails.map((stop) => stop.airport).join(", ")}`}
              </span>
            </div>
            <div className="text-center">
              <div className="text-xl font-black text-[#0a2b5c]">{flight.arrivalTime}{arrivalDayLabel(flight) && <sup className="ml-0.5 text-[10px] font-bold text-orange-700" data-testid="flight-card-arrival-day">{arrivalDayLabel(flight)}</sup>}</div>
              <div className="text-xs font-bold text-gray-600">{flight.destination}</div>
              <div className="text-xs text-gray-600">{flight.destinationCity}</div>
            </div>
          </div>

          {/* Price & Actions : le tarif d'abord, bien visible et seul sur sa ligne, puis une seule action principale,
              puis les actions secondaires groupées pour ne pas noyer le prix sous une pile de boutons. */}
          <div className="fare-stub flex flex-col items-stretch gap-3 md:min-w-[200px] md:items-end">
            <div className="text-center md:text-right">
              {highlight && <div className="mb-2"><span className="fare-chip" data-testid="flight-card-highlight">{FARE_VIEW_LABELS[highlight]}</span></div>}
              <div className="font-[family-name:var(--font-display)] text-3xl font-semibold leading-none text-[#0a2b5c]" data-testid="flight-card-price">{formatXAF(flight.totalPrice)}</div>
              <div className="mt-1 text-xs text-slate-600" data-testid="flight-card-price-scope">{`${roundTrip ? "total aller-retour" : "total"} pour ${searchParams.adults + searchParams.children} passager${searchParams.adults + searchParams.children > 1 ? "s" : ""}${roundTrip ? ", selon le retour choisi" : ""}`}</div>
              {averagePrice !== null && <div className="mt-0.5 text-xs text-slate-600" data-testid="flight-card-price-average">{`soit ${formatXAF(averagePrice)} en moyenne par passager`}</div>}
            </div>
            <div className="flex flex-col gap-2 md:w-full">
              {roundTrip && onChooseReturn ? (
                <Button type="button" onClick={() => onChooseReturn(flight)} data-testid="choose-return-flight" className="bg-[#0a2b5c] hover:bg-[#061a36] text-white font-bold text-sm px-5 py-2 rounded-xl transition-colors active:scale-[0.97] w-full">
                  <Plane className="w-4 h-4 mr-1" /> Réserver
                </Button>
              ) : (
                <a href={`/flight-booking/${flight.id}`} onClick={handleOpenCheckout} data-testid="flight-reserve-online">
                  <Button className="bg-[#0a2b5c] hover:bg-[#061a36] text-white font-bold text-sm px-5 py-2 rounded-xl transition-colors active:scale-[0.97] w-full">
                    <Plane className="w-4 h-4 mr-1" /> Réserver en ligne
                  </Button>
                </a>
              )}
              {roundTrip && onChooseReturn && <p className="text-xs font-semibold leading-4 text-blue-900 md:text-right" data-testid="flight-reserve-step">Étape 1 sur 2 : vous choisissez ensuite votre vol retour.</p>}
              <p className="text-[10px] leading-4 text-slate-500 md:text-right" data-testid="flight-reserve-microcopy">
                Tarif relevé → revalidation agence → paiement en attente → billet
              </p>
              <div className={onToggleQuote ? "grid grid-cols-2 gap-2" : ""}>
                {onToggleQuote && (
                  <button type="button" aria-pressed={quoted} disabled={quoteFull && !quoted} onClick={() => onToggleQuote(flight)} data-testid="flight-card-quote" className="desk-choice flex min-h-11 w-full items-center justify-center gap-1.5 px-2 text-xs font-bold leading-4 disabled:opacity-50">
                    {quoted ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    {quoted ? "Dans votre devis" : quoteFull ? `${MAX_QUOTED_FLIGHTS} vols déjà choisis` : "Ajouter au devis"}
                  </button>
                )}
                <a href={buildWhatsAppMsg()} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" className="border-emerald-700/50 text-emerald-800 hover:bg-emerald-50 font-semibold text-xs px-2 py-1.5 rounded-xl h-full w-full">
                    <MessageCircle className="w-3.5 h-3.5 mr-1" /> Conseiller
                  </Button>
                </a>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Button type="button" onClick={handleAddToCart} variant="outline" aria-label="Ajouter au panier" title="Ajouter au panier" className="border-blue-200 text-blue-700 hover:bg-blue-50 font-semibold text-xs px-2 py-1.5 rounded-xl w-full">
                  <ShoppingBag className="w-3.5 h-3.5" />
                </Button>
                <EmailSummaryButton flight={flight} compact />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveFavorite}
                  disabled={saveFavoriteMutation.isPending}
                  aria-label="Enregistrer ce vol"
                  title={saveFavoriteMutation.isPending ? "Enregistrement..." : "Sauvegarder"}
                  className="border-blue-200 text-blue-700 hover:bg-blue-50 font-semibold text-xs px-2 py-1.5 rounded-xl w-full"
                >
                  <Heart className={`w-3.5 h-3.5 ${saveFavoriteMutation.isPending ? "animate-pulse" : ""}`} />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {!expanded && (
          <p className="mt-3 text-sm leading-6 text-slate-700" data-testid="flight-card-summary">
            {flight.stopDetails?.length > 0 && <span className="block">{flight.stopDetails.map((stop) => `${stop.duration} d’attente à ${stop.airportName || stop.airport}`).join(" · ")}</span>}
            <span className="block">{baggageLines(flight.baggage).map((line) => `${line.label} : ${line.value}`).join(" · ")}</span>
          </p>
        )}

        {/* Details toggle */}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="mt-1 flex min-h-11 items-center gap-1 text-sm text-[#0a2b5c] font-semibold hover:underline"
        >
          {expanded ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          {expanded ? "Masquer les détails" : "Voir les détails"}
        </button>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 pt-2 border-t border-gray-100 bg-blue-50/30 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#0a2b5c]" />
                <div>
                  <div className="text-xs text-gray-500">Cabine</div>
                  <div className="font-semibold text-gray-800">{CABIN_LABELS[flight.cabinClass]}</div>
                </div>
              </div>
              <div className="flex items-start gap-2 col-span-2 md:col-span-3">
                <Luggage className="mt-0.5 w-4 h-4 shrink-0 text-[#0a2b5c]" />
                <div>
                  <div className="text-xs text-gray-500">Bagages, changement, remboursement et taxes</div>
                  <div className="font-semibold text-gray-800">Confirmés par un conseiller avant réservation : ils dépendent du tarif exact de la compagnie.</div>
                </div>
              </div>
              <div className="col-span-2 md:col-span-4">
                <BaggageRows baggage={flight.baggage} testId="flight-card-baggage" />
              </div>
              {flight.segments && (flight.segments.length > 1 || flight.segments[0]?.aircraft) && (
                <div className="col-span-2 md:col-span-4">
                  <div className="mb-2 text-xs font-semibold text-slate-600">
                    {flight.segments.length > 1 ? "Itinéraire complet" : "Détail du vol"} {flight.segments.some((s) => s.airline.code !== flight.segments![0].airline.code) && "(correspondance avec une autre compagnie)"}
                  </div>
                  <FlightItinerary leg={flight} testId="flight-segments" />
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function Flights() {
  const { toast } = useToast();

  useEffect(() => {
    // Titre lisible (jamais JSON-encodé) — évite « \u0026 » dans les barres d’aperçu.
    document.title = "Billets d'avion internationaux | 3M TRAVEL AGENCY";
  }, []);

  const initialParams = new URLSearchParams(window.location.search);
  const [tripType, setTripType] = useState<"ONE_WAY" | "ROUND_TRIP" | "MULTI">(
    (initialParams.get("tripType") as "ONE_WAY" | "ROUND_TRIP") || "ROUND_TRIP"
  );
  const [origin, setOrigin] = useState(() => airportCodeFromParam(initialParams.get("origin"), "NSI"));
  const [destination, setDestination] = useState(() => airportCodeFromParam(initialParams.get("destination"), "CDG"));
  // Saisies laissées incomplètes dans les champs départ / arrivée : la recherche attend un choix.
  const [pendingFields, setPendingFields] = useState({ origin: false, destination: false });
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const initialDepartureDate = isValidIsoDate(initialParams.get("date")) && initialParams.get("date")! >= today()
    ? initialParams.get("date")!
    : minDate(7);
  const initialReturnParam = initialParams.get("returnDate");
  const initialReturnDate = isValidIsoDate(initialReturnParam) && initialReturnParam >= initialDepartureDate
    ? initialReturnParam
    : addDaysToIsoDate(initialDepartureDate, 7);
  const [departureDate, setDepartureDate] = useState(initialDepartureDate);
  const [returnDate, setReturnDate] = useState(initialReturnDate);
  const [passengers, setPassengers] = useState(() => clampPassengers({
    adults: passengerParam(initialParams.get("adults"), 1, MAX_TRAVELERS),
    children: passengerParam(initialParams.get("children"), 0, MAX_TRAVELERS - 1),
    infants: passengerParam(initialParams.get("infants"), 0, 4),
    cabinClass: CABIN_LABELS[initialParams.get("cabinClass") ?? ""] ? initialParams.get("cabinClass")! : "ECONOMY",
  }));
  const [searchRequested, setSearchEnabled] = useState(initialParams.has("origin") && initialParams.has("destination"));
  // Le fournisseur ne cote pas un voyage à plusieurs étapes (il répondait par un simple aller) : ce choix mène au devis.
  const searchEnabled = searchRequested && tripType !== "MULTI";
  const [isSearchSubmitting, setIsSearchSubmitting] = useState(false);
  const searchStartedAtRef = useRef<number | null>(null);

  // Filters
  const [maxStops, setMaxStops] = useState<number | null>(null);
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [selectedAlliance, setSelectedAlliance] = useState<string>("ALL");
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 10000000]);
  const [slots, setSlots] = useState<DepartureSlot[]>([]);
  const [maxHours, setMaxHours] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [compactList, setCompactList] = useState(false);
  const [sortBy, setSortBy] = useState<"price" | "duration" | "stops" | "departure">("price");
  // Huit offres d'abord (la liste complète fait plus de 24 000 px sur téléphone) ; « Voir plus de vols » en ajoute.
  const [visibleFlights, setVisibleFlights] = useState(FLIGHTS_PAGE_SIZE);

  const { data, isFetching, error } = trpc.flights.searchFlights.useQuery(
    {
      tripType,
      origin,
      destination,
      departureDate,
      returnDate: tripType === "ROUND_TRIP" ? returnDate : undefined,
      adults: passengers.adults,
      children: passengers.children,
      infants: passengers.infants,
      cabinClass: passengers.cabinClass as any,
    },
    { enabled: searchEnabled && !sameDeparture(origin, destination) }
  );

  // Aller-retour : le vol aller est choisi d'abord, puis on interroge les vraies options de retour (2e requête avec le
  // departure_token du vol aller) ; le total de l'option retenue est le tarif relevé de l'aller-retour complet.
  const [pendingOutbound, setPendingOutbound] = useState<Flight | null>(null);
  // Historique local de cet appareil (validé à la lecture, jamais envoyé au serveur).
  const [recentSearches, setRecentSearches] = useState<RecentFlightSearch[]>(() => {
    try {
      const parsed = parseRecentFlightSearches(window.localStorage.getItem(RECENT_FLIGHT_SEARCHES_KEY), today());
      if (parsed.length > 0) return parsed;
      const legacy = parseLastFlightSearch(window.localStorage.getItem(LAST_FLIGHT_SEARCH_KEY), today());
      return legacy ? [{ ...legacy, savedAt: Date.now() }] : [];
    } catch {
      return [];
    }
  });
  const rememberSearch = useCallback((search: LastFlightSearch) => {
    const next = mergeRecentSearches(recentSearches, search);
    setRecentSearches(next);
    try {
      window.localStorage.setItem(RECENT_FLIGHT_SEARCHES_KEY, JSON.stringify(next));
      window.localStorage.setItem(LAST_FLIGHT_SEARCH_KEY, JSON.stringify(search));
    } catch {
      // Stockage indisponible (navigation privée) : la recherche fonctionne, seule la mémorisation est perdue.
    }
  }, [recentSearches]);

  const removeRecentSearch = (savedAt: number) => {
    const next = recentSearches.filter((item) => item.savedAt !== savedAt);
    setRecentSearches(next);
    try {
      window.localStorage.setItem(RECENT_FLIGHT_SEARCHES_KEY, JSON.stringify(next));
      if (next[0]) window.localStorage.setItem(LAST_FLIGHT_SEARCH_KEY, JSON.stringify(next[0]));
      else window.localStorage.removeItem(LAST_FLIGHT_SEARCH_KEY);
    } catch {
      // Ignore storage failures; the visible state remains usable for this session.
    }
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    try {
      window.localStorage.removeItem(RECENT_FLIGHT_SEARCHES_KEY);
      window.localStorage.removeItem(LAST_FLIGHT_SEARCH_KEY);
    } catch {
      // Ignore storage failures.
    }
  };

  function resumeLastSearch(saved: LastFlightSearch) {
    setTripType(saved.tripType);
    setOrigin(saved.origin);
    setDestination(saved.destination);
    setDepartureDate(saved.departureDate);
    setReturnDate(saved.returnDate);
    setPassengers({ adults: saved.adults, children: saved.children, infants: saved.infants, cabinClass: saved.cabinClass });
    rememberSearch(saved);
    trackEvent("flight_last_search_resumed", { origin: saved.origin, destination: saved.destination });
    searchStartedAtRef.current = Date.now();
    setIsSearchSubmitting(true);
    setSearchEnabled(true);
  }
  const returnFlightsQuery = trpc.flights.searchReturnFlights.useQuery(
    {
      origin,
      destination,
      departureDate,
      returnDate,
      adults: passengers.adults,
      children: passengers.children,
      infants: passengers.infants,
      cabinClass: passengers.cabinClass as any,
      departureToken: pendingOutbound?.departureToken ?? undefined,
    },
    { enabled: Boolean(pendingOutbound) && tripType === "ROUND_TRIP", retry: 1 },
  );

  function continueToCheckout(outbound: Flight, returnFlight: Flight | null) {
    if (returnFlight) trackEvent("return_flight_selected", { flightId: returnFlight.id });
    try {
      sessionStorage.setItem("3m-selected-flight", JSON.stringify({
        flight: outbound,
        returnFlight,
        quotedTotalPrice: returnFlight?.totalPrice ?? outbound.totalPrice,
        searchParams: passengers,
        selectedAt: Date.now(),
      }));
    } catch {
      toast({ title: "Sélection non conservée", description: "Veuillez rester sur cet appareil pendant la réservation.", variant: "destructive" });
      return;
    }
    window.location.href = `/flight-booking/${outbound.id}`;
  }

  const isSearchBusy = isFetching || isSearchSubmitting;

  useEffect(() => {
    if (!searchEnabled || isFetching || error || !data) return;
    if (data.outbound.length > 0) trackEvent("flight_search_success", { count: data.outbound.length, origin, destination });
    else trackEvent("flight_search_no_results", { origin, destination });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, isFetching]);

  useEffect(() => {
    if (!isSearchSubmitting || isFetching) return;
    const startedAt = searchStartedAtRef.current ?? Date.now();
    const remaining = Math.max(0, 350 - (Date.now() - startedAt));
    const timeoutId = window.setTimeout(() => {
      setIsSearchSubmitting(false);
      searchStartedAtRef.current = null;
    }, remaining);
    return () => window.clearTimeout(timeoutId);
  }, [isFetching, isSearchSubmitting]);

  // Une navigation directe vers /flights#3m-booking peut arriver avant que la
  // section soit montée (notamment après un chargement lazy). Rejouer le scroll
  // après le premier rendu garantit un parcours stable sans modifier l’URL.
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target !== "3m-booking" && target !== "devis") return;
    const scrollToBooking = () => {
      document.getElementById(target)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    };
    const frame = window.requestAnimationFrame(scrollToBooking);
    const retry = window.setTimeout(scrollToBooking, 180);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(retry);
    };
  }, []);

  // Meilleures offres : tarifs réellement relevés (aucune offre affichée sans données du fournisseur).
  const offersQuery = trpc.flights.popularOffers.useQuery(undefined, { staleTime: 30 * 60_000, retry: false, refetchOnWindowFocus: false });
  // Avis déjà approuvés : le bloc n'apparaît que s'il en existe.
  const reviewsQuery = trpc.customerReview.listApproved.useQuery(undefined, { staleTime: 10 * 60_000, retry: false, refetchOnWindowFocus: false });
  const [quotePrefill, setQuotePrefill] = useState<QuotePrefill | null>(null);
  const [quoteInView, setQuoteInView] = useState(false);
  useEffect(() => {
    // Le formulaire est recréé à chaque nouvelle demande : on observe alors sa nouvelle section.
    const section = document.getElementById("devis");
    if (!section || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setQuoteInView(entry.isIntersecting), { rootMargin: "0px 0px -25% 0px" });
    observer.observe(section);
    return () => observer.disconnect();
  }, [quotePrefill?.nonce]);
  const quotePrefillNonce = useRef(1);

  const saveSearchMutation = trpc.flights.saveSearchHistory.useMutation();
  const { mutate: saveSearchHistoryMutation } = saveSearchMutation;

  useEffect(() => {
    if (!searchEnabled) return;
    try {
      let email: string | undefined;
      const userStr = localStorage.getItem("manus_user") || sessionStorage.getItem("manus_user");
      if (userStr) {
        const u = JSON.parse(userStr);
        if (u?.email) email = u.email;
      }
      saveSearchHistoryMutation({
        userEmail: email,
        origin,
        destination,
        departureDate,
        returnDate: tripType === "ROUND_TRIP" ? returnDate : undefined,
        adults: passengers.adults,
        cabinClass: passengers.cabinClass,
      });
    } catch {
      // Historique serveur facultatif : la recherche reste utilisable.
    }
  }, [searchEnabled, origin, destination, departureDate, returnDate, tripType, passengers.adults, passengers.cabinClass, saveSearchHistoryMutation]);

  // Écrit l’URL pour refresh / partage WhatsApp (lue au mount, mais jamais réécrite auparavant).
  useEffect(() => {
    if (!searchEnabled) return;
    const params = new URLSearchParams({
      origin,
      destination,
      date: departureDate,
      tripType,
      adults: String(passengers.adults),
      cabinClass: passengers.cabinClass,
    });
    // Sans eux, un lien partagé ou une page rechargée affichait le prix d'un voyage sans les enfants.
    if (passengers.children > 0) params.set("children", String(passengers.children));
    if (passengers.infants > 0) params.set("infants", String(passengers.infants));
    if (tripType === "ROUND_TRIP") params.set("returnDate", returnDate);
    const next = `?${params.toString()}`;
    if (window.location.search !== next) {
      window.history.replaceState(null, "", `${window.location.pathname}${next}`);
    }
  }, [searchEnabled, origin, destination, departureDate, returnDate, tripType, passengers.adults, passengers.children, passengers.infants, passengers.cabinClass]);

  function handleDepartureDateChange(value: string) {
    const nextDeparture = isValidIsoDate(value) && value >= today() ? value : minDate(7);
    setDepartureDate(nextDeparture);
    if (tripType === "ROUND_TRIP" && (!isValidIsoDate(returnDate) || returnDate < nextDeparture)) {
      setReturnDate(addDaysToIsoDate(nextDeparture, 7));
    }
  }

  function handleReturnDateChange(value: string) {
    if (!isValidIsoDate(value) || value < departureDate) {
      setReturnDate(addDaysToIsoDate(departureDate, 7));
      return;
    }
    setReturnDate(value);
  }

  // Recherche personnalisée par un conseiller (aucun vol trouvé, moteur indisponible ou simple préférence).
  const searchWhatsAppMessage = [
    "Bonjour 3M TRAVEL AGENCY, je souhaite une recherche personnalisée de vol.",
    `Itinéraire : ${airportLabel(origin)} → ${airportLabel(destination)}`,
    `Départ : ${departureDate}${tripType === "ROUND_TRIP" ? ` ; retour : ${returnDate}` : " (aller simple)"}`,
    `Passagers : ${passengers.adults} adulte(s)${passengers.children > 0 ? `, ${passengers.children} enfant(s)` : ""}${passengers.infants > 0 ? `, ${passengers.infants} bébé(s)` : ""}`,
    `Classe : ${CABIN_LABELS[passengers.cabinClass] || passengers.cabinClass}`,
  ].join("\n");

  async function shareSearch() {
    const url = window.location.href;
    const title = `Vols ${airportLabel(origin)} → ${airportLabel(destination)}`;
    const text = `Recherche 3M TRAVEL AGENCY : ${airportLabel(origin)} → ${airportLabel(destination)} · ${departureDate}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title, text, url });
        trackEvent("flight_search_shared", { method: "web_share" });
        return;
      }
    } catch {
      // Annulation utilisateur : ne pas forcer le fallback.
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Lien copié", description: "Collez-le dans WhatsApp ou un message." });
      trackEvent("flight_search_shared", { method: "clipboard" });
    } catch {
      window.open(digitalWhatsAppUrl(`${text}\n${url}`), "_blank", "noopener,noreferrer");
      trackEvent("flight_search_shared", { method: "whatsapp_fallback" });
    }
  }

  function handleSearch() {
    if (pendingFields.origin || pendingFields.destination) return;
    if (sameDeparture(origin, destination)) {
      setRouteNotice("Choisissez deux villes différentes pour le départ et l’arrivée.");
      return;
    }
    if (!isValidIsoDate(departureDate) || departureDate < today()) {
      setDepartureDate(minDate(7));
      return;
    }
    if (tripType === "ROUND_TRIP" && (!isValidIsoDate(returnDate) || returnDate < departureDate)) {
      setReturnDate(addDaysToIsoDate(departureDate, 7));
      return;
    }
    searchStartedAtRef.current = Date.now();
    setIsSearchSubmitting(true);
    setSearchEnabled(true);
    trackEvent("flight_search_started", { origin, destination, tripType });
    if (tripType !== "MULTI") {
      const saved: LastFlightSearch = { tripType, origin, destination, departureDate, returnDate, adults: passengers.adults, children: passengers.children, infants: passengers.infants, cabinClass: passengers.cabinClass };
      rememberSearch(saved);
    }
  }

  // Derived filtered/sorted results — accès compagnie/prix défensif (évite un crash = page blanche).
  const outbound: Flight[] = data?.outbound ?? [];
  const servedFromCache = Boolean(data?.cache?.servedFromCache);
  const airlineCodeOf = (flight: Flight) => flight.airline?.code ?? "";
  const filtered = outbound
    .filter((f) => maxStops === null || f.stops <= maxStops)
    .filter((f) => {
      const code = airlineCodeOf(f);
      return selectedAirlines.length === 0 || (code !== "" && selectedAirlines.includes(code));
    })
    // Filtre appliqué ici, sans relancer (ni repayer) une recherche chez le fournisseur.
    .filter((f) => selectedAlliance === "ALL" || (f.airline?.alliance || "Autre") === selectedAlliance)
    .filter((f) => matchesTimeFilters(f, { slots, maxHours }))
    .filter((f) => Number.isFinite(f.totalPrice) && f.totalPrice >= priceRange[0] && f.totalPrice <= priceRange[1])
    .sort((a, b) => {
      if (sortBy === "price") return a.totalPrice - b.totalPrice;
      if (sortBy === "duration") return a.durationMinutes - b.durationMinutes;
      if (sortBy === "departure") return a.departureTime.localeCompare(b.departureTime) || a.totalPrice - b.totalPrice;
      return a.stops - b.stops || a.totalPrice - b.totalPrice;
    });

  const filterSignature = `${sortBy}|${maxStops}|${selectedAirlines.join(",")}|${selectedAlliance}|${priceRange[0]}-${priceRange[1]}|${slots.join(",")}|${maxHours}|${outbound.length}`;
  useEffect(() => {
    setVisibleFlights(FLIGHTS_PAGE_SIZE);
  }, [filterSignature]);
  const shownFlights = filtered.slice(0, visibleFlights);
  const hiddenFlightsCount = Math.max(0, filtered.length - shownFlights.length);

  const allAirlines = airlineOptions(outbound);
  const hourBounds = durationBounds(outbound);
  const pricedOutbound = outbound.map((f) => f.totalPrice).filter((price) => Number.isFinite(price) && price >= 0);
  const minPrice = pricedOutbound.length > 0 ? Math.min(...pricedOutbound) : 0;
  const maxPrice = pricedOutbound.length > 0 ? Math.max(...pricedOutbound) : 10_000_000;

  useEffect(() => {
    if (pricedOutbound.length > 0) {
      setPriceRange([minPrice, maxPrice]);
    }
  }, [outbound.length, minPrice, maxPrice, pricedOutbound.length]);

  useEffect(() => setRouteNotice(null), [origin, destination]);

  const highlights = fareHighlights(outbound);
  const activeView: FareView | null = maxStops === 0 && sortBy === "price" ? "direct" : maxStops !== null ? null : sortBy === "price" ? "cheapest" : sortBy === "duration" ? "fastest" : null;
  const resetFilters = () => {
    setMaxStops(null);
    setSelectedAirlines([]);
    setSelectedAlliance("ALL");
    setPriceRange([minPrice, maxPrice]);
    setSlots([]);
    setMaxHours(null);
  };
  const filterChips: FilterChip[] = [
    ...(maxStops !== null ? [{ id: "stops", label: STOP_LABELS[maxStops], onRemove: () => setMaxStops(null) }] : []),
    ...slots.map((id) => ({ id: `slot-${id}`, label: DEPARTURE_SLOTS.find((slot) => slot.id === id)!.label, onRemove: () => setSlots((current) => current.filter((item) => item !== id)) })),
    ...(maxHours !== null ? [{ id: "hours", label: `${maxHours} h au plus`, onRemove: () => setMaxHours(null) }] : []),
    ...selectedAirlines.map((code) => ({ id: `airline-${code}`, label: allAirlines.find((airline) => airline.code === code)?.name ?? code, onRemove: () => setSelectedAirlines((current) => current.filter((item) => item !== code)) })),
    ...(selectedAlliance !== "ALL" ? [{ id: "alliance", label: selectedAlliance === "Autre" ? "Autres compagnies" : selectedAlliance, onRemove: () => setSelectedAlliance("ALL") }] : []),
    ...(outbound.length > 0 && priceRange[1] < maxPrice ? [{ id: "price", label: `≤ ${formatXAF(priceRange[1])}`, onRemove: () => setPriceRange([minPrice, maxPrice]) }] : []),
  ];
  const filterPanel = (scope: string) => (
    <FlightFiltersPanel
      scope={scope}
      alliance={selectedAlliance} onAlliance={setSelectedAlliance}
      maxStops={maxStops} onMaxStops={setMaxStops}
      slots={slots} onSlots={setSlots}
      hours={hourBounds} maxHours={maxHours} onMaxHours={setMaxHours}
      airlines={allAirlines} selectedAirlines={selectedAirlines} onAirlines={setSelectedAirlines}
      price={{ min: minPrice, max: maxPrice, value: priceRange[1] }} onPrice={(value) => setPriceRange([minPrice, value])}
    />
  );
  const previousDay = addDaysToIsoDate(departureDate, -1);
  // Le retour suit seulement s'il tomberait avant le nouveau départ ; sinon la date choisie par le client est gardée.
  const pickDay = (date: string) => {
    trackEvent("flight_day_changed", { origin, destination });
    searchStartedAtRef.current = Date.now();
    setIsSearchSubmitting(true);
    handleDepartureDateChange(date);
  };
  const showFareView = (view: FareView) => {
    trackEvent("flight_fare_view", { view });
    resetFilters();
    if (view === "direct") setMaxStops(0);
    setSortBy(view === "fastest" ? "duration" : "price");
  };

  // Vols retenus pour le devis : seuls les identifiants sont gardés, les prix viennent toujours du dernier relevé affiché.
  const [quotedIds, setQuotedIds] = useState<string[]>([]);
  const quotedFlights = quotedIds.flatMap((id) => outbound.find((flight) => flight.id === id) ?? []);
  const searchSignature = [tripType, origin, destination, departureDate, returnDate, passengers.adults, passengers.children, passengers.infants, passengers.cabinClass].join("|");
  useEffect(() => setQuotedIds([]), [searchSignature]);
  const toggleQuoted = (flight: Flight) => setQuotedIds((current) => (current.includes(flight.id) ? current.filter((id) => id !== flight.id) : current.length < MAX_QUOTED_FLIGHTS ? [...current, flight.id] : current));

  // Devis pour la recherche en cours, avec les vols retenus : le formulaire s'ouvre déjà rempli.
  function askQuote(context: string) {
    trackEvent("flight_quote_opened", { context, options: quotedFlights.length });
    setQuotePrefill(prefillFromSearch({ tripType, origin, destination, departureDate, returnDate, passengers, retrievedAt: data?.retrievedAt }, tripType === "MULTI" ? [] : quotedFlights.map(toQuotedFlight), quotePrefillNonce.current++));
  }

  const swapAirports = () => {
    const tmp = origin;
    setOrigin(destination);
    setDestination(tmp);
  };

  // Un parcours fréquent lance directement la recherche, avec des dates modifiables ensuite.
  function pickRoute(route: FlightRoute) {
    const departure = minDate(14);
    setTripType(route.tripType);
    setOrigin(route.from.iata);
    setDestination(route.to.iata);
    setDepartureDate(departure);
    setReturnDate(addDaysToIsoDate(departure, 14));
    setSelectedAirlines([]);
    setSelectedAlliance("ALL");
    setMaxStops(null);
    searchStartedAtRef.current = Date.now();
    setIsSearchSubmitting(true);
    setSearchEnabled(true);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  // Devis ou suivi de tarif : le formulaire d'accompagnement s'ouvre déjà rempli avec le parcours, les dates et le relevé.
  function askAdvisor(offer: BestOffer, intent: QuoteIntent) {
    trackEvent("flight_offer_advisor_requested", { route: offer.routeId, intent });
    setQuotePrefill(prefillFromOffer(offer, intent, quotePrefillNonce.current++));
  }

  // Une offre lance la recherche avec exactement les dates relevées : le prix affiché en résultat est celui de la recherche.
  function pickOffer(offer: BestOffer) {
    trackEvent("flight_offer_selected", { route: offer.routeId });
    setTripType(offer.tripType);
    setOrigin(offer.from.iata);
    setDestination(offer.to.iata);
    setDepartureDate(offer.departureDate);
    setReturnDate(offer.returnDate ?? addDaysToIsoDate(offer.departureDate, 7));
    setSelectedAirlines([]);
    setSelectedAlliance("ALL");
    setMaxStops(null);
    searchStartedAtRef.current = Date.now();
    setIsSearchSubmitting(true);
    setSearchEnabled(true);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}

      {/* Hero atmosphère mobilité — image réelle, marque d’abord, puis recherche */}
      <section className="relative z-10" data-testid="flight-hero" aria-labelledby="flights-hero-title">
        {/* Seule l'image est rognée : les listes (villes, passagers) peuvent dépasser le bas du bandeau. */}
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <img
            src="/manus-storage/3m-home-mobility-hero_f9957244.webp"
            alt=""
            className="flights-hero-media h-full w-full object-cover object-center"
            width={1600}
            height={900}
            decoding="async"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#061a36]/90 via-[#071a36]/80 to-[#061a36]/92" />
        </div>
        <div className="relative mx-auto max-w-5xl px-4 pb-10 pt-12 md:pb-12 md:pt-16">
          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 text-center text-white"
          >
            <p className="text-sm font-black uppercase tracking-[0.18em] text-amber-200 md:text-base" data-testid="flights-hero-brand">
              3M TRAVEL AGENCY
            </p>
            <h1 id="flights-hero-title" className="mx-auto mt-3 max-w-3xl text-3xl font-black leading-tight tracking-tight text-white md:text-5xl">
              Billets d’avion internationaux
            </h1>
            <p className="premium-copy-on-dark mx-auto mt-4 max-w-2xl text-base md:text-lg">
              Comparez les compagnies pour vos vols internationaux — et poursuivez avec visas, e-Visa, assurance, hôtels et accompagnement. Un conseiller 3M TRAVEL AGENCY confirme le tarif relevé avant toute réservation.
            </p>
          </motion.div>

          <div className="rounded-2xl border border-[#e2c27a]/35 bg-[#071a36]/95 p-3 sm:p-4 md:p-6">
          <FlightServiceTabs />
          {recentSearches.length > 0 && !searchEnabled && (
            <section aria-label="Recherches récentes" className="mb-5 rounded-2xl border border-white/15 bg-white/10 p-3 text-white">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-black">
                  <History className="h-4 w-4 text-blue-200" aria-hidden="true" /> Recherches récentes
                </div>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-blue-100 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Effacer
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {recentSearches.map((search) => (
                  <div key={`${recentSearchKey(search)}-${search.savedAt}`} className="flex min-h-12 items-center gap-2 rounded-xl bg-white/10 p-2">
                    <button
                      type="button"
                      onClick={() => resumeLastSearch(search)}
                      data-testid="resume-recent-search"
                      className="min-w-0 flex-1 rounded-lg px-2 py-1 text-left transition hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <span className="block truncate text-xs font-black">{airportLabel(search.origin)} → {airportLabel(search.destination)}</span>
                      <span className="block text-[11px] text-blue-100">{search.departureDate}{search.tripType === "ROUND_TRIP" ? ` → ${search.returnDate}` : " · Aller simple"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRecentSearch(search.savedAt)}
                      aria-label={`Supprimer la recherche ${airportLabel(search.origin)} vers ${airportLabel(search.destination)}`}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-blue-100 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Trip type tabs */}
          <div className="flex gap-2 mb-6 justify-center">
            {TRIP_TYPES.map((t) => (
              <button key={t.value} type="button" aria-pressed={tripType === t.value} onClick={() => setTripType(t.value as any)}
                className={`min-h-11 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${tripType === t.value ? "bg-white text-[#0a2b5c] dark:!bg-slate-100 dark:!text-[#0a2b5c]" : "bg-white/10 text-white hover:bg-white/20"}`}>
                {t.label}
              </button>
            ))}
          </div>

          {/* Search form */}
          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            className="bg-[#fffdf8] dark:bg-slate-900 rounded-xl p-4 sm:p-5 md:p-6"
            aria-busy={isSearchBusy}
            data-testid="flight-search-panel"
          >
            {tripType === "MULTI" ? (
              <div className="py-2 text-center" data-testid="flight-multi-quote">
                <p className="text-lg font-black text-[#0a2b5c] dark:text-white">Un voyage à plusieurs étapes se prépare avec un conseiller</p>
                <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-700 dark:text-slate-300">Indiquez vos villes et vos dates, jusqu’à cinq étapes. Un conseiller compare les compagnies et vous répond avec un devis unique.</p>
                <Button type="button" onClick={() => askQuote("multi")} className="mt-5 w-full rounded-xl bg-orange-700 px-8 text-base font-bold text-white hover:bg-orange-800 sm:w-auto">
                  <FileText className="h-5 w-5" aria-hidden="true" /> Composer mon itinéraire
                </Button>
              </div>
            ) : (<>
            {/* Départ / arrivée : sur leur propre ligne, chacun avec toute la largeur disponible. */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="relative">
                <AirportInput label="Départ" value={airportLabel(origin)} onChange={setOrigin} onPendingChange={(pending) => setPendingFields((fields) => ({ ...fields, origin: pending }))}
                  placeholder="Ville, pays ou code IATA" icon={<MapPin className="w-4 h-4" />} />
              </div>

              {/* Swap button : centré sur la jointure des deux champs, sans couvrir leurs icônes. */}
              <div className="relative">
                <button type="button" onClick={swapAirports} aria-label="Inverser les aéroports de départ et d’arrivée"
                  className="absolute -left-[22px] top-7 z-10 w-7 h-7 rounded-full bg-[#0a2b5c] text-white flex items-center justify-center shadow-md hover:bg-[#061a36] transition-colors hidden md:flex">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
                <AirportInput label="Arrivée" value={airportLabel(destination)} onChange={setDestination} onPendingChange={(pending) => setPendingFields((fields) => ({ ...fields, destination: pending }))}
                  placeholder="Ville, pays ou code IATA" icon={<Plane className="w-4 h-4" />} />
              </div>
            </div>

            {routeNotice && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{routeNotice}</p>}

            {/* Dates et voyageurs : une ligne à part, pour que chaque date reste lisible en entier (elle se coupait quand elle
                partageait sa colonne avec l'arrivée et les voyageurs). */}
            <div className={`mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 ${tripType === "ROUND_TRIP" ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
              <div>
                <label className="block text-xs font-semibold text-[#0a2b5c] mb-1 uppercase tracking-wide">Départ</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#0a2b5c]" />
                  <input type="date" aria-label="Date de départ" value={departureDate} min={today()}
                    onChange={(e) => handleDepartureDateChange(e.target.value)}
                    className="w-full pl-10 pr-3 py-3 border-2 border-gray-200 rounded-xl focus:border-[#0a2b5c] focus:outline-none text-base sm:text-sm font-medium bg-white transition-colors" />
                </div>
              </div>
              {tripType === "ROUND_TRIP" && (
                <div>
                  <label className="block text-xs font-semibold text-[#0a2b5c] mb-1 uppercase tracking-wide">Retour</label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#0a2b5c]" />
                    <input type="date" aria-label="Date de retour" value={returnDate} min={departureDate}
                      onChange={(e) => handleReturnDateChange(e.target.value)}
                      className="w-full pl-10 pr-3 py-3 border-2 border-gray-200 rounded-xl focus:border-[#0a2b5c] focus:outline-none text-base sm:text-sm font-medium bg-white transition-colors" />
                  </div>
                </div>
              )}
              <PassengerSelector {...passengers} onChange={setPassengers} />
            </div>

            <div className="mt-4 flex flex-col items-center justify-center gap-2 sm:flex-row sm:gap-3">
              <label htmlFor="flight-max-stops" className="text-xs font-bold uppercase tracking-wide text-[#0a2b5c]">Escales</label>
              <select
                id="flight-max-stops"
                value={maxStops === null ? "" : String(maxStops)}
                onChange={(event) => setMaxStops(event.target.value === "" ? null : Number(event.target.value))}
                className="rounded-xl border-2 border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 focus:border-[#0a2b5c] focus:outline-none"
              >
                {FLIGHT_STOP_OPTIONS.map((option) => (
                  <option key={String(option.value)} value={option.value === null ? "" : String(option.value)}>{option.label}</option>
                ))}
              </select>
              <span className="text-xs text-gray-500">Compagnies et alliances : filtrables avec les résultats.</span>
            </div>

            <div className="mt-5 flex justify-center">
              <Button
                onClick={handleSearch}
                disabled={isSearchBusy}
                aria-busy={isSearchBusy}
                className="bg-[#0a2b5c] hover:bg-[#061a36] text-white font-black text-base w-full px-12 py-6 rounded-xl transition-colors sm:w-auto active:scale-[0.97] gap-3 disabled:cursor-wait"
              >
                {isSearchBusy ? (
                  <span className="flex items-center gap-3" role="status" aria-live="polite">
                    <RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" />
                    <span>Recherche en cours...</span>
                  </span>
                ) : (
                  <><Search className="w-5 h-5" /> Rechercher les vols</>
                )}
              </Button>
              <AnimatePresence initial={false}>
                {isSearchBusy && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="route-loader route-loader--on-light mt-3 w-full max-w-xs"
                    role="progressbar"
                    aria-label="Recherche de vols en cours"
                   />
                )}
              </AnimatePresence>
            </div>
            </>)}
          </motion.div>
          </div>
        </div>
      </section>

      <div className="order-3" data-testid="flight-social-proof">
        <FlightClientReviews reviews={reviewsQuery.data ?? []} />
      </div>

      <section id="3m-booking" className="order-5 scroll-mt-6" aria-label="3M Booking — Hôtels et séjours">
        <ThreeMBookingExperience />
      </section>

      <div className="order-4"><FlightQuoteRequest key={quotePrefill?.nonce ?? 0} prefill={quotePrefill} /></div>

      {/* Travel planner section */}
      <div className="order-4 max-w-7xl mx-auto px-4 py-6">
        <div className="bg-3m-chart rounded-2xl p-6 text-white md:p-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
            <div className="space-y-2 max-w-xl">
              <div className="section-kicker on-dark">
                Aureol · Conseiller voyage
              </div>
              <h2 className="text-xl md:text-2xl font-black">Besoin d'un itinéraire sur-mesure ou de conseils pour votre correspondance ?</h2>
              <p className="text-sm text-white/80">Décrivez votre projet pour préparer un itinéraire et des recommandations adaptés à votre voyage.</p>
            </div>
            
            <div className="w-full md:w-auto flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => {
                  const modal = document.getElementById("ai-planner-modal");
                  if (modal) modal.style.display = "flex";
                }}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-[#0a2b5c] transition-colors hover:bg-[#f7f1e3] active:scale-[0.98]"
              >
                <Compass className="w-4 h-4" aria-hidden="true" /> Planifier avec Aureol
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Travel planner modal */}
      <div id="ai-planner-modal" className="fixed inset-0 z-50 bg-slate-950/60 hidden items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-5 md:p-8 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center text-[#0a2b5c] dark:text-blue-300">
                <Compass className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Aureol • Préparer mon itinéraire</h3>
                <p className="text-xs text-slate-500">Préparez un itinéraire selon vos critères de voyage</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Fermer"
              onClick={() => {
                const modal = document.getElementById("ai-planner-modal");
                if (modal) modal.style.display = "none";
              }}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <AIPlannerForm />
        </div>
      </div>

      <div className="order-3"><FlightLowerSections onPick={pickRoute} /><FlightBookingFAQ /></div>

      {/* Results */}
      <div id="flight-results" className="order-1 max-w-7xl mx-auto px-4 py-8">
        <FlightReservationPendingBand />
        {!searchEnabled && offersQuery.data?.status === "live" && <FlightBestOffers offers={offersQuery.data.offers} retrievedAt={offersQuery.data.retrievedAt} onPick={pickOffer} onAdvisor={askAdvisor} />}
        {!searchEnabled && <FlightPopularRoutes onPick={pickRoute} />}

        {isFetching && (
          <FlightSearchSkeleton routeLabel={`${airportLabel(origin)} → ${airportLabel(destination)}`} />
        )}

        {searchEnabled && !isFetching && !sameDeparture(origin, destination) && (
          <DayStepper date={departureDate} previous={previousDay >= today() ? previousDay : null} next={addDaysToIsoDate(departureDate, 1)} onPick={pickDay} />
        )}

        {searchEnabled && !isFetching && !error && outbound.length > 0 && (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Filtres : colonne sur ordinateur, feuille plein écran sur téléphone */}
            <aside className="hidden w-72 flex-shrink-0 lg:block" aria-label="Filtres">
              <div className="filters-column">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-lg font-semibold text-[#0a2b5c] dark:text-slate-50"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Filtres</h3>
                  <button type="button" onClick={resetFilters} className="min-h-11 text-sm font-semibold text-[#0a2b5c] hover:underline dark:text-slate-100">Réinitialiser</button>
                </div>
                {filterPanel("column")}
              </div>
            </aside>
            <Sheet open={showFilters} onOpenChange={setShowFilters}>
              <SheetContent side="bottom" className="max-h-[90dvh] gap-0 rounded-t-2xl bg-[#fffdf8] dark:bg-[#0d1b2e]" data-testid="filters-sheet">
                <SheetHeader><SheetTitle className="text-xl text-[#0a2b5c] dark:text-slate-50">Filtres</SheetTitle><SheetDescription className="sr-only">Affiner les vols trouvés, sans nouvelle recherche.</SheetDescription></SheetHeader>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{filterPanel("sheet")}</div>
                <SheetFooter className="grid grid-cols-[auto_1fr] gap-2 border-t border-[#10233f]/15">
                  <Button type="button" variant="outline" onClick={resetFilters} className="h-12">Réinitialiser</Button>
                  <Button type="button" onClick={() => setShowFilters(false)} className="h-12 bg-[#0a2b5c] font-bold text-white hover:bg-[#061a36]" data-testid="filters-apply">{filtered.length === 0 ? "Aucun vol : modifier" : `Voir ${filtered.length} vol${filtered.length > 1 ? "s" : ""}`}</Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            {/* Results list */}
            <div className="min-w-0 flex-1">
              <FareHighlights flights={outbound} active={activeView} onView={showFareView} />

              {/* Sort & count bar */}
              <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                <div className="text-sm font-semibold text-gray-600">
                  <span className="text-[#0a2b5c] font-black text-lg">{filtered.length}</span> <span>{filtered.length > 1 ? "vols trouvés" : "vol trouvé"}</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void shareSearch()}
                    data-testid="flight-share-search"
                    className="touch-target inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-[#0a2b5c] transition hover:border-blue-300 hover:bg-blue-50"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" /> Partager
                  </button>
                  <button type="button" onClick={() => askQuote("results")} data-testid="flight-results-quote" className="touch-target hidden min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-[#0a2b5c] transition-colors hover:bg-[#f7f1e3] md:inline-flex">
                    <FileText className="h-4 w-4" aria-hidden="true" /> Demander un devis
                  </button>
                  <button type="button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}
                    className="lg:hidden flex items-center gap-1 text-sm font-semibold text-[#0a2b5c] border border-[#0a2b5c] px-3 py-1.5 rounded-lg min-h-11">
                    <Filter className="w-4 h-4" aria-hidden="true" /> Filtres{filterChips.length > 0 && <span>({filterChips.length})</span>}
                  </button>
                  <div className="flex flex-wrap items-center gap-1 text-sm">
                    <span className="mr-1 text-gray-600">Trier par :</span>
                    {[{ v: "price", l: "Prix" }, { v: "duration", l: "Durée" }, { v: "stops", l: "Escales" }, { v: "departure", l: "Départ" }].map((s) => (
                      <button key={s.v} type="button" aria-pressed={sortBy === s.v} onClick={() => setSortBy(s.v as any)}
                        className={`min-h-11 px-3 py-1 rounded-lg font-semibold transition-colors ${sortBy === s.v ? "bg-[#0a2b5c] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>
                        {s.l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <ActiveFilterChips chips={filterChips} onReset={resetFilters} />
              <button type="button" aria-pressed={compactList} onClick={() => setCompactList((current) => !current)} data-testid="flight-list-density" className="mb-3 flex min-h-11 items-center gap-2 text-sm font-semibold text-[#0a2b5c] underline underline-offset-4 dark:text-slate-100">{compactList ? "Afficher tous les détails" : "Vue compacte, sans les détails"}</button>

              {/* Flight cards */}
              <div className="space-y-4">
                {shownFlights.map((flight, index) => (
                  <FlightCard key={flight.id} flight={flight} searchParams={passengers} servedFromCache={servedFromCache} roundTrip={tripType === "ROUND_TRIP"} staggerIndex={index} highlight={highlights.find((item) => item.flight.id === flight.id)?.view} quoted={quotedIds.includes(flight.id)} quoteFull={quotedFlights.length >= MAX_QUOTED_FLIGHTS} onToggleQuote={toggleQuoted} compact={compactList} onChooseReturn={(flight) => { trackEvent("booking_request_started", { flightId: flight.id }); setPendingOutbound(flight); }} />
                ))}
                {hiddenFlightsCount > 0 && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleFlights((current) => current + FLIGHTS_PAGE_SIZE)}
                      data-testid="flights-show-more"
                      className="touch-target inline-flex min-h-11 items-center justify-center rounded-xl border border-blue-200 bg-white px-6 text-sm font-black text-[#0a2b5c] shadow-sm transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                    >
                      {`Voir plus de vols (${hiddenFlightsCount} autre${hiddenFlightsCount > 1 ? "s" : ""})`}
                    </button>
                  </div>
                )}
                {filtered.length === 0 && (
                  <div className="text-center py-16 bg-white rounded-2xl border border-gray-200 px-4" data-testid="flight-filters-empty">
                    <AlertCircle className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 font-semibold">Aucun vol ne correspond à vos filtres.</p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="touch-target min-h-10 rounded-xl bg-[#0a2b5c] px-4 text-sm font-black text-white"
                      >
                        Réinitialiser les filtres
                      </button>
                      <a
                        href={digitalWhatsAppUrl(searchWhatsAppMessage)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackEvent("whatsapp_clicked", { context: "filters_empty" })}
                        data-testid="search-whatsapp-filters_empty"
                        className="touch-target inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-black text-white hover:bg-emerald-800"
                      >
                        <MessageCircle className="w-4 h-4" aria-hidden="true" /> WhatsApp conseiller
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <QuoteTray count={quotedFlights.length} onQuote={() => askQuote("tray")} onClear={() => setQuotedIds([])} />

              <div className="field-note mt-8 p-4 flex items-start gap-3" data-testid="fare-provenance">
                <Check className="w-5 h-5 text-[#8a5a12] flex-shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-sm text-slate-900">
                  <strong>
                    {data?.retrievedAt ? `Tarifs relevés à ${new Date(data.retrievedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} auprès de Google Flights` : "Tarifs relevés auprès de Google Flights"}
                    {servedFromCache ? " (résultat mémorisé)" : ""}
                  </strong>
                  <p className="text-xs text-slate-700 mt-1">Prix converti en FCFA (parité fixe : 1 € = 655,957 FCFA), total pour les voyageurs demandés. Bagages, conditions, taxes et disponibilité sont confirmés par l’agence avant toute réservation ou paiement.</p>
                  {data?.providerNotice && <p className="text-xs text-slate-700 mt-1">{data.providerNotice}</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {searchEnabled && !isFetching && error && (
          <motion.div initial={false} animate={{ opacity: 1, y: 0 }}>
            <FlightSearchEmptyState
              reason="error"
              whatsappUrl={digitalWhatsAppUrl(searchWhatsAppMessage)}
              onPickRoute={(route) => {
                trackEvent("flight_empty_shortcut", { route: route.id, context: "search_error" });
                pickRoute(route);
              }}
              onRetry={handleSearch}
              onQuote={() => askQuote("empty")}
              onWhatsAppClick={() => trackEvent("whatsapp_clicked", { context: "search_error" })}
              whatsappTestId="search-whatsapp-search_error"
            />
          </motion.div>
        )}

        {searchEnabled && !isFetching && !error && outbound.length === 0 && (
          <motion.div initial={false} animate={{ opacity: 1 }}>
            <FlightSearchEmptyState
              reason={data?.providerNotice ? "unavailable" : "no_results"}
              notice={data?.providerNotice}
              whatsappUrl={digitalWhatsAppUrl(searchWhatsAppMessage)}
              onPickRoute={(route) => {
                trackEvent("flight_empty_shortcut", { route: route.id });
                pickRoute(route);
              }}
              onRetry={handleSearch}
              onQuote={() => askQuote("empty")}
              onWhatsAppClick={() => trackEvent("whatsapp_clicked", { context: "no_results" })}
              whatsappTestId="search-whatsapp-no_results"
            />
          </motion.div>
        )}
      </div>

      {/* La barre s'efface quand le devis est à l'écran : elle recouvrirait les champs à remplir. */}
      {!quoteInView && searchEnabled && !isFetching && outbound.length > 0 && (
        <div
          className="safe-bottom-sticky-cta fixed inset-x-0 bottom-0 z-40 border-t border-blue-100 bg-white px-3 pt-2 shadow-[0_-8px_30px_-12px_rgba(15,47,111,0.28)] md:hidden"
          data-testid="flights-sticky-cta"
          role="region"
          aria-label="Actions rapides vols"
        >
          <div className="mx-auto flex max-w-lg items-center gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => {
                document.querySelector('[data-testid="flight-search-panel"]')?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
              }}
              className="touch-target inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-center text-sm font-bold text-[#0a2b5c] transition active:scale-[0.98]"
            >
              <Search className="h-4 w-4" aria-hidden="true" /> Modifier
            </button>
            <button
              type="button"
              onClick={() => askQuote("sticky")}
              data-testid="flights-sticky-quote"
              className="touch-target inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0a2b5c] px-3 text-center text-sm font-bold text-white transition active:scale-[0.98]"
            >
              <FileText className="h-4 w-4" aria-hidden="true" /> Devis{quotedFlights.length > 0 && <span data-testid="flights-sticky-quote-count">({quotedFlights.length})</span>}
            </button>
            <a
              href={digitalWhatsAppUrl(searchWhatsAppMessage)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent("whatsapp_clicked", { context: "flights_sticky_cta" })}
              data-testid="flights-sticky-whatsapp"
              className="touch-target inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-center text-sm font-black text-white transition hover:bg-emerald-800 active:scale-[0.98]"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
            </a>
          </div>
        </div>
      )}

      {pendingOutbound && (
        <ReturnFlightModal
          outboundFlight={pendingOutbound}
          options={returnFlightsQuery.data?.inbound ?? []}
          isLoading={returnFlightsQuery.isFetching}
          isError={Boolean(returnFlightsQuery.error)}
          notice={returnFlightsQuery.data?.providerNotice ?? null}
          onRetry={() => returnFlightsQuery.refetch()}
          onClose={() => setPendingOutbound(null)}
          onSelect={(option) => continueToCheckout(pendingOutbound, option)}
        />
      )}

    </main>
  );
}

function AIPlannerForm() {
  const [origin, setOrigin] = useState("Douala (DLA)");
  const [destination, setDestination] = useState("Paris (CDG)");
  const [dates, setDates] = useState("");
  const [budget, setBudget] = useState("Standard");
  const [preferences, setPreferences] = useState("Vol direct si possible, bagages inclus");
  const [result, setResult] = useState<string | null>(null);

  const { toast } = useToast();
  const planMutation = trpc.flightPlannerAI.planJourney.useMutation({
    onSuccess: (data) => {
      setResult(typeof data.advice === "string" ? data.advice : JSON.stringify(data.advice));
    },
  });

  const savePlanMutation = trpc.flightPlannerAI.savePlan.useMutation({
    onSuccess: () => {
      toast({ title: "Plan sauvegardé !", description: "Retrouvez votre plan de voyage dans votre espace client." });
    },
    onError: (err) => {
      toast({ title: "Erreur", description: err.message || "Veuillez vous connecter pour sauvegarder votre plan.", variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4">
      {!result ? (
        <form onSubmit={(e) => { e.preventDefault(); planMutation.mutate({ origin, destination, dates, budget, preferences }); }} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Ville de départ</label>
            <input type="text" aria-label="Ville de départ" value={origin} onChange={(e) => setOrigin(e.target.value)} maxLength={100} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white" required />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Destination</label>
            <input type="text" aria-label="Destination" value={destination} onChange={(e) => setDestination(e.target.value)} maxLength={100} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Période / Dates</label>
              <input type="text" aria-label="Période / Dates" value={dates} onChange={(e) => setDates(e.target.value)} maxLength={100} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Budget</label>
              <input type="text" aria-label="Budget" value={budget} onChange={(e) => setBudget(e.target.value)} maxLength={50} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Préférences particulières</label>
            <input type="text" aria-label="Préférences particulières" value={preferences} onChange={(e) => setPreferences(e.target.value)} maxLength={500} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white" />
          </div>

          <button type="submit" disabled={planMutation.isPending} className="w-full mt-3 bg-[#0a2b5c] hover:bg-blue-900 text-white font-bold py-3 rounded-xl text-sm shadow-lg flex items-center justify-center gap-2">
            {planMutation.isPending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" aria-hidden="true" />}
            {planMutation.isPending ? "Préparation de votre plan..." : "Préparer mon plan de voyage"}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="p-4 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded-2xl text-slate-800 dark:text-blue-100 text-xs leading-relaxed whitespace-pre-wrap max-h-96 overflow-y-auto">
            {result}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => savePlanMutation.mutate({ origin, destination, planContent: result })}
              disabled={savePlanMutation.isPending}
              className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
            >
              <Heart className="w-4 h-4" /> {savePlanMutation.isPending ? "Sauvegarde..." : "Sauvegarder dans mon espace"}
            </button>
            <button onClick={() => setResult(null)} className="bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold py-2.5 px-4 rounded-xl text-xs">
              Nouveau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Aller-retour : choix du vol retour ───
function AirlineLogo({ airline, className = "h-10 w-10" }: { airline: Flight["airline"]; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white ${className}`}>
      {airline.logo && !failed ? (
        <img src={airline.logo} alt={airline.name} className="h-full w-full object-contain p-1" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <Plane className="h-5 w-5 text-slate-400" aria-hidden="true" />
      )}
    </div>
  );
}

/** Aller-retour : choix du vrai vol retour (jamais un tableau retour inventé) avant la réservation. */
function ReturnFlightModal({
  outboundFlight, options, isLoading, isError, notice, onRetry, onClose, onSelect,
}: {
  outboundFlight: Flight;
  options: Flight[];
  isLoading: boolean;
  isError: boolean;
  notice: string | null;
  onRetry: () => void;
  onClose: () => void;
  onSelect: (flight: Flight) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [sort, setSort] = useState<"price" | "duration" | "departure">("price");
  const sorted = [...options].sort((a, b) => (sort === "price" ? a.totalPrice - b.totalPrice : sort === "duration" ? a.durationMinutes - b.durationMinutes : a.departureTime.localeCompare(b.departureTime)) || a.totalPrice - b.totalPrice);
  const lowestReturn = Math.min(...options.map((option) => option.totalPrice));
  // Le focus entre dans la fenêtre à l'ouverture et revient au bouton « Réserver » à la fermeture.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    return () => opener?.focus();
  }, []);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !panelRef.current) return;
      // La tabulation reste dans la fenêtre : derrière, la page n'est plus utilisable.
      const stops = Array.from(panelRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], summary"));
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (!first) return;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panelRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  // Rendue à la racine de la page : sinon l'en-tête du site recouvre le titre et le bouton Fermer.
  return createPortal(
    <div className="return-overlay fixed inset-0 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="return-flight-title" onClick={onClose}>
      <div ref={panelRef} tabIndex={-1} className="return-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="return-sheet__stub">
          <div className="flex items-start justify-between gap-3">
            <h2 id="return-flight-title" className="text-xl font-semibold">Choisissez votre vol retour</h2>
            <button type="button" onClick={onClose} aria-label="Fermer" className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/10"><X className="h-5 w-5" /></button>
          </div>
          <p className="mt-1 text-sm text-slate-200"><strong className="text-[#efd38a]">Aller</strong> {outboundFlight.originCity} <span className="font-sans">→</span> {outboundFlight.destinationCity} · <span>{formatFlightDateFr(outboundFlight.departureDate)}</span> · {outboundFlight.departureTime} · {outboundFlight.airline.name}</p>
        </div>
        <div className="return-sheet__body">

        {isLoading ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-[#fffdf8] p-8 text-center text-sm font-semibold text-slate-600" role="status">Recherche des vols retour en cours…<div className="route-loader route-loader--on-light mx-auto mt-4 max-w-[12rem]" aria-hidden="true" /></div>
        ) : isError ? (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
            <p className="text-sm font-semibold text-rose-800">La recherche du vol retour est temporairement indisponible.</p>
            <button type="button" onClick={onRetry} className="mt-3 rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-black text-rose-800 hover:bg-rose-100">Réessayer</button>
          </div>
        ) : options.length === 0 ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{notice ?? "Aucun vol retour trouvé pour ces dates. Notre équipe peut effectuer une recherche personnalisée après votre demande."}</div>
        ) : (
          <>
            {notice && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{notice}</p>}
            {options.length > 1 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Trier les vols retour">
                {([["price", "Prix"], ["duration", "Durée"], ["departure", "Départ"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={sort === value} onClick={() => setSort(value)} className="desk-choice min-h-11 px-4 font-semibold" data-testid={`return-sort-${value}`}>{label}</button>
                ))}
              </div>
            )}
            <div>
              {sorted.map((option) => (
                <article key={option.id} className="return-option" data-testid="return-flight-option">
                  <div className="flex items-center gap-3">
                    <AirlineLogo airline={option.airline} />
                    <div>
                      <p className="font-bold text-slate-950 dark:text-slate-50">{option.airline.name}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-300">{`${formatFlightDateFr(option.departureDate)}, vol ${option.flightNumber}`}</p>
                    </div>
                  </div>
                  <div className="return-option__line">
                    <p className="text-center"><strong className="block text-xl tabular-nums text-[#0a2b5c] dark:text-slate-50">{option.departureTime}</strong><span className="text-sm">{option.origin}</span></p>
                    <div className="text-center text-sm text-slate-600 dark:text-slate-300">
                      <p>{option.duration}</p>
                      <div className="leg-route my-1" aria-hidden="true">{Array.from({ length: Math.max(0, Math.min(option.stops || 0, 4)) }, (_, index) => <span key={index} className="leg-route__stop" />)}</div>
                      <p>{option.stops === 0 ? "Direct" : `${option.stops} escale${option.stops > 1 ? "s" : ""}`}</p>
                    </div>
                    <p className="text-center"><strong className="block text-xl tabular-nums text-[#0a2b5c] dark:text-slate-50">{option.arrivalTime}{arrivalDayLabel(option) && <sup className="ml-0.5 text-xs text-orange-700 dark:text-orange-300">{arrivalDayLabel(option)}</sup>}</strong><span className="text-sm">{option.destination}</span></p>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-700 dark:text-slate-300">
                    {option.stopDetails?.length > 0 && <span className="block">{option.stopDetails.map((stop) => `${stop.duration} d’attente à ${stop.airportName || stop.airport}`).join(" · ")}</span>}
                    <span className="block" data-testid="return-flight-baggage">{baggageLines(option.baggage).map((line) => `${line.label} : ${line.value}`).join(" · ")}</span>
                  </p>
                  <div className="return-option__foot">
                    <div>
                      <p className="text-lg font-bold tabular-nums text-[#0a2b5c] dark:text-slate-50">Total aller-retour : {formatXAF(option.totalPrice)}</p>
                      {options.length > 1 && <p className="text-sm text-slate-600 dark:text-slate-300" data-testid="return-flight-gap">{option.totalPrice === lowestReturn ? "Le total le plus bas de cette liste" : `+ ${formatXAF(option.totalPrice - lowestReturn)} par rapport au total le plus bas`}</p>}
                    </div>
                    <Button type="button" onClick={() => onSelect(option)} data-testid="reserve-with-return-flight" className="h-12 rounded-lg bg-orange-700 px-5 font-bold text-white hover:bg-orange-800">
                      <Plane className="mr-1 h-4 w-4" aria-hidden="true" /> Réserver avec ce vol retour
                    </Button>
                  </div>
                </article>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">Le total indiqué pour chaque option est le tarif relevé de l'aller-retour complet avec ce vol retour ; il est confirmé par un conseiller avant toute réservation.</p>
          </>
        )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
