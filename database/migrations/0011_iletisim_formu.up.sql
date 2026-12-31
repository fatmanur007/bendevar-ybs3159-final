-- 0011 · Herkese açık iletişim formu ve e-posta kuyruğu (P14)
-- Yalnız iki YENİ tablo ekler; mevcut tablolara ve kayıtlara dokunmaz.
--   contact_messages   : iletisim.html'den gelen başvuru. Gönderen hesapsız olabilir, bu yüzden users'a bağlı değildir.
--   contact_email_jobs : başvuruya bağlı e-posta işi. Sağlayıcı bağlanana dek 'pending' kalır; 'sent' yalnız
--                        sağlayıcının verdiği ileti numarasıyla yazılabilir.

CREATE TABLE contact_messages (
  id                     INTEGER PRIMARY KEY,
  reference_code         TEXT    NOT NULL UNIQUE
                         CHECK (length(reference_code) = 12 AND reference_code GLOB 'BV-????-????'
                                AND substr(reference_code, 4) NOT GLOB '*[^2-9A-HJKMNP-Z-]*'),
  submission_hash        TEXT    NOT NULL UNIQUE CHECK (length(submission_hash) = 64),   -- form belirtecinin özeti: çift gönderim tek kayıt
  topic                  TEXT    NOT NULL CHECK (topic IN ('kiralama', 'odeme', 'hasar', 'hesap', 'ilan', 'oneri')),
  name                   TEXT    NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  email                  TEXT    NOT NULL CHECK (email = lower(email) AND length(email) BETWEEN 5 AND 120),
  body                   TEXT    NOT NULL CHECK (length(body) BETWEEN 20 AND 1000),
  is_synthetic           INTEGER NOT NULL CHECK (is_synthetic IN (0, 1)),                -- ayrılmış test alan adı (sunucu belirler)
  privacy_notice_version TEXT    NOT NULL CHECK (length(privacy_notice_version) BETWEEN 3 AND 40),
  privacy_notice_ack_at  TEXT    NOT NULL,                                               -- aydınlatmayı okudu; açık rıza DEĞİLDİR
  status                 TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
  read_at                TEXT,
  read_by                INTEGER REFERENCES users (id) ON DELETE SET NULL,
  assigned_to            INTEGER REFERENCES users (id) ON DELETE SET NULL,
  resolved_at            TEXT,
  resolved_by            INTEGER REFERENCES users (id) ON DELETE SET NULL,
  resolution_note        TEXT CHECK (resolution_note IS NULL OR length(resolution_note) BETWEEN 5 AND 1000),
  version                INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),                -- iki çalışan birbirinin kararını ezmesin
  created_at             TEXT    NOT NULL,
  updated_at             TEXT    NOT NULL,
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL)),
  CHECK (status <> 'resolved' OR resolution_note IS NOT NULL),
  CHECK (read_at IS NOT NULL OR read_by IS NULL)
) STRICT;
CREATE INDEX contact_messages_queue_idx ON contact_messages (status, id);
CREATE INDEX contact_messages_assigned_idx ON contact_messages (assigned_to) WHERE assigned_to IS NOT NULL;

-- Müşterinin yazdığı ve kaynağı belirleyen alanlar sonradan değişmez.
CREATE TRIGGER contact_messages_immutable
BEFORE UPDATE OF reference_code, submission_hash, topic, name, email, body, is_synthetic,
                 privacy_notice_version, privacy_notice_ack_at, created_at ON contact_messages
BEGIN
  SELECT RAISE(ABORT, 'iletisim mesaji degistirilemez');
END;

-- Sorumlu yalnız etkin yönetici ya da operasyon hesabı olabilir.
CREATE TRIGGER contact_messages_assignee_staff
BEFORE UPDATE OF assigned_to ON contact_messages
WHEN NEW.assigned_to IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM user_roles r JOIN users u ON u.id = r.user_id
   WHERE r.user_id = NEW.assigned_to AND r.role IN ('admin', 'ops') AND u.status = 'active')
BEGIN
  SELECT RAISE(ABORT, 'sorumlu yalniz admin ya da ops olabilir');
END;

CREATE TRIGGER contact_messages_status_transition
BEFORE UPDATE OF status ON contact_messages
WHEN NEW.status <> OLD.status AND NOT (
     (OLD.status = 'new'         AND NEW.status IN ('in_progress', 'resolved'))
  OR (OLD.status = 'in_progress' AND NEW.status = 'resolved')
  OR (OLD.status = 'resolved'    AND NEW.status = 'in_progress'))
BEGIN
  SELECT RAISE(ABORT, 'gecersiz iletisim durumu gecisi');
END;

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
CREATE INDEX contact_email_jobs_pending_idx ON contact_email_jobs (next_attempt_at) WHERE status = 'pending';
