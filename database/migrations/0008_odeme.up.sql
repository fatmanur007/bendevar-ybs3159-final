-- 0008 · Ödeme, komisyon, depozito, iade ve hak ediş (P09, yalnız simülasyon)
--
-- Kurallar ve gerekçeler: docs/v2/p09-odeme.md. Kart numarası, CVV, son kullanma tarihi
-- hiçbir tabloda tutulmaz: kart bilgisi yalnız ödeme kuruluşunun barındırdığı sayfada girilir
-- (bu aşamada TEST etiketli simülasyon sayfası; kart alanı yoktur).
--
-- 0003'teki payments / deposits / refunds / payouts tabloları hiç kullanılmadı (P08'e dek
-- ödeme yoktu); bu göç onları P09 modeline göre yeniden kurar.
--
-- Ayrı kayıtlar:
--   payments        ödeme niyeti (intent): her deneme bir satır; idempotency anahtarı ve
--                   sağlayıcının oturum belirteci benzersiz. Kiralamaya yalnız bir ödeme
--                   "kabul edilir" (accepted); geç ya da mükerrer gelen başarı kayıt altına
--                   alınır ve tamamı iade edilir.
--   payment_events  imzalı webhook olayları (gelen kutusu): olay kimliği benzersiz.
--   deposits        depozito: kart üzerinde ön provizyon (bloke), tahsil edilmez.
--   deposit_claims  hasar kesintisi teklifi: eşya sahibi önerir, kiracı kabul ederse tahsil.
--   refunds         iadeler; komisyon ve sahip payı düzeltmesi satırda ayrı.
--   payouts         eşya sahibinin hak edişi (kira payı + kabul edilen depozito kesintisi).
--   ledger_entries  değişmez muhasebe defteri: tahsilat, komisyon, KDV, sahip payı, ödeme
--                   kuruluşu ücreti, iade, depozito ve hak ediş hareketleri ayrı satırlar.
--   payout_accounts eşya sahibinin ödeme kuruluşundaki alt üye kaydı (simülasyonda TEST anahtarı).
--   sim_*           simülasyon ödeme kuruluşunun kendi kayıtları (gerçek sağlayıcıda bulunmaz).

DROP TRIGGER payouts_dispute_hold_insert;
DROP TRIGGER payouts_dispute_hold_update;
DROP TABLE payouts;
DROP TABLE refunds;
DROP TABLE deposits;
DROP TABLE payments;

/* ------------------------------------------------------------------ */
CREATE TABLE payout_accounts (
  id              INTEGER PRIMARY KEY,
  user_id         INTEGER NOT NULL UNIQUE REFERENCES users (id) ON DELETE RESTRICT,
  provider        TEXT    NOT NULL CHECK (provider IN ('simulation')),
  submerchant_key TEXT    NOT NULL UNIQUE CHECK (length(submerchant_key) BETWEEN 8 AND 100),
  is_test         INTEGER NOT NULL DEFAULT 1 CHECK (is_test IN (0, 1)),
  created_at      TEXT    NOT NULL,
  CHECK (provider <> 'simulation' OR is_test = 1)
) STRICT;

