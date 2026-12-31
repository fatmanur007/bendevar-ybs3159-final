-- 0043 · CRM panosu: ekibin ortak iş listesi (2026-12-26)
-- Yalnız yeni tablo ekler; var olan satırlara dokunmaz.
-- Kaynaklar karışmaz: web kayıtlarına ve ders verisine ait işler source ile ayrılır.
CREATE TABLE crm_work_items (
  id             INTEGER PRIMARY KEY,
  source         TEXT    NOT NULL CHECK (source IN ('web', 'synthetic')),
  item_key       TEXT    CHECK (item_key IS NULL OR length(item_key) BETWEEN 1 AND 80), -- aynı öneriden ikinci iş açılmasın
  title          TEXT    NOT NULL CHECK (length(title) BETWEEN 2 AND 200),
  detail         TEXT    CHECK (detail IS NULL OR length(detail) <= 400),
  rental_ids     TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(rental_ids)),
  assignee_id    INTEGER REFERENCES users (id) ON DELETE SET NULL,
  due_date       TEXT    CHECK (due_date IS NULL OR due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  done_at        TEXT,
  created_by     INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL
) STRICT;
CREATE UNIQUE INDEX crm_work_items_key_idx ON crm_work_items (source, item_key) WHERE item_key IS NOT NULL;
CREATE INDEX crm_work_items_open_idx ON crm_work_items (source, done_at, id);
