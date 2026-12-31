-- bv:foreign_keys=off
-- 0007 geri alma (yalnız geliştirme/test). Eski şemaya sığmayan kayıtlar:
-- 'approved' (ödeme bekleyen hold) eski şemada yok → 'pending' olur. Teslim/iade onayları,
-- iptal bilgisi, buluşma notu, kanıt fotoğrafı kayıtları ve hasar raporları silinir
-- (fotoğraf dosyaları diskte kalır; elle silinebilir).

DROP TRIGGER payouts_dispute_hold_insert;
DROP TRIGGER payouts_dispute_hold_update;
DROP TABLE damage_reports;
DROP TABLE rental_evidence;
DROP TABLE rental_events;

CREATE TABLE rentals_eski (
  id                  INTEGER PRIMARY KEY,
  listing_id          INTEGER NOT NULL REFERENCES listings (id) ON DELETE RESTRICT,
  renter_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  owner_id            INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  start_date          TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date            TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  days                INTEGER NOT NULL CHECK (days >= 1),
  status              TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'rejected', 'expired')),
  payment_status      TEXT    NOT NULL DEFAULT 'unpaid'
                      CHECK (payment_status IN ('unpaid', 'authorized', 'paid', 'failed', 'refund_pending', 'refunded', 'partially_refunded')),
  dispute_status      TEXT    NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'open', 'resolved')),
  daily_price_kurus   INTEGER NOT NULL CHECK (daily_price_kurus > 0),
  subtotal_kurus      INTEGER NOT NULL CHECK (subtotal_kurus >= 0),
  discount_kurus      INTEGER NOT NULL DEFAULT 0 CHECK (discount_kurus >= 0),
  service_fee_kurus   INTEGER NOT NULL DEFAULT 0 CHECK (service_fee_kurus >= 0),
  commission_rate_bp  INTEGER NOT NULL CHECK (commission_rate_bp BETWEEN 0 AND 10000),
  commission_kurus    INTEGER NOT NULL CHECK (commission_kurus >= 0),
  owner_earning_kurus INTEGER NOT NULL CHECK (owner_earning_kurus >= 0),
  deposit_kurus       INTEGER NOT NULL DEFAULT 0 CHECK (deposit_kurus >= 0),
  total_kurus         INTEGER NOT NULL CHECK (total_kurus >= 0),
  currency            TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  request_key         TEXT UNIQUE CHECK (request_key IS NULL OR length(request_key) BETWEEN 16 AND 100),
  hold_expires_at     TEXT,
  pickup_planned_at   TEXT,
  pickup_actual_at    TEXT,
  return_planned_at   TEXT,
  return_actual_at    TEXT,
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  CHECK (renter_id <> owner_id),
  CHECK (end_date > start_date),
  CHECK (julianday(end_date) - julianday(start_date) = days),
  CHECK (subtotal_kurus = daily_price_kurus * days),
  CHECK (discount_kurus <= subtotal_kurus),
  CHECK (commission_kurus = ((subtotal_kurus - discount_kurus) * commission_rate_bp + 5000) / 10000),
  CHECK (commission_kurus + owner_earning_kurus = subtotal_kurus - discount_kurus),
  CHECK (total_kurus = subtotal_kurus - discount_kurus + service_fee_kurus)
) STRICT;

INSERT INTO rentals_eski (
  id, listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, dispute_status,
  daily_price_kurus, subtotal_kurus, discount_kurus, service_fee_kurus, commission_rate_bp, commission_kurus,
  owner_earning_kurus, deposit_kurus, total_kurus, currency, request_key,
  hold_expires_at, pickup_planned_at, pickup_actual_at, return_planned_at, return_actual_at, created_at, updated_at)
SELECT
  id, listing_id, renter_id, owner_id, start_date, end_date, days,
  CASE status WHEN 'approved' THEN 'pending' ELSE status END,
  payment_status, dispute_status,
  daily_price_kurus, subtotal_kurus, discount_kurus, service_fee_kurus, commission_rate_bp, commission_kurus,
  owner_earning_kurus, deposit_kurus, total_kurus, currency, request_key,
  CASE WHEN status = 'approved' THEN NULL ELSE hold_expires_at END,
  pickup_planned_at, pickup_actual_at, return_planned_at, return_actual_at, created_at, updated_at
  FROM rentals;

DROP TABLE rentals;
PRAGMA legacy_alter_table = ON;
ALTER TABLE rentals_eski RENAME TO rentals;
PRAGMA legacy_alter_table = OFF;

CREATE INDEX rentals_listing_dates_idx ON rentals (listing_id, start_date, end_date);
CREATE INDEX rentals_renter_idx ON rentals (renter_id, created_at);
CREATE INDEX rentals_owner_idx ON rentals (owner_id, created_at);

CREATE TRIGGER rentals_owner_insert
BEFORE INSERT ON rentals
WHEN NEW.owner_id IS NOT (SELECT owner_id FROM listings WHERE id = NEW.listing_id)
BEGIN
  SELECT RAISE(ABORT, 'kiralama sahibi ilan sahibiyle ayni degil');
END;

CREATE TRIGGER rentals_owner_update
BEFORE UPDATE OF owner_id, listing_id ON rentals
WHEN NEW.owner_id IS NOT (SELECT owner_id FROM listings WHERE id = NEW.listing_id)
BEGIN
  SELECT RAISE(ABORT, 'kiralama sahibi ilan sahibiyle ayni degil');
END;

CREATE TRIGGER rentals_calendar_insert
BEFORE INSERT ON rentals
WHEN NEW.status IN ('confirmed', 'in_progress') AND (
  EXISTS (SELECT 1 FROM rentals r
           WHERE r.listing_id = NEW.listing_id AND r.status IN ('confirmed', 'in_progress')
             AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
  OR EXISTS (SELECT 1 FROM availability_blocks b
              WHERE b.listing_id = NEW.listing_id AND b.start_date < NEW.end_date AND NEW.start_date < b.end_date))
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;

CREATE TRIGGER rentals_calendar_update
BEFORE UPDATE OF status, start_date, end_date, listing_id ON rentals
WHEN NEW.status IN ('confirmed', 'in_progress') AND (
  EXISTS (SELECT 1 FROM rentals r
           WHERE r.id <> NEW.id AND r.listing_id = NEW.listing_id AND r.status IN ('confirmed', 'in_progress')
             AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
  OR EXISTS (SELECT 1 FROM availability_blocks b
              WHERE b.listing_id = NEW.listing_id AND b.start_date < NEW.end_date AND NEW.start_date < b.end_date))
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;

DROP TRIGGER availability_blocks_no_rental_overlap;
CREATE TRIGGER availability_blocks_no_rental_overlap
BEFORE INSERT ON availability_blocks
WHEN EXISTS (SELECT 1 FROM rentals r
              WHERE r.listing_id = NEW.listing_id AND r.status IN ('confirmed', 'in_progress')
                AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;
