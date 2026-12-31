-- 0014 geri alma (yalnız geliştirme/test). Asistanla açılan kiralamalar korunur; yalnız kaynak bilgisi silinir.
DROP INDEX assistant_runs_created_idx;
DROP TABLE assistant_runs;
DROP INDEX assistant_drafts_user_idx;
DROP TABLE assistant_drafts;
ALTER TABLE rentals DROP COLUMN request_source;
