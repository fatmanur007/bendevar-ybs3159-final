-- bv:foreign_keys=off
-- 0007 · Rezervasyon motoru, teslim ve iade (P08)
--
-- rentals tablosu SQLite'ın "tabloyu yeniden kur" yöntemiyle değişir
-- (https://www.sqlite.org/lang_altertable.html#otheralter). Kurallar: docs/v2/p08-kiralama.md.
--
-- Değişenler:
-- 1. Yeni durum: approved (eşya sahibi onayladı, ödeme bekleniyor). Süreli hold: hold_expires_at
--    geçene dek günleri kapatır. Ödeme P09'da; o zamana dek geliştirme/test ortamında kiracı
--    "ödeme adımını atla (demo)" ile kiralamayı kesinleştirebilir: payment_waived = 1 ve
--    ödeme durumu 'unpaid' kalır (ödendi iddiası yok).
-- 2. Süreler: response_due_at (sahibin yanıt son anı), hold_expires_at (ödeme için tutma).
-- 3. Çift taraf onayı: teslimde ve iadede iki tarafın onay zamanı ayrı tutulur. İkisi tamamlanınca
--    fiili zaman (pickup_actual_at / return_actual_at) yazılır.
-- 4. İptal: kim iptal etti, geç iptal mi, gerekçe.
-- 5. Buluşma notu ve planlanan teslim/iade saatleri yalnız iki tarafa görünür.
-- 6. Geçerli durum geçişleri veri tabanı tetikleyicisiyle de zorunlu.
-- 7. Yeni tablolar: rental_events (operasyon olayları), rental_evidence (fotoğraf kanıtı),
--    damage_reports (hasar ve uyuşmazlık bildirimi).

CREATE TABLE rentals_yeni (
  id                  INTEGER PRIMARY KEY,
  listing_id          INTEGER NOT NULL REFERENCES listings (id) ON DELETE RESTRICT,
  renter_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  owner_id            INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  start_date          TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date            TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  days                INTEGER NOT NULL CHECK (days >= 1),
  -- Ayrı durum eksenleri (depozito: deposits tablosu)
  status              TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'confirmed', 'in_progress', 'completed', 'cancelled', 'rejected', 'expired')),
  payment_status      TEXT    NOT NULL DEFAULT 'unpaid'
                      CHECK (payment_status IN ('unpaid', 'authorized', 'paid', 'failed', 'refund_pending', 'refunded', 'partially_refunded')),
  payment_waived      INTEGER NOT NULL DEFAULT 0 CHECK (payment_waived IN (0, 1)),   -- demo: ödeme alınmadan kesinleşti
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
  -- Süreler
  response_due_at     TEXT,
  approved_at         TEXT,
  hold_expires_at     TEXT,
  confirmed_at        TEXT,
  -- Planlanan ve fiili teslim/iade
  pickup_planned_at   TEXT,
  pickup_actual_at    TEXT,
  return_planned_at   TEXT,
  return_actual_at    TEXT,
  handover_owner_at   TEXT,
  handover_renter_at  TEXT,
  return_owner_at     TEXT,
  return_renter_at    TEXT,
  late_flagged_at     TEXT,
  -- Yalnız iki tarafa görünür
  meeting_note        TEXT CHECK (meeting_note IS NULL OR length(meeting_note) BETWEEN 1 AND 300),
  status_reason       TEXT CHECK (status_reason IS NULL OR length(status_reason) BETWEEN 1 AND 300),
  cancelled_by        TEXT CHECK (cancelled_by IS NULL OR cancelled_by IN ('renter', 'owner', 'system')),
  cancel_late         INTEGER NOT NULL DEFAULT 0 CHECK (cancel_late IN (0, 1)),
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  CHECK (renter_id <> owner_id),                                      -- kendi ilanını kiralayamaz
  CHECK (end_date > start_date),
  CHECK (julianday(end_date) - julianday(start_date) = days),
  CHECK (subtotal_kurus = daily_price_kurus * days),
  CHECK (discount_kurus <= subtotal_kurus),
  CHECK (commission_kurus = ((subtotal_kurus - discount_kurus) * commission_rate_bp + 5000) / 10000),
  CHECK (commission_kurus + owner_earning_kurus = subtotal_kurus - discount_kurus),
  CHECK (total_kurus = subtotal_kurus - discount_kurus + service_fee_kurus),
  -- Durum bütünlüğü
  CHECK (status <> 'pending' OR response_due_at IS NOT NULL),
  CHECK (status <> 'approved' OR (approved_at IS NOT NULL AND hold_expires_at IS NOT NULL)),
  CHECK (status NOT IN ('confirmed', 'in_progress', 'completed') OR (approved_at IS NOT NULL AND confirmed_at IS NOT NULL)),
  CHECK (status NOT IN ('in_progress', 'completed')
         OR (handover_owner_at IS NOT NULL AND handover_renter_at IS NOT NULL AND pickup_actual_at IS NOT NULL)),
  CHECK (status <> 'completed' OR (return_owner_at IS NOT NULL AND return_renter_at IS NOT NULL AND return_actual_at IS NOT NULL)),
  CHECK (status <> 'cancelled' OR cancelled_by IS NOT NULL),
  CHECK (cancel_late = 0 OR cancelled_by = 'renter'),
  CHECK (payment_waived = 0 OR payment_status = 'unpaid')
) STRICT;

