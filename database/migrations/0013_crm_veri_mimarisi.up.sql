-- P16 · CRM 3.0 veri mimarisi (docs/v2/p16-crm-raporu.md)
--   crm_customers        web, CRM ve sentetik kaynakların TEK müşteri kütüğü. Web hesabı tetikleyiciyle kendiliğinden eklenir;
--                        ad ve semt profiles tablosunda kalır, burada kopyalanmaz.
--   crm_syn_*            sentetik ders verisi. users, listings, rentals, payments, e-posta tablolarına HİÇ bağlanmaz:
--                        oturum açamaz, ilan yayınlayamaz, ödeme ya da e-posta üretemez.
--   service_status_events destek ve iletişim durum geçmişi; yeniden açılan talebin önceki çözümü kaybolmaz.
--   crm_v_*              iki farklı şemayı (çok kalemli sentetik / tek ilanlı web) aynı ölçü adlarıyla okuyan görünümler.

CREATE TABLE crm_datasets (
  id             INTEGER PRIMARY KEY,
  code           TEXT    NOT NULL UNIQUE CHECK (length(code) BETWEEN 3 AND 60),
  label          TEXT    NOT NULL CHECK (length(label) BETWEEN 3 AND 160),
  seed           INTEGER NOT NULL,
  scope_start    TEXT    NOT NULL CHECK (date(scope_start) IS scope_start),
  scope_end      TEXT    NOT NULL CHECK (date(scope_end) IS scope_end),
  commission_bp  INTEGER NOT NULL CHECK (commission_bp BETWEEN 0 AND 10000),
  content_sha256 TEXT    NOT NULL CHECK (length(content_sha256) = 64),
  is_reference   INTEGER NOT NULL DEFAULT 0 CHECK (is_reference IN (0, 1)),
  loaded_at      TEXT    NOT NULL,
  CHECK (scope_end >= scope_start)
) STRICT;
CREATE UNIQUE INDEX crm_datasets_tek_referans ON crm_datasets (is_reference) WHERE is_reference = 1;

CREATE TABLE crm_customers (
  id                  INTEGER PRIMARY KEY,
  source              TEXT    NOT NULL CHECK (source IN ('web', 'crm', 'synthetic')),
  user_id             INTEGER UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  dataset_id          INTEGER REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref        TEXT CHECK (external_ref IS NULL OR length(external_ref) BETWEEN 2 AND 40),
  display_name        TEXT CHECK (display_name IS NULL OR length(display_name) BETWEEN 2 AND 60),
  email               TEXT UNIQUE CHECK (email IS NULL OR (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254 AND instr(email, '@') > 1)),
  city                TEXT CHECK (city IS NULL OR length(city) BETWEEN 2 AND 60),
  district            TEXT CHECK (district IS NULL OR length(district) BETWEEN 2 AND 60),
  customer_kind       TEXT    NOT NULL DEFAULT 'unknown' CHECK (customer_kind IN ('renter', 'owner', 'both', 'unknown')),
  acquisition_channel TEXT CHECK (acquisition_channel IS NULL OR acquisition_channel IN ('social', 'search', 'referral', 'direct')),
  status              TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version             INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by          INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  UNIQUE (dataset_id, external_ref),
  CHECK (source <> 'web' OR (user_id IS NOT NULL AND dataset_id IS NULL AND display_name IS NULL AND email IS NULL)),
  CHECK (source <> 'crm' OR (dataset_id IS NULL AND display_name IS NOT NULL)),
  CHECK (source <> 'synthetic' OR (dataset_id IS NOT NULL AND external_ref IS NOT NULL AND display_name IS NOT NULL AND user_id IS NULL AND email IS NULL))
) STRICT;
CREATE INDEX crm_customers_kaynak ON crm_customers (source, id);

INSERT INTO crm_customers (source, user_id, created_at, updated_at)
SELECT 'web', id, created_at, updated_at FROM users ORDER BY id;

-- Aynı kişi iki müşteri olmaz: ekip önce eklediyse (aynı e-posta) kayıt yeni hesaba bağlanır, yoksa yeni kayıt açılır.
CREATE TRIGGER users_crm_kaydi
AFTER INSERT ON users
BEGIN
  UPDATE crm_customers SET user_id = NEW.id, version = version + 1, updated_at = NEW.created_at
   WHERE source = 'crm' AND user_id IS NULL AND email = NEW.email;
  INSERT INTO crm_customers (source, user_id, created_at, updated_at)
  SELECT 'web', NEW.id, NEW.created_at, NEW.updated_at
   WHERE NOT EXISTS (SELECT 1 FROM crm_customers WHERE user_id = NEW.id);
