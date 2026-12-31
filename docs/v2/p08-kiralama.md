# P08 — Rezervasyon motoru, teslim ve iade operasyonları

Tarih: 2026-12-10 · Dal: `v2/p08-kiralama`

Bu belge P08'in durum makinesini, süreleri, takvim korumasını, teslim/iade adımlarını, adres ve uyuşmazlık kurallarını ve bilinen sınırları anlatır. Uç ayrıntıları `docs/v2/p04-api.md` › "Kiralama akışı (P08)". Kod: `server/lib/kiralama-akis.js` (kurallar, süreler, zaman aşımı işi), `server/routes/rentals.js` (uçlar), göç `0007_kiralama_akisi`.

## 1. Kullanıcı kararları (P08 başında soruldu)

| Konu | Karar |
|---|---|
| Ödeme boşluğu | **Hold + demo atlama.** Onaydan sonra durum "Onaylandı · ödeme bekleniyor", günler süreli tutulur. Kiracı "Demo: ödeme adımını atla" ile kesinleştirir; ödeme durumu `unpaid` kalır, hiçbir ekranda "ödendi" yazmaz ("Ödeme alınmadı (demo onayı)"). Üretimde kapalıdır. |
| Süreler | Sahip **24 saat** içinde yanıtlar; onaydan sonra günler **12 saat** tutulur. |
| İptal | Kiracı alış gününden **24 saat öncesine** kadar ücretsiz iptal eder; sonrası "geç iptal" olarak kaydedilir. Sahip iptali ayrı kayıt (`cancelled_by = owner`) + kiracıya bildirim. |
| Teslim doğrulama | **Çift taraf onayı**: teslim de iade de iki tarafın kendi ekranından onaylamasıyla tamamlanır. |

Süreler ve iptal kuralı **demo varsayımıdır**; kiralama sayfasının "Kurallar" kutusunda böyle yazar. İşletme kararıyla değişebilir (`SURELER` sabiti).

## 2. Durumlar ve eksenler

Rezervasyon, ödeme, depozito ve uyuşmazlık **ayrı alanlardır**; biri ötekinin yerine kullanılmaz.

| Eksen | Alan | Değerler |
|---|---|---|
| Rezervasyon | `status` | `pending` Onay bekliyor · `approved` Onaylandı · ödeme bekleniyor · `confirmed` Kesinleşti · `in_progress` Kirada · `completed` Tamamlandı · `cancelled` İptal edildi · `rejected` Reddedildi · `expired` Süresi doldu |
| Ödeme | `payment_status`, `payment_waived` | P08'de her zaman `unpaid`. Demo atlamada `payment_waived = 1` (CHECK: yalnız `unpaid` ile). P09 bu alanı gerçek ödeme durumlarıyla doldurur. |
| Depozito | `deposits.status` (ayrı tablo) | P08'de kayıt açılmaz (`not_held`); depozito tutulmaz, iade edilmez. P09. |
| Uyuşmazlık | `dispute_status` | `none` → `open` (açık hasar bildirimi) → `resolved` (açık bildirim kalmadı). |

Her durum değişikliği `rental_status_events` tablosuna (eksen, eski → yeni, aktör, gerekçe) yazılır. Operasyon olayları (teslim/iade onayları, gecikme, kanıt, hasar) `rental_events` tablosundadır. İkisi kiralama sayfasının **Tarihçe** bölümünde tek akış olarak gösterilir.

## 3. Geçiş tablosu ve yetkili taraf

