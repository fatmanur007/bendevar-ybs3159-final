# BendeVar 2.0 · P04 veri modeli ve veri sözlüğü

Durum: P04 ile uygulandı. **Tek kaynak** göç dosyalarıdır: `server/db/migrations/*.up.sql`. Bu belge onların okunur özetidir; ikisi çelişirse SQL doğrudur ve belge düzeltilir.

## 1. Genel kurallar

| Konu | Kural |
|---|---|
| Veri tabanı | SQLite 3 (`node:sqlite`), `STRICT` tablolar: her sütun tipi zorunlu tutulur. Canlıda PostgreSQL'e taşınabilir yazıldı (bkz. §7). |
| Birincil anahtar | `id INTEGER PRIMARY KEY`. Kimliğin tahmin edilebilir olması bilinçli: erişim kimliğin gizliliğine değil, **sahiplik sorgusuna** dayanır (IDOR testleri). |
| İsimler | Tablo ve sütunlar İngilizce `snake_case` (paketteki veri sözlüğüyle aynı). Kullanıcıya görünen metin Türkçe. |
| Para | Tam sayı **kuruş** (`*_kurus`), `currency = 'TRY'`. Ondalık sayı yok. Komisyon oranı baz puan (`*_bp`, 1200 = %12). |
| Zaman damgası | ISO-8601 UTC metin, milisaniyeli: `2026-12-07T09:30:00.000Z`. |
| Takvim günü | `YYYY-MM-DD` metin, **Türkiye takvim günü** (Europe/Istanbul). Aralıklar yarı açık: `[start_date, end_date)`. `CHECK (date(x) = x)` geçersiz günü (ör. 30 Şubat) reddeder. |
| Mantıksal değer | `INTEGER` 0/1 + `CHECK (x IN (0,1))`. |
| Yumuşak silme | `deleted_at` (kullanıcı, adres, ilan, görsel, mesaj, yorum). Silinen kayıt sorgularda `deleted_at IS NULL` ile dışlanır; kalıcı temizlik saklama işinde (§6). |
| Demo verisi | `is_demo = 1` (kullanıcı, adres, ilan, yorum). Demo e-postaları ayrılmış `.test` alan adında: `@demo.bendevar.test`. |
| Durum tarihçesi | Kiralamanın dört durum ekseni ayrı sütun; her geçiş `rental_status_events` tablosuna satır olarak yazılır. |
| Yabancı anahtar | `PRAGMA foreign_keys = ON`; her FK için silme davranışı açıkça yazılı (CASCADE / RESTRICT / SET NULL). |

## 2. İlişki şeması

```mermaid
erDiagram
  users ||--|| profiles : ""
  users ||--o{ user_roles : ""
  users ||--o{ sessions : ""
  users ||--o{ auth_tokens : ""
  users ||--o{ consents : ""
  users ||--o{ private_addresses : "yalnız sahibi"
  users ||--o{ listings : "owner_id"
  categories ||--o{ listings : ""
  categories ||--o{ categories : "parent_id"
  private_addresses |o--o{ listings : "pickup_address_id (özel)"
  listings ||--o{ listing_images : ""
  listings ||--o{ availability_blocks : ""
  users ||--o{ favorites : ""
  listings ||--o{ favorites : ""
  listings ||--o{ rentals : ""
  users ||--o{ rentals : "renter_id / owner_id"
  rentals ||--o{ rental_status_events : ""
  rentals ||--o{ payments : ""
  payments ||--o{ refunds : ""
  rentals ||--o| deposits : ""
  rentals ||--o| payouts : ""
  conversations ||--o{ conversation_participants : ""
  conversations ||--o{ messages : ""
  rentals |o--o{ conversations : ""
  rentals ||--o{ reviews : ""
  users ||--o{ notifications : ""
  users |o--o{ support_tickets : ""
  support_tickets ||--o{ support_ticket_messages : ""
  users |o--o{ campaigns : "created_by"
  users |o--o{ audit_events : "actor_user_id"
  users ||--o| crm_customers : "P16"
  crm_customers ||--o{ crm_customer_notes : "P16"
  support_tickets ||--o{ service_status_events : "P16"
```

