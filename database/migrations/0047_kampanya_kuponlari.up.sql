-- 0047 · Segment kampanyaları: kupon teklifi, yönetici onayı, kişiye tanımlanan kupon, kullanım ve bütçe defteri
--
-- Var olan hiçbir tablo yeniden kurulmaz. campaigns satırı kampanyanın kimliğidir (ad, tarih, istenen bütçe, hedef segment);
-- kuponlu kampanyanın teklifi campaign_offers'ta bire bir durur. Teklifi olmayan eski kampanyalar ileti planı olarak kalır.
--
-- Para: indirim BendeVar'ın pazarlama bütçesinden karşılanır. payments yalnız karttan çekilen tutarı taşır;
-- karttan çekilmeyen kısım campaign_redemptions'ta sahip ve komisyon payına ayrılır ve campaign_ledger'a yazılır.
-- Böylece eşya sahibinin hak edişi ve %10 komisyon indirimsiz kira üzerinden kalır.

CREATE TABLE campaign_offers (
  campaign_id           INTEGER PRIMARY KEY REFERENCES campaigns (id) ON DELETE RESTRICT,
  stage                 TEXT    NOT NULL DEFAULT 'draft'
                        CHECK (stage IN ('draft', 'pending', 'rejected', 'planned', 'active', 'paused', 'completed', 'archived')),
  theme                 TEXT    NOT NULL DEFAULT 'sade' CHECK (theme IN ('yildiz', 'komsu', 'donus', 'ayri', 'sade')),
  goal                  TEXT    NOT NULL CHECK (length(goal) BETWEEN 3 AND 200),
  headline              TEXT    NOT NULL CHECK (length(headline) BETWEEN 3 AND 80),
  message               TEXT    NOT NULL CHECK (length(message) BETWEEN 10 AND 400),
  perk_kind             TEXT    NOT NULL DEFAULT 'none' CHECK (perk_kind IN ('none', 'early_access', 'category_suggestions', 'priority_support')),
  coupon_kurus          INTEGER NOT NULL CHECK (coupon_kurus BETWEEN 100 AND 1000000),
  min_spend_kurus       INTEGER NOT NULL CHECK (min_spend_kurus BETWEEN 200 AND 10000000),
  validity_days         INTEGER NOT NULL CHECK (validity_days BETWEEN 1 AND 180),
  max_uses              INTEGER NOT NULL CHECK (max_uses BETWEEN 1 AND 100000),
  city                  TEXT CHECK (city IS NULL OR length(city) BETWEEN 2 AND 60),
  min_rentals           INTEGER NOT NULL DEFAULT 0 CHECK (min_rentals BETWEEN 0 AND 100),
  -- Yöneticinin onayladığı sınırlar; harcama ve kullanım bunları aşamaz
  approved_budget_kurus INTEGER CHECK (approved_budget_kurus BETWEEN 100 AND 100000000),
  approved_max_uses     INTEGER CHECK (approved_max_uses BETWEEN 1 AND 100000),
  submitted_by          INTEGER REFERENCES users (id) ON DELETE SET NULL,
  submitted_at          TEXT,
  approved_by           INTEGER REFERENCES users (id) ON DELETE SET NULL,
  approved_at           TEXT,
  decision_note         TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  activated_at          TEXT,
  completed_at          TEXT,
  version               INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at            TEXT    NOT NULL,
  CHECK (coupon_kurus + 100 <= min_spend_kurus),                       -- kart ödemesi hiçbir zaman 1 TL'nin altına inmez
  CHECK (stage NOT IN ('planned', 'active', 'paused', 'completed')
         OR (approved_at IS NOT NULL AND approved_budget_kurus >= coupon_kurus AND approved_max_uses IS NOT NULL))
) STRICT;
CREATE INDEX campaign_offers_stage_idx ON campaign_offers (stage);

CREATE TRIGGER campaign_offers_stage_transition
BEFORE UPDATE OF stage ON campaign_offers
WHEN NEW.stage IS NOT OLD.stage AND (OLD.stage || '>' || NEW.stage) NOT IN (
  'draft>pending', 'draft>archived', 'pending>draft', 'pending>rejected', 'pending>planned', 'pending>active',
  'rejected>draft', 'rejected>archived', 'planned>draft', 'planned>active', 'planned>completed',
  'active>paused', 'active>completed', 'paused>active', 'paused>completed', 'completed>archived')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz kampanya durum gecisi');
