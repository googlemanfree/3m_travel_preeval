# Publier l'application sur Google Play et l'App Store

Tout se fait depuis GitHub (onglet **Actions → mobile-release → Run workflow**) une fois les secrets posés.
**Ne collez jamais une clé ou un mot de passe dans une conversation ou dans le dépôt** : seulement dans *Settings → Secrets and variables → Actions → New repository secret*.

Numéro de version : choisi au lancement (ex. `1.0.0`). Le numéro de build est automatique (numéro d'exécution du workflow), il croît à chaque lancement, comme l'exigent les deux magasins.

## 1. Android (Google Play)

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
5. Un compte Google Play **personnel** récent doit d'abord passer par un test fermé (en général 12 testeurs pendant 14 jours) avant la production ; un compte **organisation** vérifié peut publier directement.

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
