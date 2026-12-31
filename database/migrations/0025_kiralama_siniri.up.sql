-- 0025 · Kiralama sınırları (2026-12-24)
-- Eşikler sürümlüdür: satır değişmez, her değişiklik yeni sürüm ekler. İlk sürüm KAPALI başlar.
-- Para tam sayı kuruştur. Puan ve iade sayısı saklanmaz; kiralama ve değerlendirme kayıtlarından hesaplanır.
CREATE TABLE rental_limit_policies (
  version       INTEGER PRIMARY KEY CHECK (version >= 1),
  enabled       INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  limit1_kurus  INTEGER NOT NULL CHECK (limit1_kurus >= 100),
  points2       INTEGER NOT NULL CHECK (points2 >= 1),
  returns2      INTEGER NOT NULL CHECK (returns2 >= 1),
  limit2_kurus  INTEGER NOT NULL,
  points3       INTEGER NOT NULL,
  returns3      INTEGER NOT NULL,
  limit3_kurus  INTEGER NOT NULL CHECK (limit3_kurus <= 1000000000),
  note          TEXT    NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  created_by    INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at    TEXT    NOT NULL,
  CHECK (limit1_kurus < limit2_kurus AND limit2_kurus < limit3_kurus),
  CHECK (points2 < points3 AND returns2 < returns3)
) STRICT;

INSERT INTO rental_limit_policies (version, enabled, limit1_kurus, points2, returns2, limit2_kurus, points3, returns3, limit3_kurus, note, created_at)
VALUES (1, 0, 1500000, 50, 3, 3500000, 150, 8, 6000000, 'İlk eşikler. Özellik kapalı.', '2026-12-24T00:00:00.000Z');

-- Eşyanın güncel değeri: sahibi yazar, ekip marka, model ve durumla karşılaştırıp onaylar.
CREATE TABLE listing_values (
  listing_id  INTEGER PRIMARY KEY REFERENCES listings (id) ON DELETE CASCADE,
  value_kurus INTEGER NOT NULL CHECK (value_kurus BETWEEN 100 AND 1000000000),
  status      TEXT    NOT NULL CHECK (status IN ('pending', 'approved', 'returned')),
  note        TEXT    CHECK (note IS NULL OR length(note) <= 500),
  reviewed_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at TEXT,
  updated_at  TEXT    NOT NULL,
  CHECK (status <> 'approved' OR reviewed_at IS NOT NULL)
) STRICT;
CREATE INDEX listing_values_status_idx ON listing_values (status, updated_at);

-- Yalnız sonuç tutulur; belge, kimlik numarası ya da görüntü saklanmaz.
CREATE TABLE user_identity_checks (
  user_id    INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  status     TEXT    NOT NULL CHECK (status IN ('requested', 'verified', 'rejected')),
  note       TEXT    CHECK (note IS NULL OR length(note) <= 500),
  decided_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  decided_at TEXT,
  updated_at TEXT    NOT NULL,
  CHECK (status = 'requested' OR decided_at IS NOT NULL)
) STRICT;

-- Talebin değerlendirildiği eşya değeri ve kural sürümü; gerekiyorsa yalnız bu talebe ait inceleme kararı.
CREATE TABLE rental_limits (
  rental_id              INTEGER PRIMARY KEY REFERENCES rentals (id) ON DELETE CASCADE,
  value_kurus            INTEGER NOT NULL CHECK (value_kurus >= 100),
  policy_version         INTEGER NOT NULL REFERENCES rental_limit_policies (version) ON DELETE RESTRICT,
  review_status          TEXT    NOT NULL CHECK (review_status IN ('none', 'pending', 'approved', 'rejected')),
  authorized_total_kurus INTEGER,
  note                   TEXT    CHECK (note IS NULL OR length(note) <= 500),
  decided_by             INTEGER REFERENCES users (id) ON DELETE SET NULL,
  decided_at             TEXT,
  created_at             TEXT    NOT NULL,
  CHECK (review_status IN ('none', 'pending') OR decided_at IS NOT NULL),
  CHECK ((review_status = 'approved') = (authorized_total_kurus IS NOT NULL))
) STRICT;
CREATE INDEX rental_limits_review_idx ON rental_limits (review_status) WHERE review_status = 'pending';

-- Marka, model ya da durum değişirse onaylı değer yeniden kontrole düşer.
CREATE TRIGGER listing_values_recheck AFTER UPDATE OF brand, model, condition ON listings
WHEN NEW.brand IS NOT OLD.brand OR NEW.model IS NOT OLD.model OR NEW.condition IS NOT OLD.condition
BEGIN
  UPDATE listing_values SET status = 'pending', note = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = NEW.updated_at
   WHERE listing_id = NEW.id AND status = 'approved';
END;

-- Değer değişirse, henüz sahibin onaylamadığı talebe verilmiş istisna düşer. Süren kiralamalar etkilenmez.
CREATE TRIGGER listing_values_reset_review AFTER UPDATE OF value_kurus, status ON listing_values
WHEN NEW.value_kurus <> OLD.value_kurus OR (NEW.status <> 'approved' AND OLD.status = 'approved')
BEGIN
  UPDATE rental_limits SET review_status = 'pending', authorized_total_kurus = NULL, note = NULL, decided_by = NULL, decided_at = NULL
   WHERE review_status = 'approved'
     AND rental_id IN (SELECT id FROM rentals WHERE listing_id = NEW.listing_id AND status = 'pending');
END;