END;

-- Onay: yalnız yönetici, kendi gönderdiği kampanyaya değil.
CREATE TRIGGER campaign_offers_approval
BEFORE UPDATE OF stage ON campaign_offers
WHEN OLD.stage = 'pending' AND NEW.stage IN ('planned', 'active')
 AND (NEW.approved_by IS NULL OR NEW.approved_by IS NEW.submitted_by
      OR NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.approved_by AND role = 'admin'))
BEGIN
  SELECT RAISE(ABORT, 'kampanyayi yalniz baska bir yonetici onaylar');
END;

-- Onaya giden kampanyanın teklifi ve hedefi değişmez; değiştirmek için taslağa dönmesi gerekir.
CREATE TRIGGER campaign_offers_locked
BEFORE UPDATE OF theme, goal, headline, message, perk_kind, coupon_kurus, min_spend_kurus, validity_days, max_uses, city, min_rentals ON campaign_offers
WHEN OLD.stage NOT IN ('draft', 'rejected')
BEGIN
  SELECT RAISE(ABORT, 'onaya giden kampanya degistirilemez');
END;

CREATE TRIGGER campaign_offers_no_delete
BEFORE DELETE ON campaign_offers
BEGIN
  SELECT RAISE(ABORT, 'kampanya silinmez; arsivlenir');
END;

/* ------------------------------------------------------------------ */
-- Kampanyanın geçmişi: kim, ne zaman, hangi gerekçe ve hangi sınırlarla
CREATE TABLE campaign_events (
  id           INTEGER PRIMARY KEY,
  campaign_id  INTEGER NOT NULL REFERENCES campaigns (id) ON DELETE RESTRICT,
  action       TEXT    NOT NULL CHECK (action IN ('created', 'duplicated', 'updated', 'submitted', 'withdrawn', 'approved', 'rejected', 'activated',
                                                  'paused', 'resumed', 'limits_changed', 'completed', 'archived')),
  from_stage   TEXT,
  to_stage     TEXT    NOT NULL,
  actor_id     INTEGER REFERENCES users (id) ON DELETE SET NULL,       -- boşsa zamanlanmış iş
  note         TEXT CHECK (note IS NULL OR length(note) <= 500),
  budget_kurus INTEGER,
  max_uses     INTEGER,
  created_at   TEXT    NOT NULL
) STRICT;
CREATE INDEX campaign_events_idx ON campaign_events (campaign_id, id);
CREATE TRIGGER campaign_events_no_update BEFORE UPDATE OF campaign_id, action, from_stage, to_stage, note, budget_kurus, max_uses, created_at ON campaign_events
BEGIN SELECT RAISE(ABORT, 'kampanya gecmisi degistirilemez'); END;
CREATE TRIGGER campaign_events_no_delete BEFORE DELETE ON campaign_events
BEGIN SELECT RAISE(ABORT, 'kampanya gecmisi silinemez'); END;

/* ------------------------------------------------------------------ */
-- Kişiye tanımlanan kupon. Tanımlandığı andaki segment ve davranış saklanır: önce/sonra ve geçiş ölçüleri bundan çıkar.
CREATE TABLE campaign_coupons (
  id                INTEGER PRIMARY KEY,
  campaign_id       INTEGER NOT NULL REFERENCES campaign_offers (campaign_id) ON DELETE RESTRICT,
  user_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  code              TEXT    NOT NULL UNIQUE CHECK (length(code) BETWEEN 8 AND 20),
  amount_kurus      INTEGER NOT NULL CHECK (amount_kurus > 0),
  min_spend_kurus   INTEGER NOT NULL CHECK (min_spend_kurus >= amount_kurus + 100),
  assigned_segment  TEXT    NOT NULL,
  assigned_last_day TEXT,                                               -- tanımlanmadan önceki son geçerli kiralama günü
  assigned_at       TEXT    NOT NULL,
  expires_at        TEXT    NOT NULL,
  notified_at       TEXT,                                               -- sitedeki karşılama kartı gösterildi
  seen_at           TEXT,                                               -- müşteri kuponu hesabında ya da ödemede gördü
  UNIQUE (campaign_id, user_id),                                        -- bir kampanyadan bir hak
  CHECK (expires_at > assigned_at)
) STRICT;
CREATE INDEX campaign_coupons_user_idx ON campaign_coupons (user_id, expires_at);

