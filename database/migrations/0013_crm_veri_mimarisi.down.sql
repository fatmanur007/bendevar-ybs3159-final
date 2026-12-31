-- 0013'ü geri alır. Web kullanıcıları, ilanlar, kiralamalar, ödemeler ve iletişim kayıtları etkilenmez.
-- KAYBOLAN: CRM'de eklenen müşteriler ve notları, sentetik veri (yeniden yüklenebilir), hizmet durum geçmişi, simülasyonlar.
DROP VIEW crm_v_rentals;
DROP VIEW crm_v_rental_items;
DROP TABLE crm_campaign_simulations;
ALTER TABLE campaigns DROP COLUMN audience_source;
ALTER TABLE campaigns DROP COLUMN rfm_segment;
DROP TRIGGER support_tickets_durum_gecmisi;
DROP TRIGGER contact_messages_durum_gecmisi;
DROP TABLE service_status_events;
DROP TABLE crm_syn_consents;
DROP TABLE crm_syn_campaign_events;
DROP TABLE crm_syn_campaigns;
DROP TABLE crm_syn_interactions;
DROP TABLE crm_syn_tickets;
DROP TABLE crm_syn_rental_items;
DROP TABLE crm_syn_rentals;
DROP TABLE crm_syn_listings;
DROP TABLE crm_customer_notes;
DROP TRIGGER users_crm_kaydi;
DROP TABLE crm_customers;
DROP TABLE crm_datasets;
