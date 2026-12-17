# Application mobile 3M TRAVEL AGENCY (iOS + Android)

Enveloppe **Capacitor** autour du site officiel `https://www.3mtravelagency.com`.
Tout ce que fait le site (évaluation, vols, suivi de dossier, documents, connexion) fonctionne
à l'identique dans l'application, et **chaque publication du site met l'application à jour**
sans repasser par les magasins.

- Identifiant : `com.mtravelagency.app` (⚠️ définitif après la première publication)
- Nom affiché : « 3M Travel Agency »
- Android : minSdk 23, targetSdk 35 · iOS : 14.0 minimum
- Fonctions natives déjà déclarées : appareil photo / photothèque (joindre un document), notifications,
  partage, retour haptique, état du réseau. Page de secours hors ligne dans `www/index.html`.

## Compiler

```bash
cd mobile
npm ci
npx cap sync
```

**Android** (Android Studio, ou en ligne de commande avec le SDK 35 et Java 21) :

```bash
cd android && ./gradlew assembleDebug      # APK de test : app/build/outputs/apk/debug/app-debug.apk
cd android && ./gradlew bundleRelease      # AAB signé pour Google Play (voir « Signature »)
```

**iOS** (obligatoirement sur un Mac avec Xcode 16 et CocoaPods) :

```bash
npx cap open ios    # puis Product > Archive
```

Le workflow GitHub `mobile-build` compile Android (APK de test téléchargeable) et iOS (simulateur) à chaque
modification de `mobile/`, sans aucun Mac local.

## Icônes et écran de démarrage

Sources dans `resources/` (logo du site). Pour les régénérer :

```bash
npm run assets
```

## Ce qu'il reste à faire pour publier (décisions et comptes, pas du code)

Procédure pas à pas, secrets à poser et lancement de la publication : **[PUBLICATION.md](PUBLICATION.md)** (workflow `mobile-release`).

| Étape | Qui | Détail |
|---|---|---|
| Compte **Apple Developer** | l'agence | 99 $/an, au nom de l'entreprise (numéro D-U-N-S requis) |
| Compte **Google Play Console** | l'agence | 25 $ une fois ; un compte organisation doit vérifier l'entreprise |
| Signature Android | l'agence | créer un keystore, le sauvegarder hors dépôt, activer Play App Signing |
| Fiches des magasins | l'agence | description FR/EN, captures d'écran, catégorie « Voyages », contact support |
| Politique de confidentialité | déjà en ligne | `/politique-confidentialite` à saisir dans les deux consoles |
| Suppression de compte | en ligne | page publique `/supprimer-mon-compte` (sans connexion) et carte « Mes données » du compte |
| Déclarations de confidentialité | l'agence | données collectées : identité, passeport, documents, coordonnées |

### Règle Apple 4.2 (point de vigilance)

Apple refuse les applications qui ne sont qu'un site dans un cadre. Les atouts à mettre en avant dans la fiche
et les notes de revue (textes prêts dans `store/FICHES_MAGASINS.md`) : connexion à un espace client personnel, dépôt de documents
par photo, suivi de dossier avec notifications.

## Notifications de suivi de dossier (série 23)

Déjà en place côté code : le candidat appuie sur « Activer les alertes » dans Mon espace (dans l'application uniquement),
son appareil est enregistré, et chaque changement d'étape de dossier envoie aussi une alerte (hors heures de silence du candidat).
L'envoi reste **inactif tant que les clés ne sont pas posées** dans les variables d'environnement du serveur :

| Plateforme | Variables | Où les obtenir |
|---|---|---|
| Android (Firebase Cloud Messaging) | `FCM_SERVICE_ACCOUNT_JSON` (le JSON complet du compte de service) | Console Firebase → Paramètres du projet → Comptes de service. Déposer aussi `google-services.json` dans `android/app/` (ignoré par git) |
| iOS (APNs, sans Firebase) | `APNS_KEY_P8` (contenu de la clé, retours à la ligne en `\n`), `APNS_KEY_ID`, `APNS_TEAM_ID`, optionnel `APNS_BUNDLE_ID` (défaut `com.mtravelagency.app`), `APNS_SANDBOX=1` pour les builds de développement | Compte Apple Developer → Clés → APNs. Activer la capacité *Push Notifications* dans Xcode |

Les clés se déposent dans l'environnement Manus, jamais dans le dépôt. Sans compte Apple ni Google, rien de cela ne peut être testé de bout en bout :
le code est couvert par des tests (signature des jetons, messages, enregistrement, nettoyage des appareils invalides) mais n'a pas encore envoyé de vraie alerte.

## Liens de téléchargement sur le site

Le pied de page du site affiche « App Store : bientôt » et « Google Play : bientôt ». Le jour de la publication, renseigner les deux adresses
publiques dans `shared/mobileApp.ts` (`MOBILE_APP_STORE_URLS`) : chaque bouton devient un lien dès que son adresse est saisie. Seules les adresses
`https://apps.apple.com/…` et `https://play.google.com/…` sont acceptées. Le bloc est masqué dans l'application elle-même.
Après la publication iOS, ajouter aussi la balise `<meta name="apple-itunes-app" content="app-id=…">` pour la bannière native de Safari.
Les boutons actuels sont de simples boutons texte : remplacer par les badges officiels Apple et Google (leurs règles de marque s'appliquent).

## Captures d'écran des fiches

```bash
NODE_PATH=$(npm root -g) node mobile/store/capture.cjs https://www.3mtravelagency.com mobile/store/captures
```

Produit 5 écrans en 1320×2868 (iPhone 6,9") et 5 en 1080×1920 (Android). Le dossier `store/captures/` n'est pas versionné.
Les écrans qui demandent une connexion (suivi de dossier, documents) se prennent à la main avec le compte de démonstration.

## Ne jamais committer

Keystores (`*.jks`, `*.keystore`), `google-services.json`, `GoogleService-Info.plist`, clés `.p8`, certificats `.p12`,
profils `.mobileprovision` : déjà exclus par `mobile/.gitignore`.
