-- bv:foreign_keys=off
-- 0006 · İlan yönetimi, moderasyon durumları ve hesap ayarları (P07)
--
-- listings tablosu SQLite'ın resmî "tabloyu yeniden kur" yöntemiyle değişir
-- (https://www.sqlite.org/lang_altertable.html#otheralter): yeni tablo → veriyi kopyala →
-- eskisini sil → adını değiştir → dizin ve tetikleyicileri yeniden kur. Çalıştırıcı bu
-- dosyada yabancı anahtarları işlem DIŞINDA kapatır, işlem içinde foreign_key_check yapar.
--
-- Değişenler:
-- 1. Taslak eksik olabilir: başlık, kategori, fiyat, kondisyon ve kamusal bölge taslakta boş
--    kalabilir. Taslak DIŞINDAKİ her durumda bu alanlar veri tabanı kısıtıyla zorunludur.
-- 2. Yeni durumlar: pending_review (inceleme bekliyor), rejected (reddedildi),
--    suspended (platform tarafından askıya alındı). paused = sahibin kendi duraklatması.
--    removed eski kayıtlar için korunur.
-- 3. Yeni alanlar: marka, model, kurallar, sahibin teslim mesafesi, sihirbaz adımı,
--    sahibe gösterilen durum gerekçesi, incelemeye gönderilme zamanı.

CREATE TABLE listings_yeni (
  id                  INTEGER PRIMARY KEY,
  owner_id            INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  category_id         INTEGER REFERENCES categories (id) ON DELETE RESTRICT,
  pickup_address_id   INTEGER REFERENCES private_addresses (id) ON DELETE SET NULL,  -- özel
  title               TEXT CHECK (title IS NULL OR length(title) BETWEEN 3 AND 80),
  brand               TEXT CHECK (brand IS NULL OR length(brand) BETWEEN 1 AND 60),
  model               TEXT CHECK (model IS NULL OR length(model) BETWEEN 1 AND 60),
  description         TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  condition           TEXT CHECK (condition IS NULL OR condition IN ('new', 'like_new', 'good', 'fair')),
  daily_price_kurus   INTEGER CHECK (daily_price_kurus IS NULL OR daily_price_kurus BETWEEN 100 AND 10000000),
  deposit_kurus       INTEGER NOT NULL DEFAULT 0 CHECK (deposit_kurus BETWEEN 0 AND 100000000),
  currency            TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  min_days            INTEGER NOT NULL DEFAULT 1 CHECK (min_days >= 1),
  max_days            INTEGER NOT NULL DEFAULT 30 CHECK (max_days <= 365),
  delivery_pickup     INTEGER NOT NULL DEFAULT 1 CHECK (delivery_pickup IN (0, 1)),
  delivery_by_owner   INTEGER NOT NULL DEFAULT 0 CHECK (delivery_by_owner IN (0, 1)),
  delivery_radius_km  INTEGER CHECK (delivery_radius_km IS NULL OR delivery_radius_km BETWEEN 1 AND 50),
  rules               TEXT CHECK (rules IS NULL OR length(rules) BETWEEN 1 AND 1000),
  -- KAMUSAL konum: yalnız bölge adı ve en fazla 2 ondalık (~1 km) yuvarlanmış koordinat
  public_city         TEXT CHECK (public_city IS NULL OR length(public_city) BETWEEN 2 AND 60),
  public_district     TEXT CHECK (public_district IS NULL OR length(public_district) BETWEEN 2 AND 60),
  public_neighborhood TEXT CHECK (public_neighborhood IS NULL OR length(public_neighborhood) BETWEEN 2 AND 60),
  approx_lat          REAL CHECK (approx_lat IS NULL OR (approx_lat BETWEEN -90 AND 90
                        AND abs(approx_lat * 100 - round(approx_lat * 100)) < 0.000001)),
  approx_lng          REAL CHECK (approx_lng IS NULL OR (approx_lng BETWEEN -180 AND 180
                        AND abs(approx_lng * 100 - round(approx_lng * 100)) < 0.000001)),
  status              TEXT    NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'paused',
                                        'suspended', 'archived', 'removed')),
  status_reason       TEXT CHECK (status_reason IS NULL OR length(status_reason) BETWEEN 1 AND 500),
  wizard_step         INTEGER NOT NULL DEFAULT 1 CHECK (wizard_step BETWEEN 1 AND 6),
  is_demo             INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  submitted_at        TEXT,
  published_at        TEXT,
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  deleted_at          TEXT,
  CHECK (max_days >= min_days),
  CHECK (delivery_pickup + delivery_by_owner >= 1),
  CHECK (delivery_by_owner = 1 OR delivery_radius_km IS NULL),
  CHECK (status <> 'published' OR published_at IS NOT NULL),
  CHECK ((approx_lat IS NULL) = (approx_lng IS NULL)),
  -- Taslak dışındaki her durumda ilan eksiksizdir.
  CHECK (status = 'draft' OR (category_id IS NOT NULL AND title IS NOT NULL AND condition IS NOT NULL
                              AND daily_price_kurus IS NOT NULL AND public_city IS NOT NULL
                              AND public_district IS NOT NULL)),
  -- Reddedilen ya da askıya alınan ilanda sahip gerekçeyi görür.
  CHECK (status NOT IN ('rejected', 'suspended') OR status_reason IS NOT NULL)
) STRICT;