/* ------------------------------------------------------------------ */
CREATE TABLE payments (
  id                  INTEGER PRIMARY KEY,
  rental_id           INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  purpose             TEXT    NOT NULL CHECK (purpose IN ('rental', 'deposit')),
  provider            TEXT    NOT NULL CHECK (provider IN ('simulation')),
  is_test             INTEGER NOT NULL DEFAULT 1 CHECK (is_test IN (0, 1)),
  conversation_id     TEXT    NOT NULL UNIQUE CHECK (length(conversation_id) BETWEEN 16 AND 64),
  idempotency_key     TEXT    NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 100),
  provider_token      TEXT    UNIQUE CHECK (provider_token IS NULL OR length(provider_token) <= 100),
  provider_payment_id TEXT    UNIQUE CHECK (provider_payment_id IS NULL OR length(provider_payment_id) <= 100),
  provider_preauth_id TEXT    UNIQUE CHECK (provider_preauth_id IS NULL OR length(provider_preauth_id) <= 100),
  -- Tutar anlık görüntüsü (kiralamanın teklif kaydından; istemciye güvenilmez)
  charge_kurus        INTEGER NOT NULL CHECK (charge_kurus >= 0),       -- tahsil edilecek kira toplamı
  preauth_kurus       INTEGER NOT NULL CHECK (preauth_kurus >= 0),      -- bloke edilecek depozito
  commission_rate_bp  INTEGER NOT NULL CHECK (commission_rate_bp BETWEEN 0 AND 10000),
  commission_kurus    INTEGER NOT NULL CHECK (commission_kurus >= 0),
  owner_share_kurus   INTEGER NOT NULL CHECK (owner_share_kurus >= 0),
  provider_fee_kurus  INTEGER NOT NULL DEFAULT 0 CHECK (provider_fee_kurus >= 0),
  currency            TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  status              TEXT    NOT NULL DEFAULT 'initiated'
                      CHECK (status IN ('initiated', 'processing', 'paid', 'failed', 'cancelled', 'expired')),
  accepted            INTEGER NOT NULL DEFAULT 0 CHECK (accepted IN (0, 1)),
  failure_code        TEXT CHECK (failure_code IS NULL OR length(failure_code) <= 60),
  expires_at          TEXT    NOT NULL,
  paid_at             TEXT,
  preauth_released_at TEXT,                                             -- kabul edilmeyen ödemenin blokesi çözüldü
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  CHECK (charge_kurus + preauth_kurus > 0),
  CHECK ((purpose = 'rental' AND charge_kurus > 0) OR (purpose = 'deposit' AND charge_kurus = 0 AND preauth_kurus > 0)),
  CHECK (commission_kurus + owner_share_kurus = charge_kurus),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
  CHECK (accepted = 0 OR status = 'paid'),
  CHECK (status <> 'paid' OR charge_kurus = 0 OR provider_payment_id IS NOT NULL),
  CHECK (status <> 'paid' OR preauth_kurus = 0 OR provider_preauth_id IS NOT NULL),
  CHECK (provider <> 'simulation' OR is_test = 1)
) STRICT;
CREATE INDEX payments_rental_idx ON payments (rental_id, id);
CREATE INDEX payments_open_idx ON payments (status, expires_at) WHERE status IN ('initiated', 'processing');
-- Tek ödeme: bir kiralamaya amaç başına yalnız bir ödeme kabul edilir.
CREATE UNIQUE INDEX payments_one_accepted_idx ON payments (rental_id, purpose) WHERE accepted = 1;

-- Ödeme durumu geri gitmez. Geç gelen başarı (süresi dolmuş/vazgeçilmiş oturum) gerçeği yansıtmak
-- için kaydedilir; uygulama onu kiralamaya bağlamaz ve iade eder.
CREATE TRIGGER payments_status_transition
BEFORE UPDATE OF status ON payments
WHEN NEW.status IS NOT OLD.status AND (OLD.status || '>' || NEW.status) NOT IN (
  'initiated>processing', 'initiated>paid', 'initiated>failed', 'initiated>cancelled', 'initiated>expired',
  'processing>paid', 'processing>failed', 'processing>cancelled', 'processing>expired',
  'cancelled>paid', 'expired>paid')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz odeme durum gecisi');
END;

-- Tutar ve kabul edilmiş ödeme değiştirilemez.
CREATE TRIGGER payments_immutable_amounts
BEFORE UPDATE OF rental_id, purpose, charge_kurus, preauth_kurus, commission_kurus, owner_share_kurus, currency, conversation_id ON payments
BEGIN
  SELECT RAISE(ABORT, 'odeme tutari degistirilemez');
END;

CREATE TRIGGER payments_accept_once
BEFORE UPDATE OF accepted ON payments
WHEN OLD.accepted = 1 AND NEW.accepted = 0
BEGIN
  SELECT RAISE(ABORT, 'kabul edilmis odeme geri alinamaz');
END;

