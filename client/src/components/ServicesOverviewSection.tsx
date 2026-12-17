import MobileFold from "@/components/MobileFold";
import { motion } from "framer-motion";
import { Briefcase, Car, GraduationCap, Hotel, IdCard, Plane, ShieldCheck, Stamp, Users2, Globe2 } from "lucide-react";
// Index léger généré (mêmes compteurs que le catalogue complet, vérifiés par test) : l'accueil n'embarque pas les fiches.
import { HOME_CATALOGUE_INDEX } from "@/data/homeCatalogueIndex.generated";
/** Copie exacte de PUBLIC_CATALOGUE_STATS (égalité verrouillée par server/homeCatalogueIndex.test.ts). */
const PUBLIC_CATALOGUE_STATS = HOME_CATALOGUE_INDEX.stats;
import { formatCatalogueComposition, formatCatalogueFichesLabel } from "@shared/procedureCatalogStats";
import { getServiceVisual } from "@/data/premiumVisuals";
import { PremiumCoverImage } from "@/components/PremiumCoverImage";

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, delay: i * 0.08, ease: "easeOut" as const },
  }),
};

/** Couverture documentaire réelle du catalogue — alignée sur /procedures (fiches ≠ destinations). */
const { ficheCount: FICHE_COUNT, destinationCount: DESTINATION_COUNT, documentedProcedureCount: DOCUMENTED_COUNT, evisaFicheCount: EVISA_COUNT } = PUBLIC_CATALOGUE_STATS;
const CATALOGUE_LABEL = formatCatalogueFichesLabel(FICHE_COUNT, DESTINATION_COUNT);
const CATALOGUE_COMPOSITION = formatCatalogueComposition(DOCUMENTED_COUNT, EVISA_COUNT, FICHE_COUNT);

type ServiceItem = { label: string; href?: string };

type ServiceCategory = {
  icon: typeof Plane;
  title: string;
  description: string;
  visualId: string;
  items: ServiceItem[];
  cta: { label: string; href: string };
};

const CATEGORIES: ServiceCategory[] = [
  {
    icon: Globe2,
    title: "Mobilité internationale",
    description: "Études, travail, immigration ou famille : un dossier construit pièce par pièce, avec un suivi jusqu’à la mise en route.",
    visualId: "mobilite",
    items: [{ label: "Études" }, { label: "Travail" }, { label: "Immigration" }, { label: "Regroupement familial" }],
    cta: { label: "Voir les procédures par destination", href: "/procedures" },
  },
  {
    icon: Stamp,
    title: "Visas",
    description: "Visite, études ou travail : checklist, préparation des pièces et accompagnement jusqu’au dépôt auprès des autorités.",
    visualId: "visas",
    items: [{ label: "Visa étudiant" }, { label: "Visa de travail" }, { label: "Visa de visiteur" }, { label: "e-Visa", href: "/evisas" }],
    cta: { label: "Voir les types de visa", href: "/procedures" },
  },
  {
    icon: Plane,
    title: "Travel & Booking",
    description: "Vols, hébergement, véhicule et assurance : organisez le départ dans le même accompagnement que votre dossier.",
    visualId: "travel",
    items: [
      { label: "Billets d'avion", href: "/flights" },
      { label: "Hôtels", href: "/tourisme?service=hotel" },
      { label: "Location de véhicules", href: "/tourisme?service=vehicle" },
      { label: "Assurance voyage", href: "/assurance" },
    ],
    cta: { label: "Réserver un vol", href: "/flights" },
  },
  {
    icon: IdCard,
    title: "Démarches administratives",
    description: "CNI, passeport et e-Visa Cameroun : dossier préparé, suivi transparent et conseils pour éviter les allers-retours inutiles.",
    visualId: "cni",
    items: [
      { label: "Pré-enrôlement CNI", href: "/cni-passeport" },
      { label: "Passeport", href: "/cni-passeport" },
      { label: "e-Visa Cameroun", href: "/evisas" },
    ],
    cta: { label: "Préparer ma CNI ou mon passeport", href: "/cni-passeport" },
  },
];

const ITEM_ICONS: Record<string, typeof Plane> = {
  "Billets d'avion": Plane,
  Hôtels: Hotel,
  "Location de véhicules": Car,
  "Assurance voyage": ShieldCheck,
  "Pré-enrôlement CNI": IdCard,
  Passeport: IdCard,
  "e-Visa Cameroun": Globe2,
  "e-Visa": Globe2,
  Études: GraduationCap,
  Travail: Briefcase,
  Immigration: Globe2,
  "Visa étudiant": GraduationCap,
  "Visa de travail": Briefcase,
  "Visa de visiteur": Stamp,
  "Regroupement familial": Users2,
};

/**
 * Vue d'ensemble des quatre pôles d'activité de 3M TRAVEL AGENCY : mobilité internationale, visas,
 * travel & booking, et démarches administratives (CNI, passeport, e-Visa). Les services technologiques
 * (informatique, formations, réseaux, sécurité) ne figurent pas ici : ils vivent sur leur propre page
 * (lien « 3M Solutions » dans le paragraphe ci-dessous et dans le pied de page), pour ne pas surcharger
 * l'accueil avec une activité annexe au métier de mobilité internationale.
 */
