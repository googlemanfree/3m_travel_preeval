-- Modèles de messages : deux nouvelles familles, réponses types aux employeurs / agences de placement et aux universités.
-- Migration ADDITIVE : on ajoute deux valeurs à la FIN de l'énumération `scope`, aucune ligne existante n'est modifiée.
-- Le serveur fait aussi cet ajout automatiquement au premier usage des modèles (server/services/templateScopeGuard.ts) :
-- la publication depuis Manus ne demande donc aucune action manuelle.
ALTER TABLE admin_text_templates MODIFY COLUMN scope enum('candidate_message','evaluation_message','general','employer_message','university_message') NOT NULL DEFAULT 'general';
ALTER TABLE admin_text_template_audit_events MODIFY COLUMN scope enum('candidate_message','evaluation_message','general','employer_message','university_message') NOT NULL;
