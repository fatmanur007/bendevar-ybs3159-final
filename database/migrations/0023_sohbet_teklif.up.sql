-- 0023 · Sohbette teklif (2026-12-23)
-- Taraflardan biri aynı ilan için gün ve (isteğe bağlı) indirimli kira tutarı önerir; öteki kabul eder ya da reddeder.
-- Teklif bir mesaja bağlıdır. Kabul edilen teklif kiralama TALEBİNE dönüşür; onay ve ödeme adımları değişmez.
CREATE TABLE conversation_offers (
  id                INTEGER PRIMARY KEY,
  conversation_id   INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  message_id        INTEGER NOT NULL UNIQUE REFERENCES messages (id) ON DELETE CASCADE,
  sender_id         INTEGER NOT NULL REFERENCES users (id),
  start_date        TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date          TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  days              INTEGER NOT NULL CHECK (days >= 1),
  daily_price_kurus INTEGER NOT NULL CHECK (daily_price_kurus > 0),
  discount_kurus    INTEGER NOT NULL DEFAULT 0 CHECK (discount_kurus >= 0),
  total_kurus       INTEGER NOT NULL CHECK (total_kurus > 0),
  deposit_kurus     INTEGER NOT NULL CHECK (deposit_kurus >= 0),
  status            TEXT    NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn', 'replaced')),
  result_rental_id  INTEGER REFERENCES rentals (id) ON DELETE SET NULL,
  expires_at        TEXT    NOT NULL,
  created_at        TEXT    NOT NULL,
  decided_at        TEXT,
  CHECK (julianday(end_date) - julianday(start_date) = days),
  CHECK (total_kurus = daily_price_kurus * days - discount_kurus),
  CHECK ((status = 'pending') = (decided_at IS NULL))
) STRICT;
-- Bir konuşmada aynı anda yalnız bir açık teklif
CREATE UNIQUE INDEX conversation_offers_open_idx ON conversation_offers (conversation_id) WHERE status = 'pending';

CREATE TRIGGER conversation_offers_party
BEFORE INSERT ON conversation_offers
WHEN NOT EXISTS (SELECT 1 FROM messages m WHERE m.id = NEW.message_id AND m.conversation_id = NEW.conversation_id AND m.sender_id = NEW.sender_id)
BEGIN
  SELECT RAISE(ABORT, 'teklif gonderenin mesajina bagli degil');
END;

CREATE TRIGGER conversation_offers_immutable
BEFORE UPDATE ON conversation_offers
WHEN OLD.status <> 'pending'
  OR NEW.conversation_id IS NOT OLD.conversation_id OR NEW.message_id IS NOT OLD.message_id OR NEW.sender_id IS NOT OLD.sender_id
  OR NEW.start_date IS NOT OLD.start_date OR NEW.end_date IS NOT OLD.end_date OR NEW.daily_price_kurus IS NOT OLD.daily_price_kurus
  OR NEW.discount_kurus IS NOT OLD.discount_kurus OR NEW.deposit_kurus IS NOT OLD.deposit_kurus
BEGIN
  SELECT RAISE(ABORT, 'teklif degistirilemez');
END;