INSERT INTO listings_yeni (id, owner_id, category_id, pickup_address_id, title, description, condition,
  daily_price_kurus, deposit_kurus, currency, min_days, max_days, delivery_pickup, delivery_by_owner,
  public_city, public_district, public_neighborhood, approx_lat, approx_lng, status, wizard_step, is_demo,
  published_at, created_at, updated_at, deleted_at)
SELECT id, owner_id, category_id, pickup_address_id, title, description, condition,
  daily_price_kurus, deposit_kurus, currency, min_days, max_days, delivery_pickup, delivery_by_owner,
  public_city, public_district, public_neighborhood, approx_lat, approx_lng, status, 6, is_demo,
  published_at, created_at, updated_at, deleted_at
  FROM listings;

DROP TABLE listings;
-- Eski adlandırma kipi: diğer tabloların tetikleyicileri (rentals, listing_reports) "listings"
-- adını zaten kullanıyor; yeniden adlandırma onları yeniden yazmaya çalışmasın.
PRAGMA legacy_alter_table = ON;
ALTER TABLE listings_yeni RENAME TO listings;
PRAGMA legacy_alter_table = OFF;

CREATE INDEX listings_owner_idx ON listings (owner_id, status);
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

-- Durum geçmişi: her yayın, duraklatma, inceleme, ret ve askı kararı burada iz bırakır.
-- reason sahibe gösterilebilen metindir; rule_codes otomatik kuralların kodlarıdır (JSON dizi).
CREATE TABLE listing_status_events (
  id            INTEGER PRIMARY KEY,
  listing_id    INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT    NOT NULL,
  actor_kind    TEXT    NOT NULL CHECK (actor_kind IN ('owner', 'system', 'staff')),
  actor_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reason        TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  rule_codes    TEXT CHECK (rule_codes IS NULL OR json_valid(rule_codes)),
  rules_version TEXT CHECK (rules_version IS NULL OR length(rules_version) <= 40),
  created_at    TEXT    NOT NULL,
  CHECK ((actor_kind = 'system') = (actor_user_id IS NULL))
) STRICT;
CREATE INDEX listing_status_events_listing_idx ON listing_status_events (listing_id, id);
CREATE INDEX listing_status_events_review_idx ON listing_status_events (to_status, created_at);

-- Hesap ayarları (bir kullanıcıya bir satır). Pazarlama izni consents tablosunda kalır.
CREATE TABLE user_settings (
  user_id               INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  default_mode          TEXT    NOT NULL DEFAULT 'renter' CHECK (default_mode IN ('renter', 'owner')),
  notify_rental_email   INTEGER NOT NULL DEFAULT 1 CHECK (notify_rental_email IN (0, 1)),
  notify_message_email  INTEGER NOT NULL DEFAULT 1 CHECK (notify_message_email IN (0, 1)),
  notify_reminder_email INTEGER NOT NULL DEFAULT 1 CHECK (notify_reminder_email IN (0, 1)),
  updated_at            TEXT    NOT NULL
) STRICT;
