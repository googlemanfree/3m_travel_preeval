import { Smartphone } from "lucide-react";
import { isNativeApp } from "@/lib/nativePush";
import { ANDROID_APK, isIosDevice, isIosNonSafari, mobileAppStoreUrl, storesForDevice, testflightUrl, type MobileAppStore } from "@shared/mobileApp";

const STORE_LABEL: Record<MobileAppStore, { name: string; fr: string; en: string; soon: { fr: string; en: string } }> = {
  ios: { name: "App Store", fr: "Télécharger sur l’App Store", en: "Download on the App Store", soon: { fr: "App Store : bientôt", en: "App Store: coming soon" } },
  android: { name: "Google Play", fr: "Disponible sur Google Play", en: "Get it on Google Play", soon: { fr: "Google Play : bientôt", en: "Google Play: coming soon" } },
};

/**
 * Téléchargement de l'application mobile (pied de page). Masqué dans l'application elle-même. Chaque magasin n'est un lien que
 * si son adresse officielle est renseignée dans `shared/mobileApp.ts` ; sinon il apparaît « bientôt », sans lien cassé.
 */
export default function AppDownloadBlock({ language }: { language: "fr" | "en" }) {
  if (isNativeApp()) return null;
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const stores = storesForDevice(userAgent);
  const fr = language === "fr";
  // Tant que Google Play n'est pas publié, un téléphone Android peut installer la version de test directement depuis le site.
  const apkAvailable = /Android/i.test(userAgent) && ANDROID_APK.sizeMb > 0 && !mobileAppStoreUrl("android");

  return (
    <section aria-labelledby="app-download-title" className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 sm:flex sm:items-center sm:justify-between sm:gap-6" data-testid="app-download">
      <div className="flex items-start gap-3">
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#efd38a]" aria-hidden="true" />
        <div>
          <h2 id="app-download-title" className="text-sm font-black text-white">{fr ? "L’application 3M Travel Agency" : "The 3M Travel Agency app"}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">{fr ? "Suivez votre dossier, déposez vos documents en photo et recevez une alerte à chaque étape." : "Track your file, upload documents from your camera and get an alert at each stage."}</p>
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2 sm:mt-0 sm:justify-end">
        {stores.map((store) => {
          const url = mobileAppStoreUrl(store);
          const label = STORE_LABEL[store];
          if (store === "ios" && !url && isIosDevice(userAgent)) {
            const testflight = testflightUrl();
            return (
              <li key={store} className="sm:text-right">
                {testflight ? (
                  <a
                    href={testflight}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-black text-[#0a2b5c] hover:bg-blue-50"
                    data-testid="app-download-testflight"
                  >
                    {fr ? "Tester sur iPhone (TestFlight)" : "Test on iPhone (TestFlight)"}
                  </a>
                ) : null}
                <div className="mt-2 max-w-xs text-xs leading-relaxed text-slate-300 sm:ml-auto" data-testid="app-download-ios-home-screen">
                  <p className="font-semibold text-slate-100">
                    {fr ? "Sur iPhone : installer depuis l’écran d’accueil" : "On iPhone: install from your home screen"}
                  </p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-left">
                    <li>
                      {isIosNonSafari(userAgent)
                        ? fr ? "Ouvrez ce site dans Safari." : "Open this site in Safari."
                        : fr ? "Restez dans Safari." : "Stay in Safari."}
                    </li>
                    <li>{fr ? "Touchez Partager (le carré avec une flèche vers le haut)." : "Tap Share (the square with an arrow pointing up)."}</li>
                    <li>{fr ? "Choisissez « Sur l’écran d’accueil », puis Ajouter." : "Choose “Add to Home Screen”, then Add."}</li>
                  </ol>
                </div>
              </li>
            );
          }
          if (store === "android" && !url && apkAvailable) {
            return (
              <li key={store} className="sm:text-right">
                <a
                  href={ANDROID_APK.path}
                  download
                  className="inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-black text-[#0a2b5c] hover:bg-blue-50"
                  data-testid="app-download-apk"
                >
                  {fr ? "Télécharger pour Android" : "Download for Android"} · {ANDROID_APK.sizeMb} {fr ? "Mo" : "MB"}
                </a>
                <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-300 sm:ml-auto">
                  {fr
                    ? `Version de test ${ANDROID_APK.version}. Ouvrez le fichier téléchargé et autorisez l’installation depuis cette source : Android affiche une alerte pour toute application hors Google Play.`
                    : `Test version ${ANDROID_APK.version}. Open the downloaded file and allow installation from this source: Android shows a warning for any app outside Google Play.`}
                </p>
                <p className="mt-1 break-all text-[11px] text-slate-400 sm:ml-auto sm:max-w-xs">SHA-256 : {ANDROID_APK.sha256}</p>
              </li>
            );
          }
          return (
            <li key={store}>
              {url ? (
                <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-black text-[#0a2b5c] hover:bg-blue-50" data-testid={`app-download-${store}`}>
                  {fr ? label.fr : label.en}
                </a>
              ) : (
                <span className="inline-flex min-h-11 items-center rounded-xl border border-white/25 px-4 text-sm font-semibold text-slate-200" aria-disabled="true" data-testid={`app-download-${store}-soon`}>
                  {label.soon[language]}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
