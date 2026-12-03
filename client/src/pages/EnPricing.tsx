import { useEffect } from "react";
import { StepsSection, ChecklistSection } from "@/components/PageEnrichment";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { EN_FEE_EXAMPLES, EN_PAYMENT_STEPS, EN_THIRD_PARTY_COSTS } from "@/data/enCommercialContent";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import { EN_COMMERCIAL_PAGES_VALIDATED } from "@shared/enCommercialPages";

export default function EnPricing() {
  useEffect(() => {
    setPageSeo({
      title: "Fees and pricing | 3M TRAVEL AGENCY",
      description: "Indicative agency fees by type of service, written quote before any commitment, third-party costs not included.",
      noindex: !EN_COMMERCIAL_PAGES_VALIDATED,
    });
    document.documentElement.lang = "en";
  }, []);

  return (
    <ServicePageShell
      lang="en"
      eyebrow="Fees · Understand the cost before you commit"
      title="Understand our fees before you commit"
      introduction="Indicative agency fees to help you place your project before contacting us. A written quote confirms the scope; third-party costs are always shown separately."
      primaryHref="/en/contact"
      primaryLabel="Ask for guidance"
      secondaryHref="/tarifs"
      secondaryLabel="Version française"
      notice="Fees are indicative and depend on your profile. A written quote is given before any commitment. Results are never guaranteed."
      heroVisual={getServiceVisual("dossier")}
    >
      <ServiceSection title="Fee ranges by type of service" introduction="Agency fees in FCFA. Consular fees, biometrics, translations and tuition are not included.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="en-pricing-ranges">
          {EN_FEE_EXAMPLES.map((example) => (
            <article key={example.label} className="rounded-2xl border border-blue-100 bg-gradient-to-b from-blue-50/80 to-white p-5">
              <h3 className="text-sm font-black uppercase tracking-wide text-blue-900">{example.label}</h3>
              <p className="mt-3 text-xl font-black tabular-nums text-slate-950">{example.range}</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">{example.detail}</p>
              <p className="mt-2 text-xs font-semibold leading-5 text-blue-900">{example.note}</p>
            </article>
          ))}
        </div>
      </ServiceSection>
      <StepsSection title="How payment works" introduction="Five steps, in this order." steps={EN_PAYMENT_STEPS} tone="slate" testId="en-pricing-steps" />
      <ChecklistSection title="What is not included in our fees" introduction="Costs charged by other organisations." items={EN_THIRD_PARTY_COSTS} tone="blue" testId="en-pricing-third-party" />
      <ServiceSection title="Cancellation and refunds">
        <p className="max-w-3xl text-base leading-7 text-slate-700" data-testid="en-pricing-refund">
          There is no automatic refund. Cancellation and refund terms are set out in the written agreement you sign before any payment; ask an adviser if you need them explained.
        </p>
      </ServiceSection>
    </ServicePageShell>
  );
}
