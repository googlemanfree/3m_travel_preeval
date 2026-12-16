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

| Étape | Qui | Détail |
|---|---|---|
| Compte **Apple Developer** | l'agence | 99 $/an, au nom de l'entreprise (numéro D-U-N-S requis) |
| Compte **Google Play Console** | l'agence | 25 $ une fois ; un compte organisation doit vérifier l'entreprise |
| Signature Android | l'agence | créer un keystore, le sauvegarder hors dépôt, activer Play App Signing |
| Fiches des magasins | l'agence | description FR/EN, captures d'écran, catégorie « Voyages », contact support |
| Politique de confidentialité | déjà en ligne | `/politique-confidentialite` à saisir dans les deux consoles |
| Suppression de compte | à finaliser | Apple et Google exigent un moyen de demander la suppression depuis l'application ; la carte « Mes données » du compte le propose, à rendre visible sans connexion pour Google Play |
| Déclarations de confidentialité | l'agence | données collectées : identité, passeport, documents, coordonnées |

### Règle Apple 4.2 (point de vigilance)

Apple refuse les applications qui ne sont qu'un site dans un cadre. Les atouts à mettre en avant dans la fiche
et les notes de revue : connexion à un espace client personnel, dépôt de documents par photo, suivi de dossier avec
notifications. **Les notifications poussées natives sont donc la priorité de la version 1.1** :

1. Android : créer un projet Firebase, déposer `google-services.json` dans `android/app/` (ignoré par git).
2. iOS : créer une clé APNs (`.p8`) dans le compte Apple Developer et activer la capacité *Push Notifications*.
3. Serveur : enregistrer le jeton d'appareil de chaque utilisateur et envoyer l'alerte quand l'étape d'un dossier change.
   Rien de cela n'existe encore côté serveur.

Sans cette étape, l'application est utilisable mais le risque de refus Apple est réel.

## Ne jamais committer

Keystores (`*.jks`, `*.keystore`), `google-services.json`, `GoogleService-Info.plist`, clés `.p8`, certificats `.p12`,
profils `.mobileprovision` : déjà exclus par `mobile/.gitignore`.
