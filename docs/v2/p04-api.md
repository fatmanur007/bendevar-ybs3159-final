# BendeVar 2.0 · P04 API sözleşmesi

Durum: P04 ile uygulandı. Temel adres: sayfalarla **aynı köken** (yerelde `http://127.0.0.1:8765`). Bütün uçlar `/api/` altındadır.

P04 yalnız ortak temeli açar: kimlik, hesap, özel adres, kategoriler ve personel yetkileri. İlan arama (P05, eklendi), ilan detayı ve kiralama talebi (P06, eklendi), ilan oluşturma ve hesap alanı (P07, eklendi), kiralama akışı (P08), ödeme (P09) ve mesajlaşma (P10) uçları kendi aşamalarında bu sözleşmeye eklenir.

## 1. Ortak kurallar

| Konu | Kural |
|---|---|
| Biçim | İstek ve yanıt `application/json; charset=utf-8`. Gövdeli istekler başka içerik türüyle gelirse **415**. Gövde üst sınırı 16 KB. |
| Önbellek | Bütün `/api/` yanıtları `Cache-Control: no-store`. |
| Oturum | Girişte `HttpOnly; SameSite=Lax; Path=/` çerez yazılır. Yerelde adı `bv_oturum`; üretimde `__Host-bv_oturum` ve `Secure`. Ömür 7 gün, 24 saat hareketsizlikte düşer. Ham belirteç yalnız çerezdedir; sunucuda SHA-256 özeti tutulur. |
| CSRF | Durum değiştiren (`POST`, `PUT`, `PATCH`, `DELETE`) her istekte: `Origin` başlığı varsa izinli köken olmalı; `Sec-Fetch-Site` varsa `same-origin` ya da `none` olmalı. **Oturum gerektiren** isteklerde ek olarak `X-CSRF-Token` başlığı oturumun belirteciyle eşleşmeli. Belirteç giriş yanıtında ve `GET /api/auth/session` yanıtında döner. |
| Hız sınırı | Kimlik uçlarında IP başına dakikada 10 istek (`RATE_LIMIT_AUTH_MAX`). Ayrıca aynı e-postayla 15 dakikada 5 hatalı girişten sonra 15 dakika bekleme. Her ikisi **429** + `Retry-After`. |
| Kimlik numaraları | Tam sayı. Kullanıcının erişemediği kayıt için **404** döner (403 değil): kaydın varlığı sızmaz. |
| Zaman | ISO-8601 UTC (`2026-12-07T09:30:00.000Z`). |
| Para | Tam sayı kuruş (`*Kurus`). |

### Hata biçimi

```json
{
  "error": {
    "code": "VALIDATION",
    "message": "Bazı alanlar eksik ya da hatalı.",
    "fields": { "password": "Parola en az 12 karakter olmalı." }
  }
}
```

| HTTP | `code` | Ne zaman |
|---|---|---|
| 400 | `VALIDATION` | Alan hatası; `fields` alan adına göre Türkçe mesaj içerir |
| 400 | `TOKEN_INVALID` | Doğrulama/sıfırlama belirteci geçersiz, kullanılmış ya da süresi dolmuş |
| 401 | `AUTH_REQUIRED` | Oturum yok ya da düşmüş |
| 401 | `INVALID_CREDENTIALS` | "E-posta veya parola hatalı." (hesap yok, parola yanlış, hesap askıda: hepsi aynı) |
| 403 | `EMAIL_NOT_VERIFIED` | Parola doğru ama e-posta doğrulanmamış |
| 403 | `CSRF` | Köken ya da `X-CSRF-Token` uyuşmuyor |
| 403 | `FORBIDDEN` | Rol yetkisi yok |
| 403 | `SELF_ROLE_CHANGE` | Yönetici kendi yetkisini değiştirmeye çalıştı |
| 404 | `NOT_FOUND` | Kayıt yok ya da kullanıcıya ait değil |
| 409 | `LIMIT_REACHED` | Kayıt sınırı (ör. en çok 10 adres) |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | JSON olmayan gövde |
| 429 | `RATE_LIMITED` | Çok fazla deneme |
| 500 | `INTERNAL` | Beklenmeyen hata; ayrıntı yalnız sunucu günlüğünde |

## 2. Uçlar

Erişim: **Herkes** · **Oturum** (giriş yapmış, doğrulanmış kullanıcı) · rol adı.

### Sistem ve katalog

| Yöntem | Yol | Erişim | Açıklama |
|---|---|---|---|
| GET | `/api/health` | Herkes | `{ "status": "ok" }`; veri tabanına basit sorgu atar |
| GET | `/api/categories` | Herkes | `{ "categories": [{ "id", "slug", "name", "parentId" }] }` |

### Kimlik

| Yöntem | Yol | Erişim | Gövde | Yanıt |
|---|---|---|---|---|
| POST | `/api/auth/register` | Herkes · hız sınırlı | `email`, `password` (12–128), `displayName` (2–60), `marketingEmail?` (bool, varsayılan `false`) | **202** `{ message }`. E-posta zaten kayıtlıysa da aynı yanıt; o adrese "zaten hesabın var" e-postası gider. |
| POST | `/api/auth/verify-email` | Herkes · hız sınırlı | `token` | 200 `{ message }` · 400 `TOKEN_INVALID` |
| POST | `/api/auth/resend-verification` | Herkes · hız sınırlı | `email` | **202** her durumda |
| POST | `/api/auth/login` | Herkes · hız sınırlı | `email`, `password` | 200 `{ user, csrfToken }` + çerez · 401 · 403 `EMAIL_NOT_VERIFIED` · 429 |
| POST | `/api/auth/logout` | Oturum (yoksa da 204) | — | **204**, çerez silinir, oturum iptal |
| GET | `/api/auth/session` | Herkes | — | `{ authenticated: false }` ya da `{ authenticated: true, user, csrfToken }` |
| POST | `/api/auth/password-reset/request` | Herkes · hız sınırlı | `email` | **202** her durumda |
| POST | `/api/auth/password-reset/confirm` | Herkes · hız sınırlı | `token`, `password` | 200 `{ message }`; **bütün oturumlar iptal**, e-posta doğrulanmış sayılır · 400 |

