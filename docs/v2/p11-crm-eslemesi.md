# P11 — Ders 11 CRM ↔ BendeVar 2.0 eşlemesi

Bu belge Ders 11 CRM prototipinin veri modelini BendeVar 2.0 tablolarına eşler. **Ders 11 projesine dokunulmadı**: dosyaları kopyalanmadı, değiştirilmedi, ona bağlanılmadı. Ders 11 belgesindeki dokuz varlık ve iş kuralları (BR01–BR10) yalnız iki yerde kullanılır:

1. `server/db/analitik-demo.js` — Ders 11 şemasıyla **ayrı** bir sentetik SQLite dosyası (`analitik-demo.sqlite`) üretir.
2. `server/lib/analitik.js` — KPI kurallarını hem bu demo dosyasına hem BendeVar'ın gerçek kayıtlarına aynı kodla uygular.

Sentetik veri ile uygulama verisi hiçbir tabloda karışmaz.

## 1. Kavramlar

| Ders 11 ekranı | BendeVar 2.0 karşılığı |
|---|---|
| Overview | `yonetim.html#genel` — kuyruklar + son 30 gün özeti |
| Customers | `#musteriler` — tek müşteri kimliği, kiracı/sahip ayrımı |
| Rentals | `#kiralamalar`, `#odemeler`, `#uyusmazliklar` |
| Marketing | `#pazarlama` — kampanya + izinli kitle |
| Service | `#talepler`, `#sikayetler` (P10) |
| Analytics | `#analitik` — 8 KPI, 5 grafik, ayrıntı, veri kalitesi |

## 2. Varlık eşlemesi

| Ders 11 varlığı | Ders 11 alanları (özet) | BendeVar tablosu | Eşleme notu |
|---|---|---|---|
| `Customers` | `CustomerID`, `CustomerType` Renter/Owner/Both, `AcquisitionChannel`, `Status` | `users` (+ `user_roles` personel için) | **CustomerID = `users.id`.** Tek kimlik: aynı kişi hem kiracı hem sahip olabilir. Tür saklanmaz, hesaplanır: kiracı olarak kiralaması varsa Renter, ilanı varsa Owner, ikisi de varsa Both. Edinme kanalı BendeVar'da toplanmıyor (boş). `Status` Active/Inactive ↔ `users.status` active/suspended (anlamı farklı: Ders 11'de pasiflik, BendeVar'da ekip askısı; pasiflik riski ayrıca hesaplanır). |
| `Products` | `ProductID`, sahip, kategori, günlük fiyat, durum | `listings` (+ `categories`, `listing_images`) | `ProductID = listings.id`. `Active` ↔ `listings.status = 'published'`. Fiyat kuruş. |
| `Rentals` | `RentalID`, kiracı, sahip, tarih, durum, kanal | `rentals` | `RentalStatus` eşlemesi: Pending ↔ `pending`/`approved`; Confirmed ↔ `confirmed`; InProgress ↔ `in_progress`; Completed ↔ `completed`; Cancelled ↔ `cancelled`/`rejected`/`expired`; Refunded ↔ tam iade (`refunds` toplamı = ödeme). Kanal BendeVar'da yalnız `web`. |
| `RentalItems` | bir kiralamada birden çok ürün, gün, fiyat, indirim, iade | `rentals` (tek kalem) + `refunds` | BendeVar'da bir kiralama tek ilandır; olgu biçiminde tek kalem olarak temsil edilir. İndirim `rentals.discount_kurus`, iade `refunds`. |
| `Interactions` | e-posta/SMS/uygulama içi temas | `conversations`/`messages` (P10), `notifications` | Analitikte kullanılmaz. Mesaj içeriği hiçbir analitik görünümüne girmez. |
| `Tickets` | kategori, öncelik, durum, çözüm zamanı | `support_tickets` (P10) | Açık ↔ `open`/`in_progress`/`waiting_user`; Resolved ↔ `resolved`/`closed` (`resolved_at`). Kanal: ilgili kiralamanın kanalı. |
| `Campaigns` | ad, dönem, kanal, bütçe, durum | `campaigns` (0010 ile yeniden kuruldu) | Durumlar birebir: draft/active/ended/archived. Kanal `email`/`sms`/`in_app`. Bütçe kuruş, yalnız plan. |
| `CampaignEvents` | Sent/Click/Conversion | — | BendeVar'da gönderim sağlayıcısı yok; olay kaydı tutulmuyor. Entegrasyon onaylanınca eklenecek. |
| `Consents` | kanal başına izin geçmişi | `consents` (0004) | `marketing_email` ↔ Email, `marketing_sms` ↔ SMS. Uygulama içi izin gerektirmez. Kitle sayımı yalnız son kaydı `granted` olanları sayar. |

