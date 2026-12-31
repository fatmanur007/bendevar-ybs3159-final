-- 0021 · 6 haneli e-posta doğrulama kodu (2026-12-23)
-- Kullanıcı başına en çok bir geçerli kod: yeni kod eskisinin yerine geçer, kullanılan kod silinir.
-- Kodun kendisi tutulmaz. 6 hane düz SHA-256 ile kolayca denenebileceği için tuzlu Argon2id özeti saklanır.
CREATE TABLE email_verification_codes (
  user_id    INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code_hash  TEXT    NOT NULL CHECK (code_hash LIKE '$argon2id$%'),
  attempts   INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at TEXT    NOT NULL,
  expires_at TEXT    NOT NULL,
  CHECK (expires_at > created_at)
) STRICT;