## 3. Göçler

| Sürüm | Dosya | İçerik |
|---|---|---|
| 0001 | `0001_kimlik` | `app_meta`, `users`, `profiles`, `user_roles`, `sessions`, `auth_tokens`, `dev_mail_outbox`, `consents`, `audit_events` |
| 0002 | `0002_katalog` | `categories`, `private_addresses`, `listings`, `listing_images`, `availability_blocks`, `favorites` |
| 0003 | `0003_islem` | `rentals`, `rental_status_events`, `payments`, `deposits`, `refunds`, `payouts` |
| 0004 | `0004_iletisim` | `conversations`, `conversation_participants`, `messages`, `reviews`, `notifications`, `support_tickets`, `support_ticket_messages`, `campaigns` |
| 0008 | `0008_odeme` (P09) | Hiç kullanılmamış 0003 ödeme tablolarını yeniden kurar: `payments` (ödeme niyeti; kiralama ve amaç başına tek kabul), `payment_events` (webhook, tekil), `deposits` (bloke), `deposit_claims`, `refunds`, `payouts`, `payout_accounts`, değiştirilemez `ledger_entries`, simülasyon tabloları `sim_*`. `approved → confirmed` yalnız ödeme `paid` iken. Ayrıntı: `docs/v2/p09-odeme.md` |
| 0009 | `0009_iletisim_guven` (P10) | Hiç kullanılmamış 0004 iletişim tablolarını yeniden kurar: `conversations` (kiralama başına bir), `messages` (gizleme sütunları, değiştirilemez içerik), `reviews` (yalnız ödenmiş ve tamamlanmış kiralamanın tarafları; düzenleme, yumuşak silme, ekip gizlemesi), `support_tickets` (ilk yanıt hedefi, durum geçiş tetikleyicisi), `support_ticket_messages` (fotoğraf eki). Yeni: `conversation_reads`, `user_blocks`, `reports`; `notifications.email_state`. `conversation_participants` kaldırıldı (taraflar kiralamadan gelir). Ayrıntı: `docs/v2/p10-iletisim.md` |
| 0013 | `0013_crm_veri_mimarisi` (P16) | Ortak müşteri listesi `crm_customers`, notlar, yalıtılmış sentetik tablolar `crm_syn_*`, `service_status_events`, `crm_campaign_simulations`, `crm_v_*` görünümleri; `campaigns` iki sütun kazanır. Tam ER diyagramı ve sözlük: `docs/crm-veri-sozlugu.md` |
| 0014 | `0014_asistan` (P17) | `rentals.request_source` (web, assistant_web, assistant_desktop); `assistant_drafts` (onay bekleyen özet, anahtarın karması, 15 dakika); `assistant_runs` (ölçüm; mesaj metni ve kullanıcı kimliği yok) |

Her göçün `*.down.sql` eşi tabloları ters sırayla kaldırır. `schema_migrations` tablosu uygulanan sürümü ve dosyanın SHA-256 özetini tutar; uygulanmış bir göç dosyası sonradan değişirse çalıştırıcı durur.

## 4. Veri sözlüğü

Gizlilik sınıfı: **K** kamusal (herkes görebilir), **H** hesap sahibi ve yetkili personel, **Ö** özel (yalnız sahibi; ileride yalnız doğrulanmış kiralama tarafı), **S** sistem (istemciye hiç gitmez).

### 4.1 Kimlik ve hesap (0001)

