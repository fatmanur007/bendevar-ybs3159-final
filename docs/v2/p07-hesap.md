# P07 — Eşya sahibi merkezi ve kullanıcı hesap alanı

Tarih: 2026-12-10 · Dal: `v2/p07-hesap`

Bu belge P07'nin kararlarını, ilan durumlarını, hibrit moderasyonu, fotoğraf güvenliğini ve bilinen sınırları anlatır. Uç ayrıntıları `docs/v2/p04-api.md` › "Eşya sahibi ve hesap (P07)"; görsel kurallar `docs/v2/design-system-v2.md` › 10.

## 1. Sayfalar

| Sayfa | Ne yapar |
|---|---|
| `kayit.html` | Hesap açma (ad, e-posta, parola ≥ 12, isteğe bağlı pazarlama izni) → e-posta doğrulama kodu. Yanıt, adresin kayıtlı olup olmadığını söylemez. |
| `sifre.html` | Parola sıfırlama: e-postaya 30 dakikalık kod → kod + yeni parola. Bütün oturumlar kapanır. |
| `hesap.html` | **Kiralayan** bağlamı: Profil, Favoriler, Kiralamalarım (bekleyen talebi geri çekme), Bildirimler, Mesajlar (P10), Ödeme geçmişi (P09), Yorumlar (P10), Ayarlar (bağlam tercihi, e-posta tercihleri, pazarlama izni, özel adresler, parola). |
| `panel.html` | **Eşya sahibi** bağlamı: Özet, İlanlarım (durum süzgeci ve eylemler), Talepler (yalnız görüntüleme; onay P08), Takvim (kapalı günler), Teslim ve iade (yalnız tarih listesi; adımlar P08), Kazançlar (tahmini). |
| `kirala.html` | Altı adımlı ilan sihirbazı (aşağıda). |

**Tek hesap, iki bağlam.** Üstteki "Kiralayan / Eşya sahibi" geçişi sayfa değiştirir ve tercihi hesaba yazar (`user_settings.default_mode`); "Hesabım" bir sonraki açılışta son kullanılan yüzü açar. Bölümler adresteki `#bölüm` ile açılır; geri/ileri tuşları çalışır. Telefonda yan menü yatay şerittir ve etkin bölüm görünür kalır.

Sonraki aşamalara bırakılan işlevler (mesajlar, ödeme, yorumlar, talep onayı, teslim adımları) kendi bölümlerinde **"Sonraki aşama: P0X"** etiketiyle ve ne zaman geleceği yazılarak durur; çalışıyormuş gibi gösterilmez.

## 2. İlan sihirbazı

| Adım | İçerik |
|---|---|
| 1. Eşya | Kategori + isteğe bağlı alt kategori, başlık (3–80), marka, model, durum (Yeni / Yeni gibi / İyi / Orta), açıklama (yayın için ≥ 30) |
| 2. Fotoğraflar | 1–8 fotoğraf, ilk fotoğraf kapak; sıralama "Öne al / Geriye al" düğmeleriyle (sürükle-bırak yerine klavyeyle de çalışır); her fotoğraf için açıklama (5–300) |
| 3. Ücret | Günlük ücret (1–100.000 TL), depozito, en kısa/en uzun gün; 1/3/7 gün için kiracının ödeyeceği, %12 komisyon ve **tahmini** pay. Haftalık ücret desteklenmediği için alan yok (`/api/owner/limits` → `weeklyPrice: false`). |
| 4. Bölge ve teslim | Semt (ilçeye göre gruplu); "Kiracı gelip alsın" (özel adres seçilir ya da satır içinde eklenir) ve/veya "Ben götürürüm" (1–50 km) |
| 5. Takvim ve kurallar | 3 aylık takvim (kapalı, onaylı kiralama, bekleyen talep), gün kapatma/açma, kullanım kuralları (≤ 1000) |
| 6. Önizleme ve yayın | İlanın kiracıya görünen hâli, eksikler listesi (her biri ilgili adıma götürür), moderasyon açıklaması, Yayınla |

**Form kaybı olmaz:**
- Taslak sunucudadır. İlk değişiklikte `POST /api/owner/listings` taslağı açar, adres `?ilan=ID` olur; sonra yalnız değişen alanlar `PATCH` ile gider. Taslakta yazmayı bırakınca (1,2 sn) ve her adım geçişinde kaydedilir.
- **Yayındaki ilanda** otomatik kayıt kapalıdır (yarım yazılmış metin yayına çıkmasın): adım geçişinde ve "Değişiklikleri kaydet" ile kaydedilir.
- Kaydedilemeyen değişiklikler (ağ hatası, oturum kapanması) bu tarayıcıda `localStorage`'da bekler, yeniden yüklemede geri getirilir ve otomatik kaydedilir. **Özel adres metni oraya hiç yazılmaz;** yalnız ilan alanları ve seçilen adresin numarası. Bir günden eski yedek kullanılmaz.
- Sunucu alan hatası dönerse ilgili adıma gidilir, alan işaretlenir ve odaklanır.

