import { type FormEvent, useEffect, useRef, useState } from "react";
import { Check, Download, MessageCircle, Minus, Plus, X } from "lucide-react";
import { AirportInput } from "@/components/AirportInput";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import {
  MAX_QUOTE_LEGS, buildQuoteMessage, formatDay, formatXaf, priceGaps, quoteReference, quoteSubject, stopsText, travelersText,
  type QuoteLeg, type QuotePrefill, type QuotedFlight, type QuoteTripType,
} from "@/data/flightQuote";
import { downloadFlightFareSheet } from "@/lib/flightFareSheetPdf";
import { scrollBehavior } from "@/lib/motion";
import { trpc } from "@/lib/trpc";
import { airportLabel, resolveAirportText, sameDeparture } from "@shared/airports";
import "@/styles/carnetSerie26.css";
import "@/styles/carnetSerie36.css";
import "@/styles/carnetSerie37.css";
import "@/styles/carnetSerie40.css";

const TRIP_CHOICES: Array<{ value: QuoteTripType; label: string }> = [
  { value: "ROUND_TRIP", label: "Aller-retour" },
  { value: "ONE_WAY", label: "Aller simple" },
  { value: "MULTI", label: "Plusieurs étapes" },
];
const CABINS: Array<[string, string]> = [["ECONOMY", "Économique"], ["PREMIUM_ECONOMY", "Premium Economy"], ["BUSINESS", "Affaires"], ["FIRST", "Première"]];
const FLEXIBILITY = ["Dates fixes", "1 jour avant ou après", "3 jours avant ou après", "Une semaine avant ou après"];
const BAGGAGE = ["À conseiller", "Bagage cabine seulement", "1 bagage en soute par personne", "2 bagages en soute par personne"];
const CONTACT_CHOICES = ["WhatsApp", "E-mail", "Appel téléphonique"];

const today = () => new Date().toISOString().slice(0, 10);
const whatsappUrl = (text: string) => `https://wa.me/237694292843?text=${encodeURIComponent(text)}`;
const codeOf = (text: string) => resolveAirportText(text);

/** `text` : ce que le champ affiche ; `value` : le dernier aéroport choisi dans la liste. */
type Place = { value: string; text: string };
type Leg = { key: number; origin: Place; destination: Place; date: string };
const place = (text = ""): Place => ({ value: text, text });

type SentRequest = { reference: string; name: string; message: string };