export default function ServicesOverviewSection() {
  return (
    <section aria-labelledby="services-overview-title" className="py-14 md:py-20 bg-white">
      <div className="max-w-6xl mx-auto px-4">
        <div className="text-center mb-10 md:mb-14">
          <p className="section-kicker">Accompagnement complet</p>
          <div className="premium-gold-rule mx-auto mt-3" aria-hidden="true" />
          <h2 id="services-overview-title" className="premium-section-title mt-4 text-3xl md:text-4xl">Un interlocuteur unique pour un projet international sérieux</h2>
          <p className="premium-section-lead mx-auto text-center">
            Visa, études, travail, voyage : 3M TRAVEL AGENCY structure votre dossier, clarifie les prochaines étapes et vous accompagne jusqu’au départ.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((category, index) => (
            <motion.div
              key={category.title}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              custom={index}
              variants={fadeUp}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              {/* Photo masquée sur téléphone (≈190 px par carte) ; chargement différé, donc rien n'est téléchargé. */}
              <PremiumCoverImage
                visual={getServiceVisual(category.visualId)}
                sizes="(max-width: 1024px) 50vw, 25vw"
                className="hidden aspect-[16/10] sm:block"
                imgClassName="h-full w-full object-cover"
              />
              <div className="flex flex-1 flex-col p-6">
                <span className="stamp-badge" aria-hidden="true">
                  <category.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-lg font-black text-slate-950">{category.title}</h3>
                <p className="premium-copy mt-2 text-[0.95rem]">{category.description}</p>
                <ul className="mt-4 flex-1 space-y-2">
                  {category.items.map((item) => {
                    const ItemIcon = ITEM_ICONS[item.label];
                    const content = (
                      <span className="flex items-center gap-2 text-sm text-slate-700">
                        {ItemIcon && <ItemIcon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />}
                        {item.label}
                      </span>
                    );
                    return (
                      <li key={item.label}>
                        {item.href ? (
                          <a href={item.href} className="inline-flex rounded-md py-0.5 hover:text-[#0a2b5c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">
                            {content}
                          </a>
                        ) : (
                          content
                        )}
                      </li>
                    );
                  })}
                </ul>
                <a href={category.cta.href} className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0a2b5c] px-4 py-2.5 text-center text-sm font-bold text-white transition-colors hover:bg-[#061a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c] focus-visible:ring-offset-2">
                  {category.cta.label}
                </a>
              </div>
            </motion.div>
          ))}
        </div>

        <MobileFold anchorId="services-overview-detail" label="Nos services en détail" testId="services-detail-fold">
        {/* Paragraphe descriptif : chaque service cité renvoie vers sa page. */}
        <div className="field-note mt-12 max-w-4xl mx-auto p-6 md:p-8">
          <h3 className="carnet-title text-xl text-slate-950">Nos services</h3>
          <p className="mt-3 text-sm leading-7 text-slate-700 md:text-base">
            3M TRAVEL AGENCY est une <strong>agence de voyage et un centre de préparation et de suivi de dossiers</strong> : <a href="/procedures" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">études</a>, <a href="/procedures" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">travail</a>, <a href="/procedures" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">immigration</a>, <a href="/procedures" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">regroupement familial</a> et <a href="/procedures" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">visas</a> — avec un catalogue de <a href="/procedures" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">{CATALOGUE_LABEL}</a> ({CATALOGUE_COMPOSITION}). Une fiche = une procédure (travail, études, visiteur ou e-Visa) ; plusieurs fiches peuvent couvrir le même pays. Le recrutement passe par des <a href="/partenaires" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">canaux autorisés</a> (agences et employeurs vérifiés). Les services de voyage (<a href="/flights" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">vols</a>, <a href="/tourisme?service=hotel" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">hôtels</a>, <a href="/tourisme?service=vehicle" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">véhicules</a>, <a href="/assurance" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">assurance</a>), le <a href="/cni-passeport" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">pré-enrôlement CNI/passeport</a>, l’<a href="/evisas" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">e-Visa</a> et <a href="/3m-solutions" className="font-semibold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-2 hover:decoration-[#0a2b5c]">3M Solutions</a> complètent le parcours sans remplacer la traçabilité du dossier.
          </p>
        </div>
        </MobileFold>

        <p className="mt-8 text-center text-base font-bold italic text-slate-800">
          Notre ambition : figurer parmi les 5 agences les plus recommandées à Yaoundé, grâce à un accompagnement clair, préparé, traçable et crédible.
        </p>

        <p className="mt-6 text-center">
          <a href="/services" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#0a2b5c]/30 bg-white px-5 py-2.5 text-sm font-bold text-[#0a2b5c] transition-colors hover:border-[#0a2b5c] hover:bg-[#faf8f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">
            Voir tous nos services
          </a>
        </p>
      </div>
    </section>
  );
}
