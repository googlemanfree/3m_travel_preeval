# Publier l'application sur Google Play et l'App Store

Tout se fait depuis GitHub (onglet **Actions → mobile-release → Run workflow**) une fois les secrets posés.
**Ne collez jamais une clé ou un mot de passe dans une conversation ou dans le dépôt** : seulement dans *Settings → Secrets and variables → Actions → New repository secret*.

Numéro de version : choisi au lancement (ex. `1.0.0`). Le numéro de build est automatique (numéro d'exécution du workflow), il croît à chaque lancement, comme l'exigent les deux magasins.

## 1. Android (Google Play)

### Voie rapide : une seule commande (recommandée)
Sur votre ordinateur, avec Java et [GitHub CLI](https://cli.github.com) installés, après `gh auth login` :
```bash
curl -fsSL -o setup-android-signing.sh https://raw.githubusercontent.com/googlemanfree/3m_travel_preeval/main/mobile/scripts/setup-android-signing.sh
less setup-android-signing.sh      # relisez-le avant de l'exécuter (q pour quitter)
bash setup-android-signing.sh
```
Le script crée la clé avec un mot de passe aléatoire, vérifie qu'elle s'ouvre, l'enregistre dans `~/3m-cles-android/` (droits privés),
puis pose les 4 secrets GitHub. Rien ne s'affiche à l'écran, et il refuse d'écraser une clé existante.
**Copiez ensuite le dossier `~/3m-cles-android/` dans votre gestionnaire de mots de passe et sur une clé USB.**
Les étapes 1.1 et 1.2 ci-dessous font la même chose à la main.

### 1.1 Créer la clé de signature (une seule fois, sur votre ordinateur)
```bash
keytool -genkeypair -v -keystore 3m-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```
Choisissez un mot de passe solide (le même pour la clé et le fichier si on vous le propose), puis **sauvegardez `3m-upload.jks` et le mot de passe à deux endroits sûrs, hors du dépôt** (gestionnaire de mots de passe + clé USB). Activez **Play App Signing** dans Play Console : Google garde la vraie clé, celle-ci n'est qu'une clé d'envoi, remplaçable en cas de perte.

### 1.2 Poser les secrets GitHub
Encodez la clé en texte :
```bash
base64 -w0 3m-upload.jks      # Linux
base64 -i 3m-upload.jks | tr -d '\n'   # Mac
```
| Secret GitHub | Valeur |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | le texte produit ci-dessus |
| `ANDROID_KEYSTORE_PASSWORD` | mot de passe du fichier `.jks` |
| `ANDROID_KEY_ALIAS` | `upload` |
| `ANDROID_KEY_PASSWORD` | mot de passe de la clé |
| `GOOGLE_SERVICES_JSON_BASE64` *(facultatif, pour les notifications)* | `google-services.json` de votre projet Firebase, encodé comme ci-dessus |

### 1.3 Fabriquer et déposer
1. Lancez **mobile-release** avec la plateforme `android`. Récupérez l'AAB dans les *Artifacts* de l'exécution.
2. Play Console → **Créer une application** → nom « 3M Travel Agency », langue par défaut français, application gratuite.
3. **Test interne** → Créer une version → déposez l'AAB. *Le premier dépôt se fait obligatoirement à la main.*
4. Remplissez les rubriques « Contenu de l'application » avec `mobile/store/FICHES_MAGASINS.md` :
   - politique de confidentialité : `https://www.3mtravelagency.com/politique-confidentialite`
   - **suppression de compte** : `https://www.3mtravelagency.com/supprimer-mon-compte`
   - sécurité des données, classification du contenu, public cible, catégorie « Voyages et infos locales ».
5. Compte Google Play **personnel** (créé après le 13 novembre 2023) : un **test fermé** est obligatoire avant la production, voir la section 1.5 ci-dessous.

### 1.5 Compte personnel : le test fermé de 14 jours (règle Google, vérifiée sur la page officielle le 17 décembre 2026)
Pour un compte personnel créé après le 13 novembre 2023, Google exige, **avant de demander l'accès à la production**, un test fermé avec **au moins 12 testeurs inscrits en continu pendant les 14 jours précédant la demande**. Un testeur qui se désinscrit puis se réinscrit fait repartir son compteur : les 14 jours doivent être consécutifs.

1. Play Console → **Tests → Test fermé → Créer une version** : déposez l'AAB (étape 1.3) et lancez la version.
2. **Testeurs** : créez une liste d'adresses Google (Gmail ou compte Google Workspace) de 15 à 20 personnes, pour garder de la marge si quelques-unes se désinscrivent. Équipe, clients de confiance, proches. Un testeur doit avoir un téléphone Android.
3. Envoyez-leur le **lien d'inscription** du test fermé (Play Console → Test fermé → Testeurs → « Copier le lien »). Chacun l'ouvre avec son compte Google, clique **« Devenir testeur »**, puis installe l'application depuis Google Play. Il doit **rester inscrit 14 jours**.
4. Demandez-leur d'ouvrir l'application de temps en temps pendant ces 14 jours (Google pose des questions sur l'activité du test au moment de la demande).
5. Jour 14 ou plus, avec au moins 12 testeurs toujours inscrits : Play Console → **Tableau de bord → Demander l'accès à la production**, et répondez aux questions sur votre test.
6. Si Google refuse la première demande, la console indique quoi corriger et de continuer le test ; ce n'est pas définitif.

Message prêt à envoyer aux testeurs (WhatsApp ou e-mail) :

> Bonjour, 3M Travel Agency lance son application Android et a besoin de 12 testeurs pendant 14 jours, c'est une obligation de Google avant la mise en ligne. Voici ce qu'il faut faire, ça prend 2 minutes : 1) ouvrez ce lien depuis votre téléphone Android, connecté avec votre compte Google : [LIEN]. 2) Touchez « Devenir testeur ». 3) Installez l'application depuis Google Play. 4) Gardez-la installée et ouvrez-la de temps en temps pendant 14 jours. Ne vous désinscrivez pas du test avant la fin, sinon le compteur repart de zéro. Merci !

