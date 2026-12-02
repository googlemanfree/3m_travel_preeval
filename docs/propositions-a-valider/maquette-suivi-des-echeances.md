# Maquette — suivi des échéances du candidat (série 6, point 2) — À VALIDER avant tout développement

> Rien de ce document n'est développé ni publié. Vous validez, ajustez ou refusez.

## Ce qui existe aujourd'hui
- Validité du passeport : alerte côté équipe (passeport expiré ou valable moins de 6 mois), à partir de la date lue sur la pièce.
- Échéances de procédure : un tableau des délais de dossier existe côté équipe (le rapport hebdomadaire compte les échéances dépassées).
- Rendez-vous de consultation : créneaux, rappel WhatsApp en brouillon, agenda de l'équipe.
- Il n'existe PAS : visa (date de fin de validité), tests de langue (date de l'examen, validité du résultat), rendez-vous consulaire, date limite de candidature d'un établissement, vue pour le candidat.

## Ce que le candidat verrait (espace candidat, rubrique « Mes échéances »)
| Échéance | Origine de la date | Rappel proposé |
|---|---|---|
| Passeport : fin de validité | lue sur la pièce, confirmée par un conseiller | 6 mois, 3 mois, 1 mois avant |
| Visa / titre : fin de validité | saisie par le conseiller après réception | 90, 30, 7 jours avant |
| Test de langue : date d'examen | saisie par le candidat ou le conseiller | 14 jours et 2 jours avant |
| Test de langue : fin de validité du résultat | saisie avec la date du résultat | 60 et 14 jours avant |
| Rendez-vous consulaire / biométrie | saisi par le candidat ou le conseiller | 7 jours et 1 jour avant |
| Date limite d'un dossier (établissement, employeur) | saisie par le conseiller | 14 jours et 3 jours avant |

Chaque ligne affiche : intitulé, date, « il reste N jours », qui l'a saisie et quand. Une échéance dépassée passe en rouge avec « À régulariser ». Le candidat peut **désactiver les rappels** de chaque ligne.

## Côté équipe
- Une vue « Échéances à venir » regroupée par dossier, triée par date, dans le pilotage (avec un compteur « échéances dans les 14 jours »).
- La saisie d'une échéance se fait depuis la fiche du dossier, avec un champ « source » (pièce, courrier, saisie du candidat).
- Aucune échéance n'est devinée : sans date saisie, rien ne s'affiche.

## Rappels : brouillons seulement (vos règles)
- Les messages de rappel (e-mail et WhatsApp) sont **préparés en brouillon**, à relire. **Aucun envoi automatique** tant que vous n'avez pas validé le modèle puis activé l'envoi.
- Chaque message est factuel : « Votre passeport expire le [date] » ; aucune promesse de visa, d'emploi, d'admission ni de délai.
- Le candidat peut tout désactiver ; un rappel désactivé n'est jamais renvoyé.

## Ce que je ferai après votre accord
1. Stockage des échéances par dossier (sans changement de schéma de base de données).
2. Écran « Mes échéances » côté candidat et vue « Échéances à venir » côté équipe.
3. Modèles de rappel en brouillon (FR, puis EN si vous le souhaitez) et tests.
4. Vous montrer le résultat sur l'instance de test avant publication.

## Questions pour vous
- La liste des six échéances vous convient-elle ? Y a-t-il des échéances à ajouter (assurance, casier judiciaire, certificat médical) ?
- Les délais de rappel (6 mois, 3 mois, 1 mois…) sont-ils bons ?
- Qui saisit les dates : le candidat, le conseiller, ou les deux ?
- Souhaitez-vous l'anglais en même temps ?
