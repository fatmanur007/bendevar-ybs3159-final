-- 0008 geri alma (yalnız geliştirme/test). Ödeme, iade, depozito, hak ediş ve defter kayıtları
-- silinir; 0003'teki boş tablolar ve 0007'deki hak ediş tetikleyicileri geri kurulur.
-- Bu göçle kesinleşmiş kiralamalar 'confirmed' kalır (payment_status 'paid').

DROP TRIGGER rentals_no_new_waiver;
DROP TRIGGER rentals_confirm_requires_payment;
DROP TABLE sim_submerchants;
DROP TABLE sim_refunds;
DROP TABLE sim_checkouts;
DROP TABLE ledger_entries;
DROP TABLE payouts;
DROP TABLE refunds;
DROP TABLE deposit_claims;
DROP TABLE deposits;
DROP TABLE payment_events;
DROP TABLE payments;
DROP TABLE payout_accounts;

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

-- Açık uyuşmazlık varken eşya sahibine hak ediş ödenmiş sayılamaz (ödeme P09'da).
CREATE TRIGGER payouts_dispute_hold_insert
BEFORE INSERT ON payouts
WHEN NEW.status = 'paid' AND (SELECT dispute_status FROM rentals WHERE id = NEW.rental_id) = 'open'
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik acikken hak edis odenemez');
END;

CREATE TRIGGER payouts_dispute_hold_update
BEFORE UPDATE OF status ON payouts
WHEN NEW.status = 'paid' AND (SELECT dispute_status FROM rentals WHERE id = NEW.rental_id) = 'open'
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik acikken hak edis odenemez');
END;
