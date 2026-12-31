-- 0041 · Mevsim kampanyaları (2026-12-25)
-- Yalnız yeni tablo ekler. CRM'deki campaigns tablosundan ayrıdır: o tablo ileti planıdır, bu tablo sitedeki beş mevsim seçkisidir.
-- Burada ürün, fiyat ve indirim durmaz; ürünler yayındaki ilanlardan, eşya grupları server/lib/sezon.js'ten gelir.
CREATE TABLE seasonal_campaigns (
  slug       TEXT    PRIMARY KEY CHECK (slug IN ('yeni-yil', 'ramazan-bayrami', 'bahar', 'mezuniyet', 'yaz')),
  start_date TEXT    NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_date   TEXT    NOT NULL CHECK (end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND end_date >= start_date),
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  updated_at TEXT    NOT NULL
) STRICT;

-- İlk tarihler; pazarlama ekibi CRM'den değiştirir. Ramazan Bayramı 9–11 Mart 2027 (Diyanet takvimi).
INSERT INTO seasonal_campaigns (slug, start_date, end_date, updated_at) VALUES
  ('yeni-yil',        '2026-12-10', '2027-01-05', '2026-12-25T00:00:00.000Z'),
  ('ramazan-bayrami', '2027-02-27', '2027-03-11', '2026-12-25T00:00:00.000Z'),
  ('bahar',           '2027-03-20', '2027-05-31', '2026-12-25T00:00:00.000Z'),
  ('mezuniyet',       '2027-05-20', '2027-07-10', '2026-12-25T00:00:00.000Z'),
  ('yaz',             '2027-06-01', '2027-09-15', '2026-12-25T00:00:00.000Z');