| Tablo | Amaç | Önemli sütunlar ve kısıtlar | Sınıf |
|---|---|---|---|
| `app_meta` | Veri tabanının ortamı (`environment`) ve tohum zamanı | `key` PK. Ortam uyuşmazsa sunucu ve tohum çalışmaz. | S |
| `users` | Giriş kimliği | `email` UNIQUE, küçük harf, 3–254; `password_hash` yalnız `$argon2id$…` biçimi; `status` active/suspended/deleted; `deleted_at` yalnız `deleted` durumunda dolu (CHECK); `is_demo`. | H (parola özeti S) |
| `profiles` | Herkese açık profil | `user_id` PK+FK (CASCADE); `display_name` 2–60; `bio` ≤500; il/ilçe/mahalle (yaklaşık bölge, adres değil). | K |
| `user_roles` | Personel yetkisi | PK (`user_id`, `role`); `role` admin/ops/marketing; `CHECK (granted_by <> user_id)`: kimse kendine yetki veremez. Kiralayan ve eşya sahibi rol değildir; her hesap ikisini de yapabilir. | H |
| `sessions` | Sunucu tarafı oturum | `token_hash` UNIQUE (SHA-256, 64 hex): ham belirteç yalnız çerezde; `csrf_token`; `expires_at > created_at`; `revoked_at`. | S |
| `auth_tokens` | E-posta doğrulama / parola sıfırlama | `purpose` email_verify/password_reset; `token_hash` UNIQUE; `expires_at`; `used_at` (tek kullanımlık). | S |
| `dev_mail_outbox` | Geliştirme posta kutusu | Yalnız `development`/`test` ortamında yazılır; üretimde boş kalır. | S |
| `consents` | İzin tarihçesi (yalnız ekleme) | `purpose` terms/privacy_notice/marketing_email/marketing_sms; `granted` 0/1; `document_version`; `source`. Güncel durum = kullanıcı + amaç için son satır. | H |
| `audit_events` | Denetim kaydı | `action`, `target_type`, `target_id`, `metadata_json` (`json_valid`); tetikleyici güncellemeyi engeller (yalnız `actor_user_id` → NULL olabilir). Metadatada parola, belirteç, adres, e-posta tutulmaz. | S (admin okur) |

### 4.2 Katalog ve konum (0002)

| Tablo | Amaç | Önemli sütunlar ve kısıtlar | Sınıf |
|---|---|---|---|
| `categories` | Kategori ağacı | `slug` UNIQUE, `[a-z0-9-]`; `parent_id` kendine bağlanamaz. Tohum: ev-tamirat, kamp-outdoor, teknoloji (mevcut `urun-data.js` ile aynı). | K |
| `private_addresses` | Kişisel adres ve koordinat | `user_id` FK (CASCADE); satır, mahalle, ilçe, il, posta kodu (5 rakam); `latitude`/`longitude` ya ikisi birden ya hiç; yumuşak silme. **Kamusal tablolarla birleştirilmez.** | Ö |
| `listings` | İlan (bir fiziksel eşya) | `owner_id`, `category_id` (RESTRICT); `pickup_address_id` (özel, SET NULL); `daily_price_kurus` 100–10 000 000; `deposit_kurus`; `min_days ≤ max_days ≤ 365`; en az bir teslim yöntemi; `status` draft/published/paused/archived/removed; yayımlanan ilanda `published_at` zorunlu; **kamusal konum** yalnız il/ilçe/mahalle ve en fazla 2 ondalıklı (~1 km) `approx_lat/lng` (CHECK). Tetikleyici: teslim adresi ilan sahibine ait olmalı. | K (adres hariç) |
| `listing_images` | İlan görselleri | `alt_text` 5–300 zorunlu; `path` içinde `..` yasak; sıralama. | K |
| `availability_blocks` | Sahibin kapattığı günler | `[start_date, end_date)`, `end_date > start_date`; neden owner_block/maintenance. | K (yalnız dolu/boş) |
| `favorites` | Favoriler | PK (`user_id`, `listing_id`). | H |

### 4.3 İşlem (0003)

