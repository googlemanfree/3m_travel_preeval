/**
 * Pages anglaises « tarifs », « contact » et « annuaire des procédures ».
 * Tant que cet interrupteur est à false, les pages restent consultables à leur adresse (/en/pricing, /en/contact,
 * /en/procedures) pour que la direction relise les textes, mais elles sont NON indexables : absentes du plan du
 * site, sans balises hreflang. Passer à true uniquement après validation écrite des textes anglais.
 * Validé par le dirigeant le 2026-12-11 (choix « Oui, je valide leurs textes ») : pages indexées, hreflang et plan du site.
 */
export const EN_COMMERCIAL_PAGES_VALIDATED = true;
