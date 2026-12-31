-- 0047 geri alma (yalnız geliştirme/test). Kupon, kullanım ve kampanya bütçesi kayıtları silinir; hazır dört kampanya da kaldırılır.
DROP TRIGGER payments_release_coupon;
DROP VIEW crm_v_rental_items;
DROP VIEW rental_reversals;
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
DROP TRIGGER campaigns_no_delete;
CREATE TABLE _kuponlu AS SELECT campaign_id FROM campaign_offers;
DROP TABLE campaign_ledger;
DROP TABLE campaign_redemptions;
DROP TABLE campaign_coupons;
DROP TABLE campaign_events;
DROP TABLE campaign_offers;
DELETE FROM crm_campaign_simulations WHERE campaign_id IN (SELECT campaign_id FROM _kuponlu);
DELETE FROM campaigns WHERE id IN (SELECT campaign_id FROM _kuponlu);
DROP TABLE _kuponlu;
CREATE TRIGGER campaigns_no_delete
BEFORE DELETE ON campaigns
BEGIN
  SELECT RAISE(ABORT, 'kampanya silinmez; arsivlenir');
END;
