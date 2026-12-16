import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Application mobile 3M TRAVEL AGENCY (iOS + Android).
 *
 * L'application charge le site officiel : une publication du site met donc
 * l'application à jour sans nouvelle validation des magasins, et la connexion
 * (cookies de session) reste identique au site.
 * `www/` ne sert que de page de secours quand le téléphone est hors ligne.
 */
const config: CapacitorConfig = {
  // ⚠️ Définitif une fois l'application publiée sur les magasins.
  appId: "com.mtravelagency.app",
  appName: "3M Travel Agency",
  webDir: "www",
  server: {
    url: "https://www.3mtravelagency.com",
    cleartext: false,
    allowNavigation: ["www.3mtravelagency.com", "3mtravelagency.com"],
    errorPath: "index.html",
  },
  ios: { contentInset: "automatic", backgroundColor: "#0a2b5c" },
  android: { backgroundColor: "#0a2b5c", allowMixedContent: false },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#0a2b5c",
      showSpinner: false,
    },
    StatusBar: { style: "DARK", backgroundColor: "#0a2b5c" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
