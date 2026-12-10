-- Catalogue études : pièces exigées propres à chaque programme (saisies par 3M dans l'administration).
-- Migration ADDITIVE : une nouvelle table, aucune table existante modifiée. Une ligne par programme (liste JSON).
-- Le serveur crée aussi cette table automatiquement au premier usage (server/services/studyProgramDocumentsStore.ts) :
-- la publication depuis Manus ne demande donc aucune action manuelle.
CREATE TABLE IF NOT EXISTS study_program_documents (
  program_id INT NOT NULL PRIMARY KEY,
  items TEXT NOT NULL,
  updated_by VARCHAR(320) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
