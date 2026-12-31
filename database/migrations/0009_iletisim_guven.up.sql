-- 0009 · Mesajlar, engelleme, şikâyet, değerlendirme ve destek (P10)
-- 0004'te kurulan ama hiç kullanılmamış konuşma, mesaj, değerlendirme ve destek tabloları
-- P10 kararlarıyla yeniden kurulur:
--   * konuşma yalnız bir kiralama talebiyle açılır (kiralama başına tek konuşma, taraflar kiralamadan gelir);
--   * mesaja fotoğraf eklenebilir (güvenli görsel hattı, yalnız iki taraf görür);
--   * kesinleşmemiş kiralamada telefon / e-posta / IBAN sunucuda gizlenir, aslı saklanmaz;
--   * değerlendirme gönderilince yayımlanır; taraf başına bir tane, yalnız ödenmiş ve tamamlanmış kiralamada.
-- Bildirim tablosuna yalnız e-posta kopyasının durumu eklenir (geliştirme posta kutusu; gerçek sağlayıcı yok).

DROP TABLE support_ticket_messages;
DROP TABLE support_tickets;
DROP TABLE reviews;
DROP TABLE messages;
DROP TABLE conversation_participants;
DROP TABLE conversations;

/* ----------------------------- Konuşmalar ----------------------------- */
CREATE TABLE conversations (
  id              INTEGER PRIMARY KEY,
  rental_id       INTEGER NOT NULL UNIQUE REFERENCES rentals (id) ON DELETE CASCADE,
  last_message_at TEXT,
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
) STRICT;
CREATE INDEX conversations_last_idx ON conversations (last_message_at);

-- Okunmadı işareti: kullanıcının bu konuşmada okuduğu son mesaj.
CREATE TABLE conversation_reads (
  conversation_id      INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_id              INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  last_read_message_id INTEGER NOT NULL DEFAULT 0 CHECK (last_read_message_id >= 0),
  updated_at           TEXT    NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
) STRICT;

CREATE TRIGGER conversation_reads_party
BEFORE INSERT ON conversation_reads
WHEN NOT EXISTS (SELECT 1 FROM conversations c JOIN rentals r ON r.id = c.rental_id
                  WHERE c.id = NEW.conversation_id AND NEW.user_id IN (r.renter_id, r.owner_id))
BEGIN
  SELECT RAISE(ABORT, 'okuyan kiralamanin tarafi degil');
END;

