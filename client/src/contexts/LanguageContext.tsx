import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { normalizeLanguage, type SupportedLanguage } from "@shared/languagePreference";
import { useLocation } from "wouter";
import { EN_FREE_ASSESSMENT_PATH, frIdForEnglishSlug } from "@shared/englishProcedurePages";
import { procedurePagePath } from "@shared/procedurePageRedirects";
import { TRUST_PAGE_PATHS } from "@shared/trustProofs";

type Language = SupportedLanguage;

/** Les adresses /en et /en/... sont des pages anglaises : l'interface (barre du haut, pied de page) y est toujours en anglais. */
export function isEnglishSitePath(path: string): boolean {
  return /^\/en(\/|$)/.test(path);
}

const ENGLISH_TO_FRENCH_PATHS: Record<string, string> = {
  "/en": "/",
  "/en/faq": "/faq",
  "/en/verify-an-agency": "/verifier-une-agence",
  "/en/hire-african-talent": "/recruter-des-talents-africains",
  "/en/partners": "/partenaires",
  "/en/partner-universities": "/universites-partenaires",
  "/en/pricing": "/tarifs",
  "/en/contact": "/contact",
  "/en/procedures": "/procedures",
  "/en/outils/liste-de-pieces": "/outils/liste-de-pieces",
  "/en/outils/parcours-mobilite": "/outils/parcours-mobilite",
  "/en/outils/budget-mobilite": "/outils/budget-mobilite",
  "/en/canada/crs": "/canada/crs",
  "/en/afrique-centrale": "/afrique-centrale",
  "/en/application": "/application",
  "/en/accessibilite": "/accessibilite",
  "/en/etudes": "/etudes",
  "/en/travail": "/travail",
  "/en/services": "/services",
  "/en/evisas": "/evisas",
  [TRUST_PAGE_PATHS.en]: TRUST_PAGE_PATHS.fr,
  [EN_FREE_ASSESSMENT_PATH]: "/",
};

/** Page française correspondante (repli : l'annuaire des procédures pour une procédure, sinon l'accueil). */
export function frenchEquivalentOfEnglishPath(path: string): string {
  if (ENGLISH_TO_FRENCH_PATHS[path]) return ENGLISH_TO_FRENCH_PATHS[path];
  if (path.startsWith("/en/procedures/")) {
    // Fiche anglaise → même fiche en français (adresse finale, sans redirection) ; repli : l'annuaire.
    const frId = frIdForEnglishSlug(path.slice("/en/procedures/".length));
    return frId ? procedurePagePath(frId) : "/procedures";
  }
  return "/";
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (frText: string, enText: string) => string;
}

const LANGUAGE_STORAGE_KEY = "3m_travel_lang";
const LANGUAGE_COOKIE_KEY = "3m_travel_lang";
const LANGUAGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const LANGUAGE_MANUAL_STORAGE_KEY = "3m_travel_lang_manual";

const LanguageContext = createContext<LanguageContextType>({
  language: "fr",
  setLanguage: () => {},
  t: (fr) => fr,
});

function readCookieLanguage(): Language | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${LANGUAGE_COOKIE_KEY}=`));
  if (!cookie) return null;
  const value = decodeURIComponent(cookie.slice(LANGUAGE_COOKIE_KEY.length + 1));
  return value === "fr" || value === "en" ? value : null;
}

function readStoredLanguage(): { language: Language | null; explicit: boolean } {
  let language: Language | null = null;
  let explicit = false;
  try {
    const local = typeof window !== "undefined" ? window.localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
    if (local === "fr" || local === "en") language = local;
    explicit = window.localStorage.getItem(LANGUAGE_MANUAL_STORAGE_KEY) === "1";
  } catch {
    // localStorage peut être indisponible en navigation privée.
  }
  return { language: language ?? readCookieLanguage(), explicit };
}

// Public cible : Afrique francophone, où beaucoup d'appareils sont réglés en anglais. Détecter la langue du navigateur donnait une
// page mélangée (sections françaises + composants anglais) et un <html lang="en"> sur des pages françaises. Le français est donc
// la langue par défaut ; l'anglais n'est servi que sur choix explicite (bouton FR/EN, cookie, profil).
function defaultLanguage(stored: { language: Language | null; explicit: boolean }): Language {
  return stored.explicit && stored.language ? stored.language : "fr";
}

function hasCandidateSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(
      window.localStorage.getItem("3m_candidate_token") ||
      window.sessionStorage.getItem("3m_candidate_token")
    );
  } catch {
    return false;
  }
}

function persistClientLanguage(language: Language, explicit = false) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Le cookie reste disponible si localStorage est bloqué.
  }

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LANGUAGE_COOKIE_KEY}=${encodeURIComponent(language)}; Max-Age=${LANGUAGE_COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  if (explicit) {
    try {
      window.localStorage.setItem(LANGUAGE_MANUAL_STORAGE_KEY, "1");
    } catch {
      // Le cookie et le profil restent les sources de persistance disponibles.
    }
  }
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const initialStored = useMemo(() => readStoredLanguage(), []);
  const [storedLanguage, setLanguageState] = useState<Language>(defaultLanguage(initialStored));
  const [location, navigate] = useLocation();
  const englishPage = isEnglishSitePath(location);
  // Sur une page /en, l'interface est anglaise quel que soit le choix mémorisé (qui reste inchangé pour le reste du site).
  const language: Language = englishPage ? "en" : storedLanguage;
  const [hasExplicitPreference, setHasExplicitPreference] = useState(initialStored.explicit);
  const { user, loading: authLoading } = useAuth();
  const canSyncProfile = Boolean(user) || hasCandidateSession();
  const profileQuery = trpc.candidate.getProfile.useQuery(undefined, {
    enabled: canSyncProfile,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const updateProfile = trpc.candidate.updateProfile.useMutation({
    onError: (error) => {
      console.warn("[LanguagePreference] Impossible de synchroniser la langue du profil:", error.message);
    },
  });

  useEffect(() => {
    document.documentElement.setAttribute("lang", language);
  }, [language]);

  useEffect(() => {
    if (hasExplicitPreference || authLoading || profileQuery.isLoading) return;

    const profileLanguage = profileQuery.data?.preferredLanguage;
    if (profileLanguage === "fr" || profileLanguage === "en") {
      setLanguageState(profileLanguage);
      setHasExplicitPreference(true);
      persistClientLanguage(profileLanguage);
      return;
    }

    // La détection navigateur devient la préférence locale seulement après
    // avoir vérifié qu'aucune préférence serveur explicite n'existe.
    persistClientLanguage(storedLanguage, false);
  }, [authLoading, hasExplicitPreference, storedLanguage, profileQuery.data?.preferredLanguage, profileQuery.isLoading]);

  const setLanguage = (nextLanguage: Language) => {
    const normalized = normalizeLanguage(nextLanguage);
    setLanguageState(normalized);
    // Choisir le français depuis une page anglaise mène à la page française correspondante.
    if (englishPage && normalized === "fr") navigate(frenchEquivalentOfEnglishPath(location));
    setHasExplicitPreference(true);
    persistClientLanguage(normalized, true);

    if (canSyncProfile) {
      updateProfile.mutate({ preferredLanguage: normalized });
    }

    // Déclencher un événement global pour forcer le rafraîchissement des composants ancrés
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("language-changed", { detail: normalized }));
    }
  };

  const t = (frText: string, enText: string) => (language === "en" ? enText : frText);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
