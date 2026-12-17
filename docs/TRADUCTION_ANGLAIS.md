# Traduction du site en anglais

## Le problème

Quand un visiteur choisit l'anglais, beaucoup de phrases restaient en français : la plupart des pages sont rédigées en français sans appel à `t(fr, en)`. Mesure du 2026-11-24 (223 pages françaises ouvertes avec l'anglais choisi) : **56 % des mots visibles étaient encore en français** (263 000 sur 466 000), dont 195 000 dans les 116 pages de procédures.

## Le mécanisme

`client/src/i18n/domTranslator.ts` remplace, quand l'anglais est choisi, chaque texte français affiché par sa traduction du dictionnaire `client/src/i18n/frToEn.json` :

- il s'applique au texte visible et aux attributs `placeholder`, `aria-label`, `title`, `alt` ;
- il suit le contenu qui arrive plus tard (routes chargées à la demande, données reçues) ;
- il ne devine jamais : une chaîne absente du dictionnaire reste en français ;
- il garde le texte d'origine : repasser en français le restitue ;
- il ne touche ni aux champs de saisie, ni au code, ni aux zones `data-no-translate`, ni à l'administration (`/admin`, qui reste en français) ;
- le dictionnaire n'est chargé qu'en anglais ; les dates (« 27 octobre 2026 ») sont mises en forme anglaise (« October 27, 2026 ») ; une chaîne avec `{date}` sert de modèle.

Le mécanisme `t(fr, en)` existant reste la bonne méthode pour tout nouveau texte : le dictionnaire sert aux textes déjà écrits.

## Ajouter des traductions

1. Les chaînes à traduire sont celles qui restent en français : `node scripts/i18n/measure-french.cjs <site> <pages>` les liste.
2. Un lot = deux fichiers dans `scripts/i18n/batches/` : `NNN.fr.json` (les chaînes françaises, exactement comme le site les affiche, espaces simplifiés) et `NNN.en.json` (les traductions, dans le même ordre).
3. `npx tsx scripts/i18n/build-dictionary.mts` assemble `client/src/i18n/frToEn.json` (refuse un lot mal aligné, une traduction vide ou un doublon contradictoire).
4. Les tests (`server/i18nDictionary.test.ts`) vérifient l'alignement, les clés normalisées, les emplacements `{date}` et l'absence de « traduction » encore française.

## Phrases-modèles

Une chaîne qui ne figure pas telle quelle au dictionnaire est ramenée à un modèle avant la recherche : une date devient `{date}`, une valeur entre « » devient `«{q}»` (avec « jours », « mois », « ans »… traduits), un nom de pays du site devient `{c}` (liste `COUNTRIES_FR_EN` dans `domTranslator.ts`). Exemple : « Autres procédures pour Allemagne » → « Other procedures for Germany » grâce à l'entrée « Autres procédures pour {c} ».

## Avancement

Lots 1 à 19 : plus de 3 500 chaînes et des phrases composées. Les lots 1 à 7 couvrent les textes les plus répétés (étapes des procédures, listes de pièces, e-Visa, mises en garde, protocole d’ouverture, FAQ de sécurité, présentations de pays, questions de la calculatrice CRS). Les lots 8 à 11 couvrent les pages publiques les plus vues en entier : accueil, services, tarifs, à propos, contact, FAQ, vérifier une agence, paiement, Canada et calculatrice CRS, vols, 3M Solutions, Schengen, études, travail, CNI et passeport, conformité des documents, parcours. Le lot 12 couvre les chaînes partagées entre plusieurs pages de procédures et d’e-Visa, les résumés des guides pays et les mentions par pays (Arabie Saoudite, Corée du Sud, Japon, Émirats). Le lot 13 couvre le parcours en huit étapes, les destinations, les e-Visa (questions et pièges), la consultation, l’assurance voyage, les demandes d’hébergement, les guides et le glossaire, les mentions légales et le programme ambassadeur. Le lot 14 couvre la traduction de documents, le programme ambassadeur, l’accès employeur et agences de placement, les avis, la formation, la liste de pièces et les fiches e-Visa. Le lot 15 couvre les conditions d’utilisation, la politique de confidentialité, les mentions légales, les outils (budget, orientation), la page ressources et sources officielles, les nouveautés, les étapes France et Canada, et les pages du blog d’études (Allemagne, Australie, Belgique, Canada, États-Unis, France, Irlande). Les extraits tronqués de PDF de guides (texte coupé en cours de phrase) ne sont volontairement pas traduits : ils seront refaits depuis les pages sources. Il reste environ 1 500 chaînes uniques, surtout propres à une seule page : procédures par pays, e-Visa par pays, blog, guides.

