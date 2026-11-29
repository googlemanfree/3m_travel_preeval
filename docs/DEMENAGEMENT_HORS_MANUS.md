# Plan de déménagement hors de Manus

**Règle d'or : rien n'est supprimé ni modifié chez Manus pendant tout le déménagement.** Manus reste en service (même sans crédit de publication, le site publié continue de fonctionner) jusqu'à la bascule validée, et le reste après comme filet de sécurité. Chaque étape ci-dessous ne fait que **copier** ou **ajouter**.

État au 29/11/2026 : une instance de test tourne sur Railway avec sa propre base MySQL 8 (fausses données, tâches automatiques coupées). Elle prouve que l'application démarre et fonctionne hors de Manus avec une base reconstruite depuis le code. Elle ne contient aucune donnée réelle et ne sert pas les fichiers des candidats.

## 1. Ce qui est déjà prêt

| Élément | État |
|---|---|
| Schéma de base reconstructible | `drizzle/baseline/0000_baseline.sql` (170 tables, généré depuis le code, `pnpm db:baseline`). Appliqué sur MySQL 8 : 315/315 instructions. Un test garde le schéma et le fichier synchronisés. |
| Chaîne de migrations historique | **Non rejouable depuis une base vide** (0024 et 0025 créent toutes deux `evisas`). À ne pas utiliser pour reconstruire ; la baseline la remplace pour une base neuve. |
| Instance de test | Railway, branchée sur `main`, `JOBS_ENABLED=off`, compte admin de test par jeton. |
| Stockage de fichiers hors Manus | Pilote S3 prêt (`STORAGE_DRIVER=s3` + `S3_*`), mêmes clés et mêmes adresses `/manus-storage/<clé>`. **Validé de bout en bout sur Railway** : dépôt d'une pièce, ouverture par lien signé, téléchargement, fichier absent = 404, contenu identique octet pour octet. Par défaut (Manus), rien ne change. |
| Copie des fichiers existants | `scripts/copy-storage-to-s3.mts` : dresse la liste des fichiers cités en base (copie de la base), puis les copie en gardant les clés. **Lecture seule côté Manus** ; sans `--apply` il ne copie rien ; reprend où il s'est arrêté. Non testé contre le vrai stockage Manus (pas d'accès d'ici). |
| Contrôle avant publication | `pnpm check:publish` (build sous mémoire limitée, budget de poids, pages dans un vrai navigateur). |
| Interrupteur des tâches automatiques | `JOBS_ENABLED=off` : une seule instance (la production) doit les lancer, sinon les candidats reçoivent les messages en double. |

## 2. Ce qui dépend de Manus et doit être remplacé

Inventaire fait dans le code (`process.env.*` et appels réseau).

| Dépendance | Où | Remplacement nécessaire | Effort |
|---|---|---|---|
| **Stockage des fichiers** (CV, pièces, reçus) : `/manus-storage/<clé>` via l'API « Forge » (`BUILT_IN_FORGE_API_URL/KEY`) | `server/storage.ts`, `server/storageS3.ts`, `server/_core/storageProxy.ts` | **Fait côté code** (pilote S3 opt-in, testé). Reste : choisir le fournisseur (Cloudflare R2, AWS S3, bucket Railway…), y **copier tous les fichiers existants** avec le script ci-dessus (clés identiques), puis régler `STORAGE_DRIVER=s3` et les `S3_*`. À savoir : le navigateur ne peut pas lire directement le stockage après la redirection (CORS) ; le site relaie donc les téléchargements (`?download=1`), y compris pour l'archive ZIP de l'explorateur. | Faible côté code ; copie des fichiers à planifier |
| **Connexion Manus (OAuth)** : `OAUTH_SERVER_URL`, `VITE_APP_ID`, `OWNER_OPEN_ID` | `server/_core/sdk.ts`, `oauth.ts` | Vérifier ce qui en dépend réellement (les administrateurs et candidats ont leur propre connexion par e-mail) ; retirer ou remplacer. | Faible à moyen |
| **API Forge** : LLM, cartes, notifications, transcription vocale, génération d'images, « data API », heartbeat | `server/_core/llm.ts`, `map.ts`, `notification.ts`, `voiceTranscription.ts`, `imageGeneration.ts`, `dataApi.ts`, `heartbeat.ts` | Brancher les fournisseurs directs (OpenAI/Gemini déjà présents dans le code, clés `OPENAI_API_KEY`, `GEMINI_API_KEY`) ou désactiver proprement ce qui n'est pas indispensable. | Moyen |
| **Base de données** | `DATABASE_URL` | MySQL 8 (Railway, PlanetScale, RDS…). Charger la **copie** de la base réelle (voir §3). | Moyen (données) |
| **Domaine** `www.3mtravelagency.com` | DNS | Pointer vers le nouvel hébergeur au moment de la bascule seulement. | Faible, mais c'est l'étape à risque |

