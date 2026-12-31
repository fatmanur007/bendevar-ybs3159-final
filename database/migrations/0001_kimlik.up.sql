-- 0001 · Kimlik, oturum, izin ve denetim
-- Zaman damgaları: ISO-8601 UTC metin ("2026-12-07T09:30:00.000Z"). Ayrıntı: docs/v2/p04-veri-modeli.md

CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE users (
  id                INTEGER PRIMARY KEY,
  email             TEXT    NOT NULL UNIQUE
                    CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(trim(email)) AND instr(email, '@') > 1),
  password_hash     TEXT    NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  email_verified_at TEXT,
  status            TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  is_demo           INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  last_login_at     TEXT,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL,
  deleted_at        TEXT,
  CHECK ((status = 'deleted') = (deleted_at IS NOT NULL))
) STRICT;

CREATE TABLE profiles (
  user_id      INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 2 AND 60),
  bio          TEXT CHECK (bio IS NULL OR length(bio) <= 500),
  city         TEXT CHECK (city IS NULL OR length(city) BETWEEN 2 AND 60),
  district     TEXT CHECK (district IS NULL OR length(district) BETWEEN 2 AND 60),
  neighborhood TEXT CHECK (neighborhood IS NULL OR length(neighborhood) BETWEEN 2 AND 60),
  avatar_path  TEXT CHECK (avatar_path IS NULL OR (length(avatar_path) <= 300 AND avatar_path NOT LIKE '%..%')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;

-- Personel yetkileri. Kiralayan / eşya sahibi rol değildir: her hesap ikisini de yapabilir.
CREATE TABLE user_roles (
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role       TEXT    NOT NULL CHECK (role IN ('admin', 'ops', 'marketing')),
  granted_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  granted_at TEXT    NOT NULL,
  PRIMARY KEY (user_id, role),
  CHECK (granted_by IS NULL OR granted_by <> user_id)          -- kimse kendine yetki veremez
) STRICT;

CREATE TABLE sessions (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash   TEXT    NOT NULL UNIQUE CHECK (length(token_hash) = 64),  -- SHA-256; ham belirteç yalnız çerezde
  csrf_token   TEXT    NOT NULL CHECK (length(csrf_token) >= 32),
  user_agent   TEXT CHECK (user_agent IS NULL OR length(user_agent) <= 200),
  created_at   TEXT    NOT NULL,
  last_seen_at TEXT    NOT NULL,
  expires_at   TEXT    NOT NULL,
  revoked_at   TEXT,
  CHECK (expires_at > created_at)
) STRICT;
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE auth_tokens (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose    TEXT    NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
  token_hash TEXT    NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  created_at TEXT    NOT NULL,
  expires_at TEXT    NOT NULL,
  used_at    TEXT,
  CHECK (expires_at > created_at)
) STRICT;
CREATE INDEX auth_tokens_user_idx ON auth_tokens (user_id, purpose);

-- Yalnız development/test ortamında yazılır (gerçek e-posta gönderilmez).
CREATE TABLE dev_mail_outbox (
  id         INTEGER PRIMARY KEY,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX dev_mail_outbox_to_idx ON dev_mail_outbox (to_email, id);

-- İzin tarihçesi: yalnız eklenir. Güncel durum = (user_id, purpose) için en son satır.
CREATE TABLE consents (
  id               INTEGER PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose          TEXT    NOT NULL CHECK (purpose IN ('terms', 'privacy_notice', 'marketing_email', 'marketing_sms')),
  granted          INTEGER NOT NULL CHECK (granted IN (0, 1)),
  document_version TEXT CHECK (document_version IS NULL OR length(document_version) <= 40),
  source           TEXT    NOT NULL CHECK (source IN ('register', 'settings', 'admin', 'seed')),
  created_at       TEXT    NOT NULL
) STRICT;
CREATE INDEX consents_user_purpose_idx ON consents (user_id, purpose, id);

CREATE TABLE audit_events (
  id            INTEGER PRIMARY KEY,
  actor_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  action        TEXT NOT NULL CHECK (length(action) BETWEEN 3 AND 64),
  target_type   TEXT CHECK (target_type IS NULL OR length(target_type) <= 40),
  target_id     INTEGER,
  metadata_json TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  created_at    TEXT NOT NULL
) STRICT;
CREATE INDEX audit_events_created_idx ON audit_events (created_at);
CREATE INDEX audit_events_target_idx ON audit_events (target_type, target_id);

-- Denetim kaydı değiştirilemez; yalnız aktör silinirse actor_user_id NULL olabilir.
CREATE TRIGGER audit_events_no_update
BEFORE UPDATE ON audit_events
WHEN NEW.id IS NOT OLD.id OR NEW.action IS NOT OLD.action OR NEW.target_type IS NOT OLD.target_type
  OR NEW.target_id IS NOT OLD.target_id OR NEW.metadata_json IS NOT OLD.metadata_json
  OR NEW.created_at IS NOT OLD.created_at OR NEW.actor_user_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'audit_events degistirilemez');
END;