## 3. Kural farkları

| Kural | Ders 11 | BendeVar 2.0 | Panelde |
|---|---|---|---|
| Komisyon | %10, satır başına roundHalfUp | %12 (`COMMISSION_RATE_BP` = 1200, demo iş kuralı; iş onayı bekliyor), kuruş yuvarlaması 0003 CHECK ile aynı | Demo kaynağında "%10 Ders 11 kuralı" etiketi |
| Kiralama kalemi | Çok kalem | Tek ilan | Olgu biçimi tek kalem |
| Kısmi iade | Satır `RefundAmount` netten düşer | `refunds` toplamı netten düşer | Aynı kural |
| Tam iade / iptal | Geçersiz | Geçersiz | Aynı kural |
| Kanal | Web / App / Referral | Yalnız web | Gerçek kaynakta kanal filtresi yalnız "Tümü / Web" |
| Pasiflik | 90 gün | 90 gün | `at_risk` kitlesi ve müşteri özeti |

## 4. Yetkili API ve anonim görünüm

Dış bir CRM'e bağlanmak bu aşamada **yapılmadı** ve onaysız yapılmayacak. Önerilen biçim:

- **Uç:** yalnız `marketing` ve `admin` rolleri, oturum + CSRF (bugünkü `GET /api/admin/analytics*` uçları). Makine erişimi gerekirse ayrı, salt okunur, süreli ve dönen kapsamı sınırlı bir servis anahtarı; ayrı onay ister.
- **Anonim görünüm:** dışarı yalnız toplu KPI'lar, aylık seriler ve kişi içermeyen kiralama satırları (kiralama no, tarih, kategori, kanal, net, komisyon) çıkar. Ad, e-posta, telefon, adres, IBAN, mesaj ve not çıkmaz. Müşteri düzeyinde dışa aktarım gerekirse `users.id` yerine döneme özel, tuzlu karma kimlik kullanılır.
- **İzin:** pazarlama listesi yalnız ilgili amaca izin veren ve askıda olmayan hesaplardan oluşur; izin geri çekilince bir sonraki dışa aktarımda düşer.
- **Kayıt:** her dışa aktarım `audit_events`'e kim, ne zaman, hangi filtreyle olarak yazılır (içerik yazılmaz).
- **Saklama:** CRM tarafındaki kopya için saklama süresi ve silme talebi akışı hukuk onayıyla belirlenir (`p04-veri-modeli.md` › 6).

## 5. Ders 11 prototipinin korunması

- Ders 11 dosyaları bu depoya alınmadı ve değiştirilmedi; CRM belgesi yalnız salt okunur incelendi.
- Demo veri seti Ders 11 belgesindeki şema ve kurallardan **yeniden üretilir** (deterministik seed); gerçek kişi, telefon, e-posta ya da adres içermez.
- Demo dosyası uygulama veri tabanının yanında ayrı dosyadır; `npm run db:reset` ona dokunmaz, `npm run analytics:demo` yeniden üretir. Üretim ortamında demo kaynağı kapalıdır.
