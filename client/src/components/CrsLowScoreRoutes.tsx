import React from "react";
import { Link } from "wouter";
import { Compass, GraduationCap, Languages } from "lucide-react";

/** Autres voies à envisager quand la note estimée est sous les repères des derniers tirages. Aucune promesse : orientation seulement. */
export default function CrsLowScoreRoutes() {
  const routes = [
    { icon: Compass, title: "Programmes provinciaux (PNP)", text: "Une désignation provinciale ajoute 600 points et suit ses propres critères (secteur, région, offre d’emploi).", href: "/canada#voies-canada" },
    { icon: GraduationCap, title: "Études au Canada", text: "Un diplôme canadien ajoute 15 ou 30 points et ouvre la voie à une première expérience de travail canadienne.", href: "/canada#voies-canada" },
    { icon: Languages, title: "Mobilité francophone", text: "Le français (NCLC 7 minimum) donne jusqu’à 50 points supplémentaires et peut ouvrir des voies dédiées aux francophones hors Québec.", href: "/canada#voies-canada" },
  ];
  return (
    <section aria-labelledby="crs-low-score-title" className="crs-no-print rounded-xl border border-amber-200 bg-amber-50 p-4" data-testid="crs-low-score-routes">
      <h4 id="crs-low-score-title" className="text-sm font-black text-amber-950">Votre note est sous les derniers repères : d’autres voies existent</h4>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        {routes.map((route) => (
          <li key={route.title} className="rounded-lg border border-amber-200 bg-white p-3 text-sm">
            <route.icon className="h-5 w-5 text-amber-800" aria-hidden="true" />
            <p className="mt-1 font-black text-slate-950">{route.title}</p>
            <p className="mt-1 text-xs leading-5 text-slate-700">{route.text}</p>
            <Link href={route.href} className="mt-2 inline-flex text-xs font-bold text-blue-800 underline">Voir les parcours Canada</Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-5 text-amber-950">Aucune de ces voies ne garantit une invitation ni un visa : l’évaluation complète permet de vérifier lesquelles correspondent à votre dossier.</p>
    </section>
  );
}
