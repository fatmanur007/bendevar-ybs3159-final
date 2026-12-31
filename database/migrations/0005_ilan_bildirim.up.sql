-- 0005 · İlan bildirimleri (P06)
-- Bir kullanıcı bir ilanı, açık bildirimi dururken yalnız bir kez bildirebilir.
-- Bildiren kişinin kimliği ilan sahibine gösterilmez; kayıtlar P11'de operasyon ekibinin incelemesine açılır.

CREATE TABLE listing_reports (
  id          INTEGER PRIMARY KEY,
  listing_id  INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason      TEXT    NOT NULL
              CHECK (reason IN ('misleading', 'prohibited', 'unsafe', 'wrong_category', 'duplicate', 'other')),
  details     TEXT CHECK (details IS NULL OR length(details) BETWEEN 1 AND 1000),
  status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  resolved_at TEXT,
  CHECK ((status IN ('resolved', 'dismissed')) = (resolved_at IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX listing_reports_one_open_idx ON listing_reports (listing_id, reporter_id)
  WHERE status IN ('open', 'reviewing');
CREATE INDEX listing_reports_status_idx ON listing_reports (status, created_at);

-- Kişi kendi ilanını bildiremez.
CREATE TRIGGER listing_reports_not_owner
BEFORE INSERT ON listing_reports
WHEN NEW.reporter_id IS (SELECT owner_id FROM listings WHERE id = NEW.listing_id)
BEGIN
  SELECT RAISE(ABORT, 'kendi ilanini bildiremez');
END;
