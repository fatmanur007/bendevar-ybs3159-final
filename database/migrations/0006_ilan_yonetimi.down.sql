-- bv:foreign_keys=off
-- 0006 geri alma (yalnız geliştirme/test). Eski şemaya sığmayan kayıtlar:
-- eksik taslaklar ve görselleri silinir; yeni durumlar en yakın eski duruma döner
-- (pending_review/rejected → draft, suspended → removed).

DROP TABLE user_settings;
DROP TABLE listing_status_events;

DELETE FROM listing_images WHERE listing_id IN (
  SELECT id FROM listings WHERE category_id IS NULL OR title IS NULL OR condition IS NULL
     OR daily_price_kurus IS NULL OR public_city IS NULL OR public_district IS NULL);
DELETE FROM availability_blocks WHERE listing_id IN (
  SELECT id FROM listings WHERE category_id IS NULL OR title IS NULL OR condition IS NULL
     OR daily_price_kurus IS NULL OR public_city IS NULL OR public_district IS NULL);
DELETE FROM favorites WHERE listing_id IN (
  SELECT id FROM listings WHERE category_id IS NULL OR title IS NULL OR condition IS NULL
     OR daily_price_kurus IS NULL OR public_city IS NULL OR public_district IS NULL);
DELETE FROM listings WHERE category_id IS NULL OR title IS NULL OR condition IS NULL
   OR daily_price_kurus IS NULL OR public_city IS NULL OR public_district IS NULL;

CREATE TABLE listings_eski (
  id                  INTEGER PRIMARY KEY,
  owner_id            INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  category_id         INTEGER NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  pickup_address_id   INTEGER REFERENCES private_addresses (id) ON DELETE SET NULL,  -- özel
  title               TEXT    NOT NULL CHECK (length(title) BETWEEN 3 AND 80),
  description         TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  condition           TEXT    NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'fair')),
  daily_price_kurus   INTEGER NOT NULL CHECK (daily_price_kurus BETWEEN 100 AND 10000000),
  deposit_kurus       INTEGER NOT NULL DEFAULT 0 CHECK (deposit_kurus BETWEEN 0 AND 100000000),
  currency            TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  min_days            INTEGER NOT NULL DEFAULT 1 CHECK (min_days >= 1),
  max_days            INTEGER NOT NULL DEFAULT 30 CHECK (max_days <= 365),
  delivery_pickup     INTEGER NOT NULL DEFAULT 1 CHECK (delivery_pickup IN (0, 1)),
  delivery_by_owner   INTEGER NOT NULL DEFAULT 0 CHECK (delivery_by_owner IN (0, 1)),
  -- KAMUSAL konum: yalnız bölge adı ve en fazla 2 ondalık (~1 km) yuvarlanmış koordinat
  public_city         TEXT    NOT NULL CHECK (length(public_city) BETWEEN 2 AND 60),
  public_district     TEXT    NOT NULL CHECK (length(public_district) BETWEEN 2 AND 60),
  public_neighborhood TEXT CHECK (public_neighborhood IS NULL OR length(public_neighborhood) BETWEEN 2 AND 60),
  approx_lat          REAL CHECK (approx_lat IS NULL OR (approx_lat BETWEEN -90 AND 90
                        AND abs(approx_lat * 100 - round(approx_lat * 100)) < 0.000001)),
  approx_lng          REAL CHECK (approx_lng IS NULL OR (approx_lng BETWEEN -180 AND 180
                        AND abs(approx_lng * 100 - round(approx_lng * 100)) < 0.000001)),
  status              TEXT    NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'published', 'paused', 'archived', 'removed')),
  is_demo             INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  published_at        TEXT,
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  deleted_at          TEXT,
  CHECK (max_days >= min_days),
  CHECK (delivery_pickup + delivery_by_owner >= 1),
  CHECK (status <> 'published' OR published_at IS NOT NULL),
  CHECK ((approx_lat IS NULL) = (approx_lng IS NULL))
) STRICT;

INSERT INTO listings_eski (id, owner_id, category_id, pickup_address_id, title, description, condition,
  daily_price_kurus, deposit_kurus, currency, min_days, max_days, delivery_pickup, delivery_by_owner,
  public_city, public_district, public_neighborhood, approx_lat, approx_lng, status, is_demo,
  published_at, created_at, updated_at, deleted_at)
SELECT id, owner_id, category_id, pickup_address_id, title, description, condition,
  daily_price_kurus, deposit_kurus, currency, min_days, max_days, delivery_pickup, delivery_by_owner,
  public_city, public_district, public_neighborhood, approx_lat, approx_lng,
  CASE status WHEN 'pending_review' THEN 'draft' WHEN 'rejected' THEN 'draft' WHEN 'suspended' THEN 'removed' ELSE status END,
  is_demo, published_at, created_at, updated_at, deleted_at
  FROM listings;

DROP TABLE listings;
-- Eski adlandırma kipi: diğer tabloların tetikleyicileri (rentals, listing_reports) "listings"
-- adını zaten kullanıyor; yeniden adlandırma onları yeniden yazmaya çalışmasın.
PRAGMA legacy_alter_table = ON;
ALTER TABLE listings_eski RENAME TO listings;
PRAGMA legacy_alter_table = OFF;

CREATE INDEX listings_owner_idx ON listings (owner_id);
CREATE INDEX listings_search_idx ON listings (status, category_id, daily_price_kurus) WHERE deleted_at IS NULL;
CREATE INDEX listings_area_idx ON listings (public_city, public_district) WHERE deleted_at IS NULL;

-- Sahiplik: teslim adresi ilan sahibine ait olmalı.
CREATE TRIGGER listings_pickup_owner_insert
BEFORE INSERT ON listings
WHEN NEW.pickup_address_id IS NOT NULL
 AND (SELECT user_id FROM private_addresses WHERE id = NEW.pickup_address_id) IS NOT NEW.owner_id
BEGIN
  SELECT RAISE(ABORT, 'teslim adresi ilan sahibine ait degil');
END;

CREATE TRIGGER listings_pickup_owner_update
BEFORE UPDATE OF pickup_address_id, owner_id ON listings
WHEN NEW.pickup_address_id IS NOT NULL
 AND (SELECT user_id FROM private_addresses WHERE id = NEW.pickup_address_id) IS NOT NEW.owner_id
BEGIN
  SELECT RAISE(ABORT, 'teslim adresi ilan sahibine ait degil');
END;