| # | Geçiş | Yetkili | Koşul | Uç |
|---|---|---|---|---|
| 1 | — → `pending` | Kiracı | Kendi ilanı değil (403 `OWN_LISTING`), günler boş, fiyat değişmemiş | `POST /api/rentals` |
| 2 | `pending` → `cancelled` | Kiracı | Yanıt süresi dolmadan (geri çekme) | `…/withdraw` |
| 3 | `pending` → `approved` | Sahip | Yanıt süresi içinde, günler hâlâ boş; buluşma saatleri zorunlu | `…/approve` |
| 4 | `pending` → `rejected` | Sahip | Yanıt süresi içinde; gerekçe isteğe bağlı | `…/reject` |
| 5 | `pending` → `expired` | Sistem | `response_due_at` geçti | zaman aşımı işi |
| 6 | `approved` → `confirmed` | Kiracı (ödeme) | Hold canlı ve ödeme sağlayıcıda doğrulandı (P09; demo atlama kaldırıldı). Çakışan bekleyen talepler otomatik reddedilir | `…/payment/checkout` + `…/payment/verify` ya da webhook |
| 7 | `approved` → `cancelled` | Kiracı ya da sahip | Hold canlı | `…/cancel` |
| 8 | `approved` → `expired` | Sistem | `hold_expires_at` geçti; günler yeniden açılır | zaman aşımı işi |
| 9 | `confirmed` → `cancelled` | Kiracı ya da sahip | Hiçbir taraf teslimi onaylamadan. Kiracı için ücretsiz iptal süresi geçtiyse `cancel_late = 1`; sahip ≥ 5 karakter gerekçe yazar | `…/cancel` |
| 10 | `confirmed` → `cancelled` | Sistem | Kiralama dönemi bitti, teslim iki tarafça onaylanmadı | zaman aşımı işi |
| 11 | `confirmed` → `in_progress` | İki taraf | Alış gününden iade gününe kadar; ikinci onay geçişi yapar | `…/handover` |
| 12 | `in_progress` → `completed` | İki taraf | İkinci iade onayı geçişi yapar | `…/return` |
| — | gecikme olayı | Sistem | `in_progress` ve iade günü geçti; durum değişmez, olay bir kez yazılır | zaman aşımı işi |
| — | uyuşmazlık `none/resolved` → `open` | İki taraf | Kanıt penceresinde hasar bildirimi ya da "hasarlı teslim aldım" | `…/damage`, `…/return` |
| — | uyuşmazlık `open` → `resolved` | Bildiren | Açık bildirim kalmayınca (geri çekme) | `…/damage/:altId/withdraw` |

İzin verilmeyen her geçiş üç katmanda durur: uçtaki durum denetimi (409 `INVALID_STATE`), uçtaki taraf denetimi (403 `WRONG_PARTY`) ve veri tabanı tetikleyicisi `rentals_status_transition` (yalnız yukarıdaki oklar). Tablo dışındaki her geçiş, uygulama hatası olsa bile veri tabanında reddedilir.

## 4. Süreler

| Süre | Kural |
|---|---|
| Yanıt | `response_due_at = min(talep + 24 sa, alış gününün sonu (TR))` |
| Hold | `hold_expires_at = min(onay + 12 sa, alış gününün sonu (TR))` |
| Ücretsiz iptal | Alış günü 00:00 (TR) − 24 sa'e kadar |
| Teslim onayı | Alış gününden iade gününden önceki güne kadar |
| Kanıt ve hasar | Teslim gününden itibaren, kirada iken ve iadeden sonra **48 saat** |

Saatler Türkiye saatiyle (UTC+3) hesaplanır ve ISO-8601 UTC saklanır.

## 5. Takvimi kim kapatır, "kesin geçerli kiralama" ne demek

Takvimi kapatan kiralamalar (sorgularda `ENGELLEYEN`, tetikleyicilerde aynı ifade):

```
status IN ('confirmed', 'in_progress') OR (status = 'approved' AND hold_expires_at > şimdi)
```

- **Bekleyen talep takvimi kapatmaz**; aynı günlere birden çok talep gelebilir. Sahip birini onaylayınca hold başlar, diğerleri onaylanamaz (409 `DATES_UNAVAILABLE`); demo kesinleştirmede çakışan bekleyenler otomatik reddedilir.
- **Süresi dolan hold, takvimi kendiliğinden açar**: ifade saate bağlı olduğu için zaman aşımı işi çalışmadan da günler boş görünür.
- **Kesin geçerli kiralama** (P08 tanımı): `status ∈ {confirmed, in_progress, completed}` ve `confirmed_at` dolu. P08'de bu kiralamalar `payment_waived = 1` taşır, yani **ödemesiz demo onayıyla** kesinleşmiştir. P09'da tanım "ödeme alınmış (`payment_status = paid`) ve kesinleşmiş" olarak değişecek; demo atlama yolu kapanacak.

### Eşzamanlılık

Her yazma tek bir `BEGIN IMMEDIATE` işlemidir; SQLite yazarları sıraya koyar. Ayrıca `rentals_calendar_insert/update` tetikleyicileri çakışan bir takvim kapatan kaydı veri tabanı düzeyinde reddeder ("takvim cakismasi" → 409 `DATES_UNAVAILABLE`). Testte aynı aralık için iki talep aynı anda onaylanır: biri 200, öteki 409 döner ve takvimde tek kayıt kalır.

## 6. Zaman aşımı işi (tekrar güvenli)

`zamanAsimlariniIsle(db, şimdi)` dört şeyi tek işlemde yapar: süresi dolan talepler → `expired`, süresi dolan hold'lar → `expired`, dönemi biten ve teslim edilmemiş kiralamalar → `cancelled` (sistem), iade günü geçmiş kiralamalara gecikme olayı.

