-- P18-F: CRM görev ataması.
-- Destek taleplerinin sorumlusu support_tickets.assigned_to'da kalır (P18-D); bu tablo yalnız sorumlu alanı
-- olmayan iki görev türünü tutar: geciken iade (rentals.id) ve incelenecek ilan (listings.id).
-- Var olan tablolara sütun eklenmez, satır değiştirilmez. Görevin kendisi kayıttan türetilir (iade gecikti,
-- ilan incelemede ya da açık bildirimi var); koşul kalkınca görev listeden düşer, atama kaydı geçmiş olarak kalır.
-- Her atama değişikliği ayrıca audit_events'e "task.assigned" olarak yazılır.
CREATE TABLE crm_task_assignments (
  id               INTEGER PRIMARY KEY,
  task_type        TEXT    NOT NULL CHECK (task_type IN ('overdue_return', 'listing_review')),
  target_id        INTEGER NOT NULL CHECK (target_id > 0),
  assignee_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  assigned_by      INTEGER REFERENCES users (id) ON DELETE SET NULL,
  updated_at       TEXT    NOT NULL,
  UNIQUE (task_type, target_id)
) STRICT;
CREATE INDEX crm_task_assignments_atanan ON crm_task_assignments (assignee_user_id);

-- Sorumlu yalnız yönetici ya da operasyon çalışanı olabilir (talep atamasıyla aynı kural)
CREATE TRIGGER crm_task_assignments_ekle
BEFORE INSERT ON crm_task_assignments
WHEN NEW.assignee_user_id IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.assignee_user_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'gorev yalniz yonetici ya da operasyon calisanina atanabilir');
END;
CREATE TRIGGER crm_task_assignments_degistir
BEFORE UPDATE OF assignee_user_id ON crm_task_assignments
WHEN NEW.assignee_user_id IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.assignee_user_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'gorev yalniz yonetici ya da operasyon calisanina atanabilir');
END;
