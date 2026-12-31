-- 0045 geri alma (yalnız geliştirme/test). Talepler ve destek yazışması korunur; iletişim formuna yazılan yanıtlar, yanıt
-- e-postalarının kaydı ve eklenen alanlar silinir.
DROP TABLE support_reply_emails;
DROP TABLE contact_replies;
ALTER TABLE contact_messages DROP COLUMN stage_mark;
ALTER TABLE contact_messages DROP COLUMN priority;
ALTER TABLE contact_messages DROP COLUMN rental_number;
ALTER TABLE contact_messages DROP COLUMN subject;
DROP INDEX support_tickets_request_key;
ALTER TABLE support_tickets DROP COLUMN request_key;
ALTER TABLE support_tickets DROP COLUMN awaiting_reply_at;
ALTER TABLE support_tickets DROP COLUMN contact_name;
