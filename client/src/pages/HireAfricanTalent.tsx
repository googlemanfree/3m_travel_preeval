import { useEffect, useState, type FormEvent } from "react";
import { ChecklistSection, StepsSection } from "@/components/PageEnrichment";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import { setPageSeo } from "@/lib/pageSeo";
import { trpc } from "@/lib/trpc";
import { EXAMPLE_TALENTS, HIRE_COPY, HIRE_STEPS, HIRE_WE_CHECK, HIRE_WE_NEVER, type Lang } from "@/data/hireAfricanTalent";
import { LEGAL_ENTITY, LEGAL_ENTITY_EN } from "@shared/legalIdentity";

const EMPTY = { company: "", country: "", role: "", positions: "1", startDate: "", contactName: "", contactEmail: "", contactPhone: "", message: "", website: "" };

function NeedForm({ lang }: { lang: Lang }) {
  const copy = HIRE_COPY[lang];
  const [form, setForm] = useState(EMPTY);
  const [consent, setConsent] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const submit = trpc.hiringNeeds.submit.useMutation({ onSuccess: (result) => { setReference(result.reference); setForm(EMPTY); setConsent(false); } });
  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!consent) return;
    submit.mutate({
      company: form.company, country: form.country, role: form.role, positions: Math.max(1, Number(form.positions) || 1),
      startDate: form.startDate || null, contactName: form.contactName, contactEmail: form.contactEmail,
      contactPhone: form.contactPhone || undefined, message: form.message || undefined, acceptContact: true, website: form.website,
    });
  };
  if (reference) return <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm font-semibold text-emerald-900" data-testid="hire-success">{copy.labels.success} <strong>{reference}</strong></p>;
  const field = (key: keyof typeof EMPTY, label: string, props: { type?: string; required?: boolean; maxLength?: number } = {}) => (
    <label className="grid gap-1 text-sm font-semibold text-slate-900">{label}
      <Input value={form[key]} onChange={set(key)} type={props.type ?? "text"} required={props.required} maxLength={props.maxLength ?? 160} />
    </label>
  );
  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-2" data-testid="hire-form">
      {field("company", copy.labels.company, { required: true })}
      {field("country", copy.labels.country, { required: true, maxLength: 100 })}
      {field("role", copy.labels.role, { required: true })}
      <label className="grid gap-1 text-sm font-semibold text-slate-900">{copy.labels.positions}<Input type="number" min={1} max={500} value={form.positions} onChange={set("positions")} required /></label>
      <label className="grid gap-1 text-sm font-semibold text-slate-900">{copy.labels.startDate}<Input type="date" value={form.startDate} onChange={set("startDate")} /></label>
      {field("contactName", copy.labels.contactName, { required: true, maxLength: 120 })}
      {field("contactEmail", copy.labels.contactEmail, { required: true, type: "email", maxLength: 190 })}
      {field("contactPhone", copy.labels.contactPhone, { maxLength: 40 })}
      <label className="grid gap-1 text-sm font-semibold text-slate-900 md:col-span-2">{copy.labels.message}
        <textarea value={form.message} onChange={set("message")} maxLength={1500} rows={4} className="rounded-md border border-slate-300 p-2 text-sm font-normal" />
      </label>
      {/* Champ piège pour les robots : invisible pour les humains. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label></div>
      <label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" className="mt-1" checked={consent} onChange={(event) => setConsent(event.target.checked)} data-testid="hire-consent" /><span>{copy.labels.consent}</span></label>
      {submit.error && <p role="alert" className="text-sm font-semibold text-red-800 md:col-span-2">{submit.error.data?.code === "TOO_MANY_REQUESTS" ? submit.error.message : copy.labels.error}</p>}
      <div className="md:col-span-2"><Button type="submit" disabled={!consent || submit.isPending} data-testid="hire-submit">{submit.isPending ? copy.labels.sending : copy.labels.submit}</Button></div>
    </form>
  );
}

export default function HireAfricanTalent({ lang = "en" }: { lang?: Lang }) {
  const copy = HIRE_COPY[lang];
  useEffect(() => {
    setPageSeo({ title: copy.seoTitle, description: copy.seoDescription });
    document.documentElement.lang = lang;
  }, [copy, lang]);
  const identity = COMPANY_PROFILE.legalIdentifiers;
  const verifyHref = lang === "en" ? "/en/verify-an-agency" : "/verifier-une-agence";
  return (
    <ServicePageShell lang={lang} eyebrow={copy.eyebrow} title={copy.title} introduction={copy.intro} primaryHref="#hire-need-form" primaryLabel={copy.primary} secondaryHref={verifyHref} secondaryLabel={copy.secondary} notice={copy.notice}>
      <StepsSection title={copy.stepsTitle} introduction={copy.stepsIntro} steps={HIRE_STEPS[lang].map((step) => ({ title: step.title, text: `${step.text} ${step.delay}.` }))} testId="hire-steps" />
      <div className="grid gap-6 md:grid-cols-2">
        <ChecklistSection title={copy.checkTitle} items={HIRE_WE_CHECK[lang]} tone="blue" testId="hire-we-check" />
        <ChecklistSection title={copy.neverTitle} items={HIRE_WE_NEVER[lang]} tone="slate" testId="hire-we-never" />
      </div>
      <ServiceSection title={copy.trustTitle} introduction={copy.trustIntro}>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-6 text-slate-700 shadow-sm" data-testid="hire-trust">
          <p><strong>{lang === "en" ? LEGAL_ENTITY_EN : LEGAL_ENTITY}</strong> — {COMPANY_PROFILE.publicName}</p>
          <p>RCCM : {identity.registration} · NIU : {identity.taxpayerId}</p>
          <p className="mt-2"><a className="font-bold text-blue-800 underline" href={verifyHref}>{copy.trustVerify}</a></p>
          <p className="mt-2 text-slate-600">{copy.trustCharter}</p>
        </div>
      </ServiceSection>
      <ServiceSection title={copy.examplesTitle} introduction={copy.examplesIntro}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="hire-examples">
          {EXAMPLE_TALENTS.map((talent) => (
            <article key={talent.id} className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 p-5 text-sm shadow-sm" data-testid="hire-example-card">
              <p className="mb-2 inline-block rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-black uppercase text-amber-950">{copy.exampleBadge} {talent.id}</p>
              <h3 className="font-black text-slate-950">{talent.trade[lang]}</h3>
              <dl className="mt-2 space-y-1 text-slate-700">
                <div><dt className="inline font-bold">{copy.fields.years} : </dt><dd className="inline">{talent.years} {lang === "en" ? "years" : "ans"}</dd></div>
                <div><dt className="inline font-bold">{copy.fields.education} : </dt><dd className="inline">{talent.education[lang]}</dd></div>
                <div><dt className="inline font-bold">{copy.fields.languages} : </dt><dd className="inline">{talent.languages[lang]}</dd></div>
                <div><dt className="inline font-bold">{copy.fields.availability} : </dt><dd className="inline">{talent.availability[lang]}</dd></div>
                <div><dt className="inline font-bold">{copy.fields.targets} : </dt><dd className="inline">{talent.targets[lang]}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </ServiceSection>
      <div id="hire-need-form"><ServiceSection title={copy.formTitle} introduction={copy.formIntro}><NeedForm lang={lang} /></ServiceSection></div>
    </ServicePageShell>
  );
}

export const HireAfricanTalentFr = () => <HireAfricanTalent lang="fr" />;
export const HireAfricanTalentEn = () => <HireAfricanTalent lang="en" />;
