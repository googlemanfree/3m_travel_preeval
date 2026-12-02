# Maquette — simulateurs d'éligibilité par pays (série 6, point 1) — À VALIDER avant tout développement

> Rien de ce document n'est développé ni publié. Il décrit l'écran et les règles proposés ; vous validez, ajustez ou refusez.

## Ce qui existe
Un simulateur pour le Canada (score CRS) et la page de pré-évaluation en 3 questions. Aucun simulateur pour l'Allemagne, le Luxembourg, la Belgique ni le Portugal.

## Principe (vos règles)
- Le résultat s'appelle toujours **« pistes possibles, à confirmer avec un conseiller »**. Jamais « éligible », « refusé », « garanti ».
- Chaque seuil ou montant vient d'une **table** : valeur, **date de vérification**, **source officielle** (lien). Si la date a plus de 6 mois, un avertissement « à reconfirmer » s'affiche à côté.
- Calcul sur l'appareil du visiteur : rien n'est envoyé ni enregistré sans son accord.
- Aucune promesse de visa, d'emploi, d'admission ni de délai.

## Écran (identique pour les 4 pays)
1. **En-tête** : « Simulateur — Allemagne » + phrase « Ce simulateur donne des pistes, pas une décision. »
2. **Choix du parcours** (boutons) :
   - Allemagne : Carte bleue européenne · Carte des opportunités (Chancenkarte) · Autre parcours.
   - Luxembourg : Travailleur salarié · Travailleur hautement qualifié · Autre.
   - Belgique : Permis unique (travail) · Travailleur hautement qualifié · Autre.
   - Portugal : Visa de recherche d'emploi qualifié · Contrat de travail · Autre.
3. **5 à 7 questions** par parcours (diplôme, expérience, langue, offre d'emploi ou revenu prévu, nationalité, âge si nécessaire).
4. **Résultat** en trois blocs :
   - « Pistes à examiner » (liste courte, sans mot « éligible »).
   - « Ce qui manque ou à vérifier » (par exemple : reconnaissance du diplôme, niveau de langue, offre à seuil de salaire).
   - « À confirmer avec un conseiller » + bouton « Prendre rendez-vous » et lien vers la source officielle avec sa date de vérification.
5. **Pied** : « Seuils vérifiés le [date] — source : [lien]. Au-delà de 6 mois : à reconfirmer. »

## Table des seuils (à remplir depuis les sites officiels, jamais de mémoire)
| Pays | Parcours | Critère | Valeur | Vérifié le | Source officielle |
|---|---|---|---|---|---|
| Allemagne | Carte bleue UE | Seuil de salaire annuel brut (général / métiers en pénurie) | à relever | à dater | site officiel allemand |
| Allemagne | Carte des opportunités | Système de points, niveau de langue | à relever | à dater | site officiel allemand |
| Luxembourg | Travailleur hautement qualifié | Seuil de salaire | à relever | à dater | Guichet.lu |
| Belgique | Permis unique / hautement qualifié | Seuil de rémunération (selon la région) | à relever | à dater | sites régionaux officiels |
| Portugal | Recherche d'emploi qualifié / contrat | Conditions et montants | à relever | à dater | portail officiel portugais |

Les seuils changent chaque année : la table porte une date par ligne, et le simulateur n'affiche aucun montant sans date ni source.

## Ce que je ferai après votre accord
1. Relever chaque ligne de la table sur le site officiel, avec lien et date du jour.
2. Construire un écran commun, les questions par parcours et le test « aucun mot interdit » (éligible, refusé, garanti…).
3. Vous montrer le résultat sur l'instance de test avant toute publication.

## Questions pour vous
- Quels parcours garder par pays (liste ci-dessus : à valider) ?
- Souhaitez-vous l'anglais en même temps que le français ?
- Le bouton « Prendre rendez-vous » mène-t-il à la consultation gratuite existante ?