Suivi : tenez un tableau avec le nom, l'adresse Google, la date d'inscription et la date de fin de chaque testeur. Le premier jour où 12 testeurs auront 14 jours consécutifs est la date de la demande de production.

**Alternative** : un compte Google Play **organisation** vérifié (numéro D-U-N-S) n'a pas cette obligation, mais un compte personnel ne se convertit pas : il faudrait en créer un nouveau (25 $) et passer sa vérification. Pour un lancement rapide, le test fermé est en général plus court.

### 1.4 Notifications de suivi (facultatif)
Projet Firebase → ajouter une application Android `com.mtravelagency.app` → télécharger `google-services.json` (secret ci-dessus). Côté serveur (variables d'environnement de Manus) : `FCM_SERVICE_ACCOUNT_JSON` (compte de service du projet Firebase). Sans cela l'application fonctionne, sans alertes.

## 2. iPhone (App Store / TestFlight)

### 2.1 Préparer le compte Apple (une seule fois)
1. developer.apple.com → *Certificates, Identifiers & Profiles → Identifiers → +* → **App IDs → App** : identifiant explicite `com.mtravelagency.app`, cochez la capacité **Push Notifications**.
2. App Store Connect → **Apps → +  Nouvelle app** : plateforme iOS, nom « 3M Travel Agency », langue principale français, identifiant `com.mtravelagency.app`, SKU libre (ex. `3m-travel-agency`).
3. App Store Connect → **Utilisateurs et accès → Intégrations → API App Store Connect → Clés d'équipe → +** : rôle **App Manager** (ou Admin). **Téléchargez le fichier `.p8` tout de suite (une seule fois possible)** et notez l'*ID de clé* et l'*ID de l'émetteur*.
4. Votre **Team ID** : developer.apple.com → *Compte → Informations d'adhésion*.

### 2.2 Poser les secrets GitHub
| Secret GitHub | Valeur |
|---|---|
| `APPLE_API_KEY_P8` | le contenu complet du fichier `.p8` (lignes `BEGIN`/`END` comprises) |
| `APPLE_API_KEY_ID` | ID de clé |
| `APPLE_API_ISSUER_ID` | ID de l'émetteur |
| `APPLE_TEAM_ID` | Team ID |

### 2.3 Envoyer à TestFlight
Lancez **mobile-release** avec la plateforme `ios`. Après environ 10 à 30 minutes de traitement par Apple, la version apparaît dans App Store Connect → TestFlight. Ajoutez des testeurs internes, essayez l'application sur un vrai iPhone, puis **Soumettre pour examen** avec les notes du relecteur de `mobile/store/FICHES_MAGASINS.md` (point décisif face à la règle 4.2) et un **compte de démonstration** (à créer côté site, avec un dossier d'exemple).

