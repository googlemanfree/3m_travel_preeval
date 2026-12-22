import "@/styles/carnetSerie36.css";
import ConsultationSlotPicker from "@/components/ConsultationSlotPicker";
import { useRef, useState } from "react";
import { ChecklistSection, FaqSection, StepsSection } from "@/components/PageEnrichment";
import { CONSULTATION_FAQ, CONSULTATION_PREPARE, CONSULTATION_STEPS } from "@/data/pageEnrichment";

import { motion, AnimatePresence } from "framer-motion";
import { StepEscales } from "@/components/StepEscales";
import { scrollBehavior } from "@/lib/motion";
import { EASE_OUT, MOTION_DURATION, stepSlide } from "@/lib/motionTokens";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Loader, Plane, Globe, Briefcase, GraduationCap, Users, MapPin } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { CountrySelect } from "@/components/CountryPicker";

const SERVICE_OPTIONS = [
  { id: "immigration", icon: Globe, label: "Immigration & Résidence permanente", desc: "Canada, Europe, Golfe — procédures et critères d'éligibilité" },
  { id: "visa", icon: Plane, label: "Visa de voyage ou de transit", desc: "Tourisme, affaires, transit, regroupement familial" },
  { id: "education", icon: GraduationCap, label: "Études à l'étranger", desc: "Admission, bourse, permis étudiant" },
  { id: "work", icon: Briefcase, label: "Permis de travail", desc: "EIMT, permis ouvert, entrepreneur" },
  { id: "family", icon: Users, label: "Regroupement familial", desc: "Conjoint, enfants, parents — parrainage" },
  { id: "other", icon: MapPin, label: "Autre projet", desc: "Mobilité internationale ou question générale" },
];

const COUNTRIES = ["Canada", "France", "Belgique", "Portugal", "Espagne", "Allemagne", "Italie", "UAE / Dubaï", "Qatar", "Arabie Saoudite", "Royaume-Uni", "États-Unis", "Australie"];

interface FormData {
  service: string;
  targetCountry: string;
  fullName: string;
  email: string;
  phone: string;
  message: string;
}

const empty: FormData = { service: "", targetCountry: "", fullName: "", email: "", phone: "", message: "" };

const BOOKING_STEPS = ["Votre projet", "Pays cible", "Coordonnées"] as const;