END;

CREATE TRIGGER crm_customers_kimlik_sabit
BEFORE UPDATE ON crm_customers
WHEN NEW.source IS NOT OLD.source OR NEW.dataset_id IS NOT OLD.dataset_id OR NEW.external_ref IS NOT OLD.external_ref
  OR (OLD.user_id IS NOT NULL AND NEW.user_id IS NOT OLD.user_id) OR OLD.source = 'synthetic'
BEGIN
  SELECT RAISE(ABORT, 'musteri kimligi ya da sentetik kayit degistirilemez');
END;

-- Web müşterisinin notları staff_notes'ta (P11) kalır; hesabı olmayan ve sentetik müşterilerin notları burada.
CREATE TABLE crm_customer_notes (
  id          INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  body        TEXT    NOT NULL CHECK (length(body) BETWEEN 3 AND 1000),
  created_at  TEXT    NOT NULL
) STRICT;
CREATE INDEX crm_customer_notes_musteri ON crm_customer_notes (customer_id, id);
CREATE TRIGGER crm_customer_notes_staff
BEFORE INSERT ON crm_customer_notes
WHEN NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = NEW.author_id AND role IN ('admin', 'ops'))
BEGIN
  SELECT RAISE(ABORT, 'notu yalniz yonetici ya da operasyon yazar');
END;
CREATE TRIGGER crm_customer_notes_no_update
BEFORE UPDATE ON crm_customer_notes
BEGIN
  SELECT RAISE(ABORT, 'not degistirilemez');
END;

/* ---------- Sentetik ders verisi ---------- */

CREATE TABLE crm_syn_listings (
  id                INTEGER PRIMARY KEY,
  dataset_id        INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref      TEXT    NOT NULL,
  owner_customer_id INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  title             TEXT    NOT NULL,
  variety           TEXT    NOT NULL,
  category          TEXT    NOT NULL,
  daily_price_kurus INTEGER NOT NULL CHECK (daily_price_kurus > 0),
  condition         TEXT    NOT NULL CHECK (condition IN ('new', 'good', 'fair')),
  is_active         INTEGER NOT NULL CHECK (is_active IN (0, 1)),
  created_at        TEXT    NOT NULL,
  UNIQUE (dataset_id, external_ref)
) STRICT;
CREATE INDEX crm_syn_listings_sahip ON crm_syn_listings (owner_customer_id);

CREATE TABLE crm_syn_rentals (
  id                 INTEGER PRIMARY KEY,
  dataset_id         INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref       TEXT    NOT NULL,
  renter_customer_id INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  owner_customer_id  INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  channel            TEXT    NOT NULL CHECK (channel IN ('web', 'app', 'referral')),
  status             TEXT    NOT NULL CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'refunded')),
  start_date         TEXT    NOT NULL CHECK (date(start_date) IS start_date),
  end_date           TEXT    NOT NULL CHECK (date(end_date) IS end_date),
  created_at         TEXT    NOT NULL,
  completed_at       TEXT,
  refunded_at        TEXT,
  UNIQUE (dataset_id, external_ref),
  CHECK (renter_customer_id <> owner_customer_id),
  CHECK (end_date > start_date),
  CHECK ((status IN ('completed', 'refunded')) = (completed_at IS NOT NULL))
) STRICT;
CREATE INDEX crm_syn_rentals_kiraci ON crm_syn_rentals (renter_customer_id);
CREATE INDEX crm_syn_rentals_sahip ON crm_syn_rentals (owner_customer_id);

CREATE TABLE crm_syn_rental_items (
  id                INTEGER PRIMARY KEY,
  rental_id         INTEGER NOT NULL REFERENCES crm_syn_rentals (id) ON DELETE CASCADE,
  listing_id        INTEGER NOT NULL REFERENCES crm_syn_listings (id) ON DELETE CASCADE,
  external_ref      TEXT    NOT NULL,
  days              INTEGER NOT NULL CHECK (days >= 1),
  daily_price_kurus INTEGER NOT NULL CHECK (daily_price_kurus > 0),
  discount_kurus    INTEGER NOT NULL CHECK (discount_kurus >= 0),
  refund_kurus      INTEGER NOT NULL CHECK (refund_kurus >= 0),
  commission_bp     INTEGER NOT NULL CHECK (commission_bp BETWEEN 0 AND 10000),
  UNIQUE (rental_id, listing_id),
  CHECK (discount_kurus + refund_kurus <= days * daily_price_kurus)
) STRICT;
CREATE INDEX crm_syn_rental_items_ilan ON crm_syn_rental_items (listing_id);

