-- 0045 · Destek konuşması: formdaki ad soyad, "Yanıt Bekliyor" işareti, iletişim formuna yanıt ve yanıt e-postaları
--
-- Destek durumu (support_tickets.status), iletişim mesajı durumu (contact_messages.status) ve geçiş tetikleyicileri DEĞİŞMEZ.
-- Sitenin ve CRM'in gösterdiği altı durum (Yeni, İnceleniyor, Yanıt Bekliyor, Kullanıcıdan Bilgi Bekleniyor, Çözüldü, Kapatıldı)
-- bunlardan ve aşağıdaki işaretlerden hesaplanır: server/lib/destek-durum.js.
-- Eski kayıtlar olduğu gibi kalır.
ALTER TABLE support_tickets ADD COLUMN contact_name TEXT CHECK (contact_name IS NULL OR length(contact_name) BETWEEN 3 AND 80); -- formdaki ad soyad; yalnız ekip görür
ALTER TABLE support_tickets ADD COLUMN awaiting_reply_at TEXT;                                                               -- açık talep ekipten yanıt bekliyor
ALTER TABLE support_tickets ADD COLUMN request_key TEXT CHECK (request_key IS NULL OR length(request_key) BETWEEN 16 AND 80); -- çift gönderim tek talep
CREATE UNIQUE INDEX support_tickets_request_key ON support_tickets (user_id, request_key) WHERE request_key IS NOT NULL;

ALTER TABLE contact_messages ADD COLUMN subject TEXT CHECK (subject IS NULL OR length(subject) BETWEEN 5 AND 120);
ALTER TABLE contact_messages ADD COLUMN rental_number INTEGER CHECK (rental_number IS NULL OR rental_number > 0);              -- gönderenin yazdığı no; doğrulanmaz
ALTER TABLE contact_messages ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
ALTER TABLE contact_messages ADD COLUMN stage_mark TEXT CHECK (stage_mark IS NULL OR stage_mark IN ('awaiting_reply', 'waiting_user', 'closed'));

-- Hesabı olmayan gönderene ekibin yazdığı yanıt. Gönderenin sitede hesabı olmadığından yanıt e-postayla gider.
CREATE TABLE contact_replies (
  id         INTEGER PRIMARY KEY,
  message_id INTEGER NOT NULL REFERENCES contact_messages (id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users (id),
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at TEXT    NOT NULL
) STRICT;
CREATE INDEX contact_replies_message_idx ON contact_replies (message_id, id);
CREATE TRIGGER contact_replies_author
BEFORE INSERT ON contact_replies
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.author_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'iletisim yanitinin yazari yetkisiz');
END;
CREATE TRIGGER contact_replies_immutable
BEFORE UPDATE ON contact_replies
BEGIN
  SELECT RAISE(ABORT, 'iletisim yaniti degistirilemez');
END;

-- Ekip yanıtının kullanıcıya giden e-postası. Yanıt başına EN ÇOK BİR iş; 'sent' = sağlayıcı kabul etti, kutuya ulaştığının kanıtı değildir.
CREATE TABLE support_reply_emails (
  id                INTEGER PRIMARY KEY,
  ticket_message_id INTEGER UNIQUE REFERENCES support_ticket_messages (id) ON DELETE CASCADE,
  contact_reply_id  INTEGER UNIQUE REFERENCES contact_replies (id) ON DELETE CASCADE,
  status            TEXT    NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped', 'dev_outbox')),
  attempts          INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at   TEXT    NOT NULL,
  last_error        TEXT CHECK (last_error IS NULL OR length(last_error) <= 40),      -- yalnız kısa kod; kişisel veri yok
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL,
  sent_at           TEXT,
  CHECK ((ticket_message_id IS NULL) <> (contact_reply_id IS NULL)),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL))
) STRICT;
CREATE INDEX support_reply_emails_pending_idx ON support_reply_emails (next_attempt_at) WHERE status = 'pending';