INSERT INTO rentals_yeni (
  id, listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, dispute_status,
  daily_price_kurus, subtotal_kurus, discount_kurus, service_fee_kurus, commission_rate_bp, commission_kurus,
  owner_earning_kurus, deposit_kurus, total_kurus, currency, request_key,
  response_due_at, approved_at, hold_expires_at, confirmed_at,
  pickup_planned_at, pickup_actual_at, return_planned_at, return_actual_at,
  handover_owner_at, handover_renter_at, return_owner_at, return_renter_at,
  cancelled_by, created_at, updated_at)
SELECT
  id, listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, dispute_status,
  daily_price_kurus, subtotal_kurus, discount_kurus, service_fee_kurus, commission_rate_bp, commission_kurus,
  owner_earning_kurus, deposit_kurus, total_kurus, currency, request_key,
  -- P06–P07 talepleri: yanıt süresi talepten 24 saat sonra (süresi geçmişse iş zamanlayıcısı düşürür)
  CASE WHEN status = 'pending' THEN strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+24 hours') END,
  CASE WHEN status IN ('confirmed', 'in_progress', 'completed') THEN updated_at END,
  hold_expires_at,
  CASE WHEN status IN ('confirmed', 'in_progress', 'completed') THEN updated_at END,
  pickup_planned_at,
  CASE WHEN status IN ('in_progress', 'completed') THEN COALESCE(pickup_actual_at, updated_at) END,
  return_planned_at,
  CASE WHEN status = 'completed' THEN COALESCE(return_actual_at, updated_at) END,
  CASE WHEN status IN ('in_progress', 'completed') THEN COALESCE(pickup_actual_at, updated_at) END,
  CASE WHEN status IN ('in_progress', 'completed') THEN COALESCE(pickup_actual_at, updated_at) END,
  CASE WHEN status = 'completed' THEN COALESCE(return_actual_at, updated_at) END,
  CASE WHEN status = 'completed' THEN COALESCE(return_actual_at, updated_at) END,
  -- P06'daki tek iptal yolu kiracının talebi geri çekmesiydi
  CASE WHEN status = 'cancelled' THEN 'renter' END,
  created_at, updated_at
  FROM rentals;

DROP TABLE rentals;
-- Eski adlandırma kipi: başka tabloların tetikleyicileri (reviews, messages) "rentals" adını
-- zaten kullanıyor; yeniden adlandırma onları yeniden yazmaya çalışmasın.
PRAGMA legacy_alter_table = ON;
ALTER TABLE rentals_yeni RENAME TO rentals;
PRAGMA legacy_alter_table = OFF;

