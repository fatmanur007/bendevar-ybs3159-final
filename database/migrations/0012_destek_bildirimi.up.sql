-- 0012 · Destek kutusuna e-posta bildirimi (P15)
-- contact_email_jobs yeniden kurulur (SQLite, CHECK kuralını yerinde değiştiremez); bütün satırlar taşınır.
--   kind 'support_notification' : başvurunun BendeVar destek kutusuna giden kopyası. Başvuru başına EN ÇOK BİR iş.
--   kind 'receipt'              : P14'ün ziyaretçiye alındı iletisi. Artık üretilmez; bekleyen varsa kapatılır.
--   queued_at                   : kuyruğa son giriş (yeniden deneme bunu yeniler; created_at değişmez).
-- contact_messages ve diğer tablolar değişmez.

DROP INDEX contact_email_jobs_pending_idx;
ALTER TABLE contact_email_jobs RENAME TO contact_email_jobs_eski;

CREATE TABLE contact_email_jobs (
  id                  INTEGER PRIMARY KEY,
  message_id          INTEGER NOT NULL REFERENCES contact_messages (id) ON DELETE CASCADE,
  kind                TEXT    NOT NULL CHECK (kind IN ('receipt', 'support_notification')),
  status              TEXT    NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  queued_at           TEXT    NOT NULL,
  next_attempt_at     TEXT    NOT NULL,
  provider            TEXT,
  provider_message_id TEXT,
  last_error          TEXT CHECK (last_error IS NULL OR length(last_error) <= 40),       -- yalnız kısa kod; kişisel veri yok
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  sent_at             TEXT,                                                              -- sağlayıcının KABUL ettiği an; kutuya ulaşma kanıtı değildir
  UNIQUE (message_id, kind),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK (status <> 'sent' OR (provider IS NOT NULL AND provider_message_id IS NOT NULL AND length(provider_message_id) > 0))
) STRICT;

INSERT INTO contact_email_jobs (id, message_id, kind, status, attempts, queued_at, next_attempt_at, provider, provider_message_id,
                                last_error, created_at, updated_at, sent_at)
  SELECT id, message_id, kind,
         CASE WHEN status = 'pending' THEN 'skipped' ELSE status END, attempts, created_at, next_attempt_at, provider, provider_message_id,
         CASE WHEN status = 'pending' THEN 'RETIRED' ELSE last_error END, created_at, updated_at, sent_at
    FROM contact_email_jobs_eski;
DROP TABLE contact_email_jobs_eski;

CREATE INDEX contact_email_jobs_pending_idx ON contact_email_jobs (next_attempt_at) WHERE status = 'pending';

-- Gönderilmiş iş yeniden kuyruğa giremez: aynı başvuru ikinci kez gönderilmesin.
CREATE TRIGGER contact_email_jobs_sent_final
BEFORE UPDATE OF status ON contact_email_jobs
WHEN OLD.status = 'sent' AND NEW.status <> 'sent'
BEGIN
  SELECT RAISE(ABORT, 'gonderilmis is degistirilemez');
END;