export default function ConsultationBooking() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormData>(empty);
  const [error, setError] = useState("");
  const [slot, setSlot] = useState("");
  const [direction, setDirection] = useState(1);
  const cardRef = useRef<HTMLDivElement>(null);

  const submitMutation = trpc.consultationRequest.submit.useMutation();

  const update = (key: keyof FormData, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  // Sur téléphone, le bouton « Suivant » est en bas d'une longue liste : l'étape suivante s'ouvre sur son titre, pas au milieu de la page.
  const changeStep = (next: number) => {
    setError("");
    setDirection(next > step ? 1 : -1);
    setStep(next);
    const card = cardRef.current;
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };

  const goNext = () => {
    setError("");
    if (step === 1 && !form.service) { setError("Merci de choisir le type de consultation."); return; }
    if (step === 2 && !form.targetCountry) { setError("Merci d'indiquer votre pays cible."); return; }
    if (step === 3) {
      if (form.fullName.trim().length < 3) { setError("Merci d'indiquer votre nom complet."); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError("Adresse email invalide."); return; }
      if (form.phone.trim().length < 8) { setError("Numéro de téléphone invalide."); return; }
      const serviceLabel = SERVICE_OPTIONS.find((s) => s.id === form.service)?.label ?? form.service;
      const details = form.message.trim();
      submitMutation.mutate({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        targetCountry: form.targetCountry,
        message: `Type de consultation : ${serviceLabel}${details ? `\n\n${details}` : ""}`,
        ...(slot ? { slotStartsAt: slot } : {}),
      });
      return;
    }
    changeStep(step + 1);
  };

  const selectedService = SERVICE_OPTIONS.find((s) => s.id === form.service);

  if (submitMutation.data) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4 py-16">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: MOTION_DURATION.enter, ease: EASE_OUT }} className="text-center max-w-md" role="status" aria-live="polite">
          <span className="access-stamp mb-6" aria-hidden="true"><Check className="h-6 w-6" /></span>
          <h1 className="text-3xl font-black text-slate-950">Demande envoyée</h1>
          <p className="mt-4 text-slate-600">{slot ? "Votre rendez-vous est réservé. Une confirmation avec un fichier pour votre agenda vient de vous être envoyée à " : "Votre demande de consultation a été reçue. Un conseiller 3M TRAVEL AGENCY vous contactera à "}<strong>{form.email}</strong>{slot ? "." : " dès que possible (objectif : 24 à 48 h ouvrées, sans engagement ferme)."}</p>
          <a href="/" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 font-bold text-white hover:bg-blue-800">
            Retour à l'accueil
          </a>
        </motion.div>
      </main>
    );
  }

  return (
    <main className="carnet-rubrics min-h-screen py-12 px-4">
      <div className="mx-auto max-w-xl">
        <div className="mb-7">
          <p className="section-kicker">Prise de rendez-vous gratuite</p>
          <h1 className="mt-3 text-3xl font-black text-slate-950 sm:text-4xl">Consultation personnalisée</h1>
          <p className="mt-2 text-slate-600">Un conseiller 3M TRAVEL AGENCY analysera votre projet et vous guidera vers les meilleures options.</p>
        </div>

        <StepEscales steps={BOOKING_STEPS} current={step} label={`Étape ${step} sur ${BOOKING_STEPS.length}`} className="mb-7" testId="consultation-escales" />

        <div ref={cardRef} className="scroll-mt-28">
        <Card className="p-5 md:p-8">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            {step === 1 && (
              <motion.div key="step1" custom={direction} variants={stepSlide} initial="enter" animate="center" exit="exit">
                <h2 className="mb-1 text-xl font-black text-slate-950">Type de consultation</h2>
                <p className="mb-5 text-sm text-slate-500">Quel est l'objet principal de votre projet ?</p>
                <div className="grid gap-3">
                  {SERVICE_OPTIONS.map(({ id, icon: Icon, label, desc }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update("service", id)}
                      aria-pressed={form.service === id}
                      className="desk-choice flex items-start gap-4 p-4"
                    >
                      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{label}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-600">{desc}</span>
                      </span>
                      {form.service === id && <Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div key="step2" custom={direction} variants={stepSlide} initial="enter" animate="center" exit="exit">
                <h2 className="mb-1 text-xl font-black text-slate-950">Pays cible</h2>
                <p className="mb-5 text-sm text-slate-500">
                  {selectedService ? `${selectedService.label} — quel pays vous intéresse ?` : "Dans quel pays se déroule votre projet ?"}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {COUNTRIES.map((country) => (
                    <button
                      key={country}
                      type="button"
                      onClick={() => update("targetCountry", country)}
                      aria-pressed={form.targetCountry === country}
                      className="desk-choice min-h-12 px-4 py-3 text-sm font-semibold"
                    >
                      {country}
                    </button>
                  ))}
                </div>
                <div className="mt-4">
                  <Label htmlFor="cb-other-country">Un autre pays ? Recherchez-le parmi tous les pays</Label>
                  <div className="mt-1">
                    <CountrySelect
                      id="cb-other-country"
                      ariaLabel="Rechercher un autre pays"
                      placeholder="Rechercher un pays…"
                      value={COUNTRIES.includes(form.targetCountry) ? "" : form.targetCountry}
                      onChange={(country) => update("targetCountry", country)}
                      allowClear
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div key="step3" custom={direction} variants={stepSlide} initial="enter" animate="center" exit="exit">
                <h2 className="mb-1 text-xl font-black text-slate-950">Vos informations</h2>
                <p className="mb-5 text-sm text-slate-500">Pour vous recontacter et personnaliser votre accompagnement.</p>
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="cb-name">Nom complet *</Label>
                      <Input id="cb-name" value={form.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder="Jean Dupont" className="mt-1" maxLength={200} />
                    </div>
                    <div>
                      <Label htmlFor="cb-phone">Téléphone *</Label>
                      <Input id="cb-phone" value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="+237 6XX XXX XXX" className="mt-1" maxLength={30} />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="cb-email">Email *</Label>
                    <Input id="cb-email" type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="vous@exemple.com" className="mt-1" maxLength={320} />
                  </div>
                  <div>
                    <Label htmlFor="cb-message">Message complémentaire (optionnel)</Label>
                    <Textarea id="cb-message" value={form.message} onChange={(e) => update("message", e.target.value)} placeholder="Décrivez brièvement votre situation ou vos questions…" rows={3} className="mt-1" maxLength={1800} />
                  </div>
                  <ConsultationSlotPicker value={slot} onChange={setSlot} />
                  <div className="field-note p-4 text-sm text-slate-800">
                    <p className="font-bold">Récapitulatif</p>
                    <p className="mt-1">{selectedService?.label} → {form.targetCountry}</p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          {submitMutation.error && (
            <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitMutation.error.message}</p>
          )}

          <div className={`mt-6 flex ${step > 1 ? "justify-between" : "justify-end"}`}>
            {step > 1 && (
              <Button type="button" variant="outline" onClick={() => changeStep(step - 1)} className="gap-1.5">
                <ArrowLeft className="h-4 w-4" /> Retour
              </Button>
            )}
            <Button type="button" onClick={goNext} disabled={submitMutation.isPending} className="gap-1.5 bg-blue-700 hover:bg-blue-800">
              {submitMutation.isPending ? (
                <><Loader className="h-4 w-4 animate-spin" /> Envoi…</>
              ) : step === 3 ? (
                <><CheckCircle2 className="h-4 w-4" /> Envoyer ma demande</>
              ) : (
                <>Suivant <ArrowRight className="h-4 w-4" /></>
              )}
            </Button>
          </div>
        </Card>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          Service gratuit · Aucun engagement · Réponse dès que possible (objectif : 24 à 48 h ouvrées)
        </p>
      </div>
      <StepsSection title="Comment se déroule la consultation" steps={CONSULTATION_STEPS} tone="slate" testId="consultation-steps" />
      <ChecklistSection title="Pour bien préparer votre rendez-vous" introduction="Quelques repères suffisent : vous n’avez pas besoin de réunir tous vos documents avant le premier échange." items={CONSULTATION_PREPARE} tone="white" testId="consultation-prepare" />
      <FaqSection items={CONSULTATION_FAQ} tone="slate" testId="consultation-faq" />
    </main>
  );
}
