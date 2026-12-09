import type { Destination20 } from "@/data/destinations20";
import type { OfficialSource } from "@/data/destinationOfficialSources";

export type FormationFaqItem = { question: string; answer: string };

/**
 * FAQ des fiches « formation & travail qualifié », construite uniquement à partir
 * des données déjà publiées (destinations20 + portails officiels) : aucun délai,
 * tarif ou taux de réussite n’est inventé. Même source pour la page affichée et
 * pour le pré-rendu (texte + données structurées FAQPage).
 */
export function getFormationFaqItems(destination: Destination20, sources: OfficialSource[] = []): FormationFaqItem[] {
  const name = destination.name;
  const items: FormationFaqItem[] = [
    {
      question: `Quel dispositif permet de se former ou de travailler en ${name} ?`,
      answer: destination.dispositif,
    },
    {
      question: `Quel visa ou titre de séjour demander pour ${name} ?`,
      answer: destination.visa,
    },
  ];
  if (destination.etapesCles) {
    items.push({ question: `Quelles sont les étapes clés du dossier pour ${name} ?`, answer: destination.etapesCles });
  }
  if (destination.secteurs.length > 0) {
    items.push({
      question: `Quels secteurs recrutent des profils étrangers en ${name} ?`,
      answer: `Secteurs les plus souvent concernés : ${destination.secteurs.join(", ")}. La demande réelle dépend de l’employeur et de la région ; elle se vérifie au cas par cas.`,
    });
  }
  if (destination.langue) {
    items.push({ question: `Quel niveau de langue faut-il pour ${name} ?`, answer: destination.langue });
  }
  if (destination.pointVigilance) {
    items.push({ question: `À quoi faut-il faire attention avant de s’engager pour ${name} ?`, answer: destination.pointVigilance });
  }
  items.push({
    question: `Où vérifier les conditions officielles pour ${name} ?`,
    answer: sources.length > 0
      ? `Sur le portail officiel : ${sources.map((source) => `${source.label} (${source.url})`).join(" ; ")}. Les règles, délais et frais évoluent : vérifiez-les au moment de votre démarche.`
      : "Auprès de l’ambassade ou du consulat compétent. Les règles, délais et frais évoluent : vérifiez-les au moment de votre démarche.",
  });
  items.push({
    question: `3M TRAVEL AGENCY peut-elle garantir un visa ou un emploi en ${name} ?`,
    answer: "Non. La décision appartient aux autorités et aux employeurs. 3M TRAVEL AGENCY évalue votre profil gratuitement, prépare le dossier avec vous et le suit à distance depuis Yaoundé et Ottawa, sans promesse de résultat.",
  });
  return items;
}
