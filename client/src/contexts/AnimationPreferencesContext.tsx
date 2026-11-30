import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  ANIMATION_PREFERENCE_KEY,
  isAnimationPreference,
  type AnimationPreference,
} from "@shared/animationPreferences";
import { DATA_SAVER_KEY, isDataSaverPreference, resolveDataSaver, type ConnectionInfo, type DataSaverPreference } from "@shared/dataSaver";

interface AnimationPreferencesContextValue {
  preference: AnimationPreference;
  setPreference: (preference: AnimationPreference) => void;
  animationsEnabled: boolean;
  /** Mode économie de données : préférence choisie, et état réellement actif (« auto » suit la connexion de l'appareil). */
  dataSaverPreference: DataSaverPreference;
  setDataSaverPreference: (preference: DataSaverPreference) => void;
  dataSaver: boolean;
}

const AnimationPreferencesContext = createContext<AnimationPreferencesContextValue | undefined>(undefined);

export function AnimationPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<AnimationPreference>(() => {
    if (typeof window === "undefined") return "normal";
    const stored = window.localStorage.getItem(ANIMATION_PREFERENCE_KEY);
    return isAnimationPreference(stored) ? stored : "normal";
  });

  const [dataSaverPreference, setDataSaverPreference] = useState<DataSaverPreference>(() => {
    if (typeof window === "undefined") return "auto";
    try {
      const stored = window.localStorage.getItem(DATA_SAVER_KEY);
      return isDataSaverPreference(stored) ? stored : "auto";
    } catch { return "auto"; }
  });
  const [connection, setConnection] = useState<ConnectionInfo>(() => (typeof navigator === "undefined" ? null : (navigator as unknown as { connection?: ConnectionInfo }).connection ?? null));
  useEffect(() => {
    const live = (navigator as unknown as { connection?: ConnectionInfo & EventTarget }).connection;
    if (!live?.addEventListener) return;
    const update = () => setConnection({ saveData: live.saveData, effectiveType: live.effectiveType });
    live.addEventListener("change", update);
    return () => live.removeEventListener("change", update);
  }, []);
  const dataSaver = resolveDataSaver(dataSaverPreference, connection);
  useEffect(() => {
    document.documentElement.dataset.dataSaver = dataSaver ? "on" : "off";
    try { window.localStorage.setItem(DATA_SAVER_KEY, dataSaverPreference); } catch { /* stockage indisponible : le choix vaut pour cette visite */ }
  }, [dataSaver, dataSaverPreference]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.animationPreference = preference;
    root.style.setProperty("--motion-scale", preference === "fast" ? "0.7" : preference === "off" || dataSaver ? "0" : "1");
    if (preference === "off" || dataSaver) {
      root.classList.add("motion-disabled");
    } else {
      root.classList.remove("motion-disabled");
    }
    window.localStorage.setItem(ANIMATION_PREFERENCE_KEY, preference);
  }, [preference, dataSaver]);

  const value = useMemo(
    () => ({ preference, setPreference: setPreferenceState, animationsEnabled: preference !== "off" && !dataSaver, dataSaverPreference, setDataSaverPreference, dataSaver }),
    [preference, dataSaver, dataSaverPreference],
  );

  return <AnimationPreferencesContext.Provider value={value}>{children}</AnimationPreferencesContext.Provider>;
}

export function useAnimationPreferences() {
  const context = useContext(AnimationPreferencesContext);
  if (!context) throw new Error("useAnimationPreferences must be used within AnimationPreferencesProvider");
  return context;
}