/* ------------------------------------------------------------------ */
CREATE TABLE payment_events (
  id              INTEGER PRIMARY KEY,
  provider        TEXT    NOT NULL CHECK (provider IN ('simulation')),
  event_id        TEXT    NOT NULL CHECK (length(event_id) BETWEEN 8 AND 100),
  event_type      TEXT    NOT NULL CHECK (length(event_type) BETWEEN 3 AND 60),
  provider_token  TEXT CHECK (provider_token IS NULL OR length(provider_token) <= 100),
  occurred_at     TEXT    NOT NULL,
  received_at     TEXT    NOT NULL,
  processed_at    TEXT,
  outcome         TEXT CHECK (outcome IS NULL OR outcome IN ('applied', 'no_change', 'unknown_payment', 'mismatch', 'error')),
  payload_json    TEXT    NOT NULL CHECK (length(payload_json) <= 4000),
  UNIQUE (provider, event_id)
) STRICT;
CREATE INDEX payment_events_token_idx ON payment_events (provider_token, occurred_at);

/* ------------------------------------------------------------------ */
CREATE TABLE deposits (
  id                  INTEGER PRIMARY KEY,
  rental_id           INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE RESTRICT,
  amount_kurus        INTEGER NOT NULL CHECK (amount_kurus > 0),
  captured_kurus      INTEGER NOT NULL DEFAULT 0 CHECK (captured_kurus >= 0),
  currency            TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  -- with_payment: bloke ödemeyle birlikte; before_handover: ileri tarihli/uzun kiralamada teslimden önce ayrı adım
  mode                TEXT    NOT NULL CHECK (mode IN ('with_payment', 'before_handover')),
  status              TEXT    NOT NULL DEFAULT 'not_held'
                      CHECK (status IN ('not_held', 'held', 'released', 'partially_captured', 'captured', 'expired', 'cancelled')),
  payment_id          INTEGER REFERENCES payments (id) ON DELETE RESTRICT,
  provider_preauth_id TEXT,
  authorized_at       TEXT,
  auth_expires_at     TEXT,
  settled_at          TEXT,
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  CHECK (captured_kurus <= amount_kurus),
  CHECK (status IN ('not_held', 'cancelled')
         OR (payment_id IS NOT NULL AND provider_preauth_id IS NOT NULL AND authorized_at IS NOT NULL AND auth_expires_at IS NOT NULL)),
  CHECK ((status IN ('partially_captured', 'captured')) = (captured_kurus > 0)),
  CHECK (status <> 'captured' OR captured_kurus = amount_kurus),
  CHECK (status <> 'partially_captured' OR captured_kurus < amount_kurus),
  CHECK ((status IN ('released', 'partially_captured', 'captured', 'expired', 'cancelled')) = (settled_at IS NOT NULL))
) STRICT;
CREATE INDEX deposits_held_idx ON deposits (status, auth_expires_at) WHERE status = 'held';

CREATE TRIGGER deposits_status_transition
BEFORE UPDATE OF status ON deposits
WHEN NEW.status IS NOT OLD.status AND (OLD.status || '>' || NEW.status) NOT IN (
  'not_held>held', 'not_held>cancelled',
  'held>released', 'held>partially_captured', 'held>captured', 'held>expired')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz depozito durum gecisi');
END;

/* ------------------------------------------------------------------ */
CREATE TABLE deposit_claims (
  id               INTEGER PRIMARY KEY,
  rental_id        INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE RESTRICT,  -- kiralama başına bir teklif
  damage_report_id INTEGER NOT NULL REFERENCES damage_reports (id) ON DELETE RESTRICT,
  amount_kurus     INTEGER NOT NULL CHECK (amount_kurus > 0),
  note             TEXT    NOT NULL CHECK (length(note) BETWEEN 10 AND 500),
  status           TEXT    NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'accepted', 'rejected', 'expired')),
  respond_due_at   TEXT    NOT NULL,
  responded_at     TEXT,
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  CHECK ((status = 'proposed') = (responded_at IS NULL))
) STRICT;