CREATE INDEX rentals_listing_dates_idx ON rentals (listing_id, start_date, end_date);
CREATE INDEX rentals_renter_idx ON rentals (renter_id, created_at);
CREATE INDEX rentals_owner_idx ON rentals (owner_id, created_at);
CREATE INDEX rentals_due_idx ON rentals (status, response_due_at) WHERE status = 'pending';
CREATE INDEX rentals_hold_idx ON rentals (status, hold_expires_at) WHERE status = 'approved';
CREATE INDEX rentals_active_idx ON rentals (status, end_date) WHERE status IN ('confirmed', 'in_progress');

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

-- Geçerli durum geçişleri (uygulama da denetler; bu son savunma hattıdır).
CREATE TRIGGER rentals_status_transition
BEFORE UPDATE OF status ON rentals
WHEN NEW.status IS NOT OLD.status AND (OLD.status || '>' || NEW.status) NOT IN (
  'pending>approved', 'pending>rejected', 'pending>cancelled', 'pending>expired',
  'approved>confirmed', 'approved>cancelled', 'approved>expired',
  'confirmed>in_progress', 'confirmed>cancelled',
  'in_progress>completed')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz kiralama durum gecisi');
END;

-- Takvim koruması: günleri tutan kiralamalar [start, end) aralığında birbiriyle ya da sahibin
-- kapattığı günlerle çakışamaz. Günleri tutanlar: onaylı (confirmed), kirada (in_progress) ve
-- süresi dolmamış hold (approved). Bekleyen talepler takvimi kapatmaz.
CREATE TRIGGER rentals_calendar_insert
BEFORE INSERT ON rentals
WHEN (NEW.status IN ('confirmed', 'in_progress')
      OR (NEW.status = 'approved' AND NEW.hold_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))) AND (
  EXISTS (SELECT 1 FROM rentals r
           WHERE r.listing_id = NEW.listing_id
             AND (r.status IN ('confirmed', 'in_progress')
                  OR (r.status = 'approved' AND r.hold_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))
             AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
  OR EXISTS (SELECT 1 FROM availability_blocks b
              WHERE b.listing_id = NEW.listing_id AND b.start_date < NEW.end_date AND NEW.start_date < b.end_date))
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;

CREATE TRIGGER rentals_calendar_update
BEFORE UPDATE OF status, start_date, end_date, listing_id, hold_expires_at ON rentals
WHEN (NEW.status IN ('confirmed', 'in_progress')
      OR (NEW.status = 'approved' AND NEW.hold_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))) AND (
  EXISTS (SELECT 1 FROM rentals r
           WHERE r.id <> NEW.id AND r.listing_id = NEW.listing_id
             AND (r.status IN ('confirmed', 'in_progress')
                  OR (r.status = 'approved' AND r.hold_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))
             AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
  OR EXISTS (SELECT 1 FROM availability_blocks b
              WHERE b.listing_id = NEW.listing_id AND b.start_date < NEW.end_date AND NEW.start_date < b.end_date))
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;

-- Sahip, günleri tutan bir kiralamanın günlerini sonradan kapatamaz.
DROP TRIGGER availability_blocks_no_rental_overlap;
CREATE TRIGGER availability_blocks_no_rental_overlap
BEFORE INSERT ON availability_blocks
WHEN EXISTS (SELECT 1 FROM rentals r
              WHERE r.listing_id = NEW.listing_id
                AND (r.status IN ('confirmed', 'in_progress')
                     OR (r.status = 'approved' AND r.hold_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))
                AND r.start_date < NEW.end_date AND NEW.start_date < r.end_date)
BEGIN
  SELECT RAISE(ABORT, 'takvim cakismasi');
END;

-- Operasyon olayları: durum değiştirmeyen ama tarihçede kalması gereken adımlar.
-- Tek kez olabilecek olaylar (iki tarafın teslim/iade onayı, gecikme işareti) benzersizdir:
-- tekrar eden istek ya da yeniden çalışan iş mükerrer kayıt oluşturamaz.
CREATE TABLE rental_events (
  id            INTEGER PRIMARY KEY,
  rental_id     INTEGER NOT NULL REFERENCES rentals (id) ON DELETE CASCADE,
  kind          TEXT    NOT NULL CHECK (kind IN ('handover_owner', 'handover_renter', 'return_owner', 'return_renter',
                                                 'late', 'evidence', 'damage_reported', 'damage_withdrawn')),
  actor_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  actor_kind    TEXT    NOT NULL CHECK (actor_kind IN ('renter', 'owner', 'ops', 'admin', 'system')),
  note          TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
  created_at    TEXT    NOT NULL,
  CHECK ((actor_kind = 'system') = (actor_user_id IS NULL))
) STRICT;
CREATE INDEX rental_events_rental_idx ON rental_events (rental_id, id);
CREATE UNIQUE INDEX rental_events_once_idx ON rental_events (rental_id, kind)
  WHERE kind IN ('handover_owner', 'handover_renter', 'return_owner', 'return_renter', 'late');

-- Fotoğraf kanıtı: yalnız iki tarafa görünür; silinmez (tarihçe korunur).
CREATE TABLE rental_evidence (
  id          INTEGER PRIMARY KEY,
  rental_id   INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  uploader_id INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  stage       TEXT    NOT NULL CHECK (stage IN ('handover', 'during', 'return')),
  path        TEXT    NOT NULL UNIQUE CHECK (length(path) BETWEEN 10 AND 200),
  width       INTEGER NOT NULL CHECK (width > 0),
  height      INTEGER NOT NULL CHECK (height > 0),
  created_at  TEXT    NOT NULL
) STRICT;
CREATE INDEX rental_evidence_rental_idx ON rental_evidence (rental_id, id);

CREATE TRIGGER rental_evidence_party
BEFORE INSERT ON rental_evidence
WHEN NOT EXISTS (SELECT 1 FROM rentals r WHERE r.id = NEW.rental_id AND NEW.uploader_id IN (r.renter_id, r.owner_id))
BEGIN
  SELECT RAISE(ABORT, 'kanit yalniz kiralamanin taraflarindan');
END;

-- Hasar / eksik / uyuşmazlık bildirimi. Otomatik bedel tahsil edilmez. Açık rapor varken
-- kiralamanın dispute_status'u 'open' olur ve hak ediş kısıtlanır. Çözüm P11'de personelde.
CREATE TABLE damage_reports (
  id              INTEGER PRIMARY KEY,
  rental_id       INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  reporter_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  reporter_role   TEXT    NOT NULL CHECK (reporter_role IN ('renter', 'owner')),
  stage           TEXT    NOT NULL CHECK (stage IN ('handover', 'during', 'return')),
  description     TEXT    NOT NULL CHECK (length(description) BETWEEN 10 AND 1000),
  status          TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'withdrawn', 'resolved')),
  resolution_note TEXT CHECK (resolution_note IS NULL OR length(resolution_note) BETWEEN 1 AND 1000),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
) STRICT;
CREATE INDEX damage_reports_rental_idx ON damage_reports (rental_id, status);
CREATE INDEX damage_reports_open_idx ON damage_reports (status, created_at) WHERE status = 'open';

CREATE TRIGGER damage_reports_party
BEFORE INSERT ON damage_reports
WHEN NOT EXISTS (SELECT 1 FROM rentals r
                  WHERE r.id = NEW.rental_id
                    AND ((NEW.reporter_role = 'renter' AND NEW.reporter_id = r.renter_id)
                      OR (NEW.reporter_role = 'owner' AND NEW.reporter_id = r.owner_id)))
BEGIN
  SELECT RAISE(ABORT, 'hasar raporu yalniz kiralamanin taraflarindan');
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
