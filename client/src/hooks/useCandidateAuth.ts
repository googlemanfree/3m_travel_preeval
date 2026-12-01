/**
 * Hook d'authentification pour l'espace candidat.
 * Stocke le JWT dans localStorage et l'injecte dans les headers tRPC.
 */
import { useCallback, useEffect, useState } from "react";
import { clearAllClientCaches } from "@/lib/queryClientRegistry";

const STORAGE_KEY = "3m_candidate_token";
const CANDIDATE_KEY = "3m_candidate_info";
const EXPIRY_KEY = "3m_candidate_session_expires_at";

export interface CandidateInfo {
  id: number;
  fullName: string;
  email: string;
  destination?: string | null;
  /** Pays de préférence précis déclarés à l'inscription (jusqu'à 3), pour pré-remplir l'évaluation
   * au lieu de faire ressaisir une information déjà connue. */
  preferredDestinations?: string[] | null;
  dossierStatus?: string | null;
  emailVerified?: boolean;
}

/** Lit le token depuis localStorage (persistant) ou sessionStorage (session) */
function readToken(): string | null {
  try {
    const expiresAt = Number(sessionStorage.getItem(EXPIRY_KEY) ?? localStorage.getItem(EXPIRY_KEY) ?? "0");
    if (!expiresAt || expiresAt <= Date.now()) {
      localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(CANDIDATE_KEY); localStorage.removeItem(EXPIRY_KEY);
      sessionStorage.removeItem(STORAGE_KEY); sessionStorage.removeItem(CANDIDATE_KEY); sessionStorage.removeItem(EXPIRY_KEY);
      return null;
    }
    return sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
  } catch { return null; }
}

function readCandidate(): CandidateInfo | null {
  try {
    const raw = sessionStorage.getItem(CANDIDATE_KEY) ?? localStorage.getItem(CANDIDATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function useCandidateAuth() {
  const [token, setToken] = useState<string | null>(readToken);
  const [candidate, setCandidate] = useState<CandidateInfo | null>(readCandidate);

  /**
   * Appelé par Login.tsx qui gère lui-même l'écriture dans localStorage/sessionStorage
   * selon le choix "Se souvenir de moi". Ici on se contente de mettre à jour le state.
   */
  const login = useCallback((newToken: string, info: CandidateInfo) => {
    // Un autre compte peut avoir été utilisé dans ce navigateur : on efface tout ce qui restait en mémoire.
    clearAllClientCaches();
    setToken(newToken);
    setCandidate(info);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(CANDIDATE_KEY);
    localStorage.removeItem(EXPIRY_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(CANDIDATE_KEY);
    sessionStorage.removeItem(EXPIRY_KEY);
    clearAllClientCaches();
    setToken(null);
    setCandidate(null);
  }, []);

  const isAuthenticated = !!token;

  return { token, candidate, isAuthenticated, login, logout };
}

/** Récupère le token candidat depuis localStorage ou sessionStorage (pour les appels tRPC directs) */
export function getCandidateToken(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
  } catch { return null; }
}