CREATE TRIGGER deposit_claims_amount
BEFORE INSERT ON deposit_claims
WHEN NEW.amount_kurus > COALESCE((SELECT amount_kurus FROM deposits WHERE rental_id = NEW.rental_id AND status = 'held'), 0)
BEGIN
  SELECT RAISE(ABORT, 'kesinti blokedeki depozitoyu asiyor');
END;

CREATE TRIGGER deposit_claims_status_transition
BEFORE UPDATE OF status ON deposit_claims
WHEN NEW.status IS NOT OLD.status AND OLD.status <> 'proposed'
BEGIN
  SELECT RAISE(ABORT, 'yanitlanmis teklif degistirilemez');
END;

/* ------------------------------------------------------------------ */
CREATE TABLE refunds (
  id                        INTEGER PRIMARY KEY,
  payment_id                INTEGER NOT NULL REFERENCES payments (id) ON DELETE RESTRICT,
  idempotency_key           TEXT    NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 100),
  amount_kurus              INTEGER NOT NULL CHECK (amount_kurus > 0),
  commission_reversal_kurus INTEGER NOT NULL DEFAULT 0 CHECK (commission_reversal_kurus >= 0),
  owner_reversal_kurus      INTEGER NOT NULL DEFAULT 0 CHECK (owner_reversal_kurus >= 0),
  currency                  TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  reason                    TEXT    NOT NULL CHECK (reason IN ('renter_cancel', 'renter_cancel_late', 'owner_cancel', 'system_cancel',
                                                               'late_payment', 'duplicate')),
  status                    TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
  provider_refund_id        TEXT    UNIQUE CHECK (provider_refund_id IS NULL OR length(provider_refund_id) <= 100),
  failure_code              TEXT CHECK (failure_code IS NULL OR length(failure_code) <= 60),
  attempts                  INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  completed_at              TEXT,
  created_at                TEXT    NOT NULL,
  updated_at                TEXT    NOT NULL,
  CHECK (commission_reversal_kurus + owner_reversal_kurus = amount_kurus),
  CHECK ((status = 'succeeded') = (completed_at IS NOT NULL AND provider_refund_id IS NOT NULL))
) STRICT;
CREATE INDEX refunds_payment_idx ON refunds (payment_id);
CREATE INDEX refunds_pending_idx ON refunds (status) WHERE status <> 'succeeded';
-- Ödeme başına neden başına bir iade (tekrar eden istek ikinci iade yaratamaz).
CREATE UNIQUE INDEX refunds_once_idx ON refunds (payment_id, reason);

-- Başarısız olmayan iadelerin toplamı tahsil edilen tutarı aşamaz.
CREATE TRIGGER refunds_not_over_payment
BEFORE INSERT ON refunds
WHEN NEW.status <> 'failed' AND
  (SELECT COALESCE(SUM(amount_kurus), 0) FROM refunds WHERE payment_id = NEW.payment_id AND status <> 'failed')
  + NEW.amount_kurus > (SELECT charge_kurus FROM payments WHERE id = NEW.payment_id AND status = 'paid')
BEGIN
  SELECT RAISE(ABORT, 'iade toplami odeme tutarini asiyor');
END;

CREATE TRIGGER refunds_paid_only
BEFORE INSERT ON refunds
WHEN (SELECT status FROM payments WHERE id = NEW.payment_id) IS NOT 'paid'
BEGIN
  SELECT RAISE(ABORT, 'iade yalniz tahsil edilmis odemeye');
END;

CREATE TRIGGER refunds_status_transition
BEFORE UPDATE OF status ON refunds
WHEN NEW.status IS NOT OLD.status AND (OLD.status || '>' || NEW.status) NOT IN ('pending>succeeded', 'pending>failed', 'failed>pending')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz iade durum gecisi');
END;

