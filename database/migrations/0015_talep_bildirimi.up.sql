-- 0015 · Destek talebi e-posta bildirimi
-- support_email_jobs : hesap içinden açılan destek talebinin BendeVar destek kutusuna giden kopyası. Talep başına EN ÇOK BİR iş.
-- contact_email_jobs (iletişim formu) ile aynı durumlar ve kurallar. Göçten önceki talepler için iş AÇILMAZ: eskiler topluca gönderilmez.

CREATE TABLE support_email_jobs (
  id                  INTEGER PRIMARY KEY,
  ticket_id           INTEGER NOT NULL UNIQUE REFERENCES support_tickets (id) ON DELETE CASCADE,
  status              TEXT    NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  queued_at           TEXT    NOT NULL,
  next_attempt_at     TEXT    NOT NULL,
  provider            TEXT,
  provider_message_id TEXT,
  last_error          TEXT CHECK (last_error IS NULL OR length(last_error) <= 40),       -- yalnız kısa kod; kişisel veri yok
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  sent_at             TEXT,                                                              -- sağlayıcının KABUL ettiği an; kutuya ulaşma kanıtı değildir
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK (status <> 'sent' OR (provider IS NOT NULL AND provider_message_id IS NOT NULL AND length(provider_message_id) > 0))
) STRICT;
CREATE INDEX support_email_jobs_pending_idx ON support_email_jobs (next_attempt_at) WHERE status = 'pending';

CREATE TRIGGER support_email_jobs_sent_final
BEFORE UPDATE OF status ON support_email_jobs
WHEN OLD.status = 'sent' AND NEW.status <> 'sent'
BEGIN
  SELECT RAISE(ABORT, 'gonderilmis is degistirilemez');
END;
