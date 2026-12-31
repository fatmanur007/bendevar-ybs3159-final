-- 0044 geri alma (yalnız geliştirme/test). Kiralamalar korunur; formdaki ad soyad ve iki ara aşama silinir.
ALTER TABLE rentals DROP COLUMN return_requested_at;
ALTER TABLE rentals DROP COLUMN review_started_at;
ALTER TABLE rentals DROP COLUMN renter_full_name;