/* ------------------------------------------------------------------ */
CREATE TABLE payouts (
  id                    INTEGER PRIMARY KEY,
  owner_id              INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  rental_id             INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE RESTRICT,
  payment_id            INTEGER NOT NULL REFERENCES payments (id) ON DELETE RESTRICT,
  rent_share_kurus      INTEGER NOT NULL CHECK (rent_share_kurus >= 0),
  deposit_capture_kurus INTEGER NOT NULL DEFAULT 0 CHECK (deposit_capture_kurus >= 0),
  amount_kurus          INTEGER NOT NULL CHECK (amount_kurus >= 0),
  currency              TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  status                TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'on_hold', 'released', 'paid', 'cancelled')),
  available_at          TEXT,
  released_at           TEXT,
  provider_approval_id  TEXT,
  paid_at               TEXT,
  created_at            TEXT    NOT NULL,
  updated_at            TEXT    NOT NULL,
  CHECK (amount_kurus = rent_share_kurus + deposit_capture_kurus),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
  CHECK (status NOT IN ('released', 'paid') OR (released_at IS NOT NULL AND provider_approval_id IS NOT NULL))
) STRICT;
CREATE INDEX payouts_owner_idx ON payouts (owner_id, status);
CREATE INDEX payouts_due_idx ON payouts (status, available_at) WHERE status IN ('pending', 'on_hold');

CREATE TRIGGER payouts_owner_insert
BEFORE INSERT ON payouts
WHEN NEW.owner_id IS NOT (SELECT owner_id FROM rentals WHERE id = NEW.rental_id)
BEGIN
  SELECT RAISE(ABORT, 'hak edis sahibi kiralamanin esya sahibi degil');
END;

CREATE TRIGGER payouts_status_transition
BEFORE UPDATE OF status ON payouts
WHEN NEW.status IS NOT OLD.status AND (OLD.status || '>' || NEW.status) NOT IN (
  'pending>on_hold', 'on_hold>pending', 'pending>released', 'pending>cancelled', 'on_hold>cancelled', 'released>paid')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz hak edis durum gecisi');
END;

-- Açık uyuşmazlık varken hak ediş serbest bırakılamaz ya da ödenmiş sayılamaz.
CREATE TRIGGER payouts_dispute_hold_insert
BEFORE INSERT ON payouts
WHEN NEW.status IN ('released', 'paid') AND (SELECT dispute_status FROM rentals WHERE id = NEW.rental_id) = 'open'
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik acikken hak edis odenemez');
END;

CREATE TRIGGER payouts_dispute_hold_update
BEFORE UPDATE OF status ON payouts
WHEN NEW.status = 'released' AND (SELECT dispute_status FROM rentals WHERE id = NEW.rental_id) = 'open'
BEGIN
  SELECT RAISE(ABORT, 'uyusmazlik acikken hak edis odenemez');
END;

/* ------------------------------------------------------------------ */
-- Değişmez defter. Tutarlar her zaman pozitif; yön türden anlaşılır (docs/v2/p09-odeme.md).
CREATE TABLE ledger_entries (
  id           INTEGER PRIMARY KEY,
  rental_id    INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  payment_id   INTEGER REFERENCES payments (id) ON DELETE RESTRICT,
  refund_id    INTEGER REFERENCES refunds (id) ON DELETE RESTRICT,
  payout_id    INTEGER REFERENCES payouts (id) ON DELETE RESTRICT,
  kind         TEXT    NOT NULL CHECK (kind IN (
                 'rent_charged', 'commission', 'commission_vat', 'owner_share', 'provider_fee',
                 'refund', 'commission_reversal', 'owner_share_reversal',
                 'deposit_held', 'deposit_released', 'deposit_captured', 'deposit_expired',
                 'payout_released', 'payout_paid')),
  amount_kurus INTEGER NOT NULL CHECK (amount_kurus >= 0),
  currency     TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  is_test      INTEGER NOT NULL DEFAULT 1 CHECK (is_test IN (0, 1)),
  entry_key    TEXT    NOT NULL UNIQUE CHECK (length(entry_key) BETWEEN 8 AND 120),
  created_at   TEXT    NOT NULL
) STRICT;
CREATE INDEX ledger_rental_idx ON ledger_entries (rental_id, id);

