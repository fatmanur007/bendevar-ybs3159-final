-- 0010 · P11 yönetim alanı
-- Askı geçmişi, ekip notları, uyuşmazlık kararı ve kampanya kaydı.
-- Hiçbir kayıt silinmez: kullanıcı askıya alınır, kampanya arşivlenir, karar ve notlar değiştirilemez.

-- Askıya alma / askıyı kaldırma geçmişi. users.status tek doğruluk kaynağıdır; bu tablo nedenini ve kimin yaptığını tutar.
CREATE TABLE user_moderation_events (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  action     TEXT    NOT NULL CHECK (action IN ('suspend', 'reinstate')),
  reason     TEXT    NOT NULL CHECK (length(reason) BETWEEN 10 AND 500),
  actor_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT    NOT NULL,
  CHECK (actor_id <> user_id)                                         -- kimse kendini askıya alamaz
) STRICT;
CREATE INDEX user_moderation_events_user_idx ON user_moderation_events (user_id, id);

CREATE TRIGGER user_moderation_events_staff
BEFORE INSERT ON user_moderation_events
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.actor_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'askiya alma yalniz admin ya da ops');
END;

-- Personel hesabını yalnız yönetici askıya alabilir.
CREATE TRIGGER user_moderation_events_staff_target
BEFORE INSERT ON user_moderation_events
WHEN EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.user_id)
 AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.actor_id AND role = 'admin')
BEGIN
  SELECT RAISE(ABORT, 'personel hesabini yalniz admin askiya alabilir');
END;

CREATE TRIGGER user_moderation_events_no_update
BEFORE UPDATE ON user_moderation_events
BEGIN
  SELECT RAISE(ABORT, 'aski kaydi degistirilemez');
END;

CREATE TRIGGER user_moderation_events_no_delete
BEFORE DELETE ON user_moderation_events
BEGIN
  SELECT RAISE(ABORT, 'aski kaydi silinemez');
END;

-- İç ekip notu: kullanıcıya hiçbir zaman gösterilmez.
CREATE TABLE staff_notes (
  id          INTEGER PRIMARY KEY,
  target_type TEXT    NOT NULL CHECK (target_type IN ('user', 'listing', 'rental')),
  target_id   INTEGER NOT NULL CHECK (target_id > 0),
  author_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  body        TEXT    NOT NULL CHECK (length(body) BETWEEN 3 AND 1000),
  created_at  TEXT    NOT NULL
) STRICT;
CREATE INDEX staff_notes_target_idx ON staff_notes (target_type, target_id, id);

CREATE TRIGGER staff_notes_staff
BEFORE INSERT ON staff_notes
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.author_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'ekip notu yalniz admin ya da ops');
END;

CREATE TRIGGER staff_notes_no_update
BEFORE UPDATE ON staff_notes
BEGIN
  SELECT RAISE(ABORT, 'ekip notu degistirilemez');
END;

CREATE TRIGGER staff_notes_no_delete
BEFORE DELETE ON staff_notes
BEGIN
  SELECT RAISE(ABORT, 'ekip notu silinemez');
END;

-- Uyuşmazlık kararı: kiralama başına bir; yalnız yönetici verir; kesinti blokedeki depozitoyu aşamaz.
CREATE TABLE dispute_decisions (
  id             INTEGER PRIMARY KEY,
  rental_id      INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE RESTRICT,
  claim_id       INTEGER REFERENCES deposit_claims (id) ON DELETE RESTRICT,
  decided_by     INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  captured_kurus INTEGER NOT NULL CHECK (captured_kurus >= 0),
  note           TEXT    NOT NULL CHECK (length(note) BETWEEN 20 AND 1000),
  created_at     TEXT    NOT NULL
) STRICT;

CREATE TRIGGER dispute_decisions_admin
BEFORE INSERT ON dispute_decisions
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.decided_by AND role = 'admin')
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik karari yalniz admin');
END;

