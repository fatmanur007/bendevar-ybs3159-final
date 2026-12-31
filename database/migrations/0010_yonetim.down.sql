-- 0010 geri alma (yalnız geliştirme/test). Askı geçmişi, ekip notları ve uyuşmazlık kararları silinir;
-- kampanyalar 0004 biçimine döner. users.status değerleri olduğu gibi kalır.

DROP TABLE dispute_decisions;
DROP TABLE staff_notes;
DROP TABLE user_moderation_events;

DROP TRIGGER campaigns_archived_frozen;
DROP TRIGGER campaigns_no_delete;
CREATE TABLE campaigns_eski (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 3 AND 120),
  channel         TEXT NOT NULL CHECK (channel IN ('email', 'sms', 'in_app')),
  consent_purpose TEXT NOT NULL CHECK (consent_purpose IN ('marketing_email', 'marketing_sms', 'none')),
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'sent', 'cancelled')),
  created_by      INTEGER REFERENCES users (id) ON DELETE SET NULL,
  scheduled_at    TEXT,
  sent_at         TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  CHECK (channel <> 'email' OR consent_purpose = 'marketing_email'),
  CHECK (channel <> 'sms' OR consent_purpose = 'marketing_sms')
) STRICT;
INSERT INTO campaigns_eski (id, name, channel, consent_purpose, status, created_by, scheduled_at, created_at, updated_at)
SELECT id, name, channel, consent_purpose,
       CASE status WHEN 'active' THEN 'scheduled' WHEN 'ended' THEN 'sent' WHEN 'archived' THEN 'cancelled' ELSE 'draft' END,
       created_by, start_date, created_at, updated_at
  FROM campaigns;
DROP TABLE campaigns;
ALTER TABLE campaigns_eski RENAME TO campaigns;
