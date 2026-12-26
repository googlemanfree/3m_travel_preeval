import { useEffect, useState } from "react";
import { Download, QrCode, ShieldCheck, Smartphone } from "lucide-react";
import { toDataURL } from "qrcode";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { useLanguage } from "@/contexts/LanguageContext";
import { isNativeApp } from "@/lib/nativePush";
import { setPageSeo } from "@/lib/pageSeo";
import { ANDROID_APK, mobileAppStoreUrl, testflightUrl } from "@shared/mobileApp";

const TITLE_FR = "Application mobile 3M Travel Agency | Android et iPhone";
const DESCRIPTION_FR =
  "Téléchargez l’application 3M TRAVEL AGENCY : suivi de dossier, documents en photo et alertes. Android (téléchargement direct) et iPhone (écran d’accueil).";
const PAGE_URL = "https://www.3mtravelagency.com/application";

const buttonClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0a2b5c] px-5 py-3 text-base font-black text-white hover:bg-[#0d3a7a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a2b5c]";

/** Code QR de cette page, pour ouvrir le téléchargement depuis un téléphone quand on consulte le site sur ordinateur. */
function PageQrCode({ label }: { label: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    toDataURL(PAGE_URL, { margin: 1, width: 192, errorCorrectionLevel: "M" })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  if (!src) return null;
  return <img src={src} width={192} height={192} alt={label} className="rounded-xl border border-slate-200 bg-white p-2" data-testid="app-page-qr" />;
}

export default function ApplicationMobile() {
  const { language } = useLanguage();
  const fr = language !== "en";
  const native = isNativeApp();
  const playUrl = mobileAppStoreUrl("android");
  const appStoreUrl = mobileAppStoreUrl("ios");
  const testflight = testflightUrl();

  useEffect(() => {
    setPageSeo({ title: TITLE_FR, description: DESCRIPTION_FR });
  }, []);

  return (
    <ServicePageShell
      lang={fr ? "fr" : "en"}
      eyebrow={fr ? "Application mobile" : "Mobile app"}
      title={fr ? "L’application 3M Travel Agency" : "The 3M Travel Agency app"}
      introduction={
        fr
          ? "Suivez votre dossier, déposez vos documents en photo et recevez une alerte à chaque étape. C’est le même compte et le même dossier que sur le site : rien à recréer."
          : "Track your file, upload your documents by photo and get an alert at each step. It is the same account and the same file as on the website: nothing to set up again."
      }
      primaryHref={fr ? "/contact" : "/en/contact"}
      primaryLabel={fr ? "Une question sur l’application" : "A question about the app"}
      secondaryHref={fr ? "/faq" : "/en/faq"}
      secondaryLabel={fr ? "Questions fréquentes" : "Frequently asked questions"}
    >
      {native ? (
        <ServiceSection title={fr ? "Vous utilisez déjà l’application" : "You are already using the app"}>
          <p className="max-w-2xl text-base leading-relaxed text-slate-700">
            {fr
              ? "Cette page sert à installer l’application sur un autre téléphone. Pour partager le lien, envoyez l’adresse 3mtravelagency.com/application."
              : "This page helps install the app on another phone. To share the link, send the address 3mtravelagency.com/application."}
          </p>
        </ServiceSection>
      ) : (
        <>
          <ServiceSection
            title={fr ? "Android" : "Android"}
            introduction={fr ? "Téléchargement direct, sans compte Google ni magasin d’applications." : "Direct download, no Google account or app store needed."}
            tone="slate"
          >
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
              <div>
                {playUrl ? (
                  <a href={playUrl} target="_blank" rel="noopener noreferrer" className={buttonClass} data-testid="app-page-play">
                    <Smartphone className="h-5 w-5" aria-hidden="true" />
                    {fr ? "Disponible sur Google Play" : "Get it on Google Play"}
                  </a>
                ) : (
                  <a href={ANDROID_APK.path} download className={buttonClass} data-testid="app-page-apk">
                    <Download className="h-5 w-5" aria-hidden="true" />
                    {fr ? "Télécharger pour Android" : "Download for Android"} · {ANDROID_APK.sizeMb} {fr ? "Mo" : "MB"}
                  </a>
                )}
                {!playUrl ? (
                  <>
                    <p className="mt-3 text-sm text-slate-600">
                      {fr ? `Version de test ${ANDROID_APK.version}, signée par 3M TRAVEL AGENCY.` : `Test version ${ANDROID_APK.version}, signed by 3M TRAVEL AGENCY.`}
                    </p>
                    <ol className="mt-5 max-w-2xl list-decimal space-y-2 pl-5 text-base leading-relaxed text-slate-800">
                      <li>{fr ? "Ouvrez cette page sur votre téléphone Android et touchez « Télécharger pour Android »." : "Open this page on your Android phone and tap “Download for Android”."}</li>
                      <li>
                        {fr
                          ? "Ouvrez le fichier téléchargé. Android demande d’autoriser l’installation depuis ce navigateur : acceptez, c’est normal pour une application hors Google Play."
                          : "Open the downloaded file. Android asks to allow installation from this browser: accept, this is normal for an app outside Google Play."}
                      </li>
                      <li>{fr ? "Touchez Installer, puis Ouvrir. Connectez-vous avec le compte que vous utilisez sur le site." : "Tap Install, then Open. Sign in with the account you use on the website."}</li>
                      <li>
                        {fr
                          ? "Si vous aviez déjà installé une ancienne version, désinstallez-la d’abord."
                          : "If you installed an older version before, uninstall it first."}
                      </li>
                    </ol>
                    <p className="mt-4 break-all text-xs text-slate-600">
                      <ShieldCheck className="mr-1 inline h-4 w-4 align-text-bottom" aria-hidden="true" />
                      {fr ? "Empreinte SHA-256 du fichier, pour le vérifier :" : "File SHA-256 fingerprint, to check it:"} <code>{ANDROID_APK.sha256}</code>
                    </p>
                  </>
                ) : null}
              </div>
              <div className="hidden text-center md:block" data-testid="app-page-qr-block">
                <PageQrCode label={fr ? "Code QR pour ouvrir cette page sur votre téléphone" : "QR code to open this page on your phone"} />
                <p className="mt-2 flex items-center justify-center gap-1 text-xs text-slate-600">
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  {fr ? "Sur ordinateur : scannez avec votre téléphone" : "On a computer: scan with your phone"}
                </p>
              </div>
            </div>
          </ServiceSection>

          <ServiceSection
            title="iPhone"
            introduction={
              fr
                ? "L’application iPhone passe par l’App Store. En attendant, le site s’installe sur l’écran d’accueil et s’ouvre comme une application."
                : "The iPhone app goes through the App Store. Meanwhile, the website installs on your home screen and opens like an app."
            }
          >
            {appStoreUrl ? (
              <a href={appStoreUrl} target="_blank" rel="noopener noreferrer" className={buttonClass} data-testid="app-page-appstore">
                {fr ? "Télécharger sur l’App Store" : "Download on the App Store"}
              </a>
            ) : testflight ? (
              <a href={testflight} target="_blank" rel="noopener noreferrer" className={buttonClass} data-testid="app-page-testflight">
                {fr ? "Tester sur iPhone (TestFlight)" : "Test on iPhone (TestFlight)"}
              </a>
            ) : null}
            <ol className="mt-5 max-w-2xl list-decimal space-y-2 pl-5 text-base leading-relaxed text-slate-800" data-testid="app-page-ios-steps">
              <li>{fr ? "Ouvrez 3mtravelagency.com dans Safari (pas dans un autre navigateur)." : "Open 3mtravelagency.com in Safari (not another browser)."}</li>
              <li>{fr ? "Touchez Partager, le carré avec une flèche vers le haut." : "Tap Share, the square with an arrow pointing up."}</li>
              <li>{fr ? "Choisissez « Sur l’écran d’accueil », puis Ajouter. L’icône 3M apparaît avec vos autres applications." : "Choose “Add to Home Screen”, then Add. The 3M icon appears with your other apps."}</li>
            </ol>
          </ServiceSection>
        </>
      )}

      <ServiceSection title={fr ? "Vos données sont les mêmes partout" : "Your data is the same everywhere"} tone="blue">
        <ul className="max-w-2xl list-disc space-y-2 pl-5 text-base leading-relaxed text-slate-800">
          <li>{fr ? "L’application affiche le site officiel : compte, dossier, documents et messages sont identiques sur téléphone et sur ordinateur." : "The app shows the official website: account, file, documents and messages are identical on phone and computer."}</li>
          <li>{fr ? "Rien n’est copié sur un autre serveur : il n’y a donc rien à synchroniser." : "Nothing is copied to another server, so there is nothing to synchronise."}</li>
          <li>{fr ? "Les alertes de suivi ne sont envoyées qu’avec votre accord, demandé dans l’application." : "Tracking alerts are only sent with your agreement, requested inside the app."}</li>
          <li>{fr ? "Téléchargez uniquement depuis cette page ou depuis Google Play et l’App Store : nous ne diffusons l’application par aucun autre lien." : "Only download from this page or from Google Play and the App Store: we do not distribute the app through any other link."}</li>
        </ul>
      </ServiceSection>
    </ServicePageShell>
  );
}