**Denetim iki tarafta:** tarayıcı biçim hatalarını yakalar (adım geçişini durdurur, boş zorunlu alan taslakta sorun değildir); sunucu her alanı yeniden denetler, veri tabanı da CHECK kısıtlarıyla zorunlu kılar (taslak dışındaki ilan eksiksiz olmak zorunda).

## 3. İlan durumları

| Durum | Ad | Aramada | İlan sayfası | Kim geçirir |
|---|---|---|---|---|
| `draft` | Taslak | Hayır | 404 | Sahip (yeni, incelemeden çekme, arşivden geri alma) |
| `pending_review` | İnceleme bekliyor | Hayır | 404 | Sistem (kural eşleşmesi) ya da sahip (reddedileni yeniden gönderme) |
| `published` | Yayında | Evet | 200 | Sahip (kurallardan geçen yayın) |
| `rejected` | Reddedildi | Hayır | 404 | Yönetici (P11) — gerekçe zorunlu |
| `paused` | Duraklatıldı | Hayır | 410 | Sahip |
| `suspended` | Askıya alındı | Hayır | 410 | Yönetici (P11) — gerekçe zorunlu |
| `archived` | Arşivlendi | Hayır | 410 | Sahip |

Sahibin geçişleri (`SAHIP_GECISLERI`, `server/lib/moderasyon.js`): yayınla (`draft`, `rejected`), duraklat (`published`), yeniden yayınla (`paused`), arşivle (taslak, yayında, duraklatılmış, reddedilmiş, incelemede), taslağa geri al (`archived`), incelemeden çek (`pending_review`). Hiç yayınlanmamış taslak silinebilir (fotoğraf dosyaları da silinir). Geçersiz geçiş 409 `INVALID_TRANSITION`. Her geçiş `listing_status_events`'e (kimin yaptığı, gerekçe, kural kodları, kural sürümü) ve denetim kaydına yazılır.

Panel, sunucunun döndürdüğü `actions` listesinden yalnız izinli düğmeleri çizer. Reddedilen ya da incelemedeki ilanın gerekçesi ilan kartında yazar.

## 4. Hibrit moderasyon

Kullanıcının istediği kurallar ve nasıl karşılandıkları:

1. **Eksik ya da geçersiz ilan yayınlanmaz.** Yayın öncesi `yayinEksikleri()` (kategori, başlık, durum, açıklama ≥ 30, ≥ 1 fotoğraf, ücret, semt, teslim alma varsa adres, götürme varsa mesafe) → 400 `LISTING_INCOMPLETE` + alan listesi. Veri tabanı da taslak dışı eksik ilanı reddeder.
2. **Düşük riskli ilan hemen yayınlanır.** Eksiksiz ve metin kurallarına takılmayan ilan doğrudan `published`.
3. **Şüpheli/yasaklı içerik incelemeye gider.** Başlık, marka, model, açıklama ve kurallarda anahtar kelime kuralları: silah, patlayıcı/tehlikeli madde, ilaç/uyuşturucu, sahte/replika, resmî belge/çalıntı, canlı hayvan, platform dışı ödeme; ayrıca telefon, e-posta, bağlantı, IBAN ve olağandışı yüksek fiyat (> 20.000 TL/gün). Eşleşen ilan `pending_review` olur, gerekçe sahibine gösterilir, sahibine bildirim düşer.
4. **Yayındaki ilan düzenlenince** metin yeniden denetlenir; takılırsa incelemeye alınır.
5. **Bir kez yönetici kararı almış ilan** (reddedilmiş/askıya alınmış) yeniden gönderilince her zaman insan incelemesine gider.
6. **İnceleme gerektiren ilan P11'e kadar aramada görünmez**, ilan sayfası 404 döner. Sahip istediğinde incelemeden çekip düzeltebilir.
7. **Bildirme:** yayındaki ilanlarda P06'daki "Bildir" (`listing_reports`) çalışır.
8. **Dürüstlük:** bu bir anahtar kelime denetimidir. **Fotoğraflar otomatik incelenmez,** yapay zekâ ya da harici servis kullanılmaz; sihirbaz ve panel bunu açıkça söyler. Kurallar `KURAL_SURUMU` ile sürümlenir, her kararda kayda geçer.
9. **P11:** yönetici onayla/reddet/askıya al geçişleri `YONETICI_GECISLERI` olarak tanımlı; uç ve ekran P11'de.

