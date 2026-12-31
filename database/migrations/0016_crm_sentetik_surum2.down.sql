-- 0016'yı geri alır: görünümler 0013 tanımına döner, eklenen sütunlar kaldırılır.
-- Uyarı: geri alma, sürüm 2 kayıtlarındaki sahip kararını ve ilk yanıt anını siler; kiralama ve talepler kalır.
DROP VIEW crm_v_rentals;
DROP VIEW crm_v_rental_items;
DROP INDEX crm_syn_rentals_veri_seti;
ALTER TABLE crm_syn_tickets DROP COLUMN first_response_at;
ALTER TABLE crm_syn_rentals DROP COLUMN cancelled_by;
ALTER TABLE crm_syn_rentals DROP COLUMN decided_at;
ALTER TABLE crm_syn_rentals DROP COLUMN decision;

CREATE VIEW crm_v_rental_items AS
SELECT 'synthetic' AS source, i.rental_id, i.listing_id, l.title, l.category,
       i.days * i.daily_price_kurus AS gross_kurus, i.discount_kurus, i.refund_kurus,
       i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus AS net_kurus,
       ((i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) * i.commission_bp + 5000) / 10000 AS commission_kurus
  FROM crm_syn_rental_items i JOIN crm_syn_listings l ON l.id = i.listing_id
UNION ALL
SELECT 'web', r.id, r.listing_id, coalesce(l.title, 'Başlıksız ilan'), coalesce(pc.name, c.name, 'Kategorisiz'),
       r.subtotal_kurus, r.discount_kurus, coalesce(f.kira, 0),
       max(0, r.subtotal_kurus - r.discount_kurus - coalesce(f.kira, 0)),
       max(0, r.commission_kurus - coalesce(f.komisyon, 0))
  FROM rentals r
  JOIN listings l ON l.id = r.listing_id
  LEFT JOIN categories c ON c.id = l.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
  LEFT JOIN (SELECT p.rental_id, sum(x.commission_reversal_kurus + x.owner_reversal_kurus) AS kira, sum(x.commission_reversal_kurus) AS komisyon
               FROM refunds x JOIN payments p ON p.id = x.payment_id WHERE x.status = 'succeeded' GROUP BY p.rental_id) f ON f.rental_id = r.id;

CREATE VIEW crm_v_rentals AS
SELECT 'synthetic' AS source, r.id, r.external_ref AS reference, r.renter_customer_id, r.owner_customer_id, r.channel,
       CASE r.status WHEN 'refunded' THEN 'completed' ELSE r.status END AS status,
       CASE r.status WHEN 'refunded' THEN 'refunded' WHEN 'completed' THEN CASE WHEN r.refunded_at IS NULL THEN 'paid' ELSE 'partially_refunded' END END AS payment_status,
       'none' AS dispute_status, r.start_date, r.end_date, r.created_at, r.completed_at,
       (r.status = 'completed') AS is_settled
  FROM crm_syn_rentals r
UNION ALL
SELECT 'web', r.id, '#' || r.id, k.id, s.id, 'web', r.status, r.payment_status, r.dispute_status, r.start_date, r.end_date, r.created_at,
       r.return_actual_at,
       (r.status = 'completed' AND r.payment_waived = 0 AND r.payment_status IN ('paid', 'partially_refunded'))
  FROM rentals r
  JOIN crm_customers k ON k.user_id = r.renter_id
  JOIN crm_customers s ON s.user_id = r.owner_id;