`user` nesnesi: `{ id, email, displayName, emailVerified, roles: ["admin"|"ops"|"marketing"] }`.

Belirteç süreleri: e-posta doğrulama 24 saat, parola sıfırlama 30 dakika. İkisi de tek kullanımlık; yeni sıfırlama belirteci eskilerini geçersiz kılar.

### Hesap (`/api/me`, hepsi Oturum)

| Yöntem | Yol | Gövde | Yanıt |
|---|---|---|---|
| GET | `/api/me` | — | `{ user, profile: { displayName, bio, city, district, neighborhood } }` |
| PATCH | `/api/me/profile` | `displayName?`, `bio?` (≤500), `city?`, `district?`, `neighborhood?` (≤60; `null` temizler) | 200 `{ profile }` |
| POST | `/api/me/password` | `currentPassword`, `newPassword` | 200; **diğer** oturumlar iptal · 400 `VALIDATION` (mevcut parola hatalı) |
| GET | `/api/me/addresses` | — | `{ addresses: [Address] }` |
| POST | `/api/me/addresses` | `label`, `line1`, `line2?`, `neighborhood`, `district`, `city`, `postalCode?`, `latitude?`, `longitude?` | **201** `{ address }` · 409 (10 adres sınırı) |
| GET | `/api/me/addresses/:id` | — | 200 `{ address }` · **404** başkasının ya da silinmiş kayıt |
| PATCH | `/api/me/addresses/:id` | POST ile aynı alanlar, hepsi isteğe bağlı | 200 `{ address }` · 404 |
| DELETE | `/api/me/addresses/:id` | — | **204** (yumuşak silme) · 404 |

`Address`: `{ id, label, line1, line2, neighborhood, district, city, postalCode, latitude, longitude, createdAt, updatedAt }`. Bu nesne yalnız sahibine döner; hiçbir kamusal uçta yer almaz.

### Arama ve favoriler (P05)

Kararlar ve gizlilik: `docs/v2/p05-arama.md`.

| Yöntem | Yol | Erişim | Açıklama |
|---|---|---|---|
| GET | `/api/areas` | Herkes | Semt listesi (öneri kutusu): `{ areas: [{ slug, name, label, type, city, district, neighborhood, lat, lng }], note }`. Koordinatlar yaklaşık, 2 ondalık. 1 saat önbelleklenir. |
| GET | `/api/listings` | Herkes · dakikada 240 | İlan arama; sorgu parametreleri aşağıda. |
| GET | `/api/me/favorites` | Oturum | `{ listingIds: [number] }`; yalnız yayındaki ilanlar. |
| PUT | `/api/me/favorites/:id` | Oturum · CSRF | **204**, tekrarlanabilir · 404 yayında olmayan ya da olmayan ilan |
| DELETE | `/api/me/favorites/:id` | Oturum · CSRF | **204**, olmayanı silmek de 204 |
| POST | `/api/me/favorites/merge` | Oturum · CSRF | Gövde `{ listingIds: number[] }` (en çok 50). Girişsiz eklenen geçici favorileri hesaba taşır; yayında olmayanları atlar. 200 `{ added, listingIds }` |

**`/api/listings` sorgu parametreleri** (hepsi isteğe bağlı; geçersiz değer **400** `VALIDATION` + alan iletisi):

| Parametre | Değer |
|---|---|
| `q` | Metin, en çok 60 karakter. Başlık, kategori, kısa açıklama ve semtte aranır; Türkçe harf ve ek farkı yok sayılır. |
| `area` | `/api/areas` içindeki `slug`. |
| `lat`, `lng` | Cihaz konumu; birlikte verilir, sunucuda 2 ondalığa yuvarlanır, saklanmaz. `area` ile birlikte verilirse cihaz konumu kullanılır. |
| `radiusKm` | `1`, `5`, `10`, `25`. Yalnız `area` ya da `lat/lng` ile. Kuş uçuşu. |
| `category` | Virgülle ayrılmış kategori slug'ları. |
| `minPrice`, `maxPrice` | Günlük TL, tam sayı 0–100.000. |
| `start`, `end` | `YYYY-MM-DD`, birlikte. `[start, end)`; bugünden önce olamaz, en çok 365 gün. Verilirse yalnız müsait ilanlar döner. |
| `condition` | Virgülle: `new`, `like_new`, `good`, `fair`. |
| `delivery` | Virgülle: `pickup` (elden teslim), `owner` (sahibi getirir). |
| `sort` | `relevance` (varsayılan), `price_asc`, `price_desc`, `distance` (konum gerekir). |
| `page` | 1–1000; sayfa başına 12 ilan. |
| `ids` | Virgülle en çok 50 ilan numarası (favoriler görünümü). Yayında olmayanlar dönmez. |

Yanıt: `{ items: [Listing], total, page, pageSize, pageCount, origin, radiusKm, dates, distanceNote }`. `origin` yuvarlanmış başlangıç noktası ya da `null`.

`Listing`: `{ id, title, summary, description, category: { slug, name }, condition, dailyPriceKurus, depositKurus, currency, minDays, maxDays, delivery: { pickup, byOwner }, area: { city, district, neighborhood, label }, approx: { lat, lng }, distanceKm, availability, image: { src, alt, width, height }, isDemo }`.

- `availability`: tarih verildiyse `"available"`, verilmediyse `"unknown"` (müsaitlik iddiası yok).
- `distanceKm`: 1 ondalık, kuş uçuşu; konum yoksa `null`.
- Yanıtta **eşya sahibinin kimliği, e-postası ve teslim adresi yok**; `approx` semtin yaklaşık noktasıdır.

### İlan sayfası ve kiralama talebi (P06)

Kararlar, fiyat ve müsaitlik kuralları: `docs/v2/p06-ilan.md`.