CREATE TABLE crm_syn_tickets (
  id           INTEGER PRIMARY KEY,
  dataset_id   INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref TEXT    NOT NULL,
  customer_id  INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  rental_id    INTEGER REFERENCES crm_syn_rentals (id) ON DELETE CASCADE,
  category     TEXT    NOT NULL,
  priority     TEXT    NOT NULL CHECK (priority IN ('low', 'normal', 'high')),
  status       TEXT    NOT NULL CHECK (status IN ('open', 'in_progress', 'resolved')),
  created_at   TEXT    NOT NULL,
  resolved_at  TEXT,                                   -- kaynakta ilk yanıt anı YOK: ilk yanıt süresi hesaplanmaz
  UNIQUE (dataset_id, external_ref),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL))
) STRICT;
CREATE INDEX crm_syn_tickets_musteri ON crm_syn_tickets (customer_id);

CREATE TABLE crm_syn_interactions (
  id           INTEGER PRIMARY KEY,
  dataset_id   INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref TEXT    NOT NULL,
  customer_id  INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  channel      TEXT    NOT NULL CHECK (channel IN ('email', 'sms', 'in_app', 'web')),
  kind         TEXT    NOT NULL CHECK (kind IN ('inquiry', 'help', 'feedback')),
  created_at   TEXT    NOT NULL,
  UNIQUE (dataset_id, external_ref)
) STRICT;
CREATE INDEX crm_syn_interactions_musteri ON crm_syn_interactions (customer_id);

CREATE TABLE crm_syn_campaigns (
  id           INTEGER PRIMARY KEY,
  dataset_id   INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref TEXT    NOT NULL,
  name         TEXT    NOT NULL,
  channel      TEXT    NOT NULL CHECK (channel IN ('email', 'sms', 'in_app')),
  start_date   TEXT    NOT NULL,
  end_date     TEXT    NOT NULL,
  budget_kurus INTEGER NOT NULL CHECK (budget_kurus >= 0), -- PLANLANAN bütçe; harcama kaydı değildir
  status       TEXT    NOT NULL CHECK (status IN ('draft', 'active', 'ended', 'archived')),
  UNIQUE (dataset_id, external_ref)
) STRICT;

CREATE TABLE crm_syn_campaign_events (
  id           INTEGER PRIMARY KEY,
  campaign_id  INTEGER NOT NULL REFERENCES crm_syn_campaigns (id) ON DELETE CASCADE,
  customer_id  INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  external_ref TEXT    NOT NULL,
  kind         TEXT    NOT NULL CHECK (kind IN ('sent', 'click', 'conversion')), -- conversion: kaynağın iddiası; atıf sunucuda yeniden hesaplanır
  rental_id    INTEGER REFERENCES crm_syn_rentals (id) ON DELETE CASCADE,
  occurred_at  TEXT    NOT NULL,
  UNIQUE (campaign_id, external_ref),
  CHECK ((kind = 'conversion') = (rental_id IS NOT NULL))
) STRICT;
CREATE INDEX crm_syn_campaign_events_musteri ON crm_syn_campaign_events (customer_id);

CREATE TABLE crm_syn_consents (
  id           INTEGER PRIMARY KEY,
  dataset_id   INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  external_ref TEXT    NOT NULL,
  customer_id  INTEGER NOT NULL REFERENCES crm_customers (id) ON DELETE CASCADE,
  channel      TEXT    NOT NULL CHECK (channel IN ('email', 'sms', 'in_app')),
  granted      INTEGER NOT NULL CHECK (granted IN (0, 1)),
  created_at   TEXT    NOT NULL,
  UNIQUE (dataset_id, external_ref)
) STRICT;
CREATE INDEX crm_syn_consents_musteri ON crm_syn_consents (customer_id, channel, created_at);

