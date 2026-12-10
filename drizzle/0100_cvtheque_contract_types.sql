-- CVthèque : types de contrat acceptés par le candidat (CDI, CDD, saisonnier, intérim…), filtrables par les recruteurs.
-- Migration ADDITIVE : une seule colonne nullable, aucune donnée existante modifiée. NULL = préférence non déclarée.
-- Le serveur ajoute aussi cette colonne automatiquement au premier usage de la CVthèque
-- (server/services/cvthequeSchemaGuard.ts) : la publication depuis Manus ne demande donc aucune action manuelle.
ALTER TABLE cvtheque_profiles ADD COLUMN contract_types TEXT NULL;