| Tablo | Amaç | Önemli sütunlar ve kısıtlar | Sınıf |
|---|---|---|---|
| `rentals` | Kiralama (tek ilan) | Dört ayrı eksen: `status` (pending/confirmed/in_progress/completed/cancelled/rejected/expired), `payment_status` (unpaid/authorized/paid/failed/refund_pending/refunded/partially_refunded), `dispute_status` (none/open/resolved); depozito `deposits` tablosunda. **Fiyat anlık görüntüsü:** `daily_price_kurus`, `days`, `subtotal`, `discount`, `service_fee`, `commission_rate_bp`, `commission_kurus`, `owner_earning_kurus`, `deposit_kurus`, `total_kurus`. Planlanan ve fiili teslim/iade zamanları ayrı. `request_key` UNIQUE (yineleme koruması). | H (taraflar) |
| `rental_status_events` | Durum tarihçesi | `axis` rental/payment/deposit/dispute; `from_status` → `to_status` (aynı olamaz); `actor_kind` renter/owner/ops/admin/system. | H |
| `payments` | Ödeme denemesi | `provider` şimdilik yalnız `simulation`; `idempotency_key` UNIQUE; (`provider`, `provider_payment_id`) UNIQUE; `amount_kurus > 0`; `is_test`. Kart verisi **hiç** tutulmaz. | H |
| `deposits` | Depozito (gelir değil) | `rental_id` UNIQUE; `captured_kurus ≤ amount_kurus`; durum not_held/held/released/partially_captured/captured. | H |
| `refunds` | İade | `idempotency_key` UNIQUE; tetikleyici: başarısız olmayan iadelerin toplamı ödeme tutarını aşamaz. | H |
| `payouts` | Eşya sahibi hak edişi | `rental_id` UNIQUE; `paid` durumunda `paid_at` zorunlu; tetikleyici: hak ediş sahibi = kiralamanın eşya sahibi. | H |

**Kiralama tablosunda veri tabanı düzeyinde korunan kurallar** (uygulama koduna ek savunma):

- `renter_id <> owner_id`: kimse kendi ilanını kiralayamaz.
- `owner_id` = ilanın sahibi (tetikleyici).
- `end_date > start_date` ve `days = end_date − start_date` (gün).
- `subtotal = daily_price × days`, `discount ≤ subtotal`.
- `commission = round((subtotal − discount) × bp / 10 000)` ve `commission + owner_earning = subtotal − discount` (komisyonun %12 / %88 bölüşümü kuruşu kuruşuna tutar).
- `total = subtotal − discount + service_fee`. **Depozito toplamın içinde değildir**, ayrı yükümlülüktür.
- **Takvim koruması** (tetikleyici): `confirmed` veya `in_progress` bir kiralama, aynı ilanda başka bir `confirmed`/`in_progress` kiralamayla ya da sahibin kapattığı günlerle `[start, end)` aralığında çakışamaz. `pending` talepler ve süreli tutma (hold) kuralı P08'de tanımlanacak.

### 4.4 İletişim, güven ve pazarlama (0004)

> **P10 notu:** Bu tablodaki `conversations`, `conversation_participants`, `messages`, `reviews`, `support_tickets` ve `support_ticket_messages` tanımları 0009 ile değişti; güncel hâl § 4.5'te. `notifications` ve `campaigns` sürer.

| Tablo | Amaç | Önemli sütunlar ve kısıtlar | Sınıf |
|---|---|---|---|
| `conversations` | Konuşma (ilana / kiralamaya bağlı olabilir) | `listing_id`, `rental_id` (SET NULL). | H (katılımcılar) |
| `conversation_participants` | Erişim listesi | PK (`conversation_id`, `user_id`); `last_read_message_id`; `blocked_at`. Paket listesine eklendi: kimin konuşmayı görebileceği burada tutulur. | H |
| `messages` | Mesaj | `body` 1–4000; tetikleyici: gönderen konuşmanın katılımcısı olmalı. | H (katılımcılar) |
| `reviews` | Değerlendirme | `rating` 1–5; UNIQUE (`rental_id`, `author_id`): taraf başına bir tane; `author <> subject`; tetikleyici: yalnız `completed` kiralamanın tarafları, doğru yönde. `is_demo`. | K |
| `notifications` | Uygulama içi bildirim | UNIQUE (`user_id`, `dedupe_key`): aynı olay iki kez bildirim üretmez. | H |
| `support_tickets` | Destek talebi | `category`, `priority`, `status`; çözülen/kapanan talepte `resolved_at` zorunlu; `assigned_to`. | H + ops |
| `support_ticket_messages` | Destek yazışması | `is_staff`; `body` 1–4000. Paket listesine eklendi. | H + ops |
| `campaigns` | Pazarlama kampanyası | `channel` email/sms/in_app; e-posta kampanyası `marketing_email`, SMS `marketing_sms` iznine bağlı (CHECK). | marketing |

