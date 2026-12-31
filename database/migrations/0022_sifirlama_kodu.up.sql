-- 0022 · 6 haneli parola sıfırlama kodu (2026-12-23)
-- 0021 ile aynı düzen, ayrı tablo: doğrulama kodu parola değiştiremez, sıfırlama kodu ayrı sayılır.
CREATE TABLE password_reset_codes (
  user_id    INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code_hash  TEXT    NOT NULL CHECK (code_hash LIKE '$argon2id$%'),
  attempts   INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at TEXT    NOT NULL,
  expires_at TEXT    NOT NULL,
  CHECK (expires_at > created_at)
) STRICT;
