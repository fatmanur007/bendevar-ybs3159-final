# BendeVar CRM: veri sözlüğü

P16, 2026-12-20. Migration: `database/migrations/0013_crm_veri_mimarisi`. Diğer tablolar: `docs/v2/p04-veri-modeli.md`.

## 1. ER diyagramı (CRM bölümü)

```mermaid
erDiagram
  users |o--o| crm_customers : "user_id (web hesabı)"
  users ||--o{ rentals : "kiracı / sahip"
  listings ||--o{ rentals : ""
  rentals ||--o{ payments : ""
  payments ||--o{ refunds : ""
  rentals ||--o| deposits : "gelir değil"
  rentals ||--o| payouts : ""
  users |o--o{ support_tickets : ""
  support_tickets ||--o{ service_status_events : "ticket_id"
  contact_messages ||--o{ service_status_events : "contact_id"
  crm_customers ||--o{ crm_customer_notes : ""
  crm_customers ||--o{ crm_customer_archive_events : ""
  crm_datasets ||--o{ crm_customers : "yalnız synthetic"
  crm_datasets ||--o{ crm_syn_listings : ""
  crm_datasets ||--o{ crm_syn_rentals : ""
  crm_datasets ||--o{ crm_syn_tickets : ""
  crm_datasets ||--o{ crm_syn_interactions : ""
  crm_datasets ||--o{ crm_syn_campaigns : ""
  crm_datasets ||--o{ crm_syn_consents : ""
  crm_customers ||--o{ crm_syn_listings : "sahip"
  crm_customers ||--o{ crm_syn_rentals : "kiracı / sahip"
  crm_syn_rentals ||--|{ crm_syn_rental_items : "bir ya da çok kalem"
  crm_syn_listings ||--o{ crm_syn_rental_items : ""
  crm_syn_campaigns ||--o{ crm_syn_campaign_events : ""
  crm_customers ||--o{ crm_syn_campaign_events : ""
  campaigns ||--o{ crm_campaign_simulations : ""
  crm_datasets ||--o{ crm_campaign_simulations : "dayanak"
```

## 2. Tablolar

| Tablo | Amaç | Önemli kurallar |
|---|---|---|
| `crm_datasets` | Yüklenen sentetik veri setleri | `seed`, kapsam günleri, komisyon oranı, `content_sha256`; aynı anda tek `is_reference`. Yeni sürüm yüklenince eski sürüm silinmez, `is_reference = 0` olur. Görünümler ve ekranlar yalnız referans sürümü okur |
| `crm_customers` | CRM'in tek müşteri listesi | `source` web / crm / synthetic. `user_id` ve `email` tekil. Sentetik satır değiştirilemez, e-postası ve hesabı yoktur |
| `crm_customer_notes` | Müşteri notu | 3–1000 karakter, yalnız personel, değiştirilemez |
| `crm_customer_archive_events` | Arşive alma ve arşivden çıkarma (göç 0017) | `action` archive/unarchive, gerekçe 5–300 karakter, işlemi yapan yönetici ya da operasyon. Aynı işlem art arda girilemez. Kayıt değiştirilemez; müşteri durdukça silinemez. Müşterinin son kaydı `archive` ise müşteri arşivdedir. Hesap durumunu (`users.status`) değiştirmez |
| `crm_syn_listings` | Sentetik eşya | Sahip `crm_customers` satırıdır |
| `crm_syn_rentals` | Sentetik kiralama | Kanal web / app / referral. Durumlar sitedeki durum makinesine eşlenir. Sürüm 2 (göç 0016): `decision` approved / rejected / expired, `decided_at` (sahibin karar anı ya da süre dolumu), `cancelled_by` renter / owner (yalnız onaydan sonra iptalde) |
| `crm_syn_rental_items` | Kiralama kalemleri | Tutar, indirim, iade ve oran kalem düzeyinde |
| `crm_syn_tickets` | Sentetik destek talebi | Sürüm 2'de `first_response_at` (ilk yanıt anı) var; sürüm 1'de boş |
| `crm_syn_interactions` | Sentetik iletişim kaydı | Tür: soru, yardım, geri bildirim |
| `crm_syn_campaigns`, `crm_syn_campaign_events` | Sentetik kampanya ve olayları | Bütçe planlanan tutardır. `conversion` kaynağın iddiasıdır, atıf yeniden hesaplanır |
| `crm_syn_consents` | Sentetik izin geçmişi | O andaki izin, en son satırdır |
| `service_status_events` | Talep ve iletişim mesajının durum geçmişi | Tetikleyici yazar. `is_backfill` = 0013'ten önceki, yalnız bilinen son çözüm |
| `crm_campaign_simulations` | Simülasyon sonuçları | Referans veri setine bağlı JSON |
| `campaigns` (genişletildi) | `rfm_segment`, `audience_source` | RFM hedefi ve kitle kaynağı |