CREATE TRIGGER campaign_coupons_active_only
BEFORE INSERT ON campaign_coupons
WHEN (SELECT stage FROM campaign_offers WHERE campaign_id = NEW.campaign_id) IS NOT 'active'
BEGIN
  SELECT RAISE(ABORT, 'kupon yalniz etkin kampanyadan tanimlanir');
END;
CREATE TRIGGER campaign_coupons_immutable
BEFORE UPDATE OF campaign_id, user_id, code, amount_kurus, min_spend_kurus, assigned_segment, assigned_last_day, assigned_at, expires_at ON campaign_coupons
BEGIN
  SELECT RAISE(ABORT, 'tanimlanan kupon degistirilemez');
END;

/* ------------------------------------------------------------------ */
-- Kullanım: ödeme sayfası açılırken ayrılır (reserved), ödeme doğrulanınca uygulanır (applied).
CREATE TABLE campaign_redemptions (
  id                            INTEGER PRIMARY KEY,
  coupon_id                     INTEGER NOT NULL REFERENCES campaign_coupons (id) ON DELETE RESTRICT,
  campaign_id                   INTEGER NOT NULL REFERENCES campaign_offers (campaign_id) ON DELETE RESTRICT,
  rental_id                     INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  payment_id                    INTEGER NOT NULL UNIQUE REFERENCES payments (id) ON DELETE RESTRICT,
  amount_kurus                  INTEGER NOT NULL CHECK (amount_kurus > 0),
  owner_part_kurus              INTEGER NOT NULL CHECK (owner_part_kurus >= 0),
  commission_part_kurus         INTEGER NOT NULL CHECK (commission_part_kurus >= 0),
  reversed_owner_kurus          INTEGER NOT NULL DEFAULT 0 CHECK (reversed_owner_kurus >= 0),
  reversed_commission_kurus     INTEGER NOT NULL DEFAULT 0 CHECK (reversed_commission_kurus >= 0),
  -- reserved: ödeme bekliyor · applied: kullanıldı · partially_reversed: geç iptal, hak kullanılmış sayılır
  -- reversed: tam iade, hak geri verildi · released: ödeme tamamlanmadı, ayrılan tutar bırakıldı
  status                        TEXT    NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'applied', 'partially_reversed', 'reversed', 'released')),
  applied_at                    TEXT,
  reversed_at                   TEXT,
  created_at                    TEXT    NOT NULL,
  updated_at                    TEXT    NOT NULL,
  CHECK (owner_part_kurus + commission_part_kurus = amount_kurus),
  CHECK (reversed_owner_kurus <= owner_part_kurus AND reversed_commission_kurus <= commission_part_kurus),
  CHECK ((status IN ('applied', 'partially_reversed', 'reversed')) = (applied_at IS NOT NULL)),
  CHECK ((status IN ('partially_reversed', 'reversed')) = (reversed_at IS NOT NULL)),
  CHECK (status <> 'reversed' OR reversed_owner_kurus + reversed_commission_kurus = amount_kurus),
  CHECK (status IN ('partially_reversed', 'reversed') OR reversed_owner_kurus + reversed_commission_kurus = 0)
) STRICT;
CREATE INDEX campaign_redemptions_campaign_idx ON campaign_redemptions (campaign_id, status);
CREATE UNIQUE INDEX campaign_redemptions_coupon_once ON campaign_redemptions (coupon_id) WHERE status IN ('reserved', 'applied', 'partially_reversed');
CREATE UNIQUE INDEX campaign_redemptions_rental_once ON campaign_redemptions (rental_id) WHERE status IN ('reserved', 'applied', 'partially_reversed');

CREATE TRIGGER campaign_redemptions_status_transition
BEFORE UPDATE OF status ON campaign_redemptions
WHEN NEW.status IS NOT OLD.status AND (OLD.status || '>' || NEW.status) NOT IN (
  'reserved>applied', 'reserved>released', 'released>applied', 'applied>partially_reversed', 'applied>reversed')