| Yöntem | Yol | Erişim | Açıklama |
|---|---|---|---|
| GET | `/api/listings/:id` | Herkes | İlan ayrıntısı (aşağıda). Duraklatılmış/arşivlenmiş ilan ya da etkin olmayan sahip **410** `LISTING_UNAVAILABLE`; taslak, kaldırılmış, silinmiş, olmayan **404**. `:id` 1–16 basamaklı sayı, değilse 400. |
| GET | `/api/listings/:id/quote?start=&end=` | Herkes · dakikada 240 | Fiyat dökümü: `{ start, end, quote }`. Tarih hatası **400** `VALIDATION` + `fields.start/end`; dolu günler **409** `DATES_UNAVAILABLE`. |
| POST | `/api/listings/:id/reports` | Oturum · CSRF · saatte 10 | Gövde `{ reason, details }`. `reason`: `misleading`, `prohibited`, `unsafe`, `wrong_category`, `duplicate`, `other` (`other` için `details` zorunlu, en çok 1000 karakter). **201** `{ report: { id, status: "open" } }` · 403 `OWN_LISTING` · 409 `ALREADY_REPORTED` (açık bildirimin varken). Duraklatılmış ilan da bildirilebilir; taslak ve kaldırılmış ilan 404. |
| POST | `/api/rentals` | Oturum · CSRF · dakikada 30 | Kiralama talebi (aşağıda). **201** `{ rental, replay: false }`; aynı `requestKey` ile tekrar **200** `{ rental, replay: true }`. |
| POST | `/api/rentals/:id/withdraw` | Oturum · CSRF | Yalnız kendi **bekleyen** talebini geri çeker → `cancelled`. **200** `{ rental }` · başkasının talebi **404** · bekleyen değilse 409 `NOT_WITHDRAWABLE`. |

**`GET /api/listings/:id` yanıtı:**

```
{ listing: { id, title, category: { slug, name }, condition, about: [string], contents: [string], safety,
             dailyPriceKurus, depositKurus, currency, minDays, maxDays, delivery: { pickup, byOwner },
             area: { city, district, neighborhood, label }, approx: { lat, lng },
             images: [{ src, alt, width, height }], publishedAt, isDemo },
  owner:    { displayName, areaLabel, memberSince: "YYYY-MM", publishedListings, reviewCount, isDemo },
  reviews:  { count, average, items: [] },
  calendar: { from, to, unavailable: [{ start, end }] },
  similar:  [{ id, title, dailyPriceKurus, areaLabel, distanceKm, image, isDemo }],   // en çok 4
  viewer:   null | { isOwner, favorite, reported, requests: [{ id, start, end, days, status, totalKurus, createdAt }] } }
```

- `calendar.unavailable`: kesinleşmiş/süren kiralamalar, süresi dolmamış hold'lar (P08) ve sahibin kapattığı günler, birleştirilmiş `[start, end)` aralıkları; kapatma nedeni dönmez. Bekleyen talepler burada yok. `to` = bugün + 365 gün.
- `viewer.requests`: oturumdaki kullanıcının bu ilandaki bekleyen, onaylı ya da süren talepleri.
- Sahibin kimliği, e-postası, adresi dönmez; `approx` 2 ondalık.

**`quote`:** `{ days, dailyPriceKurus, subtotalKurus, discountKurus, serviceFeeKurus, totalKurus, depositKurus, currency }`. `totalKurus = subtotal − discount + serviceFee`; depozito toplama dahil değil. Komisyon yanıtta yok.

**`POST /api/rentals` gövdesi:** `{ listingId, start, end, requestKey, expectedTotalKurus }`. `requestKey` 16–100 karakter, `[A-Za-z0-9_-]` (tarayıcı her onay için `crypto.randomUUID()` üretir). Başka alanlar (ör. `totalKurus`) atılır ve yok sayılır; fiyat istemciden alınmaz.

| HTTP | `code` | Ne zaman |
|---|---|---|
| 403 | `OWN_LISTING` | Kendi ilanını kiralama |
| 409 | `IDEMPOTENCY_CONFLICT` | Aynı `requestKey` başka kullanıcı, ilan ya da tarihle |
| 409 | `DATES_UNAVAILABLE` | Takvim dolu (araya başka kiralama girmiş olabilir) |
| 409 | `DUPLICATE_REQUEST` | Aynı ilanda çakışan açık talebin var |
| 409 | `TOO_MANY_PENDING` | 10 bekleyen talebin var |
| 409 | `PRICE_CHANGED` | `expectedTotalKurus` sunucunun toplamından farklı; yanıtta güncel `quote` da döner |
| 410 | `LISTING_UNAVAILABLE` | İlan yayında değil |

`rental`: `{ id, listingId, start, end, days, status: "pending", paymentStatus: "unpaid", dailyPriceKurus, subtotalKurus, discountKurus, serviceFeeKurus, totalKurus, depositKurus, currency, … }`. Talep, durum geçmişi (`rental_status_events`), eşya sahibine bildirim (`notifications`, `rental.requested`) ve denetim kaydı tek işlemde yazılır.

### Eşya sahibi ve hesap (P07)