### 4.5 Mesajlar, güven ve destek (0009, P10)

| Tablo | Amaç | Önemli sütunlar ve kısıtlar | Sınıf |
|---|---|---|---|
| `conversations` | Kiralamanın konuşması | `rental_id` NOT NULL UNIQUE; `last_message_at`. Taraflar kiralamadan gelir (kiracı, sahip). | H (taraflar) |
| `conversation_reads` | Okundu işareti | PK (`conversation_id`, `user_id`), `last_read_message_id`; tetikleyici: yalnız kiralamanın tarafı. | H |
| `user_blocks` | Engelleme | UNIQUE (`blocker_id`, `blocked_id`), CHECK kendine değil. | H |
| `messages` | Mesaj | `client_key` UNIQUE (16–100); `body` 1–2000 ya da NULL (fotoğraflı); `redacted`; `image_path` yalnız `yukleme/<hex>.webp`; `hidden_at`, `hidden_reason`. Tetikleyiciler: gönderen kiralamanın tarafı, engel varken yazılamaz (iki yön), içerik değiştirilemez. | H (taraflar) |
| `reviews` | Değerlendirme | `rating` 1–5; `body` 10–1000 ya da NULL; UNIQUE (`rental_id`, `author_id`); `edited_at`, `deleted_at`, `hidden_at`/`hidden_reason`/`hidden_by`, `is_demo`. Tetikleyiciler: yalnız `completed`, `payment_waived = 0` ve ödenmiş kiralamanın tarafları, doğru yönde; kimlik sütunları değiştirilemez. | K (gizlenen/silinen hariç) |
| `reports` | Şikâyet | `target_type` user/message/review, hedef kimliği, `reason`, `details`, `status` open/reviewing/resolved/dismissed, `resolution_note`, `handled_by`; aynı kişinin aynı hedefe tek açık şikâyeti (kısmi benzersiz indeks). | H + ops |
| `support_tickets` | Destek talebi | `category` account/listing/rental/payment/damage/safety/other; `priority` low/normal/high/urgent; `status` open/in_progress/waiting_user/resolved/closed; `rental_id` (yalnız tarafı olunan); `first_response_due_at`, `first_response_at`, `resolved_at`, `closed_at`, `assigned_to`. Tetikleyici: izinli durum geçişleri. | H + ops |
| `support_ticket_messages` | Destek yazışması | `is_staff` (yalnız admin/ops rolüyle, tetikleyici); `body` 1–4000 ya da fotoğraf; değiştirilemez. | H + ops |
| `notifications` (+ sütun) | — | `email_state` NULL / `skipped` / `dev_outbox` / `no_provider`; e-posta işi için kısmi indeks. Göç anındaki eski satırlar `skipped`. | H |

### 4.6 Yönetim alanı (0010, P11)

| Tablo | Amaç | Önemli sütunlar ve kısıtlar | Sınıf |
|---|---|---|---|
| `user_moderation_events` | Askıya alma / kaldırma geçmişi | `action` suspend/reinstate, `reason` 10–500, `actor_id`; CHECK kendine değil. Tetikleyiciler: yapan admin/ops, personeli yalnız admin, değiştirilemez, silinemez. `users.status` tek doğruluk kaynağı. | Ops |
| `staff_notes` | Ekip notu | `target_type` user/listing/rental, `target_id`, `body` 1–2000, `author_id` (yalnız personel); değiştirilemez, silinemez. Müşteriye hiçbir uçta dönmez. | Ops |
| `dispute_decisions` | Uyuşmazlık kararı | `rental_id` UNIQUE, `capture_kurus` ≥ 0 ve ≤ talep (tetikleyici), `note` ≥ 20, `decided_by` yalnız admin ve kiralamanın tarafı değil; değiştirilemez, silinemez. | Ops + finans |
| `campaigns` (yeniden kuruldu) | Kampanya kaydı | `channel` email/sms/in_app ↔ `consent_purpose` (CHECK), `segment` (6 kitle), `start_date`/`end_date`, `budget_kurus`, `status` draft/active/ended/archived ↔ `archived_at`; arşiv dondurulur, satır silinemez. Eski kayıtlar taşınır (scheduled → active, sent → ended, cancelled → archived). | Pazarlama |