BEGIN
  SELECT RAISE(ABORT, 'gecersiz kupon kullanim gecisi');
END;
CREATE TRIGGER campaign_redemptions_immutable
BEFORE UPDATE OF coupon_id, campaign_id, rental_id, payment_id, amount_kurus, owner_part_kurus, commission_part_kurus, created_at ON campaign_redemptions
BEGIN
  SELECT RAISE(ABORT, 'kupon kullanimi degistirilemez');
END;
CREATE TRIGGER campaign_redemptions_no_delete
BEFORE DELETE ON campaign_redemptions
BEGIN
  SELECT RAISE(ABORT, 'kupon kullanimi silinemez');
END;

-- Kuponun sahibi kiracıdır, tutar kuponun tutarını aşamaz, süresi geçmemiştir ve kampanya kullanıma açıktır.
CREATE TRIGGER campaign_redemptions_valid
BEFORE INSERT ON campaign_redemptions
WHEN NEW.status <> 'reserved'
  OR NOT EXISTS (SELECT 1 FROM campaign_coupons c JOIN rentals r ON r.id = NEW.rental_id
                  WHERE c.id = NEW.coupon_id AND c.campaign_id = NEW.campaign_id AND c.user_id = r.renter_id AND c.amount_kurus = NEW.amount_kurus
                    AND r.total_kurus >= c.min_spend_kurus AND c.expires_at > NEW.created_at)
  OR (SELECT stage FROM campaign_offers WHERE campaign_id = NEW.campaign_id) NOT IN ('active', 'completed')
BEGIN
  SELECT RAISE(ABORT, 'kupon bu kiralamada kullanilamaz');
END;

-- Bütçe ve kullanım sınırı: ayrılan ve kullanılan kuponlar birlikte sayılır. Aynı anda gelen istekler de bu denetimden geçer.
CREATE TRIGGER campaign_redemptions_limit_insert
BEFORE INSERT ON campaign_redemptions
WHEN (SELECT coalesce(sum(amount_kurus - reversed_owner_kurus - reversed_commission_kurus), 0) FROM campaign_redemptions
       WHERE campaign_id = NEW.campaign_id AND status IN ('reserved', 'applied', 'partially_reversed')) + NEW.amount_kurus
     > (SELECT approved_budget_kurus FROM campaign_offers WHERE campaign_id = NEW.campaign_id)
  OR (SELECT count(*) FROM campaign_redemptions WHERE campaign_id = NEW.campaign_id AND status IN ('reserved', 'applied', 'partially_reversed')) + 1
     > (SELECT approved_max_uses FROM campaign_offers WHERE campaign_id = NEW.campaign_id)
BEGIN
  SELECT RAISE(ABORT, 'kampanya butcesi ya da kullanim siniri doldu');
END;
CREATE TRIGGER campaign_redemptions_limit_reapply
BEFORE UPDATE OF status ON campaign_redemptions
WHEN OLD.status = 'released' AND NEW.status = 'applied' AND (
     (SELECT coalesce(sum(amount_kurus - reversed_owner_kurus - reversed_commission_kurus), 0) FROM campaign_redemptions
       WHERE campaign_id = NEW.campaign_id AND status IN ('reserved', 'applied', 'partially_reversed')) + NEW.amount_kurus
     > (SELECT approved_budget_kurus FROM campaign_offers WHERE campaign_id = NEW.campaign_id)
  OR (SELECT count(*) FROM campaign_redemptions WHERE campaign_id = NEW.campaign_id AND status IN ('reserved', 'applied', 'partially_reversed')) + 1
     > (SELECT approved_max_uses FROM campaign_offers WHERE campaign_id = NEW.campaign_id))
BEGIN
  SELECT RAISE(ABORT, 'kampanya butcesi ya da kullanim siniri doldu');