**Görünümler.** `crm_v_rental_items` ve `crm_v_rentals`, web ve sentetik kiralamaları aynı sütunlarla verir: `source`, brüt, indirim, iade, net, komisyon, `is_settled`. Kalemler burada toplanır; çok kalemli kiralama bir kez sayılır.

## 3. Kaynakların ayrılması

| | Web | Sentetik |
|---|---|---|
| Kayıtların yeri | `users`, `listings`, `rentals`, `payments`… | Yalnız `crm_syn_*` ve `source = 'synthetic'` müşteriler |
| Ayırt edici | `source = 'web'` ya da `'crm'` | `source = 'synthetic'`, `dataset_id`, `external_ref` (ör. R0388) |
| Sitede görünür mü | Evet | Hayır |
| CRM'de değiştirilebilir mi | Yetkiyle | Hayır, yalnız not eklenir |
| Etiket | Demo ve test hesapları "Demo" / "Test" | "Sentetik" |

Test adresleri (`.test`, `ornek.test` gibi ayrılmış alanlar) otomatik "Test" etiketi alır. Her sentetik bağ, tetikleyicilerle sentetik müşterilere sınırlanır.

**Tek kişi, tek müşteri.** Hesap açılınca tetikleyici müşteri kaydını oluşturur. Aynı e-postayla CRM'de önceden eklenmiş kayıt varsa yenisi açılmaz, hesap o kayda bağlanır.

## 4. Hangi ders veri seti?

| | Ders 11 CRM projesi | BendeVar 2.0 üreticisi |
|---|---|---|
| Yer | Ayrı proje, bu çalışmada dokunulmadı | `database/analitik-demo.js` |
| Tohum numarası | 20261207 | 20261207 |
| Üretici kod | Farklı | Bu depodaki kod |

Tohum numarası aynıdır ama üretici kod farklı olduğu için **içerikleri aynı değildir**; sayıları karşılaştırılmamalıdır. CRM'in tek referans seti ikincisidir. Nedeni: bu depodan yeniden üretilebilir ve içerik özetiyle doğrulanır.

- Kod `ders-20261207`, SHA-256 `1fddc9ff19661090837cdd702717ad0b55ec81023fb565eb9005836c2d643087`
- 800 müşteri, 100 eşya, 2500 kiralama (2689 kalem), 120 talep, 200 iletişim kaydı, 6 kampanya, 988 kampanya olayı, 1602 izin
- 2500 kiralama: 2156 tamamlandı, 27 sürüyor, 264 iptal, 53 tam iade

Yükleme: `npm run crm:seed`. İçerik değişmediyse hiçbir şey yapmaz. Üretim ortamında çalışmaz.

### Günlük devam (1 Kasım 2026 → bugün)

Ders verisi 31 Ekim 2026'da bittiği için göstergeler o günde donuyordu. `database/crm-canli.js` bunun devamını kurgusal olarak üretir:

- Ocak–Ekim göstergeleri değişmez. O dönemden açık kalan kiralama ve talepler Kasım'da kapanır.
- Günde yaklaşık 11 kiralama talebi, 2 yeni müşteri, 1 destek talebi; her ayın 5'inde bir kampanya. Hafta sonu, mevsim ve hafif büyüme etkisi vardır. Bu oranlar varsayımdır, gerçek işletme verisi değildir.
- Kiralama, saat ilerledikçe talep → onay → teslim → iade aşamalarından geçer. Gelecekteki iade gelire yazılmaz.
- Her gün kendi tohumundan üretilir: geçmiş gün sonradan değişmez, boş veri tabanında aynı kayıtlar yeniden oluşur.
- CRM açıkken en çok 20 saniyede bir denetlenir. Sunucu kapalı kaldıysa açılınca aradaki günler tamamlanır.
- Yalnız `development` ortamında çalışır; `crm_*` dışındaki tablolara yazmaz.
- `content_sha256` referans (Ocak–Ekim) bölümünün özetidir. `scope_end` son günü, `loaded_at` son değişiklik anını tutar.

## 5. Kalite denetimleri

