-- 0014 · BendeVar Akıllı Kiralama Asistanı (P17)
-- rentals.request_source : talebin geldiği yer. 'web' site formu; 'assistant_web' / 'assistant_desktop' asistanın hazırladığı,
--                          KULLANICININ ONAYLADIĞI taslak. Değeri istemci değil sunucu, taslak kaydından yazar.
-- assistant_drafts       : onay bekleyen işlem özeti. Kiralama değildir, takvimi kapatmaz. 15 dakika geçerli, tek kullanımlık.
-- assistant_runs         : model çağrısı ölçüsü. Mesaj metni, kullanıcı kimliği ve kişisel veri YAZILMAZ.

ALTER TABLE rentals ADD COLUMN request_source TEXT NOT NULL DEFAULT 'web'
  CHECK (request_source IN ('web', 'assistant_web', 'assistant_desktop'));

CREATE TABLE assistant_drafts (
  id             INTEGER PRIMARY KEY,
  token_hash     TEXT    NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  user_id        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  listing_id     INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  start_date     TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date       TEXT    NOT NULL CHECK (date(end_date) IS end_date AND end_date > start_date),
  total_kurus    INTEGER NOT NULL CHECK (total_kurus >= 0),
  client         TEXT    NOT NULL CHECK (client IN ('web', 'desktop')),
  origin         TEXT    NOT NULL CHECK (origin IN ('chat', 'card')),   -- modelin aracı ya da karttaki düğme
  rental_id      INTEGER UNIQUE REFERENCES rentals (id) ON DELETE SET NULL,
  created_at     TEXT    NOT NULL,
  expires_at     TEXT    NOT NULL,
  used_at        TEXT,
  CHECK (rental_id IS NULL OR used_at IS NOT NULL)
) STRICT;
CREATE INDEX assistant_drafts_user_idx ON assistant_drafts (user_id, created_at);

CREATE TABLE assistant_runs (
  id            INTEGER PRIMARY KEY,
  mode          TEXT    NOT NULL CHECK (mode IN ('customer', 'staff')),
  client        TEXT    NOT NULL CHECK (client IN ('web', 'desktop')),
  provider      TEXT    NOT NULL CHECK (provider IN ('gemini', 'simulation', 'test', 'none')),
  model         TEXT,
  outcome       TEXT    NOT NULL CHECK (outcome IN ('ok', 'blocked', 'failed')),
  error_code    TEXT CHECK (error_code IS NULL OR length(error_code) <= 40),
  tools         TEXT    NOT NULL DEFAULT '',
  removed       INTEGER NOT NULL DEFAULT 0 CHECK (removed >= 0),        -- dayanaksız olduğu için yanıttan çıkarılan cümle
  input_tokens  INTEGER,
  output_tokens INTEGER,
  duration_ms   INTEGER NOT NULL CHECK (duration_ms >= 0),
  created_at    TEXT    NOT NULL
) STRICT;
CREATE INDEX assistant_runs_created_idx ON assistant_runs (created_at);