END;
-- Yönetici sınırları kullanılanın altına indiremez.
CREATE TRIGGER campaign_offers_limit_floor
BEFORE UPDATE OF approved_budget_kurus, approved_max_uses ON campaign_offers
WHEN (SELECT coalesce(sum(amount_kurus - reversed_owner_kurus - reversed_commission_kurus), 0) FROM campaign_redemptions
       WHERE campaign_id = NEW.campaign_id AND status IN ('reserved', 'applied', 'partially_reversed')) > coalesce(NEW.approved_budget_kurus, 0)
  OR (SELECT count(*) FROM campaign_redemptions WHERE campaign_id = NEW.campaign_id AND status IN ('reserved', 'applied', 'partially_reversed')) > coalesce(NEW.approved_max_uses, 0)
BEGIN
  SELECT RAISE(ABORT, 'sinir kullanilanin altina inemez');
END;

-- Tamamlanmayan ödeme ayırdığı kuponu ve bütçeyi hangi yoldan kapanırsa kapansın bırakır.
CREATE TRIGGER payments_release_coupon
AFTER UPDATE OF status ON payments
WHEN NEW.status IN ('failed', 'cancelled', 'expired')
BEGIN
  UPDATE campaign_redemptions SET status = 'released', updated_at = NEW.updated_at WHERE payment_id = NEW.id AND status = 'reserved';
END;

/* ------------------------------------------------------------------ */
-- Pazarlama bütçesi defteri: ledger_entries gibi değişmez. coupon_cost − coupon_reversal = kampanyanın harcaması.
CREATE TABLE campaign_ledger (
  id                    INTEGER PRIMARY KEY,
  redemption_id         INTEGER NOT NULL REFERENCES campaign_redemptions (id) ON DELETE RESTRICT,
  campaign_id           INTEGER NOT NULL REFERENCES campaign_offers (campaign_id) ON DELETE RESTRICT,
  rental_id             INTEGER NOT NULL REFERENCES rentals (id) ON DELETE RESTRICT,
  kind                  TEXT    NOT NULL CHECK (kind IN ('coupon_cost', 'coupon_reversal')),
  amount_kurus          INTEGER NOT NULL CHECK (amount_kurus > 0),
  owner_part_kurus      INTEGER NOT NULL CHECK (owner_part_kurus >= 0),
  commission_part_kurus INTEGER NOT NULL CHECK (commission_part_kurus >= 0),
  created_at            TEXT    NOT NULL,
  UNIQUE (redemption_id, kind),
  CHECK (owner_part_kurus + commission_part_kurus = amount_kurus)
) STRICT;
CREATE INDEX campaign_ledger_rental_idx ON campaign_ledger (rental_id);
CREATE TRIGGER campaign_ledger_no_update BEFORE UPDATE ON campaign_ledger BEGIN SELECT RAISE(ABORT, 'defter kaydi degistirilemez'); END;
CREATE TRIGGER campaign_ledger_no_delete BEFORE DELETE ON campaign_ledger BEGIN SELECT RAISE(ABORT, 'defter kaydi silinemez'); END;

/* ------------------------------------------------------------------ */
-- Kiranın geri alınan kısmı, tek yerde: karta iade edilen pay ile bütçeye dönen kupon payı birlikte.
-- Kabul edilmiş ödemesi olan kiralamada yalnız o ödemenin iadesi sayılır; ikinci kez alınıp geri verilen tutar
-- kiranın netini azaltmaz. Hiç kabul edilmeyen ödemede ayrılan kupon da kiraya girmemiş sayılır.
CREATE VIEW rental_reversals AS
SELECT rental_id, sum(kira) AS rent_kurus, sum(komisyon) AS commission_kurus FROM (
  SELECT p.rental_id, x.commission_reversal_kurus + x.owner_reversal_kurus AS kira, x.commission_reversal_kurus AS komisyon
    FROM refunds x JOIN payments p ON p.id = x.payment_id
   WHERE x.status = 'succeeded'
     AND (p.accepted = 1 OR NOT EXISTS (SELECT 1 FROM payments a WHERE a.rental_id = p.rental_id AND a.purpose = 'rental' AND a.accepted = 1))
  UNION ALL
  SELECT rental_id, reversed_owner_kurus + reversed_commission_kurus, reversed_commission_kurus
    FROM campaign_redemptions WHERE status IN ('partially_reversed', 'reversed')
  UNION ALL
  SELECT k.rental_id, k.amount_kurus, k.commission_part_kurus
    FROM campaign_redemptions k JOIN payments p ON p.id = k.payment_id AND p.status = 'paid' AND p.accepted = 0
   WHERE k.status = 'released'
     AND NOT EXISTS (SELECT 1 FROM payments a WHERE a.rental_id = k.rental_id AND a.purpose = 'rental' AND a.accepted = 1))
 GROUP BY rental_id;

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
       r.subtotal_kurus, r.discount_kurus, coalesce(f.rent_kurus, 0),
       max(0, r.subtotal_kurus - r.discount_kurus - coalesce(f.rent_kurus, 0)),
       max(0, r.commission_kurus - coalesce(f.commission_kurus, 0))
  FROM rentals r
  JOIN listings l ON l.id = r.listing_id
  LEFT JOIN categories c ON c.id = l.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
  LEFT JOIN rental_reversals f ON f.rental_id = r.id;

