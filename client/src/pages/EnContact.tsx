import { useEffect } from "react";
import { MessageCircle } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { COMPANY_PROFILE } from "@/lib/companyContacts";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import { EN_COMMERCIAL_PAGES_VALIDATED } from "@shared/enCommercialPages";
import { BRAND_OWNERSHIP_EN } from "@shared/legalIdentity";

/** Horaires affichés en anglais, dérivés de la configuration centrale (jamais saisis à part). */
const EN_HOURS = {
  cameroon: ["Monday to Saturday: 8:00 am – 6:00 pm", "Sunday: closed"],
  ottawa: ["Canada coordination — by appointment only", "No walk-in opening hours published"],
};

export default function EnContact() {
  useEffect(() => {
    setPageSeo({
      title: "Contact us | 3M TRAVEL AGENCY",
      description: "Offices in Yaoundé and Ottawa, WhatsApp, email and opening hours. An adviser replies within 24 working hours.",
      noindex: !EN_COMMERCIAL_PAGES_VALIDATED,
    });
    document.documentElement.lang = "en";
  }, []);

  const offices = [
    { key: "cameroon", title: "Yaoundé office, Cameroon", office: COMPANY_PROFILE.offices.cameroon, hours: EN_HOURS.cameroon, role: "Main channel (messages, files, urgent questions)" },
    { key: "ottawa", title: "Ottawa office, Canada", office: COMPANY_PROFILE.offices.ottawa, hours: EN_HOURS.ottawa, role: "Canada coordination (secondary, by appointment)" },
  ] as const;

  return (
    <ServicePageShell
      lang="en"
      eyebrow="Contact · Yaoundé and Ottawa"
      title="Talk to an adviser"
      introduction="Write to us on WhatsApp or by email. An adviser replies within 24 working hours (working days in Yaoundé: Monday to Saturday, excluding public holidays)."
      primaryHref="/?project=travail#evaluation-multi"
      primaryLabel="Start the free assessment"
      secondaryHref="/contact"
      secondaryLabel="Version française"
      notice="Never pay anyone outside the official 3M channels. We never promise a visa, a job or an admission."
      heroVisual={getServiceVisual("mobilite")}
    >
      <ServiceSection title="Our offices" introduction={`Email: ${COMPANY_PROFILE.publicEmail}`}>
        <p className="mb-4 font-semibold text-slate-950" data-testid="en-contact-ownership">{BRAND_OWNERSHIP_EN}</p>
        <div className="grid gap-4 md:grid-cols-2" data-testid="en-contact-offices">
          {offices.map(({ key, title, office, hours, role }) => (
            <article key={key} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-lg font-black text-slate-950">{title}</h3>
              <p className="mt-1 text-sm text-slate-600">{(("addressLinesEn" in office && office.addressLinesEn) || office.addressLines).join(", ")}</p>
              <p className="mt-3 text-sm font-semibold text-slate-800">{role}</p>
              <ul className="mt-2 space-y-1 text-sm text-slate-700">{hours.map((line) => <li key={line}>{line}</li>)}</ul>
              <a href={`https://wa.me/${office.whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-black !text-white hover:bg-blue-800">
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp {office.whatsappDisplay}
              </a>
            </article>
          ))}
        </div>
      </ServiceSection>
    </ServicePageShell>
  );
}