### 2.4 Notifications de suivi (facultatif)
App Store Connect / developer.apple.com → *Keys → +* → cochez **Apple Push Notifications service (APNs)** (clé différente de celle de l'API). Variables d'environnement de Manus : `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID` (et `APNS_BUNDLE_ID` seulement si l'identifiant change).

## 3. Une fois les applications en ligne
Envoyez-moi les deux adresses (App Store et Google Play) : je les saisis dans `shared/mobileApp.ts` et les boutons « bientôt » du pied de page deviennent de vrais liens de téléchargement.

## Limites connues
- Le fichier Android signé est testé ici de bout en bout (clé de test, version et signature vérifiées). L'envoi iPhone a besoin d'un Mac et de votre compte Apple : il n'a pas pu être exécuté avant votre premier lancement. Si l'exécution échoue, envoyez le journal du workflow : l'ajustement est généralement une capacité manquante sur l'identifiant ou le rôle de la clé API.
- Une clé perdue ou divulguée se remplace : clé d'envoi Android via Play Console (« Réinitialiser la clé d'envoi »), clé API Apple en la révoquant dans App Store Connect puis en en créant une nouvelle.

## Lien de téléchargement direct de l'APK (en attendant Google Play)

Le pied de page du site propose aux visiteurs sur téléphone Android un téléchargement direct de l'application, tant que l'adresse
Google Play n'est pas renseignée dans `shared/mobileApp.ts` (dès qu'elle l'est, le bouton devient « Disponible sur Google Play »).

Pour remplacer l'APK proposé par une nouvelle version :

```bash
gh run download <numéro-du-run-mobile-build> -n 3m-travel-agency-android-debug -D /tmp/apk
node scripts/update-android-apk.mjs /tmp/apk/app-debug.apk 1.1
```

Le script copie le fichier dans `client/public/telechargements/`, puis recalcule la taille et l'empreinte SHA-256 affichées sur le site.
Un test échoue si le fichier et ces valeurs divergent. Limites : cet APK de test est signé avec une clé de débogage différente à chaque
construction CI, donc une mise à jour demande de désinstaller l'ancienne version d'abord ; l'APK signé de `mobile-release` n'a pas
cette limite.

## Lien public TestFlight sur le site (iPhone)

Un iPhone ne peut pas installer de fichier directement : il faut TestFlight ou l'App Store. En attendant, le site guide déjà les
visiteurs iPhone vers « Sur l'écran d'accueil » (le site s'ouvre alors comme une application, sans alertes ni appareil photo natif).

Pour proposer aussi la vraie application en test :
1. Lancer `mobile-release` en `ios` (secrets Apple déjà posés, voir la section iPhone) et attendre que la version apparaisse dans TestFlight.
2. App Store Connect, TestFlight, créer un groupe de testeurs externes, activer **Lien public** (limite de testeurs au choix).
   La première version doit passer l'examen bêta d'Apple (en général un jour ou deux) avant que le lien fonctionne.
3. Coller `https://testflight.apple.com/join/<code>` dans `TESTFLIGHT_URL` de `shared/mobileApp.ts`, fusionner, faire publier.

Le bouton « Tester sur iPhone (TestFlight) » apparaît alors au-dessus du mode d'emploi pour les visiteurs sur iPhone. Quand la
fiche App Store est publiée, renseigner `MOBILE_APP_STORE_URLS.ios` : le bouton « Télécharger sur l'App Store » remplace le tout.
