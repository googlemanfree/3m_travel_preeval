-- Changement du WhatsApp Orange de Yaoundé (20 décembre 2026)
-- Ancien : +237 698 104 832  ->  Nouveau : +237 694 292 843
-- Le fixe +237 620 996 045 (voix seule) NE CHANGE PAS.
--
-- Le code du site est à jour (PR « Nouveau numéro WhatsApp »). Ce script sert à repérer
-- les textes saisis depuis l'administration et stockés en base, que le code ne peut pas corriger.
-- 1) Lancer les SELECT ci-dessous (lecture seule).
-- 2) Pour chaque ligne trouvée, corriger depuis l'écran d'administration concerné,
--    ou lancer l'UPDATE correspondant (commenté) après une sauvegarde de la base.
-- Ne pas toucher aux dossiers, paiements, messages déjà envoyés ni aux PDF déjà signés :
-- ce sont des archives qui doivent rester telles qu'émises.

-- Graphies recherchées : 698104832, 698 104 832, 6 98 10 48 32, 698 10 48 32
SET @old_like1 = '%698104832%';
SET @old_like2 = '%698 104 832%';
SET @old_like3 = '%6 98 10 48 32%';
SET @old_like4 = '%698 10 48 32%';

-- Modèles de messages (admin > Modèles de textes)
SELECT id, name FROM admin_text_templates
 WHERE contentHtml LIKE @old_like1 OR contentHtml LIKE @old_like2 OR contentHtml LIKE @old_like3 OR contentHtml LIKE @old_like4
    OR contentText LIKE @old_like1 OR contentText LIKE @old_like2 OR contentText LIKE @old_like3 OR contentText LIKE @old_like4;

-- Modèles de bilan
SELECT id, name FROM bilan_templates
 WHERE body_html LIKE @old_like1 OR body_html LIKE @old_like2 OR body_html LIKE @old_like3 OR body_html LIKE @old_like4;

-- Modèles de rappels par procédure
SELECT id, procedureType, subject FROM procedure_reminder_templates
 WHERE body LIKE @old_like1 OR body LIKE @old_like2 OR body LIKE @old_like3 OR body LIKE @old_like4
    OR subject LIKE @old_like2;

-- Page 404 personnalisée
SELECT id, title FROM site_404_config
 WHERE message LIKE @old_like1 OR message LIKE @old_like2 OR message LIKE @old_like3 OR message LIKE @old_like4
    OR linksJson LIKE @old_like1;

-- Contenu de la page services numériques
SELECT id FROM digital_service_content
 WHERE CONCAT_WS(' ', heroTitle, heroDescription, serviceIntro, requestIntro, serviceDefinitionsJson, pricingJson) LIKE @old_like1
    OR CONCAT_WS(' ', heroTitle, heroDescription, serviceIntro, requestIntro, serviceDefinitionsJson, pricingJson) LIKE @old_like2
    OR CONCAT_WS(' ', heroTitle, heroDescription, serviceIntro, requestIntro, serviceDefinitionsJson, pricingJson) LIKE @old_like3;

-- Réglages clé/valeur de l'agence (relances, protocoles, etc.)
SELECT id, settingKey FROM agency_settings
 WHERE settingValue LIKE @old_like1 OR settingValue LIKE @old_like2 OR settingValue LIKE @old_like3 OR settingValue LIKE @old_like4;

-- Offres d'emploi publiées
SELECT id, reference, title FROM job_offers
 WHERE description LIKE @old_like1 OR description LIKE @old_like2 OR description LIKE @old_like3
    OR requirements LIKE @old_like1 OR requirements LIKE @old_like2 OR benefits LIKE @old_like2;

-- Comptes administrateurs créés par server/seed-admins.ts (téléphone de contact interne)
SELECT id, email, phone FROM admin_accounts
 WHERE REPLACE(REPLACE(phone, ' ', ''), '+', '') LIKE '%237698104832%' OR REPLACE(phone, ' ', '') LIKE '%698104832%';

-- ---------------------------------------------------------------------------
-- Corrections possibles (à décommenter une par une, après sauvegarde) :
-- UPDATE admin_text_templates SET
--   contentHtml = REPLACE(REPLACE(REPLACE(REPLACE(contentHtml, '698104832', '694292843'), '698 104 832', '694 292 843'), '6 98 10 48 32', '6 94 29 28 43'), '698 10 48 32', '694 29 28 43'),
--   contentText = REPLACE(REPLACE(REPLACE(REPLACE(contentText, '698104832', '694292843'), '698 104 832', '694 292 843'), '6 98 10 48 32', '6 94 29 28 43'), '698 10 48 32', '694 29 28 43');
-- UPDATE bilan_templates SET body_html = REPLACE(REPLACE(REPLACE(REPLACE(body_html, '698104832', '694292843'), '698 104 832', '694 292 843'), '6 98 10 48 32', '6 94 29 28 43'), '698 10 48 32', '694 29 28 43');
-- UPDATE procedure_reminder_templates SET body = REPLACE(REPLACE(REPLACE(REPLACE(body, '698104832', '694292843'), '698 104 832', '694 292 843'), '6 98 10 48 32', '6 94 29 28 43'), '698 10 48 32', '694 29 28 43');
-- UPDATE site_404_config SET message = REPLACE(REPLACE(message, '698104832', '694292843'), '698 104 832', '694 292 843'), linksJson = REPLACE(linksJson, '698104832', '694292843');
-- UPDATE agency_settings SET settingValue = REPLACE(REPLACE(REPLACE(REPLACE(settingValue, '698104832', '694292843'), '698 104 832', '694 292 843'), '6 98 10 48 32', '6 94 29 28 43'), '698 10 48 32', '694 29 28 43')
--   WHERE settingValue LIKE @old_like1 OR settingValue LIKE @old_like2 OR settingValue LIKE @old_like3 OR settingValue LIKE @old_like4;
-- UPDATE admin_accounts SET phone = '+237694292843' WHERE REPLACE(phone, ' ', '') LIKE '%698104832%';
