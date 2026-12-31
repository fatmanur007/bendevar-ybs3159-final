-- 0020 · Sohbeti temizle (2026-12-22)
-- Kullanıcı bir konuşmayı kendi ekranından temizleyebilir: bu noktaya kadarki mesajlar YALNIZ ONUN
-- görünümünden kalkar. Mesajlar silinmez (karşı taraf, şikâyet incelemesi ve iz kaydı için durur).
CREATE TABLE conversation_clears (
  conversation_id            INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_id                    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cleared_through_message_id INTEGER NOT NULL CHECK (cleared_through_message_id >= 0),
  cleared_at                 TEXT    NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
) STRICT;

CREATE TRIGGER conversation_clears_party
BEFORE INSERT ON conversation_clears
WHEN NOT EXISTS (SELECT 1 FROM conversations c JOIN rentals r ON r.id = c.rental_id
                  WHERE c.id = NEW.conversation_id AND NEW.user_id IN (r.renter_id, r.owner_id))
BEGIN
  SELECT RAISE(ABORT, 'temizleyen kiralamanin tarafi degil');
END;