/* ----------------------------- Engelleme ----------------------------- */
CREATE TABLE user_blocks (
  id         INTEGER PRIMARY KEY,
  blocker_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL,
  UNIQUE (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
) STRICT;
CREATE INDEX user_blocks_blocked_idx ON user_blocks (blocked_id);

/* ----------------------------- Mesajlar ----------------------------- */
CREATE TABLE messages (
  id              INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender_id       INTEGER NOT NULL REFERENCES users (id),
  client_key      TEXT    NOT NULL UNIQUE CHECK (length(client_key) BETWEEN 16 AND 100),
  body            TEXT CHECK (body IS NULL OR length(body) BETWEEN 1 AND 2000),
  redacted        INTEGER NOT NULL DEFAULT 0 CHECK (redacted IN (0, 1)),   -- iletişim bilgisi gizlendi
  image_path      TEXT CHECK (image_path IS NULL OR image_path GLOB 'yukleme/[0-9a-f]*.webp'),
  image_width     INTEGER CHECK (image_width IS NULL OR image_width > 0),
  image_height    INTEGER CHECK (image_height IS NULL OR image_height > 0),
  created_at      TEXT    NOT NULL,
  hidden_at       TEXT,                                                   -- personel gizledi (şikâyet sonrası)
  hidden_reason   TEXT CHECK (hidden_reason IS NULL OR length(hidden_reason) BETWEEN 3 AND 300),
  CHECK (body IS NOT NULL OR image_path IS NOT NULL),
  CHECK ((image_path IS NULL) = (image_width IS NULL) AND (image_path IS NULL) = (image_height IS NULL)),
  CHECK ((hidden_at IS NULL) = (hidden_reason IS NULL))
) STRICT;
CREATE INDEX messages_conversation_idx ON messages (conversation_id, id);

-- Gönderen kiralamanın tarafı olmalı (yabancı hesap yazamaz).
CREATE TRIGGER messages_sender_party
BEFORE INSERT ON messages
WHEN NOT EXISTS (SELECT 1 FROM conversations c JOIN rentals r ON r.id = c.rental_id
                  WHERE c.id = NEW.conversation_id AND NEW.sender_id IN (r.renter_id, r.owner_id))
BEGIN
  SELECT RAISE(ABORT, 'gonderen kiralamanin tarafi degil');
END;

-- Taraflardan biri ötekini engellediyse hiçbir yönde mesaj yazılamaz.
CREATE TRIGGER messages_not_blocked
BEFORE INSERT ON messages
WHEN EXISTS (
  SELECT 1 FROM conversations c JOIN rentals r ON r.id = c.rental_id
    JOIN user_blocks b
      ON (b.blocker_id = r.renter_id AND b.blocked_id = r.owner_id)
      OR (b.blocker_id = r.owner_id AND b.blocked_id = r.renter_id)
   WHERE c.id = NEW.conversation_id)
BEGIN
  SELECT RAISE(ABORT, 'engellenmis kullaniciya mesaj yazilamaz');
END;

-- Mesaj içeriği yazıldıktan sonra değişmez (yalnız personel gizleyebilir).
CREATE TRIGGER messages_immutable
BEFORE UPDATE OF conversation_id, sender_id, client_key, body, redacted, image_path, image_width, image_height, created_at ON messages
BEGIN
  SELECT RAISE(ABORT, 'mesaj degistirilemez');
END;

/* ----------------------------- Değerlendirmeler ----------------------------- */
CREATE TABLE reviews (
  id              INTEGER PRIMARY KEY,
  rental_id       INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  author_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  subject_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  direction       TEXT    NOT NULL CHECK (direction IN ('renter_to_owner', 'owner_to_renter')),
  rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body            TEXT CHECK (body IS NULL OR length(body) BETWEEN 10 AND 1000),
  is_demo         INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  edited_at       TEXT,
  deleted_at      TEXT,
  hidden_at       TEXT,
  hidden_reason   TEXT CHECK (hidden_reason IS NULL OR length(hidden_reason) BETWEEN 3 AND 300),
  hidden_by       INTEGER REFERENCES users (id) ON DELETE SET NULL,
  UNIQUE (rental_id, author_id),                                  -- taraf başına bir değerlendirme
  CHECK (author_id <> subject_user_id),
  CHECK ((hidden_at IS NULL) = (hidden_reason IS NULL))
) STRICT;
CREATE INDEX reviews_subject_idx ON reviews (subject_user_id) WHERE deleted_at IS NULL AND hidden_at IS NULL;

-- Yalnız tamamlanmış ve gerçekten ödenmiş kiralamanın tarafları, doğru yönde değerlendirebilir.
-- (P08'in ödemesiz demo onayıyla tamamlanan kiralamalar değerlendirilemez.)
CREATE TRIGGER reviews_only_completed_parties
BEFORE INSERT ON reviews
WHEN NOT EXISTS (
  SELECT 1 FROM rentals r
   WHERE r.id = NEW.rental_id AND r.status = 'completed' AND r.payment_waived = 0
     AND r.payment_status IN ('paid', 'partially_refunded')
     AND ((NEW.direction = 'renter_to_owner' AND NEW.author_id = r.renter_id AND NEW.subject_user_id = r.owner_id)
       OR (NEW.direction = 'owner_to_renter' AND NEW.author_id = r.owner_id AND NEW.subject_user_id = r.renter_id)))
BEGIN
  SELECT RAISE(ABORT, 'degerlendirme yalniz tamamlanmis kiralamanin taraflarina acik');
END;

CREATE TRIGGER reviews_identity_immutable
BEFORE UPDATE OF rental_id, author_id, subject_user_id, direction, is_demo ON reviews
BEGIN
  SELECT RAISE(ABORT, 'degerlendirmenin sahibi ve kiralamasi degistirilemez');
END;

/* ----------------------------- Şikâyetler ----------------------------- */
-- Kullanıcı, mesaj ya da değerlendirme bildirimi. İlan bildirimleri 0005'teki listing_reports'ta kalır.
CREATE TABLE reports (
  id               INTEGER PRIMARY KEY,
  reporter_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target_type      TEXT    NOT NULL CHECK (target_type IN ('user', 'message', 'review')),
  reported_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rental_id        INTEGER REFERENCES rentals (id) ON DELETE SET NULL,
  message_id       INTEGER REFERENCES messages (id),
  review_id        INTEGER REFERENCES reviews (id),
  reason           TEXT    NOT NULL CHECK (reason IN ('spam', 'harassment', 'scam', 'off_platform_payment', 'unsafe', 'fake_review', 'other')),
  details          TEXT CHECK (details IS NULL OR length(details) BETWEEN 1 AND 1000),
  status           TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note  TEXT CHECK (resolution_note IS NULL OR length(resolution_note) BETWEEN 3 AND 1000),
  handled_by       INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  resolved_at      TEXT,
  CHECK (reporter_id <> reported_user_id),
  CHECK ((target_type = 'message') = (message_id IS NOT NULL)),
  CHECK ((target_type = 'review') = (review_id IS NOT NULL)),
  CHECK ((status IN ('resolved', 'dismissed')) = (resolved_at IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX reports_one_open_idx
  ON reports (reporter_id, target_type, reported_user_id, coalesce(message_id, 0), coalesce(review_id, 0))
  WHERE status IN ('open', 'reviewing');
CREATE INDEX reports_status_idx ON reports (status, created_at);

/* ----------------------------- Destek ----------------------------- */
CREATE TABLE support_tickets (
  id                INTEGER PRIMARY KEY,
  user_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rental_id         INTEGER REFERENCES rentals (id) ON DELETE SET NULL,
  listing_id        INTEGER REFERENCES listings (id) ON DELETE SET NULL,
  category          TEXT    NOT NULL CHECK (category IN ('account', 'listing', 'rental', 'payment', 'damage', 'safety', 'other')),
  priority          TEXT    NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status            TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')),
  subject           TEXT    NOT NULL CHECK (length(subject) BETWEEN 5 AND 120),
  assigned_to       INTEGER REFERENCES users (id) ON DELETE SET NULL,
  first_response_due_at TEXT NOT NULL,
  first_response_at TEXT,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL,
  resolved_at       TEXT,
  closed_at         TEXT,
  CHECK ((status IN ('resolved', 'closed')) = (resolved_at IS NOT NULL)),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL))
) STRICT;
CREATE INDEX support_tickets_queue_idx ON support_tickets (status, priority, created_at);
CREATE INDEX support_tickets_user_idx ON support_tickets (user_id, updated_at);

-- Talep yalnız kullanıcının tarafı olduğu kiralamaya bağlanabilir.
CREATE TRIGGER support_tickets_rental_party
BEFORE INSERT ON support_tickets
WHEN NEW.rental_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM rentals r WHERE r.id = NEW.rental_id AND NEW.user_id IN (r.renter_id, r.owner_id))
BEGIN
  SELECT RAISE(ABORT, 'talep yalniz tarafi olunan kiralamaya baglanabilir');
END;

CREATE TRIGGER support_tickets_status_transition
BEFORE UPDATE OF status ON support_tickets
WHEN NEW.status <> OLD.status AND NOT (
     (OLD.status = 'open'         AND NEW.status IN ('in_progress', 'waiting_user', 'resolved', 'closed'))
  OR (OLD.status = 'in_progress'  AND NEW.status IN ('open', 'waiting_user', 'resolved', 'closed'))
  OR (OLD.status = 'waiting_user' AND NEW.status IN ('open', 'in_progress', 'resolved', 'closed'))
  OR (OLD.status = 'resolved'     AND NEW.status IN ('open', 'closed')))
BEGIN
  SELECT RAISE(ABORT, 'gecersiz destek durumu gecisi');
END;

CREATE TABLE support_ticket_messages (
  id           INTEGER PRIMARY KEY,
  ticket_id    INTEGER NOT NULL REFERENCES support_tickets (id) ON DELETE CASCADE,
  author_id    INTEGER NOT NULL REFERENCES users (id),
  is_staff     INTEGER NOT NULL DEFAULT 0 CHECK (is_staff IN (0, 1)),
  body         TEXT CHECK (body IS NULL OR length(body) BETWEEN 1 AND 4000),
  image_path   TEXT CHECK (image_path IS NULL OR image_path GLOB 'yukleme/[0-9a-f]*.webp'),
  image_width  INTEGER CHECK (image_width IS NULL OR image_width > 0),
  image_height INTEGER CHECK (image_height IS NULL OR image_height > 0),
  created_at   TEXT    NOT NULL,
  CHECK (body IS NOT NULL OR image_path IS NOT NULL),
  CHECK ((image_path IS NULL) = (image_width IS NULL) AND (image_path IS NULL) = (image_height IS NULL))
) STRICT;
CREATE INDEX support_ticket_messages_ticket_idx ON support_ticket_messages (ticket_id, id);

-- Kullanıcı yalnız kendi talebine, personel yalnız admin/ops rolüyle yazar.
CREATE TRIGGER support_messages_author
BEFORE INSERT ON support_ticket_messages
WHEN NOT (
     (NEW.is_staff = 0 AND NEW.author_id = (SELECT user_id FROM support_tickets WHERE id = NEW.ticket_id))
  OR (NEW.is_staff = 1 AND EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.author_id AND role IN ('admin', 'ops'))))
BEGIN
  SELECT RAISE(ABORT, 'destek mesajinin yazari yetkisiz');
END;

CREATE TRIGGER support_messages_immutable
BEFORE UPDATE ON support_ticket_messages
BEGIN
  SELECT RAISE(ABORT, 'destek mesaji degistirilemez');
END;

/* ----------------------------- Bildirimin e-posta kopyası ----------------------------- */
ALTER TABLE notifications ADD COLUMN email_state TEXT
  CHECK (email_state IS NULL OR email_state IN ('skipped', 'dev_outbox', 'no_provider'));
UPDATE notifications SET email_state = 'skipped';   -- eski bildirimler için geriye dönük e-posta yok
CREATE INDEX notifications_email_idx ON notifications (created_at) WHERE email_state IS NULL;