Sistem yönetimi ekranında canlı çalışır (VK01–VK12): hesap başına tek müşteri, e-posta tekilliği, sentetik yalıtımı, yabancı anahtarlar, iptal ve iadenin gelire girmemesi, komisyon sınırı, çözüm zamanı, brüt–net–komisyon dengesi, RFM toplamı, kalemsiz kiralama, kalem sahibi ve kapsam tarihleri. VK08 ve VK09 her kaynak için ayrı çalışır; toplam 14 sonuç satırı vardır.

## 6. Geri alma

`npm run db:rollback` 0013'ü geri alır: CRM tabloları, görünümler, notlar ve simülasyonlar silinir. Site kayıtları (hesap, kiralama, ödeme, mesaj) etkilenmez. Önce `npm run db:backup` çalıştır.

## Görünümler (göç 0016)

`crm_v_rentals` web ve sentetik kiralamayı tek biçimde verir. Sentetik kısım yalnız referans veri setini okur.

| Alan | Anlamı |
|---|---|
| `status` | Sahip reddettiyse `rejected`, süre dolduysa `expired`; tam iade `completed` görünür (ödeme durumu `refunded`) |
| `decision`, `decided_at` | Web'de onay anı (`approved_at`) ya da ret/süre dolumu anı |
| `cancelled_by` | Yalnız onaydan sonraki iptalde |
| `refunded_at` | Gerçekleşen iadenin anı (web: başarılı iadelerin en sonuncusu). İade dönem kuralı: `docs/kpi-tanimlari.md` › İade dönemi |

## 7. MOLO'nun 10 varlığı ve BendeVar karşılıkları (P18-G2)

Hafta 11'deki örnek işletme MOLO bir restorandır; BendeVar iki taraflı bir eşya kiralama pazarıdır. Varlıklar birebir kopyalanmadı, karşılıkları kuruldu.

Tablo adları test veri tabanındaki şemadan (19 göç) okunarak doğrulandı.

| # | MOLO varlığı | BendeVar web tablosu | BendeVar sentetik tablosu | Bağ (anahtar) | Fark ve uyarlama |
|---|---|---|---|---|---|
| 1 | Customers | `crm_customers` (`source = 'web'` ya da `'crm'`), hesabı `users` | `crm_customers` (`source = 'synthetic'`) | `crm_customers.user_id` → `users.id` | Müşteri hem kiracı hem eşya sahibi olabilir (`customer_kind`). Hesap açılınca müşteri kaydı tetikleyiciyle oluşur |
| 2 | Products | `listings` | `crm_syn_listings` | `listings.owner_id` → `users.id` | Ürün değil, bir kişiye ait eşyadır. Stok yoktur; uygunluk `availability_blocks` ve kiralama günleriyle belirlenir |
| 3 | Orders | `rentals` | `crm_syn_rentals` | `rentals.renter_id`, `rentals.owner_id` → `users.id` | Sipariş değil, onay gerektiren taleptir. Durumlar: bekliyor → onaylandı → kesinleşti → kirada → tamamlandı; ret, süre dolumu ve iptal ayrı tutulur. Ortak görünüm `crm_v_rentals` |
| 4 | OrderItems | Ayrı tablo yok. Web kiralaması tek ilanlıdır; `crm_v_rental_items` onu tek kalem verir | `crm_syn_rental_items` | `rental_id` → kiralama | Çok kalemli kiralama bir kez sayılır. Satış anındaki fiyat `rentals.daily_price_kurus` ve kalemde saklanır |
| 5 | Reservations | `rentals` (talep tarihli bir rezervasyondur), takvim kapatma `availability_blocks` | `crm_syn_rentals` | `rentals.listing_id` → `listings.id` | Ayrı rezervasyon tablosu gerekmez; çakışma tetikleyicilerle engellenir |
| 6 | Interactions | `conversations`, `messages`, `contact_messages`, `crm_customer_notes`, `staff_notes` | `crm_syn_interactions` | Kişi ya da kiralama numarası | Webde etkileşim birden çok kanala dağılır; CRM müşteri ekranı hepsini bir zaman çizgisinde gösterir |
| 7 | Tickets | `support_tickets`, iletileri `support_ticket_messages`, ekip notu `crm_ticket_notes` | `crm_syn_tickets` | `support_tickets.user_id` → `users.id`; `rental_id` | Durum geçmişi `service_status_events`. Sorumlu `support_tickets.assigned_to` (P18-D/F) |
| 8 | Campaigns | `campaigns` | `crm_syn_campaigns` | `campaigns.rfm_segment`, `.audience_source` | Web kampanyası gerçek gönderim yapmaz; simülasyon `crm_campaign_simulations` |
| 9 | CampaignEvents | Yok: gerçek gönderim olmadığı için olay da yoktur | `crm_syn_campaign_events` (`kind`: gönderim, tıklama, dönüşüm) | `campaign_id`, `customer_id` | Dönüşüm kaynağın iddiasıdır; 14 gün tek atıfla yeniden hesaplanır (`docs/kpi-tanimlari.md` 8.4) |
| 10 | Consents | `consents` | `crm_syn_consents` | Kişi ve kanal | O andaki izin, en son satırdır. Erişim gönderim anındaki izne göre sayılır |