Kararlar, ilan durumları, moderasyon ve fotoğraf güvenliği: `docs/v2/p07-hesap.md`. `/api/owner/*` uçlarının hepsi **Oturum**, durum değiştirenler **CSRF** ister. Başkasının ilanı ile olmayan ilan aynı **404** `NOT_FOUND` gövdesini döner.

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/api/owner/listings` | `{ statusLabels, listings: [{ id, status, statusLabel, statusReason, title, category, dailyPriceKurus, areaLabel, cover, imageCount, pendingRequests, activeRentals, missingCount, wizardStep, actions, canEdit, updatedAt, publishedAt, isDemo }] }` |
| POST | `/api/owner/listings` | Taslak aç (gövde `ListingBody`, hepsi isteğe bağlı) · dakikada 30 · **201** `{ listing }` · 409 `LISTING_LIMIT` (50) / `DRAFT_LIMIT` (20) |
| GET | `/api/owner/listings/:id` | `{ listing: OwnerListing }` |
| PATCH | `/api/owner/listings/:id` | Yalnız gönderilen alanlar değişir. 400 `VALIDATION` + `fields` · taslak dışında eksik bırakma 400 `LISTING_INCOMPLETE` · arşivde/askıda 409 `LISTING_LOCKED`. Yayındaki ilanın metni kurala takılırsa `{ listing, moderation: { outcome: "pending_review", reasons } }` |
| POST | `/api/owner/listings/:id/submit` | Yayınla. Eksik → 400 `LISTING_INCOMPLETE` + `fields`. Sonuç `{ listing, moderation: { outcome: "published" \| "pending_review", reasons } }` |
| POST | `/api/owner/listings/:id/pause` · `resume` · `archive` · `restore` · `withdraw` | Durum geçişleri; geçersizse 409 `INVALID_TRANSITION`. `resume` kuralları yeniden çalıştırır. Eksik taslak arşivlenmez: 409 `DRAFT_INCOMPLETE` |
| DELETE | `/api/owner/listings/:id` | Yalnız hiç yayınlanmamış taslak (fotoğraf dosyalarıyla) · **204** · 409 `CANNOT_DELETE` |
| POST | `/api/owner/listings/:id/images` | `multipart/form-data`: isteğe bağlı `alt` alanı, sonra tek dosya. **201** `{ image, listing }` · 413 `FILE_TOO_LARGE` · 415 `UNSUPPORTED_MEDIA_TYPE` (multipart değil) / `UNSUPPORTED_IMAGE` (imza JPEG/PNG/WebP değil) / `IMAGE_MISMATCH` / `IMAGE_UNREADABLE` · 422 `IMAGE_TOO_SMALL` (kısa kenar < 320) · 409 `IMAGE_LIMIT` (8) · dakikada 40 |
| PATCH | `/api/owner/listings/:id/images/:imageId` | `{ alt }` (5–300) → `{ image }` |
| PUT | `/api/owner/listings/:id/images/order` | `{ imageIds }` (bütün fotoğraflar, birer kez) → `{ images }` |
| DELETE | `/api/owner/listings/:id/images/:imageId` | **204** · taslak dışındaki son fotoğraf 409 `LAST_IMAGE` |
| POST | `/api/owner/listings/:id/blocks` | `{ start, end, reason?, note? }` — `[start, end)`; `reason`: `owner_block` \| `maintenance`; not ≤ 200 ve yalnız sahibe görünür. **201** `{ block, listing }` · 409 `DATES_BOOKED` / `DATES_OVERLAP` / `BLOCK_LIMIT` (60) |
| DELETE | `/api/owner/listings/:id/blocks/:blockId` | **204** |
| GET | `/api/owner/requests` | Gelen talepler ve kiralamalar: `{ requests: [OwnerRental] }`. P08: `OwnerRental` ayrıca `statusReason, paymentLabel, paymentWaived, disputeStatus, responseDueAt, holdExpiresAt, pickupTime, returnTime, handover, return, late, cancelledBy, actions` taşır; yanıt ve onay `/api/rentals/:id/*` uçlarıyla |
| GET | `/api/owner/handovers` | Kesinleşmiş ve süren kiralamaların teslim/iade günleri (gecikenler dahil): `{ items: [{ kind: "handover" \| "return", date, overdue, rental }] }` |
| GET | `/api/owner/earnings` | `{ paymentsLive: false, commissionRateBp, groups: { pending, upcoming, completed, disputed, paid }, rentals }` (P08: `disputed` = açık uyuşmazlıklı, hak ediş beklemede); her grup `{ label, count, ownerEarningKurus, commissionKurus }` — **tahmini** |
| GET | `/api/owner/summary` | `{ listings: { <status>: n }, pendingRequests, activeRentals }` |
| GET | `/api/owner/limits` | `{ imagesPerListing, maxImageBytes, minImageEdge, acceptedImageTypes, descriptionMin, commissionRateBp, weeklyPrice: false }` |
| GET | `/api/images/:anahtar[?boyut=kucuk]` | Fotoğraf (WebP). Yayındaki ilanınki herkese (`public, max-age=600`); diğer durumlarda yalnız sahibine (`private, no-store`); aksi 404 |
| GET | `/api/me/settings` | `{ settings: { defaultMode, notifyRentalEmail, notifyMessageEmail, notifyReminderEmail, marketingEmail, emailDelivery: "dev_mailbox" } }` |
| PATCH | `/api/me/settings` | Aynı alanlar, hepsi isteğe bağlı. Pazarlama izni değişince `consents`'e yeni satır (kaynak `settings`) |
| GET | `/api/me/rentals` | Kiralayanın talepleri: `{ rentals: [{ id, listing: { id, title, image, available }, start, end, days, status, statusLabel, statusReason, paymentLabel, paymentWaived, disputeStatus, responseDueAt, holdExpiresAt, late, returnOwnerConfirmed, cancelledBy, totalKurus, depositKurus, canWithdraw, actions, … }] }` |
| GET | `/api/me/notifications` | `{ unread, notifications: [{ id, type, listingTitle, data: { rentalId, listingId, start, end }, read, createdAt }] }` (son 50) |
| POST | `/api/me/notifications/read` | `{ ids? }` — boşsa hepsi okunur |

**`ListingBody`** (POST/PATCH): `categoryId`, `title` (3–80), `brand`, `model` (≤ 60), `description` (≤ 4000; yayın için ≥ 30), `condition` (`new`, `like_new`, `good`, `fair`), `dailyPriceKurus` (100–10.000.000), `depositKurus` (≤ 100.000.000), `minDays`, `maxDays` (1–365), `deliveryPickup`, `deliveryByOwner`, `deliveryRadiusKm` (1–50), `pickupAddressId` (kendi adresi), `areaSlug` (`/api/areas`), `rules` (≤ 1000), `wizardStep` (1–6). `null` ya da boş metin alanı temizler. Bilinmeyen alanlar atılır.

**`OwnerListing`:** `ListingBody` alanları + `id, status, statusLabel, statusReason, category, areaLabel, images: [{ id, src, thumb, alt, width, height, sortOrder }], missing: { alan: ileti }, fieldSteps, estimate: { commissionRateBp, examples: [{ days, totalKurus, commissionKurus, ownerEarningKurus }] }, actions, canEdit, history: [{ from, to, toLabel, by, reason, at }], calendar: { from, to, blocks: [{ id, start, end, reason, note }], rentals: [{ start, end, status }] }, publishedAt, submittedAt, createdAt, updatedAt, isDemo`. Özel adresin metni yer almaz, yalnız `pickupAddressId`.

**P07 ile kamusal uçlarda değişenler:** `GET /api/listings` ve `GET /api/listings/:id` artık `subcategory`, `brand`, `model`, `rules`, `delivery.radiusKm` da döner; `category` her zaman üst kategoridir ve `?kategori=` alt kategorileri de kapsar. `/api/categories` üst kategoriyi çocuklarından hemen önce sıralar (`parentId` ile). İnceleme bekleyen ve reddedilen ilan 404 döner.

### Kiralama akışı (P08)

Durum makinesi, süreler, takvim ve adres kuralları: `docs/v2/p08-kiralama.md`. Hepsi **Oturum**; yazanlar **CSRF**. Her uçtan önce zaman aşımı işi tembel olarak çalışır. Kiralamanın tarafı olmayan kullanıcı her uçta **404** `NOT_FOUND` alır (varlık sızmaz).

| Yöntem | Yol | Kim | Açıklama |
|---|---|---|---|
| GET | `/api/rentals/:id` | İki taraf | `{ rental: RentalDetail }` |
| POST | `/api/rentals/:id/approve` | Sahip | `{ pickupTime, returnTime, meetingNote? }` (SS:DD, not ≤ 300) → `approved` + hold. 409 `EXPIRED` (yanıt süresi doldu) · `DATES_UNAVAILABLE` |
| POST | `/api/rentals/:id/reject` | Sahip | `{ reason? }` (≤ 300) → `rejected` |
| POST | `/api/rentals/:id/withdraw` | Kiracı | Bekleyen talebi geri çeker (P06'dan). 409 `NOT_WITHDRAWABLE` |
| POST | `/api/rentals/:id/cancel` | İki taraf | `{ reason? }`; sahip için ≥ 5 karakter (yoksa 400 `VALIDATION`). Hold'da ya da teslimden önce. Kiracı ücretsiz süreden sonra → `cancel_late` |
| POST | `/api/rentals/:id/handover` | İki taraf | Kendi teslim onayı; ikinci onay → `in_progress`. Alış gününden önce 409 `TOO_EARLY`; depozito blokesi yoksa 409 `DEPOSIT_REQUIRED` (P09) |
| POST | `/api/rentals/:id/return` | İki taraf | `{ condition?: "ok" \| "damaged", note? }` (sahip için; `damaged` hasar bildirimi açar). İkinci onay → `completed` |
| POST | `/api/rentals/:id/evidence` | İki taraf | `multipart/form-data`, tek dosya. **201** `{ rental }`. Aşama başına kullanıcı başına 6 (409 `EVIDENCE_LIMIT`) · 413 `FILE_TOO_LARGE` · 415 · kanıt penceresi dışında 409 `INVALID_STATE` · dakikada 20 |
| GET | `/api/rentals/:id/evidence/:anahtar[?boyut=kucuk]` | İki taraf | WebP, `private, no-store` |
| POST | `/api/rentals/:id/damage` | İki taraf | `{ description }` (10–1000) → uyuşmazlık `open`. Kanıt penceresinde; kullanıcı başına sınır 409 `REPORT_LIMIT` · dakikada 10 |
| POST | `/api/rentals/:id/damage/:altId/withdraw` | Bildiren | Bildirimi geri çeker; açık bildirim kalmazsa uyuşmazlık `resolved` |

Ortak yanıt `{ rental: RentalDetail, replay?: true }`. Aynı tarafın aynı adımı tekrarı **200** + `replay: true` döner, ikinci kayıt yazmaz. Yanlış taraf **403** `WRONG_PARTY`; durumu uymayan adım **409** `INVALID_STATE` (veri tabanı geçiş tetikleyicisi de aynı kodu üretir).

**`RentalDetail`:** `id, role ("renter" | "owner"), status, statusLabel, statusReason, paymentStatus, paymentLabel, paymentWaived, paymentsLive, disputeStatus, listing: { id, title, available, areaLabel, image, deliveryPickup, deliveryByOwner }, counterpart (ilk ad), start, end, days, price: { dailyPriceKurus, subtotalKurus, discountKurus, serviceFeeKurus, totalKurus, depositKurus, … }` (sahibe ayrıca komisyon ve tahmini pay), `deadlines: { responseDueAt, holdExpiresAt, freeCancelUntil }, meeting: { pickupPlannedAt, returnPlannedAt, pickupTime, returnTime, note } | null` (onaydan sonra), `pickupAddress | null` (yalnız kiracıya, yalnız `confirmed`/`in_progress`), `addressShared, handover, return, late, lateFlaggedAt, cancellation, evidence: [{ id, stage, mine, by, src, thumb, width, height, createdAt }], evidenceStage, damageReports: [{ id, mine, by, stage, … }], timeline, actions, policy`.

`actions` (yalnız bu kullanıcının şu an yapabilecekleri): `approve`, `reject`, `withdraw`, `pay`, `payDeposit`, `cancel`, `confirmHandover`, `confirmReturn`, `addEvidence`, `reportDamage`, `proposeClaim`, `respondClaim`. Sunucu her uçta aynı koşulu yeniden denetler. P08'deki `demo-confirm` ucu ve `demoConfirm` eylemi P09'da kaldırıldı (404).

### Ödeme (P09, TEST simülasyonu)

Kurallar, para modeli ve doğrulanmayanlar: `docs/v2/p09-odeme.md`. Kiralama uçları **Oturum** + **CSRF**; taraf olmayan 404.

| Yöntem | Yol | Kim | Açıklama |
|---|---|---|---|
| POST | `/api/rentals/:id/payment/checkout` | Kiracı | `{ purpose: "rental" \| "deposit", idempotencyKey (16–100, [A-Za-z0-9_-]), expectedChargeKurus, expectedDepositKurus }` → `{ payment, paymentPageUrl, replay }`. Aynı anahtar aynı niyeti döner. 409 `IDEMPOTENCY_CONFLICT` · `ALREADY_PAID` · `HOLD_EXPIRED` · `INVALID_STATE` · `TOO_EARLY` (bloke penceresi açılmadı) · `PRICE_CHANGED` · 503 `PAYMENTS_UNAVAILABLE` (sağlayıcı kapalı) · `PROVIDER_UNAVAILABLE` · dakikada 20 |
| POST | `/api/rentals/:id/payment/verify` | İki taraf | Tarayıcı dönüşü: sunucu sağlayıcıya sorar ve sonucu uygular → `{ rental }` |
| POST | `/api/rentals/:id/deposit-claim` | Sahip | `{ amountKurus (100…depozito), note (10–500) }` → **201** `{ rental }`. İade aşamasında, açık hasar bildirimiyle. 409 `CLAIM_EXISTS` · `REPORT_REQUIRED` · `INVALID_STATE` · dakikada 10 |
| POST | `/api/rentals/:id/deposit-claim/respond` | Kiracı | `{ decision: "accept" \| "reject" }` → `{ rental }`; kabul kısmi tahsil yapar |
| POST | `/api/payments/webhook` | Sağlayıcı | Ham JSON (≤ 8 KB), başlık `x-bendevar-sim-signature: t=<ms>,v1=<hex>`. Oturum/CSRF yok. 401 `INVALID_SIGNATURE`; yanıt `{ received, duplicate, outcome }` · dakikada 300 |
| GET | `/api/sandbox/checkout/:token` | Herkes | Yalnız simülasyon etkinken: TEST sayfasının bilgisi (tutarlar, senaryolar; kart alanı yok) |
| POST | `/api/sandbox/checkout/:token/complete` | Herkes | Yalnız simülasyon: `{ scenario: success \| card_declined \| 3ds_failed \| deposit_declined \| delayed \| cancel }` → `{ redirectUrl }` · dakikada 30 |
| GET | `/api/admin/payments/reconciliation` | admin, ops | `{ reconciliation: { test, provider, checked, mismatches: [{ conversationId, field, ours, provider }], totals, ledger } }` |

**`RentalDetail.payment`:** `provider, enabled, test, paid, paidKurus, paidAt, lastAttempt, lastDepositAttempt` (kiracıya; `{ id, purpose, status, chargeKurus, preauthKurus, failureCode, failureLabel, expiresAt, … }`), `refunds: [{ amountKurus, reason, reasonLabel, status, completedAt }]`, `deposit: { amountKurus, status, statusLabel, mode (with_payment | before_handover), authorizedAt, authExpiresAt, coversReturn, availableFrom, capturedKurus } | null`, `claim: { amountKurus, note, status, statusLabel, respondDueAt, createdAt } | null`, `payout` (yalnız sahibe: `{ amountKurus, rentShareKurus, depositCaptureKurus, status, statusLabel, availableAt, releasedAt, paidAt }`), `policy: { lateCancelRefundBp, payoutHoursAfterReturn, depositHoldDays, claimResponseHours, sessionMinutes, assumption }`. İptal yanıtında ayrıca `cancellation: { late, refundKurus, refundReason, paymentsLive: false }`.

**`GET /api/owner/earnings` (P09):** gruplar `pending` (tahmini), `upcoming`, `completed`, `disputed`, `released`, `paid`; ayrıca `paymentsLive: false`, `paymentMode`, `payoutHoursAfterReturn`.

### İletişim, güven ve destek (P10)

Kurallar: `docs/v2/p10-iletisim.md`. Hepsi **Oturum**; yazanlar **CSRF**. Konuşma, mesaj fotoğrafı, talep ve talep ekinde taraf olmayan **404** alır. Metin alanları sunucuda temizlenir (NFC, denetim/bidi karakteri yok); kesinleşmemiş kiralamada mesajdaki telefon, e-posta ve IBAN gizlenir. Değerlendirmede her zaman gizlenir.

| Yöntem | Yol | Kim | Açıklama |
|---|---|---|---|
| GET | `/api/conversations` | Oturum | Mesajı olan konuşmalar, en yeni önce: `{ conversations: [{ id, rental: { id, status, statusLabel, start, end }, listing: { id, title }, other: { name, role }, lastMessage: { mine, preview, image, hidden, at } \| null, unread }] }` |
| POST | `/api/rentals/:id/conversation` | İki taraf | Kiralamanın konuşmasını döner, yoksa açar → `{ conversation }` |
| GET | `/api/conversations/:id?before=&after=` | İki taraf | `{ conversation: { id, rental, listing, other, canWrite, blocked (by_me \| by_other \| null), contactShared }, messages: [{ id, mine, body, redacted, image: { src, thumb, width, height } \| null, hidden, createdAt }], hasOlder }` · sayfa 50 |
| POST | `/api/conversations/:id/messages` | İki taraf | `{ body (1–2000), clientKey (16–100) }` → **201** `{ message, replay }`. 403 `BLOCKED` · 409 `CONVERSATION_CLOSED` · `DUPLICATE_MESSAGE` · `IDEMPOTENCY_CONFLICT` · 429 (dakikada 20, günde 200) |
| POST | `/api/conversations/:id/images?anahtar=` | İki taraf | Tek dosya (multipart, ≤ 10 MB) → **201** `{ message }`; konuşma başına günde 10 |
| GET | `/api/conversations/:id/images/:anahtar[?kucuk=1]` | İki taraf | WebP, `cache-control: no-store` |
| POST | `/api/conversations/:id/read` | İki taraf | Okundu işaretler; o konuşmanın `message.new` bildirimleri de okunur |
| POST / DELETE | `/api/conversations/:id/block` | İki taraf | Karşı tarafı engeller / engeli kaldırır → `{ conversation }` |
| GET | `/api/me/blocks` | Oturum | `{ blocks: [{ id, name, createdAt }] }` |
| DELETE | `/api/me/blocks/:id` | Oturum | Engel kaydını siler → `{ blocks }` |
| POST | `/api/reports` | Oturum | `{ targetType: user \| message \| review, rentalId \| messageId \| reviewId, reason, details? (≤ 1000; other için ≥ 10) }` → **201** `{ report, replay }`; açık şikâyet tekrarında aynı kayıt · saatte 10 |
| POST | `/api/rentals/:id/review` | Taraf | `{ rating (1–5), body (10–1000 \| null) }` → **201** `{ review }`. 409 `ALREADY_REVIEWED` · `NOT_REVIEWABLE` · `REVIEW_WINDOW_CLOSED` |
| PATCH | `/api/rentals/:id/review` | Yazar | Aynı gövde, yazıldıktan sonra 48 sa → `{ review }`. 409 `EDIT_WINDOW_CLOSED` · `REVIEW_HIDDEN` |
| DELETE | `/api/rentals/:id/review` | Yazar | Yumuşak silme → `{ review }` |
| GET | `/api/me/reviews` | Oturum | `{ received, written, pending: [{ rentalId, listingTitle, person, role, dueAt }], summary: { asOwner, asRenter } }` |
| GET / POST | `/api/support/tickets` | Oturum | Liste / yeni talep `{ category, subject (5–120), body (20–4000), rentalId? }` → **201** `{ ticket, messages }`. Öncelik sunucuda. 409 `TOO_MANY_OPEN` (5) · saatte 5 |
| GET | `/api/support/tickets/:id` | Sahibi | `{ ticket: { …, canReply, canClose, canReopen }, messages: [{ author ("Sen" \| "BendeVar destek"), staff, body, image, createdAt }] }` |
| POST | `/api/support/tickets/:id/messages` | Sahibi | `{ body (1–4000) }`; `waiting_user`/`resolved` talebi yeniden açar. 409 `TICKET_CLOSED` |
| POST | `/api/support/tickets/:id/attachments` | Sahibi | Tek fotoğraf; talep başına 10 (`ATTACHMENT_LIMIT`) |
| GET | `/api/support/tickets/:id/attachments/:anahtar` | Sahibi, admin, ops | WebP, `no-store` |
| POST | `/api/support/tickets/:id/close` · `/reopen` | Sahibi | Kapatır / çözülmüş talebi 7 gün içinde yeniden açar |
| GET | `/api/admin/support/tickets?status=&page=` | admin, ops | Kuyruk (öncelik, sonra ilk yanıt hedefi): `{ tickets: [{ …, user: { name }, overdue }], total, pageCount }` |
| GET | `/api/admin/support/tickets/:id` | admin, ops | Talep, kiralama durumu ve geçmiş (personel adıyla) |
| POST | `/api/admin/support/tickets/:id/messages` | admin, ops | `{ body, status?: in_progress \| waiting_user (varsayılan) \| resolved }`; kullanıcıya `support.replied` |
| PATCH | `/api/admin/support/tickets/:id` | admin, ops | `{ status?, priority?, assign?: me \| none }`. 409 `INVALID_TRANSITION` |
| GET | `/api/admin/reports?view=open\|closed` | admin, ops | `{ reports: [{ …, reporter, reportedUser, message \| review }], listingReports }` (yalnız bildirilen içerik; konuşmanın tamamı yok) |
| PATCH | `/api/admin/reports/:id` | admin, ops | `{ status: reviewing \| resolved \| dismissed, note?, hideContent? }`; gizleme yalnız `resolved` + not. 409 `ALREADY_CLOSED` |
| PATCH | `/api/admin/listing-reports/:id` | admin, ops | `{ status }` |

**`RentalDetail.communication` (P10):** `conversation: { id, unread, canWrite, blocked, contactShared }`, `review: { canWrite, dueAt, mine: { id, rating, body, createdAt, editedAt, canEdit, deleted, hidden } | null, theirs: { rating, body, createdAt, editedAt } | null }`, `counterpartReviews: { count, average }`. Kiralama talebi engel varken 403 `BLOCKED` döner.

### Yönetim alanı (P11)

Hepsi oturum + CSRF (yazma) ister; rol sunucuda denetlenir. Hata biçimi her yerde `{ error: { code, message, fields } }`. Listeler sayfa başına 20 satır, `{ …, page, total, pageCount }`.

| Yöntem | Yol | Roller | Açıklama |
|---|---|---|---|
| GET | `/api/admin/summary` | admin, ops | Kuyruk sayıları: incelemedeki ilan, açık uyuşmazlık, açık talep/şikâyet, askıdaki hesap |
| GET | `/api/admin/users/:id` | admin, ops | Hesap ayrıntısı, kiracı/sahip hareket özeti, askı geçmişi, ekip notları |
| POST | `/api/admin/users/:id/suspend` · `/reinstate` | admin, ops | `{ reason }` (10–500). 403 `SELF_MODERATION`, 403 `STAFF_TARGET` (personeli yalnız admin), 409 durum zaten öyleyse; tekrar istek `replay: true` |
| POST | `/api/admin/notes` | admin, ops | `{ targetType: user\|listing\|rental, targetId, body }`; not değiştirilemez |
| GET | `/api/admin/listings?status&q&page` · `/:id` | admin, ops | İlan kuyruğu ve ayrıntısı (fotoğraflar, geçmiş, bildirimler, notlar) |
| POST | `/api/admin/listings/:id/decision` | admin, ops | `{ action: approve\|reject\|suspend\|reinstate, reason? }`; ret ve askıda gerekçe zorunlu. 409 `INVALID_TRANSITION`, 409 `OWNER_SUSPENDED` |
| GET | `/api/admin/rentals?q&status&payment&dispute&page` · `/:id` | admin, ops | Salt okunur kayıt: tutarlar, zaman çizelgesi, hasar/teklif/depozito, ödemeler, iade, hak ediş, defter, talepler, notlar; `decisionLimitKurus`, `paymentsAreTest`; kanıt yalnız sayı |
| GET | `/api/admin/disputes?view=open\|decided` | admin, ops | Uyuşmazlık kuyruğu |
| POST | `/api/admin/disputes/:id/decision` | **admin** | `{ captureKurus (0…limit), note (≥ 20) }`. 409 `CLAIM_PENDING`, 409 `ALREADY_DECIDED`, 400 tutar/gerekçe |
| GET | `/api/admin/finance?view=payments\|refunds\|payouts&status&page` | admin, ops | Salt okunur finans kayıtları |
| GET | `/api/admin/campaigns?page` | admin, marketing | `{ campaigns, canEdit }` (yalnız marketing düzenler) |
| GET | `/api/admin/campaigns/audience?segment&channel` | admin, marketing | `{ segmentSize, reachable }` — izinsiz ve askıdakiler sayılmaz |
| POST | `/api/admin/campaigns` | marketing | Taslak oluşturur. Gönderim yok |
| PATCH | `/api/admin/campaigns/:id` | marketing | Alan ve durum değişikliği. 409 `CAMPAIGN_ARCHIVED`, 409 `CAMPAIGN_LOCKED` (taslak dışı ad/kanal/kitle) |
| GET | `/api/admin/analytics?source=real\|demo&start&end&channel` | admin, marketing | 8 KPI, önceki dönem, 5 grafik serisi, tanımlar. `demo` üretimde 404 |
| GET | `/api/admin/analytics/rentals?…&month&category&page` | admin, marketing | Anonim ayrıntı satırları (kişi bilgisi yok) |
| GET | `/api/admin/analytics/quality` | admin, marketing | Demo veri seti için 18 veri kalitesi denetimi |

P11'de genişleyen personel uçları: `GET /api/admin/users` artık `status` (active/suspended) ve `kind` (staff/customer) süzgeci alır; `GET /api/admin/audit-events` `action` (önek), `targetType`, `targetId`, `actor` süzgeci alır, işlemi yapanın adını döndürür ve metadata'daki hassas anahtarları süzer.

### Personel

| Yöntem | Yol | Roller | Açıklama |
|---|---|---|---|
| GET | `/api/admin/users?page=1&q=` | admin, ops | Sayfa başına 20: `{ users: [{ id, email, displayName, status, emailVerified, roles, isDemo, createdAt }], page, total }`. Parola özeti ve adres dönmez. |
| PUT | `/api/admin/users/:id/roles/:role` | admin | Yetki verir. Kendine: **403** `SELF_ROLE_CHANGE`. 200 `{ roles }` |
| DELETE | `/api/admin/users/:id/roles/:role` | admin | Yetki alır. Kendine: 403. 200 `{ roles }` |
| GET | `/api/admin/audit-events?page=1` | admin | Denetim kaydı, en yeni önce |
| GET | `/api/marketing/consents/summary` | marketing, admin | Yalnız toplu sayılar: `{ summary: [{ purpose, granted, users }] }` |

### Yalnız geliştirme ve test

| Yöntem | Yol | Koşul |
|---|---|---|
| GET | `/api/dev/mailbox?to=<e-posta>` | `NODE_ENV` development ya da test **ve** istek 127.0.0.1/::1'den. Üretimde rota hiç tanımlanmaz (404). Son 20 e-postayı döner; doğrulama ve sıfırlama belirteçleri buradan okunur. |

## 3. Statik dosyalar

Aynı sunucu yalnız şu yolları sunar: kökteki `*.html` sayfaları, `/css/*.css`, `/js/*.js`, `/assets/**` ve (P05) `/vendor/leaflet/` altında yalnız `leaflet.js`, `leaflet.css`, `images/*.png`. `/` → `index.html`. Başka her yol (ör. `/server/…`, `/package.json`, `/.env`, `/node_modules/…`, `/docs/…`, `/.git/…`) **404**. Bütün yanıtlarda güvenlik başlıkları:

- `Content-Security-Policy`: `default-src 'self'`; görseller aynı köken, `data:` ve (P05, harita karoları) `https://tile.openstreetmap.org`; betikler yalnız aynı köken + sayfalardaki tek satırlık `js` sınıfı betiğinin SHA-256 özeti; `object-src 'none'`; `frame-ancestors 'none'`; `form-action 'self'`; `base-uri 'self'`. Satır içi `style="--değişken"` öznitelikleri için yalnız `style-src-attr 'unsafe-inline'`.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: SAMEORIGIN`.
- `Strict-Transport-Security` yalnız üretimde.

## 4. Asistan (P17)

- `GET /api/asistan/durum`: açık mı, simülasyon mu.
- `POST /api/asistan/mesaj`: `{message, conversation?, area?, listing?, context?: {start, end, budgetTl}}`; giriş isteğe bağlı. Yanıt: `text, steps, suggestions, groups, plan, drafts, compare, windows, account, priceGuide, context, needLogin`.
- İki mesaj ucu da `Accept: application/x-ndjson` ile akar: `{step}` satırları, sonda `{result}` ya da `{error}`.
- `POST /api/asistan/taslak`: `{listingId, start, end}`; giriş gerekli, kiralama oluşturmaz.
- `POST /api/crm/asistan`: `{message, conversation?, source?}`; admin, ops, marketing.
- `POST /api/rentals` isteğe bağlı `assistantDraft` alır; özet geçersizse `409 DRAFT_EXPIRED`.

Ayrıntı: `docs/v2/p17-ai-entegrasyonu.md`.
