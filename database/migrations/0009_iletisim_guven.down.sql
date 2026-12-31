-- 0009 geri alma (yalnız geliştirme/test). P10 mesaj, engelleme, şikâyet, değerlendirme ve destek
-- kayıtları silinir; 0004'teki boş tablolar geri kurulur. Bildirimler (0004) etkilenmez.
-- Mesaj ve destek fotoğraflarının dosyaları diskte kalır (kanıt fotoğraflarında olduğu gibi).

DROP INDEX notifications_email_idx;
ALTER TABLE notifications DROP COLUMN email_state;
DROP TABLE support_ticket_messages;
DROP TABLE support_tickets;
DROP TABLE reports;
DROP TABLE reviews;
DROP TABLE messages;
DROP TABLE user_blocks;
DROP TABLE conversation_reads;
DROP TABLE conversations;

CREATE TABLE conversations (
  id         INTEGER PRIMARY KEY,
  listing_id INTEGER REFERENCES listings (id) ON DELETE SET NULL,
  rental_id  INTEGER REFERENCES rentals (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- Konuşmayı yalnız katılımcılar görebilir.
CREATE TABLE conversation_participants (
  conversation_id      INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_id              INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  last_read_message_id INTEGER,
  blocked_at           TEXT,
  joined_at            TEXT    NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
) STRICT;
CREATE INDEX conversation_participants_user_idx ON conversation_participants (user_id);

CREATE TABLE messages (
  id              INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender_id       INTEGER REFERENCES users (id) ON DELETE SET NULL,
  body            TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at      TEXT    NOT NULL,
  deleted_at      TEXT
) STRICT;
CREATE INDEX messages_conversation_idx ON messages (conversation_id, id);

CREATE TRIGGER messages_sender_is_participant
BEFORE INSERT ON messages
WHEN NOT EXISTS (SELECT 1 FROM conversation_participants
                  WHERE conversation_id = NEW.conversation_id AND user_id = NEW.sender_id)
BEGIN
  SELECT RAISE(ABORT, 'gonderen konusmanin katilimcisi degil');
END;

CREATE TABLE reviews (
  id              INTEGER PRIMARY KEY,
  rental_id       INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  author_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  subject_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  direction       TEXT    NOT NULL CHECK (direction IN ('renter_to_owner', 'owner_to_renter')),
  rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body            TEXT CHECK (body IS NULL OR length(body) BETWEEN 1 AND 2000),
  is_demo         INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  deleted_at      TEXT,
  UNIQUE (rental_id, author_id),                                  -- taraf başına bir değerlendirme
  CHECK (author_id <> subject_user_id)
) STRICT;
CREATE INDEX reviews_subject_idx ON reviews (subject_user_id) WHERE deleted_at IS NULL;

-- Yalnız tamamlanmış kiralamanın tarafları, doğru yönde değerlendirebilir.
CREATE TRIGGER reviews_only_completed_parties
BEFORE INSERT ON reviews
WHEN NOT EXISTS (
  SELECT 1 FROM rentals r
   WHERE r.id = NEW.rental_id AND r.status = 'completed'
     AND ((NEW.direction = 'renter_to_owner' AND NEW.author_id = r.renter_id AND NEW.subject_user_id = r.owner_id)
       OR (NEW.direction = 'owner_to_renter' AND NEW.author_id = r.owner_id AND NEW.subject_user_id = r.renter_id)))
BEGIN
  SELECT RAISE(ABORT, 'degerlendirme yalniz tamamlanmis kiralamanin taraflarina acik');
END;

CREATE TABLE support_tickets (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users (id) ON DELETE SET NULL,
  rental_id   INTEGER REFERENCES rentals (id) ON DELETE SET NULL,
  category    TEXT    NOT NULL CHECK (category IN ('account', 'listing', 'rental', 'payment', 'safety', 'other')),
  priority    TEXT    NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'resolved', 'closed')),
  subject     TEXT    NOT NULL CHECK (length(subject) BETWEEN 3 AND 120),
  assigned_to INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  resolved_at TEXT,
  CHECK ((status IN ('resolved', 'closed')) = (resolved_at IS NOT NULL))
) STRICT;
CREATE INDEX support_tickets_status_idx ON support_tickets (status, priority, created_at);
CREATE INDEX support_tickets_user_idx ON support_tickets (user_id);

CREATE TABLE support_ticket_messages (
  id         INTEGER PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES support_tickets (id) ON DELETE CASCADE,
  author_id  INTEGER REFERENCES users (id) ON DELETE SET NULL,
  is_staff   INTEGER NOT NULL DEFAULT 0 CHECK (is_staff IN (0, 1)),
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at TEXT    NOT NULL
) STRICT;
CREATE INDEX support_ticket_messages_ticket_idx ON support_ticket_messages (ticket_id, id);
