-- P18-C: müşteri arşivi. Arşiv, CRM listesinin düzenidir: hesabı askıya almaz, girişi engellemez,
-- kiralama, talep, not ve ölçülerden hiçbir kaydı silmez ya da değiştirmez. Sentetik müşteri satırına da dokunmaz.
-- Olay günlüğü yalnız eklenir; geçerli durum, müşterinin en son olayıdır.
CREATE TABLE crm_customer_archive_events (
  id            INTEGER PRIMARY KEY,
  customer_id   INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  action        TEXT    NOT NULL CHECK (action IN ('archive', 'unarchive')),
  reason        TEXT    NOT NULL CHECK (length(reason) BETWEEN 5 AND 300),
  actor_user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at    TEXT    NOT NULL
) STRICT;
CREATE INDEX crm_customer_archive_events_musteri ON crm_customer_archive_events (customer_id, id);
CREATE TRIGGER crm_customer_archive_events_staff
BEFORE INSERT ON crm_customer_archive_events
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.actor_user_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'arsivi yalniz yonetici ya da operasyon degistirir');
END;
CREATE TRIGGER crm_customer_archive_events_sira
BEFORE INSERT ON crm_customer_archive_events
WHEN NEW.action IS (SELECT action FROM crm_customer_archive_events WHERE customer_id = NEW.customer_id ORDER BY id DESC LIMIT 1)
  OR (NEW.action = 'unarchive' AND NOT EXISTS (SELECT 1 FROM crm_customer_archive_events WHERE customer_id = NEW.customer_id))
BEGIN
  SELECT RAISE(ABORT, 'musteri zaten bu durumda');
END;
CREATE TRIGGER crm_customer_archive_events_no_update
BEFORE UPDATE ON crm_customer_archive_events
BEGIN
  SELECT RAISE(ABORT, 'arsiv gecmisi degistirilemez');
END;
CREATE TRIGGER crm_customer_archive_events_no_delete
BEFORE DELETE ON crm_customer_archive_events
WHEN EXISTS (SELECT 1 FROM crm_customers WHERE id = OLD.customer_id)
BEGIN
  SELECT RAISE(ABORT, 'arsiv gecmisi silinemez');
END;
