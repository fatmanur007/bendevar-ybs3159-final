-- 0003 · Kiralama, durum tarihçesi, ödeme, depozito, iade, hak ediş
-- Para: tam sayı kuruş. Komisyon: baz puan (1200 = %12). Depozito gelir değildir ve toplama girmez.

CREATE TABLE rentals (
  id                  INTEGER PRIMARY KEY,
  listing_id          INTEGER NOT NULL REFERENCES listings (id) ON DELETE RESTRICT,
  renter_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  owner_id            INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  start_date          TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date            TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  days                INTEGER NOT NULL CHECK (days >= 1),
  -- Ayrı durum eksenleri (depozito: deposits tablosu)
  status              TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'rejected', 'expired')),
  payment_status      TEXT    NOT NULL DEFAULT 'unpaid'
                      CHECK (payment_status IN ('unpaid', 'authorized', 'paid', 'failed', 'refund_pending', 'refunded', 'partially_refunded')),
  dispute_status      TEXT    NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'open', 'resolved')),
  -- Fiyat anlık görüntüsü (talep anında sunucu hesaplar)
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
  CHECK (renter_id <> owner_id),                                      -- kendi ilanını kiralayamaz
  CHECK (end_date > start_date),
  CHECK (julianday(end_date) - julianday(start_date) = days),
  CHECK (subtotal_kurus = daily_price_kurus * days),
  CHECK (discount_kurus <= subtotal_kurus),
  CHECK (commission_kurus = ((subtotal_kurus - discount_kurus) * commission_rate_bp + 5000) / 10000),
  CHECK (commission_kurus + owner_earning_kurus = subtotal_kurus - discount_kurus),
  CHECK (total_kurus = subtotal_kurus - discount_kurus + service_fee_kurus)
) STRICT;
CREATE INDEX rentals_listing_dates_idx ON rentals (listing_id, start_date, end_date);
CREATE INDEX rentals_renter_idx ON rentals (renter_id, created_at);
CREATE INDEX rentals_owner_idx ON rentals (owner_id, created_at);

-- owner_id ilanın gerçek sahibi olmalı (istemciden gelen değere güvenilmez).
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

-- Takvim koruması: etkin (confirmed / in_progress) kiralamalar [start, end) aralığında
-- birbiriyle ya da sahibin kapattığı günlerle çakışamaz.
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

-- Sahip, etkin kiralamanın günlerini sonradan kapatamaz.
CREATE TRIGGER availability_blocks_no_rental_overlap
BEFORE INSERT ON availability_blocks
WHEN EXISTS (SELECT 1 FROM rentals r
              WHERE r.listing_id = NEW.listing_id AND r.status IN ('confirmed', 'in_progress')
                AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;

CREATE TABLE rental_status_events (
  id            INTEGER PRIMARY KEY,
  rental_id     INTEGER NOT NULL REFERENCES rentals (id) ON DELETE CASCADE,
  axis          TEXT    NOT NULL CHECK (axis IN ('rental', 'payment', 'deposit', 'dispute')),
  from_status   TEXT,
  to_status     TEXT    NOT NULL,
  actor_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  actor_kind    TEXT    NOT NULL CHECK (actor_kind IN ('renter', 'owner', 'ops', 'admin', 'system')),
  reason        TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  created_at    TEXT    NOT NULL,
  CHECK (from_status IS NULL OR from_status <> to_status)
) STRICT;
CREATE INDEX rental_status_events_rental_idx ON rental_status_events (rental_id, id);

-- Kart verisi hiçbir tabloda tutulmaz. Sağlayıcı şimdilik yalnız simülasyon (P09'da genişler).
CREATE TABLE payments (
  id                  INTEGER PRIMARY KEY,
  rental_id           INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  provider            TEXT    NOT NULL CHECK (provider IN ('simulation')),
  provider_payment_id TEXT CHECK (provider_payment_id IS NULL OR length(provider_payment_id) <= 100),
  idempotency_key     TEXT    NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 100),
  amount_kurus        INTEGER NOT NULL CHECK (amount_kurus > 0),
  currency            TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  status              TEXT    NOT NULL DEFAULT 'initiated'
                      CHECK (status IN ('initiated', 'authorized', 'paid', 'failed', 'cancelled')),
  is_test             INTEGER NOT NULL DEFAULT 1 CHECK (is_test IN (0, 1)),
  failure_code        TEXT CHECK (failure_code IS NULL OR length(failure_code) <= 60),
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  UNIQUE (provider, provider_payment_id)
) STRICT;
CREATE INDEX payments_rental_idx ON payments (rental_id);

CREATE TABLE deposits (
  id             INTEGER PRIMARY KEY,
  rental_id      INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE RESTRICT,
  amount_kurus   INTEGER NOT NULL CHECK (amount_kurus >= 0),
  captured_kurus INTEGER NOT NULL DEFAULT 0 CHECK (captured_kurus >= 0),
  currency       TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  status         TEXT    NOT NULL DEFAULT 'not_held'
                 CHECK (status IN ('not_held', 'held', 'released', 'partially_captured', 'captured')),
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL,
  CHECK (captured_kurus <= amount_kurus)
) STRICT;

CREATE TABLE refunds (
  id              INTEGER PRIMARY KEY,
  payment_id      INTEGER NOT NULL REFERENCES payments (id) ON DELETE RESTRICT,
  idempotency_key TEXT    NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 100),
  amount_kurus    INTEGER NOT NULL CHECK (amount_kurus > 0),
  currency        TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  reason          TEXT    NOT NULL CHECK (reason IN ('cancellation', 'rejection', 'expiry', 'dispute', 'other')),
  status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
) STRICT;
CREATE INDEX refunds_payment_idx ON refunds (payment_id);

-- Başarısız olmayan iadelerin toplamı ödeme tutarını aşamaz.
CREATE TRIGGER refunds_not_over_payment
BEFORE INSERT ON refunds
WHEN NEW.status <> 'failed' AND
  (SELECT COALESCE(SUM(amount_kurus), 0) FROM refunds WHERE payment_id = NEW.payment_id AND status <> 'failed')
  + NEW.amount_kurus > (SELECT amount_kurus FROM payments WHERE id = NEW.payment_id)
BEGIN
  SELECT RAISE(ABORT, 'iade toplami odeme tutarini asiyor');
END;

CREATE TABLE payouts (
  id           INTEGER PRIMARY KEY,
  owner_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  rental_id    INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE RESTRICT,
  amount_kurus INTEGER NOT NULL CHECK (amount_kurus >= 0),
  currency     TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'on_hold', 'paid', 'cancelled')),
  paid_at      TEXT,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL,
  CHECK ((status = 'paid') = (paid_at IS NOT NULL))
) STRICT;
CREATE INDEX payouts_owner_idx ON payouts (owner_id, status);

CREATE TRIGGER payouts_owner_insert
BEFORE INSERT ON payouts
WHEN NEW.owner_id IS NOT (SELECT owner_id FROM rentals WHERE id = NEW.rental_id)
BEGIN
  SELECT RAISE(ABORT, 'hak edis sahibi kiralamanin esya sahibi degil');
END;
