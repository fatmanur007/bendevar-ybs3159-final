-- P18-D: operasyon takvimi ve müşteri hizmetleri.
-- Var olan tablolara (rentals, support_tickets, support_ticket_messages) sütun eklenmez ve satır değiştirilmez.
-- Web sitesinin kiralama formu ve akışı bu tablolara yazmaz; yalnız CRM ekibi yazar.

/* ---------- Teslim ve iade türü (ekibin taraflarla kararlaştırdığı) ----------
   Teslim ve iade bağımsızdır: her olay yalnız birini kaydeder. Geçerli değer, o türün en son olayıdır.
   Olay yoksa ekranda "Belirtilmemiş" yazar; geçmiş kiralamalar için tahmin yürütülmez. Sentetik kiralamalar
   ders verisidir ve bu tabloya bağlanamaz (rental_id yalnız web kiralamasıdır). */
CREATE TABLE crm_rental_handover_events (
  id            INTEGER PRIMARY KEY,
  rental_id     INTEGER NOT NULL REFERENCES rentals (id) ON DELETE CASCADE,
  kind          TEXT    NOT NULL CHECK (kind IN ('delivery', 'return')),
  method        TEXT    NOT NULL,
  note          TEXT CHECK (note IS NULL OR length(note) BETWEEN 3 AND 300),
  actor_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at    TEXT    NOT NULL,
  CHECK ((kind = 'delivery' AND method IN ('renter_pickup', 'owner_delivery', 'undecided'))
      OR (kind = 'return' AND method IN ('renter_return', 'owner_collect', 'undecided')))
) STRICT;
CREATE INDEX crm_rental_handover_events_kira ON crm_rental_handover_events (rental_id, kind, id);
CREATE TRIGGER crm_rental_handover_events_staff
BEFORE INSERT ON crm_rental_handover_events
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.actor_user_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'teslim plani yalniz yonetici ya da operasyon tarafindan kaydedilir');
END;
CREATE TRIGGER crm_rental_handover_events_no_update
BEFORE UPDATE ON crm_rental_handover_events
BEGIN
  SELECT RAISE(ABORT, 'teslim plani gecmisi degistirilemez');
END;
CREATE TRIGGER crm_rental_handover_events_no_delete
BEFORE DELETE ON crm_rental_handover_events
WHEN EXISTS (SELECT 1 FROM rentals WHERE id = OLD.rental_id)
BEGIN
  SELECT RAISE(ABORT, 'teslim plani gecmisi silinemez');
END;

/* ---------- Destek talebinde ekip içi not ----------
   Müşteri görmez. Yalnız eklenir; değiştirilemez ve talep durdukça silinemez. */
CREATE TABLE crm_ticket_notes (
  id         INTEGER PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES support_tickets (id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 3 AND 1000),
  created_at TEXT    NOT NULL
) STRICT;
CREATE INDEX crm_ticket_notes_talep ON crm_ticket_notes (ticket_id, id);
CREATE TRIGGER crm_ticket_notes_staff
BEFORE INSERT ON crm_ticket_notes
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.author_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'talep notunu yalniz yonetici ya da operasyon yazar');
END;
CREATE TRIGGER crm_ticket_notes_no_update
BEFORE UPDATE ON crm_ticket_notes
BEGIN
  SELECT RAISE(ABORT, 'talep notu degistirilemez');
END;
CREATE TRIGGER crm_ticket_notes_no_delete
BEFORE DELETE ON crm_ticket_notes
WHEN EXISTS (SELECT 1 FROM support_tickets WHERE id = OLD.ticket_id)
BEGIN
  SELECT RAISE(ABORT, 'talep notu silinemez');
END;
