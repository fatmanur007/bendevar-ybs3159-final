-- 0018'i geri alır. Uyarı: teslim/iade türü kayıtları ve talep notları silinir; kiralama ve talep kayıtları etkilenmez.
DROP TRIGGER crm_ticket_notes_no_delete;
DROP TRIGGER crm_ticket_notes_no_update;
DROP TRIGGER crm_ticket_notes_staff;
DROP INDEX crm_ticket_notes_talep;
DROP TABLE crm_ticket_notes;
DROP TRIGGER crm_rental_handover_events_no_delete;
DROP TRIGGER crm_rental_handover_events_no_update;
DROP TRIGGER crm_rental_handover_events_staff;
DROP INDEX crm_rental_handover_events_kira;
DROP TABLE crm_rental_handover_events;