Geri alma (`0010_yonetim.down.sql`) üç tabloyu kaldırır ve `campaigns`'i 0004 biçimine çevirir (active → scheduled, ended → sent, archived → cancelled); kampanya satırları korunur. Sentetik analitik veri bu veri tabanında değil, ayrı `analitik-demo.sqlite` dosyasındadır.

## 5. Yetki ve erişim kuralları

| Kural | Nerede uygulanır |
|---|---|
| Kullanıcı yalnız kendi `private_addresses` kaydını görür, değiştirir, siler. Başkasının kaydı için yanıt **404** (varlığı da sızmaz). | API: her sorguda `WHERE id = ? AND user_id = <oturum>` |
| Kamusal ilan yanıtı (P05+) `private_addresses` ile birleştirilmez; yalnız `public_*` ve yuvarlanmış koordinat döner. | API + `approx_lat/lng` CHECK |
| İlanın teslim adresi ilan sahibinin adresi olmalı. | Tetikleyici |
| `admin`: kullanıcı listesi, yetki verme/alma, denetim kaydı. Kendi yetkisini değiştiremez. | API + `user_roles` CHECK |
| `ops`: kullanıcı listesi (salt okunur). Yetki veremez. | API |
| `marketing`: yalnız izin özeti (toplu sayılar). Kullanıcı listesi, finans ve denetim kaydı kapalı. | API |
| Fiyat, komisyon ve takvim istemciden alınmaz; sunucu hesaplar, veri tabanı tutarlılığı doğrular. | API (P06+) + CHECK/tetikleyici |

## 6. Saklama politikası (öneri, hukuki onay bekliyor)

Süreler teknik varsayılandır; KVKK aydınlatma metni ve veri sorumlusu kararıyla kesinleşir (`docs/v2/eksik-bilgiler.md`). Temizlik `npm run db:retention` ile çalışır.

| Veri | Süre | İşlem |
|---|---|---|
| Süresi dolmuş / iptal edilmiş oturum | 30 gün | Kalıcı silinir |
| Kullanılmış / süresi dolmuş doğrulama ve sıfırlama belirteci | 7 gün | Kalıcı silinir |
| Geliştirme posta kutusu | 7 gün | Kalıcı silinir (üretimde zaten boş) |
| Yumuşak silinmiş özel adres | 30 gün | Hiçbir ilana bağlı değilse kalıcı silinir |
| Denetim kaydı | 2 yıl (öneri) | Kalıcı silinir |
| Kiralama, ödeme, iade, hak ediş | Silinmez | Mali kayıt; süre muhasebe/hukuk onayıyla belirlenecek |
| Silinen hesap | Anında | `status = deleted`, oturumlar iptal; e-posta ve profil anonimleştirme akışı P07'de |

## 7. PostgreSQL'e geçiş notları (P13)

| SQLite | PostgreSQL karşılığı |
|---|---|
| `INTEGER PRIMARY KEY` | `bigint GENERATED ALWAYS AS IDENTITY` |
| `STRICT` | Varsayılan tip denetimi |
| ISO metin zaman | `timestamptz` |
| `YYYY-MM-DD` metin | `date`; takvim çakışması için `daterange` + `EXCLUDE USING gist` |
| 0/1 + CHECK | `boolean` |
| `json_valid()` | `jsonb` |
| Tetikleyiciler (`RAISE(ABORT)`) | `plpgsql` tetikleyici veya EXCLUDE / FK kısıtı |
| `approx_lat/lng` | Gerekirse PostGIS `geography(Point)` |

Uygulama kodu SQL'i yalnız `server/db/` ve rota dosyalarındaki hazırlanmış sorgularla çalıştırır; ORM yoktur. Geçiş bir göç turu ve sorgu gözden geçirmesi gerektirir.