Variables à reconfigurer (valeurs à récupérer **vous-même** dans l'interface Manus, ne jamais les coller dans une conversation) :

- **Indispensables** : `DATABASE_URL`, `JWT_SECRET` (garder la même valeur pour ne pas déconnecter les sessions), `SITE_URL` / `PUBLIC_SITE_URL` / `VITE_SITE_URL`, `PORT`.
- **E-mail** : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (et l'authentification SPF/DKIM/DMARC du domaine : l'onglet « Santé des e-mails » la contrôle).
- **WhatsApp** : `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER`.
- **Paiement** : `CINETPAY_SITE_ID`, `CINETPAY_API_KEY` (et l'adresse de rappel enregistrée chez CinetPay : elle doit pointer vers le nouveau domaine à la bascule).
- **Sécurité** : `TURNSTILE_SECRET_KEY`, `ADMIN_2FA_ENFORCEMENT`, `CRON_SECRET`.
- **IA et recherche** : `OPENAI_API_KEY`, `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`, `SERPAPI_KEY`, `SEARCHAPI_KEY`, variables `BILAN_AUTO_*`.
- **Connexion Google** (si utilisée) : `VITE_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **Tâches automatiques** : `JOBS_ENABLED` (voir §4), `*_AUTO` (relances, rapport du lundi `WEEKLY_REPORT_AUTO`).

## 3. Étapes (aucune ne supprime quoi que ce soit chez Manus)

1. **Sauvegarde complète** (lecture seule) : export de la base Manus (dump SQL) et copie de tous les fichiers du stockage. Vérifier le nombre de lignes par table et le nombre de fichiers. Conserver ces copies hors de Manus ET hors de Railway.
2. **Base de répétition** : charger le dump dans une base **neuve** (pas celle de Manus), la comparer table par table à la sauvegarde. Les migrations du dump existant ne sont pas rejouées : on charge les données, pas le schéma historique. Si le schéma du dump diffère de `schema.ts` (la production a pu être construite autrement), lister les écarts avant d'aller plus loin.
3. **Stockage** : créer le stockage compatible S3, y copier **tous** les fichiers en gardant les clés identiques (`scripts/copy-storage-to-s3.mts`, d'abord sans `--apply` pour voir la liste), puis tester l'ouverture, le téléchargement et le dépôt d'un fichier sur l'instance de répétition.
4. **Répétition générale** : instance « pré-production » (hébergeur cible) branchée sur la base de répétition + le nouveau stockage, `JOBS_ENABLED=off`. Dérouler `pnpm check:publish`, puis les parcours réels : inscription, activation, ouverture d'un dossier par l'agence (mot de passe provisoire), dépôt et téléchargement d'une pièce, explorateur ZIP, bilan, protocole, paiement en bac à sable.
5. **Fenêtre de bascule** (un soir, trafic faible) : geler les écritures sur Manus (annonce « maintenance »), refaire un dump final, le recharger, `JOBS_ENABLED=on` sur la **seule** nouvelle instance, pointer le domaine, vérifier, annoncer la fin de la maintenance.
6. **Après la bascule** : surveiller 48 h (journaux, e-mails en échec, paiements). **Manus est laissé tel quel** (sans tâches automatiques si possible) comme retour arrière.

## 4. Deux instances en même temps : règles

- Une base **partagée** permet aux deux sites de montrer les mêmes données, mais **un seul** doit avoir `JOBS_ENABLED` actif (relances, e-mails, rapport du lundi), et il faut un stockage de fichiers commun.
- Deux bases **séparées** divergent : tout ce qui s'écrit d'un côté n'existe pas de l'autre. Acceptable pour tester, pas pour servir de vrais candidats.
- Un domaine ne pointe que vers un site à la fois ; une adresse à part (ex. `app.3mtravelagency.com`) permet de comparer.

## 5. Retour arrière

Tant que le domaine ne pointe pas vers le nouvel hébergeur, le retour arrière est de ne rien faire. Après la bascule : repointer le DNS vers Manus (TTL court prévu à l'avance, 5 minutes) ; les données saisies pendant la période sur la nouvelle base devront être rejouées sur Manus, d'où la fenêtre de bascule courte et le gel des écritures.

## 6. Ce qui reste à décider (par vous)

- Le fournisseur de base (MySQL 8) et de stockage de fichiers, et leur coût mensuel face aux crédits Manus.
- Si la connexion Manus (OAuth) est réellement utilisée par quelqu'un.
- La date de la fenêtre de bascule.

## 7. Votre part (ce que je ne peux pas faire à votre place)

Je n'ai aucun accès à la base ni au stockage de Manus : c'est voulu, et c'est ce qui garantit que je ne peux rien y casser. Les trois choses ci-dessous viennent donc de vous.

1. **Récupérer l'adresse de connexion de la base** dans l'interface Manus (section « Base de données », informations de connexion). Si Manus n'en propose pas pour l'extérieur, demandez à leur assistance un export complet de la base : c'est le point qui décide de la suite. Ne collez jamais cette adresse dans une conversation.
2. **Lancer la sauvegarde** (lecture seule, depuis un ordinateur qui a le client MySQL) :

   ```bash
   DATABASE_URL='mysql://utilisateur:motdepasse@hôte:port/base' bash scripts/backup-database.sh
   ```

   Le script écrit le dump compressé, son empreinte (`.sha256`) et le nombre de lignes par table (`.comptes.txt`). Il ne modifie rien dans la base (testé avec un compte qui n'a que le droit de lecture). Gardez les fichiers sur au moins deux supports, hors de Manus et hors de Railway.
3. **Choisir** le fournisseur MySQL et le stockage de fichiers (voir §6), et la date de bascule.

Une fois la sauvegarde faite, la suite (base de répétition, copie des fichiers, répétition générale) peut être dirigée par moi en vous demandant seulement une validation avant la bascule finale.
