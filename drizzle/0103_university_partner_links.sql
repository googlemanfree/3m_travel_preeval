-- Universités partenaires : liens privés de suivi (demande de partenariat + candidatures déposées par 3M, profils anonymisés).
-- Migration ADDITIVE : une nouvelle table, aucune table existante modifiée. Seul le hachage SHA-256 du jeton est stocké.
-- Le serveur crée aussi cette table automatiquement au premier usage (server/services/universityPartnerLinkStore.ts) :
-- la publication depuis Manus ne demande donc aucune action manuelle.
CREATE TABLE IF NOT EXISTS university_partner_links (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  created_by VARCHAR(320) NULL,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL,
  last_used_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_university_partner_links_token (token_hash),
  KEY idx_university_partner_links_request (request_id)
);
