# Contrôle avant publication

Avant de demander la publication à Manus :

```bash
pnpm check:publish            # compile le site puis ouvre des pages dans Chromium (≈ 1 minute)
pnpm check:publish -- --skip-build   # réutilise dist/public déjà compilé
```

Ce que le script vérifie (une ligne ✔ / ✘ par contrôle, code de sortie 1 au moindre échec) :

1. la commande `build` fixe une limite de mémoire Node d'au moins 2 048 Mo (l'abandon « code 134 » vient d'un tas trop petit) ;
2. la compilation réussit même quand l'environnement impose seulement 1 024 Mo (la valeur du script prime) ;
3. le JS compressé chargé à l'ouverture de l'accueil reste sous le budget (900 Ko par défaut, mesure actuelle ≈ 775 Ko ; `ENTRY_BUDGET_KB` pour changer) ;
4. une quinzaine de pages (accueil, tarifs, services, vols, contact, pages du plan du site…) s'ouvrent sans erreur de script, sans page blanche ni message d'erreur de l'application, serveur d'API injoignable.

Un échec s'affiche avec sa cause : corriger avant de publier.