/* ------------------------------------------------------------------ */
-- Dört segment kampanyası TASLAK olarak eklenir: kimseye kupon tanımlanmaz, sitede görünmez.
-- Bütçe (50 kullanım) ve 60 günlük dönem öneridir; pazarlama onaya göndermeden önce değiştirebilir.
INSERT INTO campaigns (name, channel, consent_purpose, segment, start_date, end_date, budget_kurus, status, note, created_at, updated_at, rfm_segment)
VALUES
  ('Mahallenin Yıldızları', 'in_app', 'none', 'all', date('now'), date('now', '+60 days'), 1000000, 'draft', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'champions'),
  ('Komşuluk Kazandırır', 'in_app', 'none', 'all', date('now'), date('now', '+60 days'), 750000, 'draft', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'potential'),
  ('Uzun Zaman Oldu', 'in_app', 'none', 'all', date('now'), date('now', '+60 days'), 875000, 'draft', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'hibernating'),
  ('Senin Yerin Ayrı', 'in_app', 'none', 'all', date('now'), date('now', '+60 days'), 1500000, 'draft', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'cant_lose');

INSERT INTO campaign_offers (campaign_id, theme, goal, headline, message, perk_kind, coupon_kurus, min_spend_kurus, validity_days, max_uses, updated_at)
SELECT c.id, v.theme, v.goal, v.headline, v.message, v.perk, v.kupon, v.alt, v.gun, 50, c.created_at
  FROM (SELECT 'Mahallenin Yıldızları' AS ad, 'champions' AS seg, 'yildiz' AS theme, 'Müşteri sadakatini korumak' AS goal, 'Sen mahallemizin yıldızısın!' AS headline,
               'BendeVar topluluğuna kattığın değer için bir sonraki kiralamana özel 200 TL hediye.' AS message, 'early_access' AS perk, 20000 AS kupon, 60000 AS alt, 30 AS gun
        UNION ALL SELECT 'Komşuluk Kazandırır', 'potential', 'komsu', 'Tekrar kiralama alışkanlığı oluşturmak', 'İhtiyacın olduğunda komşuların yanında!',
               'Bir sonraki kiralamanda sana özel 150 TL avantaj seni bekliyor.', 'none', 15000, 50000, 21
        UNION ALL SELECT 'Uzun Zaman Oldu', 'hibernating', 'donus', 'Pasif müşterileri yeniden kazanmak', 'Mahallende çok şey değişti!',
               'Yeni eşyaları keşfetmen için sana özel 175 TL geri dönüş hediyesi hazırladık.', 'category_suggestions', 17500, 50000, 14
        UNION ALL SELECT 'Senin Yerin Ayrı', 'cant_lose', 'ayri', 'Geçmişte yüksek değer sağlayan müşterileri geri kazanmak', 'BendeVar''da senin yerin ayrı.',
               'Seni yeniden aramızda görmek için 300 TL değerinde özel bir kiralama avantajı hazırladık.', 'priority_support', 30000, 75000, 30) v
  JOIN campaigns c ON c.name = v.ad AND c.rfm_segment = v.seg AND c.status = 'draft' AND c.created_by IS NULL
   AND c.id = (SELECT max(x.id) FROM campaigns x WHERE x.name = v.ad AND x.created_by IS NULL);

INSERT INTO campaign_events (campaign_id, action, to_stage, note, created_at)
SELECT campaign_id, 'created', 'draft', 'Hazır taslak', updated_at FROM campaign_offers;