export function FlightQuoteRequest({ prefill = null }: { prefill?: QuotePrefill | null }) {
  const { toast } = useToast();
  const sectionRef = useRef<HTMLElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);
  const intent = prefill?.intent ?? "quote";
  const watching = intent === "watch";

  const [tripType, setTripType] = useState<QuoteTripType>(prefill?.tripType ?? "ROUND_TRIP");
  const legKey = useRef(1);
  const [legs, setLegs] = useState<Leg[]>(() => {
    const first: Leg = { key: 0, origin: place(prefill?.origin), destination: place(prefill?.destination), date: prefill?.departureDate ?? "" };
    return prefill?.tripType === "MULTI" ? [first, { key: legKey.current++, origin: place(prefill.destination), destination: place(), date: "" }] : [first];
  });
  const [returnDate, setReturnDate] = useState(prefill?.returnDate ?? "");
  const [travelers, setTravelers] = useState({ adults: prefill?.passengers?.adults ?? 1, children: prefill?.passengers?.children ?? 0, infants: prefill?.passengers?.infants ?? 0 });
  const [cabin, setCabin] = useState(prefill?.passengers?.cabinClass ?? "ECONOMY");
  const [flexibility, setFlexibility] = useState(FLEXIBILITY[0]);
  const [options, setOptions] = useState<QuotedFlight[]>(prefill?.options ?? []);
  const [routeError, setRouteError] = useState(false);
  const [sent, setSent] = useState<SentRequest | null>(null);
  const [failed, setFailed] = useState<SentRequest | null>(null);
  const pending = useRef<SentRequest | null>(null);
  const [alertConsent, setAlertConsent] = useState(false);

  const multi = tripType === "MULTI";
  const roundTrip = tripType === "ROUND_TRIP";
  const shownLegs = multi ? legs : legs.slice(0, 1);
  const cabinLabel = CABINS.find(([value]) => value === cabin)?.[1] ?? cabin;

  // L'alerte et les vols joints portent sur un parcours et des dates précis : modifiés à la main, ils ne correspondent plus.
  const sameTrip = Boolean(prefill) && tripType === prefill!.tripType && legs[0].origin.text === prefill!.origin && legs[0].destination.text === prefill!.destination
    && legs[0].date === prefill!.departureDate && (!roundTrip || returnDate === prefill!.returnDate);
  const sameSearch = sameTrip && cabin === (prefill?.passengers?.cabinClass ?? "ECONOMY")
    && travelers.adults === (prefill?.passengers?.adults ?? 1) && travelers.children === (prefill?.passengers?.children ?? 0) && travelers.infants === (prefill?.passengers?.infants ?? 0);

  // L'alerte automatique n'est proposée que si la tâche quotidienne tourne réellement (sinon le suivi reste manuel).
  const alertStatus = trpc.flights.priceAlertStatus.useQuery(undefined, { enabled: watching, retry: false, refetchOnWindowFocus: false });
  const automatic = watching && sameTrip && Boolean(prefill?.alert) && alertStatus.data?.automatic === true;
  const createAlert = trpc.flights.createPriceAlert.useMutation({
    onSuccess: result => toast({
      title: result.status === "already_active" ? "Alerte déjà active" : "Confirmez votre alerte",
      description: result.status === "already_active" ? "Cette alerte est déjà active avec cette adresse." : "Un e-mail vient de vous être envoyé : cliquez sur le lien pour activer l'alerte.",
    }),
    onError: error => toast({ title: "Alerte non créée", description: `${error.message} Votre demande reste transmise à un conseiller.`, variant: "destructive" }),
  });

  // Une demande venue d'une offre ou des résultats amène le visiteur directement sur le formulaire, déjà rempli.
  useEffect(() => {
    if (!prefill || typeof sectionRef.current?.scrollIntoView !== "function") return;
    sectionRef.current.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    sectionRef.current.focus({ preventScroll: true });
  }, [prefill]);

  useEffect(() => {
    if (!sent) return;
    sentRef.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: "center" });
    sentRef.current?.focus({ preventScroll: true });
  }, [sent]);

  const requestQuote = trpc.contact.sendContactEmail.useMutation({
    onSuccess: () => setSent(pending.current),
    onError: () => setFailed(pending.current),
  });

  const updateLeg = (index: number, patch: Partial<Leg>) => {
    setRouteError(false);
    setLegs((current) => current.map((leg, position) => (position === index ? { ...leg, ...patch } : leg)));
  };
  const chooseTrip = (value: QuoteTripType) => {
    setTripType(value);
    setRouteError(false);
    if (value === "MULTI" && legs.length < 2) setLegs([legs[0], { key: legKey.current++, origin: legs[0].destination, destination: place(), date: "" }]);
  };
  const addLeg = () => setLegs((current) => [...current, { key: legKey.current++, origin: current[current.length - 1].destination, destination: place(), date: "" }]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (requestQuote.isPending) return;
    const looping = shownLegs.some((leg) => {
      const from = codeOf(leg.origin.text);
      const to = codeOf(leg.destination.text);
      return from && to ? sameDeparture(from, to) : leg.origin.text.trim().toLowerCase() === leg.destination.text.trim().toLowerCase() && leg.origin.text.trim() !== "";
    });
    if (looping) {
      setRouteError(true);
      return;
    }
    const values = new FormData(event.currentTarget);
    const field = (name: string) => String(values.get(name) || "").trim();
    const name = field("quoteName");
    if (automatic && alertConsent && prefill?.alert) {
      const target = Number(field("quoteBudget"));
      createAlert.mutate({
        email: field("quoteEmail"),
        name,
        ...prefill.alert,
        returnDate: prefill.alert.returnDate || undefined,
        targetPriceXaf: Number.isInteger(target) && target > 0 ? target : undefined,
        consent: true,
      });
    }
    const reference = quoteReference();
    const attached = sameSearch ? options : [];
    const quoteLegs: QuoteLeg[] = shownLegs.map((leg) => ({ origin: leg.origin.text, destination: leg.destination.text, date: leg.date }));
    // Un relevé ne vaut que pour la recherche dont il vient : parcours ou voyageurs modifiés, il n'est pas transmis.
    const note = !prefill?.note || (prefill.options && options.length === 0) ? "" : prefill.options ? (attached.length > 0 ? prefill.note : "") : sameTrip ? prefill.note : "";
    const message = buildQuoteMessage(intent, {
      name,
      phone: field("quotePhone"),
      origin: quoteLegs[0].origin,
      destination: quoteLegs[0].destination,
      departure: quoteLegs[0].date,
      returnDate: roundTrip ? returnDate : "",
      travelers: travelersText(travelers),
      cabin: cabinLabel,
      budget: field("quoteBudget"),
    }, note, {
      reference,
      legs: multi ? quoteLegs : undefined,
      flexibility,
      baggage: field("quoteBaggage"),
      contact: field("quoteContact"),
      details: field("quoteDetails"),
      options: attached,
      roundTrip,
    });
    pending.current = { reference, name, message };
    setFailed(null);
    requestQuote.mutate({ name, email: field("quoteEmail"), phone: field("quotePhone"), subject: quoteSubject(intent), message });
  };

  const restart = () => {
    setSent(null);
    setOptions([]);
  };

  return (
    <section id="devis" ref={sectionRef} tabIndex={-1} aria-labelledby="flight-quote-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-8 outline-none" data-testid="flight-quote-request" data-intent={intent}>
      <div className="quote-desk">
        <header className="quote-desk__head">
          <p className="section-kicker">Devis billet d’avion</p>
          <h2 id="flight-quote-title" className="mt-2 text-2xl font-black text-[#0a2b5c] md:text-3xl">{watching ? "Faire suivre ce tarif par un conseiller" : "Demandez votre devis"}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">
            {watching
              ? automatic
                ? "Cochez l'alerte automatique : nous relevons ce tarif chaque jour et vous écrivons seulement si un tarif plus bas est réellement relevé. Un conseiller garde aussi votre demande."
                : "Un conseiller 3M surveille ce parcours et vous prévient par WhatsApp ou e-mail si un meilleur tarif apparaît. Le suivi est assuré par notre équipe, il n'est pas automatique."
              : "Un conseiller vérifie les tarifs, les bagages et les conditions, puis vous répond avec des options adaptées. La demande est gratuite et ne vous engage pas."}
          </p>
          {prefill?.note && (prefill.options ? sameSearch && options.length > 0 : sameTrip) && <p className="field-note mt-4 px-3 py-2 text-xs" data-testid="quote-prefill-note">{prefill.note}</p>}
        </header>

        {sent ? (
          <SentPanel panelRef={sentRef} sent={sent} watching={watching} onRestart={restart} />
        ) : (
          <div className="quote-desk__body">
            <form onSubmit={submit} className="min-w-0">
              <fieldset className="quote-part">
                <legend className="quote-part__title"><span className="quote-part__no" aria-hidden="true">1</span> Votre trajet</legend>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Type de voyage">
                  {TRIP_CHOICES.map((choice) => (
                    <button key={choice.value} type="button" aria-pressed={tripType === choice.value} onClick={() => chooseTrip(choice.value)} className="desk-choice min-h-11 px-2 py-2 text-center text-xs font-bold sm:text-sm">
                      {choice.label}
                    </button>
                  ))}
                </div>
                {shownLegs.map((leg, index) => (
                  <div key={leg.key} className={multi ? "quote-leg" : "mt-4"} data-testid={multi ? "quote-leg" : undefined}>
                    {multi && (
                      <div className="mb-2 flex min-h-8 items-center justify-between">
                        <p className="text-sm font-bold text-[#0a2b5c]">Étape {index + 1}</p>
                        {index > 1 && (
                          <button type="button" onClick={() => setLegs((current) => current.filter((item) => item.key !== leg.key))} aria-label={`Retirer l’étape ${index + 1}`} className="touch-target inline-flex items-center gap-1 px-2 text-xs font-bold text-slate-700 underline underline-offset-4">
                            <X className="h-3.5 w-3.5" aria-hidden="true" /> Retirer
                          </button>
                        )}
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <AirportInput label={index === 0 ? "Ville ou aéroport de départ" : "Départ"} name={index === 0 ? "quoteOrigin" : `quoteOrigin${index + 1}`} required freeText placeholder="Ville, pays ou code IATA"
                        value={leg.origin.value} onChange={(iata) => updateLeg(index, { origin: place(airportLabel(iata)) })} onText={(text) => updateLeg(index, { origin: { value: leg.origin.value, text } })} />
                      <AirportInput label="Destination" name={index === 0 ? "quoteDestination" : `quoteDestination${index + 1}`} required freeText placeholder="Ville, pays ou code IATA"
                        value={leg.destination.value} onChange={(iata) => updateLeg(index, { destination: place(airportLabel(iata)) })} onText={(text) => updateLeg(index, { destination: { value: leg.destination.value, text } })} />
                      <QuoteField label={multi ? "Date de cette étape" : "Date aller"} name={index === 0 ? "quoteDeparture" : `quoteDeparture${index + 1}`} type="date" required
                        min={(index > 0 && legs[index - 1].date) || today()} value={leg.date} onValue={(date) => updateLeg(index, { date })} />
                      {roundTrip && <QuoteField label="Date retour" name="quoteReturn" type="date" required min={leg.date || today()} value={returnDate} onValue={setReturnDate} />}
                    </div>
                  </div>
                ))}
                {multi && legs.length < MAX_QUOTE_LEGS && (
                  <button type="button" onClick={addLeg} className="desk-action mt-3 w-full sm:w-auto"><Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une étape</button>
                )}
                {routeError && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">Choisissez deux villes différentes pour le départ et l’arrivée.</p>}
                <div className="mt-4 sm:max-w-[calc(50%-0.5rem)]">
                  <QuoteSelect label="Vos dates sont-elles souples ?" name="quoteFlexibility" value={flexibility} onValue={setFlexibility} options={FLEXIBILITY.map((item) => [item, item])} />
                </div>
              </fieldset>

              <fieldset className="quote-part">
                <legend className="quote-part__title"><span className="quote-part__no" aria-hidden="true">2</span> Voyageurs et confort</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Stepper label="Adultes" hint="12 ans et plus" name="quoteAdults" value={travelers.adults} min={1} max={40} onValue={(adults) => setTravelers((current) => ({ ...current, adults, infants: Math.min(current.infants, adults) }))} />
                  <Stepper label="Enfants" hint="2 à 11 ans" name="quoteChildren" value={travelers.children} min={0} max={40} onValue={(children) => setTravelers((current) => ({ ...current, children }))} />
                  <Stepper label="Bébés" hint="Moins de 2 ans" name="quoteInfants" value={travelers.infants} min={0} max={travelers.adults} onValue={(infants) => setTravelers((current) => ({ ...current, infants }))} />
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <QuoteSelect label="Classe de voyage" name="quoteCabin" value={cabin} onValue={setCabin} options={CABINS} />
                  <QuoteSelect label="Bagages" name="quoteBaggage" options={BAGGAGE.map((item) => [item, item])} />
                  <QuoteField label={watching ? "Tarif cible (FCFA)" : "Budget approximatif (FCFA)"} name="quoteBudget" type="number" min="0" inputMode="numeric" optional />
                </div>
                {automatic && (
                  <label className="field-note mt-4 flex items-start gap-2 p-3 text-xs" data-testid="alert-consent">
                    <input type="checkbox" checked={alertConsent} onChange={event => setAlertConsent(event.target.checked)} className="mt-0.5 h-4 w-4" />
                    <span>Je souhaite recevoir un e-mail si un tarif plus bas est relevé (3 e-mails au plus, alerte valable 60 jours). Un e-mail de confirmation me sera envoyé pour activer l'alerte ; je peux l'arrêter à tout moment.</span>
                  </label>
                )}
              </fieldset>

              <fieldset className="quote-part">
                <legend className="quote-part__title"><span className="quote-part__no" aria-hidden="true">3</span> Où vous répondre</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <QuoteField label="Nom complet" name="quoteName" autoComplete="name" required minLength={2} maxLength={200} />
                  <QuoteField label="Téléphone WhatsApp" name="quotePhone" type="tel" autoComplete="tel" required maxLength={30} />
                  <QuoteField label="E-mail" name="quoteEmail" type="email" autoComplete="email" required maxLength={320} />
                  <QuoteSelect label="Réponse souhaitée par" name="quoteContact" options={CONTACT_CHOICES.map((item) => [item, item])} />
                </div>
                <label className="mt-4 block">
                  <span className="quote-label">Précisions <span className="font-normal text-slate-600">(facultatif)</span></span>
                  <textarea name="quoteDetails" aria-label="Précisions" rows={3} maxLength={800} placeholder="Compagnie préférée, horaires, bagage spécial, assistance…" className="quote-input" />
                </label>
              </fieldset>

              {failed && (
                <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900" data-testid="quote-failed">
                  <p className="font-bold">Votre demande n’a pas pu être envoyée. Rien n’est perdu : réessayez, ou transmettez-la par WhatsApp.</p>
                  <a href={whatsappUrl(failed.message)} target="_blank" rel="noopener noreferrer" className="touch-target mt-2 inline-flex min-h-11 items-center gap-2 font-bold underline underline-offset-4"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Envoyer ma demande par WhatsApp</a>
                </div>
              )}
              <Button type="submit" disabled={requestQuote.isPending} aria-busy={requestQuote.isPending} className="w-full rounded-xl bg-orange-700 px-8 text-base font-bold text-white hover:bg-orange-800 sm:w-auto">
                {requestQuote.isPending ? "Transmission…" : watching ? "Faire suivre ce tarif" : "Demander un devis"}
              </Button>
              {requestQuote.isPending && <div className="route-loader route-loader--on-light mt-3 max-w-xs" aria-hidden="true" />}
            </form>

            <QuoteSlip legs={shownLegs} returnDate={roundTrip ? returnDate : ""} travelers={travelersText(travelers)} cabin={cabinLabel} flexibility={flexibility} prefilled={Boolean(prefill)}>
              {options.length > 0 && (sameSearch ? (
                <QuotedOptions options={options} roundTrip={roundTrip} travelers={travelersText(travelers)} cabin={cabinLabel} retrievedAt={prefill?.retrievedAt ?? null} onRemove={(id) => setOptions((current) => current.filter((option) => option.id !== id))} />
              ) : (
                <p className="quote-slip__empty" role="status">Vous avez modifié le voyage : les tarifs relevés ne correspondent plus et ne seront pas joints.</p>
              ))}
            </QuoteSlip>
          </div>
        )}
      </div>
    </section>
  );
}

/** Bordereau : ce que le conseiller va recevoir, mis à jour pendant la saisie. */
function QuoteSlip({ legs, returnDate, travelers, cabin, flexibility, prefilled, children }: { legs: Leg[]; returnDate: string; travelers: string; cabin: string; flexibility: string; prefilled: boolean; children?: React.ReactNode }) {
  return (
    <aside className="quote-slip" data-prefilled={prefilled} aria-label="Votre demande" data-testid="quote-slip">
      <div className="quote-slip__stub">
        <p className="text-xs font-bold text-[#efd38a]">Votre demande</p>
        {legs.map((leg) => {
          const from = codeOf(leg.origin.text);
          const to = codeOf(leg.destination.text);
          return (
            <div key={leg.key} className="mt-3">
              <div className="quote-slip__route">
                <span className="quote-slip__code" data-no-translate>{from ?? "– – –"}</span>
                {/* La clé change quand le trajet est complet ou modifié : la ligne se trace alors une fois. */}
                <span key={`${from}-${to}`} className="quote-slip__line" data-complete={Boolean(from && to)} aria-hidden="true" />
                <span className="quote-slip__code" data-no-translate>{to ?? "– – –"}</span>
              </div>
              <p className="mt-1 text-xs text-slate-200">{leg.date ? formatDay(leg.date) : "Date à choisir"}{returnDate && <> · retour {formatDay(returnDate)}</>}</p>
            </div>
          );
        })}
      </div>
      <div className="quote-slip__body">
        <dl className="quote-slip__facts">
          <div><dt>Voyageurs</dt><dd>{travelers}</dd></div>
          <div><dt>Classe</dt><dd>{cabin}</dd></div>
          <div><dt>Souplesse</dt><dd>{flexibility}</dd></div>
        </dl>
        {children || <p className="quote-slip__empty">Prix : établi par un conseiller après vérification auprès des compagnies.</p>}
      </div>
    </aside>
  );
}

/** Vols retenus dans les résultats, avec l'écart de prix réel entre eux. */
function QuotedOptions({ options, roundTrip, travelers, cabin, retrievedAt, onRemove }: { options: QuotedFlight[]; roundTrip: boolean; travelers: string; cabin: string; retrievedAt: string | null; onRemove: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const gaps = priceGaps(options);
  const download = async () => {
    setBusy(true);
    try {
      await downloadFlightFareSheet({ options, roundTrip, travelers, cabin, retrievedAt });
    } catch {
      toast({ title: "Relevé non téléchargé", description: "Vérifiez votre connexion puis réessayez.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4" data-testid="quote-options">
      <p className="text-sm font-bold text-[#0a2b5c]">{options.length > 1 ? "Vols à comparer" : "Vol à coter"}</p>
      <ul className="mt-2">
        {options.map((option, index) => (
          <li key={option.id} className="quote-option">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">{option.airline}</p>
              <p className="text-xs text-slate-700">{option.departureTime} → {option.arrivalTime} · {option.duration} · {stopsText(option.stops)}</p>
              <p className="mt-1 text-sm font-bold text-[#0a2b5c]">{formatXaf(option.totalPrice)}</p>
              {options.length > 1 && <p className="text-xs text-slate-700" data-testid="quote-option-gap">{gaps[index] === 0 ? "Le moins cher des vols choisis" : `+ ${formatXaf(gaps[index])}`}</p>}
            </div>
            <button type="button" onClick={() => onRemove(option.id)} aria-label={`Retirer ${option.airline} ${option.departureTime}`} className="touch-target inline-flex h-11 w-11 shrink-0 items-center justify-center text-slate-600 hover:text-slate-900"><X className="h-4 w-4" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={download} disabled={busy} className="desk-action mt-3 w-full" data-testid="quote-fare-sheet"><Download className="h-4 w-4" aria-hidden="true" /> {busy ? "Préparation…" : "Télécharger ce relevé (PDF)"}</button>
      <p className="mt-2 text-xs text-slate-700">{roundTrip ? "Totaux aller-retour, selon le retour choisi." : "Totaux pour les voyageurs demandés."}</p>
    </div>
  );
}

function SentPanel({ panelRef, sent, watching, onRestart }: { panelRef: React.RefObject<HTMLDivElement | null>; sent: SentRequest; watching: boolean; onRestart: () => void }) {
  const steps = watching
    ? ["Demande transmise", "Un conseiller suit ce parcours", "Vous êtes prévenu si le tarif baisse"]
    : ["Demande transmise", "Un conseiller vérifie tarifs et bagages", "Vous recevez votre devis et décidez"];
  return (
    <div ref={panelRef} tabIndex={-1} role="status" className="quote-sent" data-testid="quote-sent">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xl font-black text-[#0a2b5c]">Merci {sent.name}, votre demande est transmise.</p>
          <p className="mt-1 text-sm text-slate-700">Repère à rappeler au conseiller : <strong className="quote-sent__ref" data-no-translate data-testid="quote-reference">{sent.reference}</strong></p>
        </div>
        <span className="carnet-stamp quote-sent__stamp" data-tone="paid" aria-hidden="true"><Check className="mr-1 h-4 w-4" /> Transmis</span>
      </div>
      <ol className="quote-sent__steps">
        {steps.map((step, index) => <li key={step} data-state={index === 0 ? "done" : "todo"}>{step}</li>)}
      </ol>
      <p className="text-sm text-slate-700">Notre objectif est de vous répondre sous 24 heures ouvrées. Un tarif d’avion peut changer tant que le billet n’est pas émis.</p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <a href={whatsappUrl(`Bonjour 3M TRAVEL AGENCY, je viens d'envoyer cette demande depuis votre site.\n\n${sent.message}`)} target="_blank" rel="noopener noreferrer" data-testid="quote-whatsapp" className="touch-target inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Continuer sur WhatsApp</a>
        <button type="button" onClick={onRestart} className="desk-action min-h-12">Faire une autre demande</button>
      </div>
    </div>
  );
}

function QuoteField({ label, name, type = "text", required, min, value, onValue, minLength, maxLength, autoComplete, inputMode, optional }: { label: string; name: string; type?: string; required?: boolean; min?: string; value?: string; onValue?: (value: string) => void; minLength?: number; maxLength?: number; autoComplete?: string; inputMode?: "numeric"; optional?: boolean }) {
  return (
    <label className="block">
      <span className="quote-label">{label}{optional && <span className="font-normal text-slate-600"> (facultatif)</span>}</span>
      <input aria-label={label} name={name} type={type} required={required} min={min} value={value} onChange={onValue && ((event) => onValue(event.target.value))} minLength={minLength} maxLength={maxLength} autoComplete={autoComplete} inputMode={inputMode} className="quote-input" />
    </label>
  );
}

function QuoteSelect({ label, name, options, value, onValue }: { label: string; name: string; options: Array<[string, string]>; value?: string; onValue?: (value: string) => void }) {
  return (
    <label className="block">
      <span className="quote-label">{label}</span>
      <select aria-label={label} name={name} value={value} onChange={onValue && ((event) => onValue(event.target.value))} className="quote-input">
        {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
      </select>
    </label>
  );
}

function Stepper({ label, hint, name, value, min, max, onValue }: { label: string; hint: string; name: string; value: number; min: number; max: number; onValue: (value: number) => void }) {
  const set = (next: number) => onValue(Math.min(max, Math.max(min, Number.isFinite(next) ? Math.trunc(next) : min)));
  return (
    <div className="quote-stepper">
      <p className="min-w-0"><span className="block text-sm font-bold text-slate-900">{label}</span><span className="block text-xs text-slate-600">{hint}</span></p>
      <div className="flex shrink-0 items-center">
        <button type="button" onClick={() => set(value - 1)} disabled={value <= min} aria-label={`Retirer : ${label}`}><Minus className="h-4 w-4" aria-hidden="true" /></button>
        <input aria-label={label} name={name} type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(event) => set(event.target.valueAsNumber)} onFocus={(event) => event.target.select()} />
        <button type="button" onClick={() => set(value + 1)} disabled={value >= max} aria-label={`Ajouter : ${label}`}><Plus className="h-4 w-4" aria-hidden="true" /></button>
      </div>
    </div>
  );
}
