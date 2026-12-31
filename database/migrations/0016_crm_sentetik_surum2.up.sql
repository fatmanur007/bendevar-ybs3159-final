-- P18-A · Sentetik veri seti sürüm 2 (docs/v2/p18-a-veri-raporu.md)
--   crm_syn_rentals  decision     sahibin kararı: approved, rejected (reddetti), expired (24 saatte yanıt yok). Sürüm 1'de NULL.
--                    decided_at   kararın ya da sürenin dolduğu an
--                    cancelled_by onaydan sonra iptal eden taraf (renter / owner)
--                    Reddedilen ve süresi dolan talep status = 'cancelled' olarak kalır; görünüm bunları web ile aynı
--                    adlarla (rejected / expired) verir.
--   crm_syn_tickets  first_response_at  ekibin ilk yanıt anı. Sürüm 1'de yok (NULL): ilk yanıt süresi orada ölçülmez.
--   crm_v_*          yalnız REFERANS veri setini okur. Eski sürümler silinmez; is_reference = 0 olarak saklanır ve
--                    hiçbir göstergeye karışmaz. Görünüme gerçek iade anı (refunded_at) eklendi.

ALTER TABLE crm_syn_rentals ADD COLUMN decision TEXT CHECK (decision IS NULL OR decision IN ('approved', 'rejected', 'expired'));
ALTER TABLE crm_syn_rentals ADD COLUMN decided_at TEXT CHECK (decided_at IS NULL OR decided_at >= created_at);
ALTER TABLE crm_syn_rentals ADD COLUMN cancelled_by TEXT CHECK (cancelled_by IS NULL OR cancelled_by IN ('renter', 'owner'));
ALTER TABLE crm_syn_tickets ADD COLUMN first_response_at TEXT CHECK (first_response_at IS NULL OR first_response_at >= created_at);
CREATE INDEX crm_syn_rentals_veri_seti ON crm_syn_rentals (dataset_id);

DROP VIEW crm_v_rentals;
DROP VIEW crm_v_rental_items;

CREATE VIEW crm_v_rental_items AS
SELECT 'synthetic' AS source, i.rental_id, i.listing_id, l.title, l.category,
       i.days * i.daily_price_kurus AS gross_kurus, i.discount_kurus, i.refund_kurus,
       i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus AS net_kurus,
       ((i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) * i.commission_bp + 5000) / 10000 AS commission_kurus
  FROM crm_syn_rental_items i
  JOIN crm_syn_listings l ON l.id = i.listing_id
  JOIN crm_syn_rentals sr ON sr.id = i.rental_id
 WHERE sr.dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1)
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
       CASE WHEN r.decision IN ('rejected', 'expired') THEN r.decision WHEN r.status = 'refunded' THEN 'completed' ELSE r.status END AS status,
       CASE r.status WHEN 'refunded' THEN 'refunded' WHEN 'completed' THEN CASE WHEN r.refunded_at IS NULL THEN 'paid' ELSE 'partially_refunded' END END AS payment_status,
       'none' AS dispute_status, r.start_date, r.end_date, r.created_at, r.completed_at,
       (r.status = 'completed') AS is_settled,
       r.decision, r.decided_at, CASE WHEN r.status = 'cancelled' AND r.decision = 'approved' THEN r.cancelled_by END AS cancelled_by, r.refunded_at
  FROM crm_syn_rentals r
 WHERE r.dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1)
UNION ALL
SELECT 'web', r.id, '#' || r.id, k.id, s.id, 'web', r.status, r.payment_status, r.dispute_status, r.start_date, r.end_date, r.created_at,
       r.return_actual_at,
       (r.status = 'completed' AND r.payment_waived = 0 AND r.payment_status IN ('paid', 'partially_refunded')),
       CASE WHEN r.status IN ('rejected', 'expired') THEN r.status WHEN r.approved_at IS NOT NULL THEN 'approved' END,
       CASE WHEN r.approved_at IS NOT NULL THEN r.approved_at WHEN r.status IN ('rejected', 'expired') THEN r.updated_at END,
       CASE WHEN r.status = 'cancelled' AND r.approved_at IS NOT NULL THEN r.cancelled_by END,
       (SELECT max(x.completed_at) FROM refunds x JOIN payments p ON p.id = x.payment_id WHERE p.rental_id = r.id AND x.status = 'succeeded')
  FROM rentals r
  JOIN crm_customers k ON k.user_id = r.renter_id
  JOIN crm_customers s ON s.user_id = r.owner_id;
