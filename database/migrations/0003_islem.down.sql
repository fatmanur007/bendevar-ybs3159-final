-- 0003 geri alma (availability_blocks tetikleyicisi bu göçe ait; tablo 0002'de kalır)
DROP TRIGGER availability_blocks_no_rental_overlap;
DROP TABLE payouts;
DROP TABLE refunds;
DROP TABLE deposits;
DROP TABLE payments;
DROP TABLE rental_status_events;
DROP TABLE rentals;
