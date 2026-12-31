-- 0017'yi geri alır. Uyarı: arşiv geçmişi silinir; müşteri, kiralama ve not kayıtları etkilenmez.
DROP TRIGGER crm_customer_archive_events_no_delete;
DROP TRIGGER crm_customer_archive_events_no_update;
DROP TRIGGER crm_customer_archive_events_sira;
DROP TRIGGER crm_customer_archive_events_staff;
DROP INDEX crm_customer_archive_events_musteri;
DROP TABLE crm_customer_archive_events;
