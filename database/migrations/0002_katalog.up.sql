-- 0002 · Kategori, özel adres, ilan, görsel, müsaitlik, favori
-- Takvim günleri "YYYY-MM-DD" (Türkiye takvim günü); aralıklar yarı açık [start_date, end_date).

CREATE TABLE categories (
  id         INTEGER PRIMARY KEY,
  slug       TEXT    NOT NULL UNIQUE
             CHECK (length(slug) BETWEEN 2 AND 60 AND slug NOT GLOB '*[^a-z0-9-]*'),
  name       TEXT    NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  parent_id  INTEGER REFERENCES categories (id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT    NOT NULL,
  CHECK (parent_id IS NULL OR parent_id <> id)
) STRICT;

-- ÖZEL: yalnız sahibi görür. Kamusal ilan yanıtlarıyla birleştirilmez.
CREATE TABLE private_addresses (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label        TEXT    NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
  line1        TEXT    NOT NULL CHECK (length(line1) BETWEEN 3 AND 200),
  line2        TEXT CHECK (line2 IS NULL OR length(line2) <= 200),
  neighborhood TEXT    NOT NULL CHECK (length(neighborhood) BETWEEN 2 AND 80),
  district     TEXT    NOT NULL CHECK (length(district) BETWEEN 2 AND 80),
  city         TEXT    NOT NULL CHECK (length(city) BETWEEN 2 AND 80),
  postal_code  TEXT CHECK (postal_code IS NULL OR (length(postal_code) = 5 AND postal_code NOT GLOB '*[^0-9]*')),
  latitude     REAL CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude    REAL CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  is_demo      INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL,
  deleted_at   TEXT,
  CHECK ((latitude IS NULL) = (longitude IS NULL))
) STRICT;
CREATE INDEX private_addresses_user_idx ON private_addresses (user_id) WHERE deleted_at IS NULL;

CREATE TABLE listings (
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

CREATE TABLE listing_images (
  id         INTEGER PRIMARY KEY,
  listing_id INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  path       TEXT    NOT NULL CHECK (length(path) BETWEEN 5 AND 300 AND path NOT LIKE '%..%'),
  alt_text   TEXT    NOT NULL CHECK (length(alt_text) BETWEEN 5 AND 300),
  width      INTEGER CHECK (width IS NULL OR width > 0),
  height     INTEGER CHECK (height IS NULL OR height > 0),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TEXT    NOT NULL,
  deleted_at TEXT
) STRICT;
CREATE INDEX listing_images_listing_idx ON listing_images (listing_id, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE availability_blocks (
  id         INTEGER PRIMARY KEY,
  listing_id INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  start_date TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date   TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  reason     TEXT    NOT NULL DEFAULT 'owner_block' CHECK (reason IN ('owner_block', 'maintenance')),
  note       TEXT CHECK (note IS NULL OR length(note) <= 200),
  created_at TEXT    NOT NULL,
  CHECK (end_date > start_date)
) STRICT;
CREATE INDEX availability_blocks_listing_idx ON availability_blocks (listing_id, start_date, end_date);

CREATE TABLE favorites (
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  listing_id INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL,
  PRIMARY KEY (user_id, listing_id)
) STRICT;
CREATE INDEX favorites_listing_idx ON favorites (listing_id);