**MOLO'da olmayan, BendeVar'a özgü varlıklar:**
- Ödeme ve iade: `payments`, `refunds`, `ledger_entries`.
- Eşya sahibine ödeme: `payouts`.
- Teslim ve iade planı: `crm_rental_handover_events` (P18-D).
- CRM görev ataması: `crm_task_assignments` (P18-F).
- Müşteri arşivi: `crm_customer_archive_events` (P18-C).

## Site → CRM kiralama akışı

Site ve CRM aynı veritabanını okur; kiralama CRM'e kopyalanmaz. `POST /api/rentals` satırı tek işlemde (transaction) `rentals` ve `rental_status_events` tablolarına yazar, `crm_v_rentals` görünümü aynı satırı CRM'e verir. Bu yüzden ayrı bir aktarım kuyruğu (outbox) yoktur.

- **Tekrar koruması:** `rentals.request_key` benzersizdir; aynı istek ikinci kez gelirse var olan kiralama döner.
- **Müşteri eşleme:** `users_crm_kaydi` tetikleyicisi hesapla aynı işlemde `crm_customers` satırını açar. Satır eksikse görünüm o hesabın kiralamalarını göstermez; `backend/lib/crm-esleme.js` bunu açılışta ve her dakika arar, tamamlar, sonucu `audit_events` tablosuna yazar (`crm.sync_repaired`, `crm.sync_failed`). Başarısız eşleme sonraki turda yeniden denenir.
- **Denetim:** BV09, her site kiralamasının CRM'de bir kez ve aynı tutarla göründüğünü ölçer (Sistem yönetimi).
- **Ayrıntı alanları:** `GET /api/crm/rentals/:id` yanıtındaki `detail`; kategori, adet, süre, tutarlar, depozito, ödeme yöntemi, son ödeme hatası, para iadesi, teslimat, iade ve iptal bilgisi. Teslimat ve iade, iki tarafın onay anlarından okunur.
- **Telefon:** toplanmaz (yayımlanan KVKK metni). CRM "Kayıtlı değil" yazar.
- **Test:** `backend/test/kira-entegrasyon.test.js`.

## Eşya ve ilan ayrımı

Ayrı bir eşya tablosu yoktur; eşya `backend/lib/crm-esya.js` içinde ilanlardan bulunur (`GET /api/crm/items`). Aynı kaynakta aynı sahibin, aynı üst kategoride, aynı ad, marka ve modelle açtığı ilanlar tek eşyadır. Adsız ya da sahipsiz ilanlar birleştirilmez. Eşyanın tek durumu vardır: kiralanmış, bakımda, kiralamaya uygun, pasif (bu sırayla).

Sınır: aynı kişinin aynı adlı iki ayrı eşyası tek sayılır, farklı yazılmış aynı eşya iki sayılır. Kesin ayrım için ilana eşya numarası eklenmesi (yeni migration) gerekir. İlan görüntülenmesi kaydedilmediği için "en çok görüntülenen" göstergesi yoktur.

## Bildirim zili

Olaylar yeni bir tabloya yazılmaz; `GET /api/crm/notifications` onları var olan kayıtlardan çıkarır (`backend/routes/crm-bildirim.js`). İş bitince (ilan karara bağlanır, talep yanıtlanır) olay listeden düşer. Yeni üye haberi 14 gün kalır.

- **Yönetici ve operasyon:** yeni üye, onay bekleyen ilan, kiralama talebi, destek talebi ve iletişim mesajı, şikâyet, geciken iade, kendisine atanan işler. Uyuşmazlıkta yöneticiye karar bekleyen, operasyona inceleme bekleyen dosya düşer.
- **Pazarlama:** yalnız yeni üye, adsız.
- **Okundu bilgisi:** kişi başına `app_meta` tablosunda (`crm_bildirim:<kullanıcı>`).
- **Sınır:** Bu sürümden önce açılmış ortak işlerde atama bildirimi oluşmaz; atanan kişi eski kayıtta ayrıca tutulmuyordu.
