import { useEffect } from "react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { setPageSeo } from "@/lib/pageSeo";
import { publishablePartners } from "@/data/verifiedPartners";

const TITLE = "Partenaires vérifiés | 3M TRAVEL AGENCY";

export default function VerifiedPartners() {
  useEffect(() => { setPageSeo({ title: TITLE, description: "Les partenaires de 3M TRAVEL AGENCY qui ont donné leur accord écrit pour figurer dans cet annuaire." }); }, []);
  const partners = publishablePartners();
  return (
    <ServicePageShell eyebrow="Confiance · Partenaires" title="Partenaires vérifiés" introduction="Cet annuaire ne présente que les partenaires qui ont donné leur accord écrit pour y figurer. Aucun nom, logo ou photo n'est publié sans cet accord." primaryHref="/partenaires" primaryLabel="Devenir partenaire" secondaryHref="/verifier-une-agence" secondaryLabel="Vérifier une agence avant de payer" notice="Figurer dans cet annuaire ne vaut ni garantie de résultat ni décision d'une autorité.">
      <ServiceSection title="Annuaire">
        {partners.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700 shadow-sm" data-testid="verified-partners-empty">L'annuaire est en cours de constitution : il sera complété partenaire par partenaire, après accord écrit de chacun.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2" data-testid="verified-partners-list">
            {partners.map((partner) => (
              <li key={partner.name} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
                {partner.logoUrl && <img src={partner.logoUrl} alt="" className="mb-2 h-10 w-auto" loading="lazy" />}
                <p className="font-black text-slate-950">{partner.name}</p>
                <p className="text-slate-700">{partner.kind} · {partner.country}</p>
              </li>
            ))}
          </ul>
        )}
      </ServiceSection>
    </ServicePageShell>
  );
}