CREATE TRIGGER ledger_no_update
BEFORE UPDATE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'defter kaydi degistirilemez');
END;

CREATE TRIGGER ledger_no_delete
BEFORE DELETE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'defter kaydi silinemez');
END;

/* ------------------------------------------------------------------ */
-- Kiralama yalnız kabul edilmiş ödemeyle kesinleşir. P08'in demo atlaması kapandı:
-- payment_waived yalnız eski geliştirme kayıtlarında kalır, yeni satıra yazılamaz.
CREATE TRIGGER rentals_confirm_requires_payment
BEFORE UPDATE OF status ON rentals
WHEN NEW.status = 'confirmed' AND OLD.status = 'approved' AND NEW.payment_status <> 'paid'
BEGIN
  SELECT RAISE(ABORT, 'odeme alinmadan kiralama kesinlesemez');
END;

CREATE TRIGGER rentals_no_new_waiver
BEFORE UPDATE OF payment_waived ON rentals
WHEN NEW.payment_waived = 1 AND OLD.payment_waived = 0
BEGIN
  SELECT RAISE(ABORT, 'odeme atlama kapali');
END;

/* ------------------------------------------------------------------ */
-- Simülasyon ödeme kuruluşunun kendi kayıtları. Uygulama bunlara doğrudan dokunmaz; yalnız
-- server/lib/odeme-simulasyon.js (sağlayıcı bağdaştırıcısı) okur ve yazar.
CREATE TABLE sim_checkouts (
  token                  TEXT    PRIMARY KEY CHECK (length(token) BETWEEN 16 AND 100),
  conversation_id        TEXT    NOT NULL UNIQUE,
  callback_url           TEXT    NOT NULL CHECK (length(callback_url) <= 300),
  item_title             TEXT    NOT NULL CHECK (length(item_title) <= 200),
  charge_kurus           INTEGER NOT NULL CHECK (charge_kurus >= 0),
  preauth_kurus          INTEGER NOT NULL CHECK (preauth_kurus >= 0),
  submerchant_key        TEXT,
  submerchant_kurus      INTEGER NOT NULL DEFAULT 0 CHECK (submerchant_kurus >= 0),
  currency               TEXT    NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  status                 TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'processing', 'succeeded', 'failed', 'expired')),
  scenario               TEXT,
  failure_code           TEXT,
  payment_id             TEXT    UNIQUE,
  preauth_id             TEXT    UNIQUE,
  fee_kurus              INTEGER NOT NULL DEFAULT 0 CHECK (fee_kurus >= 0),
  refunded_kurus         INTEGER NOT NULL DEFAULT 0 CHECK (refunded_kurus >= 0),
  preauth_status         TEXT    NOT NULL DEFAULT 'none' CHECK (preauth_status IN ('none', 'held', 'captured', 'released', 'expired')),
  preauth_captured_kurus INTEGER NOT NULL DEFAULT 0 CHECK (preauth_captured_kurus >= 0),
  preauth_expires_at     TEXT,
  approved_at            TEXT,
  approval_id            TEXT    UNIQUE,
  settled_at             TEXT,
  result_visible_at      TEXT,
  expires_at             TEXT    NOT NULL,
  completed_at           TEXT,
  created_at             TEXT    NOT NULL,
  CHECK (refunded_kurus <= charge_kurus),
  CHECK (preauth_captured_kurus <= preauth_kurus)
) STRICT;

CREATE TABLE sim_refunds (
  id           INTEGER PRIMARY KEY,
  refund_id    TEXT    NOT NULL UNIQUE,
  refund_key   TEXT    NOT NULL UNIQUE,
  payment_id   TEXT    NOT NULL,
  amount_kurus INTEGER NOT NULL CHECK (amount_kurus > 0),
  created_at   TEXT    NOT NULL
) STRICT;

CREATE TABLE sim_submerchants (
  submerchant_key TEXT PRIMARY KEY,
  external_id     TEXT NOT NULL UNIQUE,
  created_at      TEXT NOT NULL
) STRICT;