CREATE TRIGGER dispute_decisions_party
BEFORE INSERT ON dispute_decisions
WHEN EXISTS (SELECT 1 FROM rentals WHERE id = NEW.rental_id AND NEW.decided_by IN (renter_id, owner_id))
BEGIN
  SELECT RAISE(ABORT, 'taraf kendi uyusmazligina karar veremez');
END;

CREATE TRIGGER dispute_decisions_cap
BEFORE INSERT ON dispute_decisions
WHEN NEW.captured_kurus > COALESCE((SELECT amount_kurus FROM deposits WHERE rental_id = NEW.rental_id AND status = 'held'), 0)
BEGIN
  SELECT RAISE(ABORT, 'kesinti blokedeki depozitoyu asamaz');
END;

CREATE TRIGGER dispute_decisions_no_update
BEFORE UPDATE ON dispute_decisions
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik karari degistirilemez');
END;

CREATE TRIGGER dispute_decisions_no_delete
BEFORE DELETE ON dispute_decisions
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik karari silinemez');
END;

-- Kampanya: 0004'teki hiç kullanılmamış tablo Ders 11 kavramlarıyla yeniden kurulur.
-- Gönderim sağlayıcısı yok: kampanya kaydı ve izinli hedef kitle sayımıdır; kimseye ileti gitmez.
CREATE TABLE campaigns_yeni (
  id              INTEGER PRIMARY KEY,
  name            TEXT    NOT NULL CHECK (length(name) BETWEEN 3 AND 120),
  channel         TEXT    NOT NULL CHECK (channel IN ('email', 'sms', 'in_app')),
  consent_purpose TEXT    NOT NULL CHECK (consent_purpose IN ('marketing_email', 'marketing_sms', 'none')),
  segment         TEXT    NOT NULL DEFAULT 'all'
                  CHECK (segment IN ('all', 'active_renters', 'new_renters', 'at_risk', 'owners', 'never_rented')),
  start_date      TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date        TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  budget_kurus    INTEGER NOT NULL DEFAULT 0 CHECK (budget_kurus BETWEEN 0 AND 100000000),
  status          TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'ended', 'archived')),
  note            TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_by      INTEGER REFERENCES users (id) ON DELETE SET NULL,
  updated_by      INTEGER REFERENCES users (id) ON DELETE SET NULL,
  archived_at     TEXT,
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  CHECK (end_date >= start_date),
  CHECK (channel <> 'email' OR consent_purpose = 'marketing_email'),
  CHECK (channel <> 'sms' OR consent_purpose = 'marketing_sms'),
  CHECK (channel <> 'in_app' OR consent_purpose = 'none'),
  CHECK ((status = 'archived') = (archived_at IS NOT NULL))
) STRICT;

INSERT INTO campaigns_yeni (id, name, channel, consent_purpose, segment, start_date, end_date, status, created_by, archived_at, created_at, updated_at)
SELECT id, name, channel,
       CASE channel WHEN 'in_app' THEN 'none' ELSE consent_purpose END,
       'all', date(coalesce(scheduled_at, created_at)), date(coalesce(sent_at, scheduled_at, created_at)),
       CASE status WHEN 'scheduled' THEN 'active' WHEN 'sent' THEN 'ended' WHEN 'cancelled' THEN 'archived' ELSE 'draft' END,
       created_by, CASE status WHEN 'cancelled' THEN updated_at END, created_at, updated_at
  FROM campaigns;
DROP TABLE campaigns;
ALTER TABLE campaigns_yeni RENAME TO campaigns;
CREATE INDEX campaigns_status_idx ON campaigns (status, start_date);

-- Arşivlenen kampanya geri açılamaz ve düzenlenemez (geçmiş korunur).
CREATE TRIGGER campaigns_archived_frozen
BEFORE UPDATE ON campaigns
WHEN OLD.status = 'archived'
BEGIN
  SELECT RAISE(ABORT, 'arsivlenen kampanya degistirilemez');
END;

CREATE TRIGGER campaigns_no_delete
BEFORE DELETE ON campaigns
BEGIN
  SELECT RAISE(ABORT, 'kampanya silinmez; arsivlenir');
END;
