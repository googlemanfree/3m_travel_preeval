import { trackEvent } from "./analytics";

/**
 * Mesure des prises de contact, page par page, sans donnée personnelle :
 * un seul écouteur délégué (clics WhatsApp / téléphone / e-mail, boutons
 * d’évaluation et de rendez-vous, formulaires envoyés). Les événements ne partent
 * que si le visiteur a accepté la mesure d’audience (voir trackEvent).
 * Paramètres envoyés : chemin de la page, emplacement du bouton (data-testid,
 * id ou libellé de section) et canal. Jamais le contenu des champs ni l’URL complète.
 */
export type ContactEvent = { name: string; channel: string };

export function classifyContactHref(href: string): ContactEvent | null {
  const value = href.trim();
  if (!value) return null;
  if (/^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\//i.test(value) || /^whatsapp:/i.test(value)) return { name: "contact_whatsapp_click", channel: "whatsapp" };
  if (/^tel:/i.test(value)) return { name: "contact_phone_click", channel: "phone" };
  if (/^mailto:/i.test(value)) return { name: "contact_email_click", channel: "email" };
  let path = value;
  try {
    const url = new URL(value, "https://www.3mtravelagency.com");
    if (url.hostname !== "www.3mtravelagency.com" && url.hostname !== "3mtravelagency.com") return null;
    path = `${url.pathname}${url.hash}`;
  } catch {
    return null;
  }
  if (path.includes("#evaluation-multi") || /^\/evaluation(?:[/?#]|$)/.test(path)) return { name: "evaluation_cta_click", channel: "evaluation" };
  if (/^\/(consultation|contact)(?:[/?#]|$)/.test(path)) return { name: "consultation_cta_click", channel: "consultation" };
  return null;
}

function placementOf(element: Element): string {
  const marked = element.closest("[data-testid]")?.getAttribute("data-testid");
  if (marked) return marked.slice(0, 60);
  const section = element.closest("section[id], section[aria-label], header, footer, nav, aside[aria-label]");
  if (!section) return "page";
  return (section.getAttribute("id") || section.getAttribute("aria-label") || section.tagName.toLowerCase()).slice(0, 60);
}

let installed = false;

export function installContactTracking(): () => void {
  if (installed || typeof document === "undefined") return () => {};
  installed = true;
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!target) return;
    const contact = classifyContactHref(target.getAttribute("href") ?? "");
    if (!contact) return;
    trackEvent(contact.name, { page_path: window.location.pathname, link_location: placementOf(target), channel: contact.channel, event_category: "contact" });
  };
  const onSubmit = (event: SubmitEvent) => {
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    if (!form || form.getAttribute("role") === "search" || form.querySelector('input[type="search"]')) return;
    const formName = (form.getAttribute("data-testid") || form.getAttribute("aria-label") || form.getAttribute("name") || form.id || placementOf(form)).slice(0, 60);
    trackEvent("form_submitted", { page_path: window.location.pathname, form_name: formName, event_category: "contact" });
  };
  document.addEventListener("click", onClick, { capture: true });
  document.addEventListener("submit", onSubmit, { capture: true });
  return () => {
    installed = false;
    document.removeEventListener("click", onClick, { capture: true });
    document.removeEventListener("submit", onSubmit, { capture: true });
  };
}
