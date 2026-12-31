-- 0012 geri alma (yalnız geliştirme/test). Destek bildirimi işleri SİLİNİR; iletişim mesajları ve P14 işleri korunur.

DROP TRIGGER contact_email_jobs_sent_final;
DROP INDEX contact_email_jobs_pending_idx;
ALTER TABLE contact_email_jobs RENAME TO contact_email_jobs_eski;

CREATE TABLE contact_email_jobs (
  id                  INTEGER PRIMARY KEY,
  message_id          INTEGER NOT NULL REFERENCES contact_messages (id) ON DELETE CASCADE,
  kind                TEXT    NOT NULL CHECK (kind IN ('receipt')),
  status              TEXT    NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at     TEXT    NOT NULL,
  provider            TEXT,
  provider_message_id TEXT,
  last_error          TEXT CHECK (last_error IS NULL OR length(last_error) <= 40),       -- yalnız kısa kod; kişisel veri yok
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  sent_at             TEXT,
  UNIQUE (message_id, kind),
  -- Sağlayıcı kabul etmeden hiçbir iş "gönderildi" görünemez.
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK (status <> 'sent' OR (provider IS NOT NULL AND provider_message_id IS NOT NULL AND length(provider_message_id) > 0))
) STRICT;

INSERT INTO contact_email_jobs
  SELECT id, message_id, kind, status, attempts, next_attempt_at, provider, provider_message_id, last_error, created_at, updated_at, sent_at
    FROM contact_email_jobs_eski WHERE kind = 'receipt';
DROP TABLE contact_email_jobs_eski;
CREATE INDEX contact_email_jobs_pending_idx ON contact_email_jobs (next_attempt_at) WHERE status = 'pending';