- Sunucu açılışında ve her **60 saniyede** çalışır (test ortamında zamanlayıcı yok); ayrıca her kiralama, hesap ve panel ucundan önce **tembel** olarak çalışır, yani bir ekran asla süresi dolmuş durumu göstermez.
- **Tekrar güvenlidir:** her güncelleme `WHERE status = ?` korumasıyla yapılır, olay ve bildirim yalnız değişiklik olduysa yazılır. Tek seferlik olaylar (`handover_*`, `return_*`, `late`) kısmi benzersiz dizinle korunur; bildirimler `rental:{id}:{anahtar}` tekilleştirme anahtarıyla bir kez gider. Test, işi art arda iki kez çalıştırıp ikincisinin hiçbir şey değiştirmediğini doğrular.

## 7. Teslim ve iade

- **Buluşma:** Sahip onaylarken teslim ve iade saatini (SS:DD) ve isteğe bağlı buluşma notunu (≤ 300 karakter; telefon ve adres yazmaması istenir) girer. Planlanan saatler `pickup_planned_at` / `return_planned_at`; gerçekleşenler iki taraf onaylayınca `pickup_actual_at` / `return_actual_at`.
- **Çift onay:** Her taraf kendi adımını onaylar (`handover_owner_at`, `handover_renter_at`, `return_owner_at`, `return_renter_at`). İkinci onay durumu ilerletir. Aynı tarafın ikinci onayı 200 + `replay: true` döner, ikinci kayıt yazmaz.
- **Erken iade:** İade günü gelmeden iade onayı ekranda kapalı bir "Erken iade" bölümünün içindedir (yanlışlıkla basılmasın); karşı taraf onayladıysa doğrudan gösterilir. Sunucu erken iadeye izin verir.
- **Gecikme:** İade günü geçip iade iki tarafça onaylanmadıysa gecikme olayı yazılır, iki tarafa bildirim gider, ekranda "İade gecikti" uyarısı görünür. **Ek ücret otomatik kesilmez.**
- **Fotoğraf kanıtı:** Kanıt penceresinde her taraf aşama başına (teslim / kirada / iade) en çok 6 fotoğraf ekler. Fotoğraflar P07'nin güvenli işleme hattından geçer (yeniden kodlama, EXIF ve konum silme, WebP), `UPLOAD_DIR` altında saklanır ve yalnız iki tarafa `private, no-store` ile sunulur. Fotoğraflar silinmez; tarihçede kalır.
- **Hasar / eksik:** Kanıt penceresinde her iki taraf bildirim açabilir (10–1000 karakter); iadeyi "hasarlı" seçerek onaylayan sahip için bildirim kendiliğinden açılır. Bildiren, bildirimi geri çekebilir. Personel incelemesi ve uyuşmazlık kararı P11'de.
- **Destek bağlantısı:** Kiralama sayfasının yan sütununda kiralama numarasıyla birlikte `iletisim.html`.

## 8. Adres ve kişisel veri

- Kayıtlı özel adres **yalnız kiracıya**, **yalnız `confirmed` ve `in_progress`** durumlarında ve yalnız ilan "elden teslim" + kayıtlı alış adresi taşıyorsa döner. Bekleyen, onaylı (hold), tamamlanmış, iptal edilmiş kiralamada adres yanıtta yoktur.
- Taraf olmayan kullanıcı kiralamayı, kanıtı ve tarihçeyi hiç göremez: **404** (kiralama varlığı sızmaz). Taraf ama yetkisiz adım 403.
- Karşı tarafın yalnız görünen adının ilk kelimesi gösterilir; e-posta ve telefon hiçbir yanıtta yoktur.

## 9. Uyuşmazlık ve hak ediş

