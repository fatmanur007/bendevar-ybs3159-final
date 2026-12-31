-- 0044 · Kiralama takibi: kiralama formundaki ad soyad ve ekibin iki ara aşaması
--
-- Kiralama durumu (rentals.status) ve geçiş tetikleyicisi DEĞİŞMEZ. CRM'in ve sitenin gösterdiği yedi aşama
-- (Yeni Talep, Onay Bekliyor, Onaylandı, Devam Ediyor, İade Bekliyor, Tamamlandı, İptal Edildi) bu durumdan ve
-- aşağıdaki iki andan hesaplanır: server/lib/kiralama-akis.js › asama().
--   renter_full_name    kiralama formuna yazılan ad soyad. Yalnız ekip görür; eşya sahibi ilk adı görür.
--   review_started_at   ekip talebi incelemeye aldı: "Yeni Talep" → "Onay Bekliyor"
--   return_requested_at ekip iadeyi beklemeye aldı: "Devam Ediyor" → "İade Bekliyor"
-- Eski kayıtlar olduğu gibi kalır (üç alan da boş).
ALTER TABLE rentals ADD COLUMN renter_full_name TEXT CHECK (renter_full_name IS NULL OR length(renter_full_name) BETWEEN 3 AND 120);
ALTER TABLE rentals ADD COLUMN review_started_at TEXT;
ALTER TABLE rentals ADD COLUMN return_requested_at TEXT;
