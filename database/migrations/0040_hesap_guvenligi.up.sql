-- 0040 · Hesap güvenliği (Ayarlar, A02 · 2026-12-24)
-- Yalnız yeni tablo ekler; var olan hiçbir tabloya ve satıra dokunmaz.
-- Numara bilerek ileride: 0026 ve sonrası başka çalışmalar için boş bırakıldı.

-- Google hesabı bağlantısı. Eşleşme e-postayla değil, Google'ın değişmeyen kimliğiyle (sub) yapılır.
-- Kaldırılan bağlantı silinmez: unlinked_at dolar ve o hesapta Google ile giriş kapalı kalır.
CREATE TABLE user_identities (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider    TEXT    NOT NULL CHECK (provider = 'google'),
  subject     TEXT    NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
  email_hint  TEXT    CHECK (email_hint IS NULL OR length(email_hint) <= 254),   -- maskeli: a•••@gmail.com
  linked_at   TEXT    NOT NULL,
  unlinked_at TEXT
) STRICT;
CREATE UNIQUE INDEX user_identities_subject_idx ON user_identities (provider, subject) WHERE unlinked_at IS NULL;
CREATE UNIQUE INDEX user_identities_user_idx ON user_identities (user_id, provider) WHERE unlinked_at IS NULL;

-- İki adımlı doğrulama (TOTP, RFC 6238). Gizli anahtar AES-256-GCM ile şifreli durur; şifreleme anahtarı veri tabanında değildir.
CREATE TABLE user_totp (
  user_id    INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  secret_enc TEXT    NOT NULL CHECK (secret_enc LIKE 'v1.%'),
  created_at TEXT    NOT NULL,
  enabled_at TEXT,                                  -- boşsa kurulum bitmemiştir, girişte sorulmaz
  last_step  INTEGER NOT NULL DEFAULT 0             -- son kabul edilen zaman dilimi: aynı kod ikinci kez geçmez
) STRICT;

-- Tek kullanımlık kurtarma kodları: yalnız SHA-256 özeti (kod 80 bit rastgele).
CREATE TABLE user_recovery_codes (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash  TEXT    NOT NULL UNIQUE CHECK (length(code_hash) = 64),
  created_at TEXT    NOT NULL,
  used_at    TEXT
) STRICT;
CREATE INDEX user_recovery_codes_user_idx ON user_recovery_codes (user_id);
