-- 0042 · Fotoğraf denetimi, ekipman doğrulaması ve ilan ayrıntıları (2026-12-25)
-- Yalnız yeni tablo ve tetikleyici ekler; var olan satırlara dokunmaz.

-- Yüklenen fotoğraftan sunucuda ölçülenler. Fotoğraf hiçbir dış servise gitmez, değiştirilmez.
CREATE TABLE listing_image_checks (
  image_id   INTEGER PRIMARY KEY REFERENCES listing_images (id) ON DELETE CASCADE,
  sharpness  REAL    NOT NULL CHECK (sharpness >= 0),
  dhash      TEXT    NOT NULL CHECK (length(dhash) = 16),
  editor     TEXT    CHECK (editor IS NULL OR length(editor) <= 40),
  created_at TEXT    NOT NULL
) STRICT;

-- Parça başına sahibin beyanı ve ekibin kararı. "Doğrulandı" yalnız ekip kararıyla oluşur; bakılan fotoğraf kayda geçer.
CREATE TABLE listing_equipment (
  listing_id        INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  item_key          TEXT    NOT NULL CHECK (length(item_key) BETWEEN 1 AND 80),
  included          INTEGER NOT NULL DEFAULT 1 CHECK (included IN (0, 1)),
  image_id          INTEGER REFERENCES listing_images (id) ON DELETE SET NULL,
  review_status     TEXT    NOT NULL DEFAULT 'none' CHECK (review_status IN ('none', 'verified', 'photo_needed', 'mismatch')),
  reviewed_image_id INTEGER REFERENCES listing_images (id) ON DELETE SET NULL,
  reviewed_label    TEXT    CHECK (reviewed_label IS NULL OR length(reviewed_label) <= 80), -- karar bu beyana aittir; adet ya da ad değişirse geçmez
  note              TEXT    CHECK (note IS NULL OR length(note) <= 500),
  reviewed_by       INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at       TEXT,
  updated_at        TEXT    NOT NULL,
  PRIMARY KEY (listing_id, item_key),
  CHECK (review_status = 'none' OR reviewed_at IS NOT NULL)
) STRICT;
CREATE INDEX listing_equipment_review_idx ON listing_equipment (review_status, updated_at) WHERE review_status = 'none' AND image_id IS NOT NULL;

-- Eşya değişirse eski karar geçersizdir.
CREATE TRIGGER listing_equipment_recheck AFTER UPDATE OF title, brand, model, category_id ON listings
WHEN NEW.title IS NOT OLD.title OR NEW.brand IS NOT OLD.brand OR NEW.model IS NOT OLD.model OR NEW.category_id IS NOT OLD.category_id
BEGIN
  UPDATE listing_equipment SET review_status = 'none', reviewed_image_id = NULL, reviewed_label = NULL, note = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = NEW.updated_at
   WHERE listing_id = NEW.id AND review_status <> 'none';
END;

-- Ücret ve depozito önerisinin kullandığı, sahibin söylediği yaş aralığı.
CREATE TABLE listing_details (
  listing_id INTEGER PRIMARY KEY REFERENCES listings (id) ON DELETE CASCADE,
  age_band   TEXT    CHECK (age_band IS NULL OR age_band IN ('0-1', '1-3', '3-5', '5+')),
  updated_at TEXT    NOT NULL
) STRICT;