-- Sentetik kiralama ve ilan yalnız sentetik müşteriye bağlanabilir.
CREATE TRIGGER crm_syn_listings_izole
BEFORE INSERT ON crm_syn_listings
WHEN (SELECT source FROM crm_customers WHERE id = NEW.owner_customer_id) IS NOT 'synthetic'
BEGIN
  SELECT RAISE(ABORT, 'sentetik ilan yalniz sentetik musteriye baglanir');
END;
CREATE TRIGGER crm_syn_rentals_izole
BEFORE INSERT ON crm_syn_rentals
WHEN (SELECT count(*) FROM crm_customers WHERE id IN (NEW.renter_customer_id, NEW.owner_customer_id) AND source = 'synthetic') <> 2
BEGIN
  SELECT RAISE(ABORT, 'sentetik kiralama yalniz sentetik musteriye baglanir');
END;

/* ---------- Hizmet durum geçmişi ---------- */

CREATE TABLE service_status_events (
  id          INTEGER PRIMARY KEY,
  ticket_id   INTEGER REFERENCES support_tickets (id) ON DELETE CASCADE,
  contact_id  INTEGER REFERENCES contact_messages (id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT    NOT NULL,
  note        TEXT CHECK (note IS NULL OR length(note) <= 1000), -- iletişim mesajının o anki çözüm notu
  is_backfill INTEGER NOT NULL DEFAULT 0 CHECK (is_backfill IN (0, 1)), -- 0013'ten önceki kayıt: yalnız bilinen son çözüm
  created_at  TEXT    NOT NULL,
  CHECK ((ticket_id IS NULL) <> (contact_id IS NULL))
) STRICT;
CREATE INDEX service_status_events_talep ON service_status_events (ticket_id, id);
CREATE INDEX service_status_events_mesaj ON service_status_events (contact_id, id);

INSERT INTO service_status_events (ticket_id, from_status, to_status, is_backfill, created_at)
SELECT id, NULL, 'resolved', 1, resolved_at FROM support_tickets WHERE resolved_at IS NOT NULL ORDER BY id;
INSERT INTO service_status_events (contact_id, from_status, to_status, note, is_backfill, created_at)
SELECT id, NULL, 'resolved', resolution_note, 1, resolved_at FROM contact_messages WHERE resolved_at IS NOT NULL ORDER BY id;

CREATE TRIGGER support_tickets_durum_gecmisi
AFTER UPDATE OF status ON support_tickets
WHEN NEW.status <> OLD.status
BEGIN
  INSERT INTO service_status_events (ticket_id, from_status, to_status, created_at)
  VALUES (NEW.id, OLD.status, NEW.status, CASE WHEN NEW.status = 'resolved' THEN NEW.resolved_at ELSE NEW.updated_at END);
END;
CREATE TRIGGER contact_messages_durum_gecmisi
AFTER UPDATE OF status ON contact_messages
WHEN NEW.status <> OLD.status
BEGIN
  INSERT INTO service_status_events (contact_id, from_status, to_status, note, created_at)
  VALUES (NEW.id, OLD.status, NEW.status, NEW.resolution_note, NEW.updated_at);
END;

/* ---------- Kampanya: RFM hedefi ve sentetik simülasyon ---------- */

ALTER TABLE campaigns ADD COLUMN rfm_segment TEXT CHECK (rfm_segment IS NULL OR rfm_segment IN (
  'champions', 'loyal', 'potential', 'new', 'promising', 'needs_attention', 'about_to_sleep', 'hibernating', 'at_risk', 'cant_lose'));
ALTER TABLE campaigns ADD COLUMN audience_source TEXT NOT NULL DEFAULT 'web' CHECK (audience_source IN ('web', 'synthetic'));

CREATE TABLE crm_campaign_simulations (
  id          INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES campaigns (id) ON DELETE RESTRICT,
  dataset_id  INTEGER NOT NULL REFERENCES crm_datasets (id) ON DELETE CASCADE,
  result_json TEXT    NOT NULL CHECK (json_valid(result_json)),
  created_by  INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL
) STRICT;
CREATE INDEX crm_campaign_simulations_kampanya ON crm_campaign_simulations (campaign_id, id);

/* ---------- Ortak ölçü görünümleri (kuruş) ----------
   gross  = gün × günlük fiyat        net = gross − discount − refund
   commission = platform payı (iade düşülmüş)   sahip payı = net − commission   depozito HİÇBİR yerde yok
   is_settled: tamamlandı ve ödemesi alındı. Geçerli kiralama = is_settled VE net > 0 */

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
