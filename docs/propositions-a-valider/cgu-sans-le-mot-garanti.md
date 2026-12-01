# Proposition à valider — Conditions d'utilisation sans le mot « garanti »

**Statut : PROPOSITION, NON PUBLIÉE.** Aucun texte juridique n'est modifié sur le site sans l'accord de la direction (et la relecture du juriste).

Le dépôt actuel ne contient plus de produit « Permis Garanti » (la mention a été retirée des fiches et de l'accueil le 1er décembre).
Il reste deux phrases des conditions qui emploient « garantie / garantir » **de façon négative** (pour dire que rien n'est garanti). Voici une version qui n'emploie plus le mot.

| # | Emplacement | Texte actuel | Proposition |
|---|---|---|---|
| 1 | Conditions d'utilisation, section sur les services (liste à puces) | « Aucune garantie de résultat consulaire, d’admission ou de placement n’est vendue comme telle. » | « Aucun résultat consulaire, aucune admission et aucun placement ne sont promis ni vendus. » |
| 2 | Conditions d'utilisation, § 9 Responsabilité | « … met en œuvre les moyens raisonnables pour accompagner chaque dossier, sans pouvoir garantir l’issue d’une procédure … » | « … met en œuvre les moyens raisonnables pour accompagner chaque dossier ; l’issue d’une procédure relève de la seule compétence des autorités ou tiers concernés … » |

Pour appliquer : remplacer ces deux phrases dans `client/src/pages/ConditionsUtilisation.tsx` (et la version prérendue dans `server/publicPrerender.ts` si elle les reprend), puis régénérer le dictionnaire anglais (`npx tsx scripts/i18n/build-dictionary.mts`).