- Otomatik hasar bedeli **yoktur**; depozitodan kesinti yapılmaz.
- Uyuşmazlık açıkken hak ediş kilitlidir: `payouts_dispute_hold_insert/update` tetikleyicileri, açık uyuşmazlığı olan kiralamanın ödemesinin `paid` yapılmasını veri tabanında reddeder (ödeme kaydı P09'da oluşacak; kural şimdiden duruyor).
- Panelin **Kazançlar** bölümünde bu kiralamalar ayrı grupta: "Uyuşmazlık: hak ediş beklemede". Özet kartı tahmini kazancın yanında bekleyen tutarı ayrıca yazar.

## 10. Ekranlar

| Ekran | P08'de ne değişti |
|---|---|
| `kiralama.html?id=N` (yeni) | Kiracı ve sahip aynı sayfayı görür, eylemler role göre. Yedi adımlı ilerleme çubuğu, "Sıradaki adım" kutusu (onay formu, demo ödeme, teslim/iade onayı, gecikme uyarısı), teslim/iade onay kartları, fotoğraf kanıtı, hasar bildirimleri, tarihçe; yan sütunda özet, buluşma (adres kuralına göre), kurallar, destek. Ret, geri çekme ve iptal onay diyaloğuyla. |
| `hesap.html#kiralamalar` | Her kiralama ayrıntı sayfasına bağlanır; sıradaki adım metni, ödeme etiketi, gecikme ve uyuşmazlık rozeti. Birincil düğme yalnız kiracıyı bekleyen adımda ("Ödeme adımına geç", "Teslimi onayla", "İadeyi onayla"). |
| `panel.html` | Talepler: son yanıt saati, durum ve eylem aynı hücrede ("Yanıtla" / "Adımı tamamla" / "Aç"; dar ekranda düğme kaydırmanın arkasında kalmaz). Teslim ve iade: onay durumları, gecikenler. Kazançlar: uyuşmazlık grubu. |
| Bildirimler | Gönderilen türler: `rental.requested`, `approved`, `rejected`, `withdrawn`, `expired`, `hold_expired`, `confirmed`, `cancelled_by_owner`, `cancelled_by_renter`, `handover_waiting`, `started`, `return_waiting`, `completed`, `late`, `no_handover`, `damage_reported`, `damage_withdrawn`. Hepsinin Türkçe metni var ve kiralama sayfasına bağlanır. |
| `ilan.html`, `iletisim.html` | Talep penceresindeki ve SSS'deki iptal/hasar metinleri P08 kurallarıyla güncellendi. |

## 11. Göç 0007

`rentals` yeniden kuruldu: `approved` durumu ve yeni alanlar (`payment_waived`, `response_due_at`, `approved_at`, `confirmed_at`, dört onay zamanı, `late_flagged_at`, `meeting_note`, `status_reason`, `cancelled_by`, `cancel_late`) ile bütünlük CHECK'leri (ör. `pending` → yanıt süresi dolu; `in_progress` → iki teslim onayı ve gerçek alış zamanı; `payment_waived` → `unpaid`). Eski kayıtlar doldurularak taşınır. Yeni tablolar: `rental_events`, `rental_evidence`, `damage_reports`; tetikleyiciler: durum geçişi, hold'a duyarlı takvim (ekleme/güncelleme), sahip kapatmasıyla çakışma, taraf denetimi (kanıt, hasar), hak ediş kilidi. Geri alma (`0007…down.sql`) yeni tabloları siler, `approved` kayıtları `pending`'e çevirir ve eski şemayı kurar.

## 12. Testler

`server/test/kiralama-akis.test.js` (20 test) kabul ölçütlerini doğrudan dener: eşzamanlı aynı aralık (tek başarı), ret, iptal (ücretsiz / geç / sahip), hold süresinin dolması ve takvimin açılması, yanıt süresinin dolması, geç iade, dönem içinde teslim edilmeyen kiralamanın sistem iptali, iadeden sonra 48 saatlik kanıt penceresi, yetkisiz geçiş (403/404), çift onay ve tekrar (`replay`), zaman aşımı işinin tekrar güvenliği, adres görünürlüğü, kanıt erişimi, hasar → uyuşmazlık → hak ediş kilidi, "Kiralamalarım" ile sahip panelinde aynı durum ve etiket, demo atlama kapalıyken 403. Kendi ilanına talep (403 `OWN_LISTING`) P06'nın `ilan.test.js`'inde. Toplam: **171/171** geçti (`npm test`).

## 13. Bilinen sınırlar

- Ödeme, depozito tahsili ve iadesi P09'da; P08'de "kesinleşmiş" kiralamalar ödemesizdir ve öyle etiketlenir.
- Hasar bildirimlerinin personel incelemesi ve uyuşmazlık kararı P11'de; bugün yalnız bildiren geri çekebilir.
- Teslim kodu/QR yok; doğrulama iki tarafın kendi hesabından onayıdır.
- Mesajlaşma P10'da; buluşma notu tek yönlü (sahipten kiracıya).
- Zaman aşımı işi tek süreçte çalışır; çok sunuculu kurulumda tek çalıştırıcı gerekecek (P13).
- Kanıt fotoğrafları tek sunucuda yerel diskte (P07 ile aynı sınır).