### Lots 16 à 18 et traductions composées
- **Lot 16** : les étapes de base de chaque procédure (travail, études, visite, regroupement familial, résidence, e-Visa), les évaluations réalisées par l'agence (équivalence du diplôme, évaluation des diplômes), les descriptions des grilles de pièces par pays et de l'espace Schengen, la carte d'avancement et la carte d'évaluations de l'espace candidat, la page de choix du mot de passe, et les gabarits « Pièce du parcours « … » (pays · procédure). ».
- **Lot 17** : les pièces et descriptions communes aux grilles par pays (passeport, photo, ressources, attaches…).
- **Lot 18** : la page « Vérifiez votre e-mail » (correction d'adresse, code WhatsApp), la capture du portrait, les messages d'inscription et du formulaire d'évaluation.
- **Lot 19** : les guides de procédures par pays les plus répétés (étapes, pièces, frais et liens à consulter pour le travail, les études et les visites ; e-Visa), les titres de rubriques des guides, et les gabarits « Besoin d'aide sur {c}? », « Pourquoi choisir {c}? », « Visa {c} — Travail / Études / Visiteur » et « Vérifié le {date} » (y compris les dates numériques 14/10/2026). Relevé du 2026-11-29 sur 225 pages : 7 % de mots encore en français (28 000 sur 416 000) ; il reste environ 1 300 textes uniques à traduire, surtout des étapes de guides pays qui n'apparaissent qu'une fois, et les témoignages (propos de clients, volontairement non traduits).
- **Phrases composées** : une valeur entre « » qui est elle-même une chaîne du dictionnaire (libellé d'étape ou de pièce) est traduite par son entrée ; une chaîne faite de plusieurs phrases connues se traduit phrase par phrase (explication + « Source officielle : <nom> (à confirmer avant dépôt). »), seulement si CHAQUE phrase est connue : jamais de traduction partielle.
- **Lots 20 et 21** : les pièces des grilles de huit pays (Allemagne, France, Italie, Australie, Nouvelle-Zélande, Qatar, Türkiye, Maroc) ; les accroches des 53 guides par pays, les titres « Visa de travail / d'études / visiteur pour … » et les résumés opérationnels de guide (traduits par règle : type de visa et pays par règle, accroche par le dictionnaire, jamais de traduction partielle) ; des phrases-modèles par pays (« Émirats Arabes Unis », « Arabie Saoudite » avec majuscule) ; les paragraphes génériques des guides (apostille, arrivée, budget, calendrier). Mesure du 2026-11-29 sur la version en ligne : 22 345 mots français sur 415 797 (5 %), dont 6 752 sont déjà traduits dans la version du dépôt ; les 1 190 textes restants sont surtout des fiches pays rédigées longuement (à traduire par lots suivants).
- **Lot 23 et 24** : descriptions touristiques et présentations d'emploi par pays, conseils de préparation (budget, calendrier, légalisation, arrivée), textes de présentation de l'agence et de 3M Solutions, phrases-modèles par pays (pièces selon le dispositif, formalités locales) ; les liens « Consulter : <page officielle> » gardent le titre de la source (nom propre) et ne traduisent que le verbe. Mesure du 2026-11-29 sur l'instance de test (dernier code) : 13 506 mots français sur 411 795 (3 %), dont 2 479 sont traités par ce lot.
- **Mesure complète** : `DUMP_JSON=/tmp/restant.json node scripts/i18n/measure-french.cjs --sitemap <site>` écrit tous les textes encore en français (avec leur nombre d'occurrences) pour préparer le lot suivant.

### Lot 32 (2026-12-08) : vols, contact, FAQ, inscription, procédures
Mesure en production : les titres principaux de `/flights`, `/contact`, `/faq`, `/register` et `/procedures` restaient en français en mode anglais, ainsi que la plupart de leurs libellés (champs, boutons, cartes de corridors, en-tête et pied de page communs). Le lot 32 ajoute 369 chaînes et phrases-modèles (« Préparer une évaluation Travail pour {c} », « 3M TRAVEL AGENCY — {c} »).
Pour repérer ce que `measure-french.cjs` ne voit pas (titres courts sans mot français courant), comparer le texte de la page en français et en anglais : tout nœud identique et qui n'est ni un nom propre ni un identifiant est une chaîne absente du dictionnaire.


### Lots 33 à 35 (2026-12-10) : formulaire d'évaluation, fiches anglaises de toutes les procédures
Chaque fiche procédure publique a désormais sa version anglaise `/en/procedures/<pays>-<type>` (shared/englishProcedurePages.ts, client/src/lib/englishProcedures.ts), avec balises hreflang croisées et entrée dans le plan du site ; l'évaluation gratuite existe en anglais (`/en/free-assessment`).
- **Lot 33** : le formulaire d'évaluation (étapes, champs, messages, récapitulatif, choix du projet, catalogue des pièces à préparer). Les questions propres à chaque pays et programme (shared/dynamicForm, environ 800 textes) restent à traduire dans un lot suivant.
- **Lot 34** : les textes restants des fiches procédures vues en anglais (points forts, présentations de pays, légendes et crédits de photos, pièces des e-Visa). Relevé de contrôle sur un échantillon de 16 fiches : plus aucun texte français hors noms propres et liens « Version française ».
- **Lot 35** : six chaînes présentes dans frToEn.json sans lot source (ajoutées à la main auparavant), reprises pour que `build-dictionary.mts` ne les perde plus.

### Lot 36 (2026-12-11) : questions du formulaire d'évaluation par pays, visa et domaine
Le formulaire d'évaluation dynamique (`shared/dynamicForm`) recompose ses questions selon le pays (196), le type de projet, le visa ou programme et le domaine. Ces textes restaient en français sur `/en/free-assessment`. Le lot 36 ajoute 1 302 chaînes : les questions, aides, exemples et choix de chaque programme et domaine, les questions propres à un pays (Canada, Royaume-Uni, États-Unis, Australie, Nouvelle-Zélande, Golfe, espace Schengen), le calculateur CRS, les 196 noms de pays (anglais standard, avec les noms déjà utilisés par le site : Türkiye, DR Congo, Czech Republic…), les titres « Langues — … en priorité » et « Niveau en … » pour chaque langue, et les pièces à préparer. Les noms de tests de langue (Goethe, TestDaF, DELE…) restent des noms propres.
- `shared/dynamicForm/displayedStrings.ts` liste tout ce que le formulaire peut afficher ; `server/dynamicFormEnglish.test.ts` échoue si une question ajoutée n'a pas de traduction ; `npx tsx scripts/i18n/dynamic-form-missing.mts` liste les chaînes à mettre dans le lot suivant.
- Les questions ajoutées ou renommées depuis l'administration (règles du formulaire) sont saisies librement : elles restent dans la langue où elles ont été écrites.
- L'annonce « Formulaire adapté à votre choix : … » est donnée en anglais par le composant (nombre de questions ajoutées ou retirées, sans les titres de sections).

### Lot 38 (2026-12-17) : dernières phrases françaises relevées sur la production
Mesure du 17 décembre 2026 sur 20 pages : 96 % du texte déjà traduit ; les 29 phrases françaises restantes (hors avis clients, volontairement laissés dans leur langue d'origine) sont reprises dans `scripts/i18n/batches/038.*.json`.
- Textes découpés par la mise en page (gras, liens, nombres) : le traducteur travaille nœud par nœud, donc « Un accompagnement, », « pays listés », « Étape », « sur », « Détail juridique : », « Honoraires d’agence indicatifs : » et les montants en FCFA sont des entrées séparées.
- Questions e-Visa et études propres à un pays : phrases-modèles avec `{c}` (« Questions sur l’e-Visa {c} », etc.). Madagascar a été ajouté à `COUNTRIES_FR_EN` : le même modèle sert désormais tous les pays de cette liste.
- Page publique `/supprimer-mon-compte` (série 23) entièrement traduite, y compris l'état « Demande reçue » ; page 404 et piliers de confiance de l'accueil.
- `server/anglaisComplet24.regression.test.ts` échoue si une de ces phrases revient en français.
- Reste à traduire : la fiche dédiée `/procedures/luxembourg` (environ 200 phrases : sources officielles, alertes de fraude ADEM, FAQ), mesurée le même jour.

### Lot 39 (2026-12-17) : fiche dédiée Luxembourg
La fiche `/procedures/luxembourg` (marché prioritaire : procédure officielle, alertes de fraude ADEM, protocoles, tarifs, clauses, offres, FAQ) était à 62 % en français en mode anglais. Le lot 039 (`scripts/i18n/batches/039.*.json`, environ 450 entrées) la ramène à 0 %.
- Le relevé s'est fait nœud de texte par nœud de texte (et non par bloc visible) : les libellés en gras (« Concrètement : », « Vigilance : »), les cellules de tableaux et les nombres sont des entrées séparées. Méthode : comparer les nœuds de la page en français et en anglais ; ceux qui restent identiques ne sont traduits par rien.
- Montants en francs CFA et en euros mis à l'anglaise (`2 300 000 FCFA` → `2,300,000 FCFA`) ; dates de la page traduites par la règle `{date}` (entrée `"{date}": "{date}"`, qui fait traduire toute date isolée « 7 octobre 2026 »).
- `server/anglaisLuxembourg29.regression.test.ts` échoue si une alerte de fraude, une règle de date ou un montant revient en français.