Bilinen sınır: anahtar kelime kuralları yanlış pozitif verebilir (ör. "replika" geçen masum bir metin) ve kelimeyi bölerek yazan biri geçebilir. Bu yüzden şüpheli içerik reddedilmez, incelemeye alınır; yayına sonradan bildirimle de müdahale edilebilir.

## 5. Fotoğraf güvenliği

Yeni paketler (kullanıcı onayıyla): `@fastify/multipart@10.1.9` (çok parçalı yükleme) ve `sharp@0.35.6` (görüntüyü çözüp yeniden kodlama). `npm audit`: 0 açık.

- Tek istekte tek dosya; en çok **10 MB**, ilan başına **8**, kısa kenar en az **320 px**, en çok 50 megapiksel (görüntü bombasına karşı).
- **Gerçek dosya imzası** denetlenir (JPEG, PNG, WebP); uzantı ve `Content-Type`'a güvenilmez. SVG, GIF, çalıştırılabilir dosya (MZ), metin ve bozuk görüntü 415/422 ile reddedilir. Tarayıcı da türü, boyutu ve sayıyı göndermeden önce denetler.
- Görüntü çözülüp **yeniden kodlanır** (WebP, 1600 px ve 640 px küçük boy): EXIF, GPS konumu, cihaz bilgisi ve gömülü bütün veriler atılır; yönlendirme uygulanır.
- Dosya adı 128 bit rastgele; asıl ad, yol ya da içerik saklanmaz ve günlüğe yazılmaz. Dosyalar **statik kökün dışında** (`UPLOAD_DIR`, varsayılan `server/data/uploads`, git dışında), `0600` izinle.
- Sunum `GET /api/images/:anahtar`: yalnız yayındaki ilanın fotoğrafı herkese açık (10 dk önbellek). Taslak, incelemedeki ya da duraklatılmış ilanın fotoğrafını yalnız sahibi görür (`no-store`); diğerlerine 404.
- Silinen fotoğrafın ve silinen taslağın dosyaları diskten de silinir.

## 6. Sahiplik ve gizlilik

- Bütün `/api/owner/*` uçları oturum + CSRF ister ve her sorguda `owner_id = oturumdaki kullanıcı` koşulu vardır. Başkasının ilanı ile olmayan ilan **aynı 404 gövdesini** döner (varlık sızmaz).
- Başkasının özel adresi seçilemez ("Bu adres bulunamadı.").
- Talepler ve teslim listesinde kiracının yalnız görünen adının ilk kelimesi; e-posta ve adres yok. İlan takviminde kiracı bilgisi yok, yalnız tarih ve durum.

## 7. Kazançlar

`/api/owner/earnings` kayıtlardan hesaplanır: bekleyen talepler (onaylanırsa), onaylı ve süren, tamamlanan, tahsil edilmiş. Ödeme altyapısı olmadığından (`paymentsLive: false`) "tahsil edilmiş" her zaman 0'dır ve bütün tutarlar **"tahmini"** etiketiyle gösterilir. Pay = kira toplamı − %12 komisyon (sunucudaki yuvarlamanın aynısı); vergi ve ödeme kuruluşu ücretleri dahil değil.

## 8. Ayarlar ve izinler

`user_settings`: varsayılan bağlam ve üç e-posta tercihi (kiralama, mesaj, hatırlatma). Bu kopyada e-posta gönderilmez, yerel kutuya yazılır; tercihler kaydedilir ve gönderim altyapısı geldiğinde uygulanır (ekranda yazar). Pazarlama izni her değişimde `consents` tablosuna yeni satır olarak (kaynak `settings`) eklenir; geçmiş silinmez.

## 9. Göç 0006

`listings` yeniden kuruldu (taslakta boş bırakılabilen alanlar, `brand`, `model`, `delivery_radius_km`, `rules`, `status_reason`, `wizard_step`, `submitted_at`, 8 durum, eksiksizlik ve gerekçe CHECK'leri); `listing_status_events` ve `user_settings` eklendi. Geri alma eksik taslakları siler, `pending_review`/`rejected` → `draft`, `suspended` → `removed` eşler. Kategoriye 12 alt kategori eklendi (tohum parçası `alt-kategori`); aramada üst kategori süzgeci alt kategorileri de kapsar.

## 10. Bilinen sınırlar

- Talep onayı/reddi, teslim kodu ve hasar raporu P08'de; o zamana kadar talepler "Onay bekliyor".
- Yönetici moderasyon ekranı P11'de; incelemedeki ilanlar o zamana kadar yayına çıkamaz (sahip incelemeden çekip düzeltebilir).
- Haftalık ücret yok.
- Fotoğraf sıralaması sürükle-bırak değil, düğmeyle.
- Mesajlar, yorumlar ve ödeme geçmişi yer tutucu (P09–P10).
- Yüklenen fotoğraflar tek sunucuda yerel diskte; yedekleme ve çok sunuculu depolama P13'te.
