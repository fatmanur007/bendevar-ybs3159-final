# P06 — İlan sayfası, kiralama talebi ve ilan bildirimi

Bu belge P06'da verilen kararları, fiyat ve müsaitlik kurallarını, talep akışını ve bilinen sınırları anlatır. API ayrıntıları `docs/v2/p04-api.md` › "İlan sayfası ve kiralama talebi (P06)" bölümünde.

## 1. Ne yapıldı

| Parça | Dosya | Özet |
|---|---|---|
| İlan sayfası | `ilan.html`, `js/ilan.js`, `css/v2-ilan.css` | Paylaşılabilir adres (`ilan.html?id=N`, isteğe bağlı `&alis=…&iade=…`). Galeri ve büyütme penceresi, eşya hakkında, kutuda neler var, kondisyon, güvenli kullanım, kiralama kuralları, teslim seçenekleri, yaklaşık konum haritası, eşya sahibi, değerlendirmeler, benzer ilanlar. |
| Rezervasyon paneli | aynı dosyalar | Alış/iade alanları, müsaitlik takvimi, en az/en çok gün, sunucudan gelen fiyat dökümü, depozito, koşullar, "Kiralama talebi gönder". Masaüstünde yapışkan; telefonda alt çubuk. |
| İlan API'si | `server/routes/ilan.js` | İlan ayrıntısı, fiyat teklifi, ilan bildirimi. |
| Talep API'si | `server/routes/rentals.js` | Kiralama talebi oluşturma ve geri çekme. |
| Ortak kurallar | `server/lib/kiralama.js`, `server/lib/tarih.js` | Tarih denetimi, fiyat dökümü, müsaitlik sorguları (arama ve talep aynı kodu kullanır). |
| Göç 0005 | `server/db/migrations/0005_ilan_bildirim.*.sql` | `listing_reports` tablosu: kişi başına ilan başına tek açık bildirim, kendi ilanını bildirme tetikleyiciyle engelli. |
| Demo katalog | `server/db/demo-katalog.js`, `server/db/seed.js` | Her ilana ikinci görsel: galeri konsept görseli, açıkça "Kullanım fikri, konsept görsel (ilandaki eşya değil)" diye etiketli. |
| Keşfet bağlantıları | `js/arama.js`, `urunler.html`, `css/v2-arama.css` | Kart başlığı artık ilan sayfasına gider (seçili tarihler adrese taşınır). Önizleme "Hızlı bak" düğmesine taşındı; önizlemede ve haritadaki kartta "İlan sayfasını aç" bağlantısı var. |

## 2. İlan durumları

| Durum | Sunucu | Sayfa |
|---|---|---|
| Yayında | 200 | İlan |
| Duraklatılmış, arşivlenmiş ya da sahibi etkin değil | **410** `LISTING_UNAVAILABLE` | "Bu ilan şu an yayında değil" + Keşfet bağlantısı |
| Taslak, kaldırılmış, silinmiş, olmayan | **404** | "Bu ilan bulunamadı" |
| Adres hatalı (`id` sayı değil) | istek atılmaz | "Bu ilan bulunamadı", adres hatası açıklaması |
| Sunucuya ulaşılamadı | — | "İlan yüklenemedi" + "Yeniden dene" |

Her durumda sayfa başlığı (`<title>`) ve h1 değişir, odak h1'e gider.

## 3. Fiyat

- Fiyat **yalnız sunucuda** hesaplanır, kuruş cinsinden tam sayıyla: `günlük × gün`. İndirim ve hizmet bedeli bugün 0; dökümde "Hizmet bedeli: Alınmıyor" yazar.
- **Depozito toplama dahil değildir**; dökümün altında ayrıca yazılır ("eşya hasarsız iade edilince geri verilir").
- Platform komisyonu (`config.commissionRateBp`, %12) eşya sahibinin payından düşülür ve kiralayana gönderilmez; talep kaydında saklanır.
- Talep gönderilirken tarayıcı, gördüğü toplamı (`expectedTotalKurus`) yollar. Sunucunun toplamı farklıysa talep oluşmaz: **409** `PRICE_CHANGED` ve yeni döküm döner. Sayfa yeni dökümü gösterir, kullanıcı yeniden onaylar. İstekteki başka fiyat alanları yok sayılır.

## 4. Müsaitlik ve tarihler

- Aralık yarı açık: `[alış, iade)`. İade günü ücrete girmez ve başka biri o gün alabilir.
- Takvimi kapatan: onaylı ya da süren kiralamalar ve sahibin kapattığı günler. Kapatma nedeni istemciye gönderilmez.
- **Bekleyen talepler takvimi kapatmaz.** Aynı günlere birden çok kişi talep gönderebilir; eşya sahibi birini onaylar (P08). Bu, onay penceresinde açıkça yazar.
- Kurallar: alış bugünden önce olamaz; iade alıştan en az bir gün sonra; ilanın en az/en çok gün kuralı; en çok 365 gün ileri. Tarihler Türkiye saatine göre.
- Takvimde iade beklenirken en az/en çok gün sınırının dışındaki ve araya kapalı gün giren günler seçilemez. Tarih alanlarına elle yazılan geçersiz aralıkta hata gösterilir, eski döküm kalkar ve adresteki tarihler silinir.
- Seçilen tarihler `history.replaceState` ile adrese yazılır: bağlantı paylaşılabilir, geri düğmesi her tıklamada bir adım geri gitmez. Bağlantıdaki tarihler artık seçilemiyorsa sayfa bunu söyler.

## 5. Kiralama talebi akışı

1. Kullanıcı tarih seçer; döküm sunucudan gelir.
2. Girişsizse düğme "Giriş yap ve talep gönder" olur. Giriş sayfası `donus=ilan.html?id=…&alis=…&iade=…` ile açılır; girişten sonra aynı ilana aynı tarihlerle dönülür (`giris.js` yalnız aynı kökende `.html` sayfasına izin verir).
3. "Kiralama talebi gönder" bir onay penceresi açar: döküm, depozito ve bütün koşullar **göndermeden önce** gösterilir (talep ödeme değildir; kesin rezervasyon değildir; aynı günlere başka talepler olabilir; yanıt gelene kadar ücretsiz geri çekilebilir; onay sonrası iptal koşulları henüz yok, para hareketi olmaz).
4. "Talebi gönder": sunucu tek bir `BEGIN IMMEDIATE` işlemiyle denetler ve yazar. Talep `pending` / `unpaid` oluşur; durum geçmişi, eşya sahibine bildirim ve denetim kaydı aynı işlemde yazılır.
5. Panelin altında "Bu ilan için taleplerin" listesi çıkar, odak oraya gider. "Talebi geri çek" yalnız bekleyen talepte görünür.

**Sunucu denetimleri (sırayla):** aynı `requestKey` → aynı talebi yeniden döner (çift tıklama ve ağ tekrarı güvenli) ya da farklı içerikse 409 `IDEMPOTENCY_CONFLICT`; ilan yayında mı (404/410); kendi ilanı mı (403 `OWN_LISTING`); tarihler (400); takvim dolu mu (409 `DATES_UNAVAILABLE`, araya başka kiralama girdiyse sayfa takvimi yeniler); aynı kullanıcının çakışan açık talebi (409 `DUPLICATE_REQUEST`); en çok 10 bekleyen talep (409 `TOO_MANY_PENDING`); fiyat (409 `PRICE_CHANGED`).

**Ödeme yok.** Hiçbir adımda kart bilgisi istenmez ve para hareketi olmaz.

## 6. Kendi ilanı, favori, paylaşım, bildirim

- **Kendi ilanı:** Panelde "Bu senin ilanın" notu çıkar; tarih formu ve "Bildir" düğmesi gizlenir. Sunucu da reddeder (talep 403, bildirim 403 ve veri tabanı tetikleyicisi).
- **Favori:** Girişliyse `PUT/DELETE /api/me/favorites/:id` (P05). Girişsizse tarayıcıda geçici favori (en çok 50), girişte hesaba taşınır.
- **Paylaş:** Tarayıcı paylaşım penceresi; yoksa bağlantı panoya kopyalanır; o da olmazsa bağlantı ekrana yazılır. Paylaşılan adres yalnız ilanı içerir (tarihler kişiseldir).
- **Bildir:** Neden (yanıltıcı, yasak eşya, güvensiz, yanlış kategori, kopya, başka) ve isteğe bağlı açıklama ("Başka bir sorun" için zorunlu). Giriş gerekir; aynı ilana ikinci açık bildirim 409 `ALREADY_REPORTED`. Saatte 10 bildirim. Denetim kaydına yalnız neden yazılır, açıklama metni yazılmaz. Eşya sahibi kimin bildirdiğini görmez. İnceleme ekranı henüz yok (P10/P11).

## 7. Gizlilik ve güven

- İlan yanıtında eşya sahibinin e-postası, kimliği, adresi yok; sahip için yalnız görünen ad, semt, üyelik ayı, yayındaki ilan sayısı ve değerlendirme sayısı döner. Koordinatlar 2 ondalık (semt düzeyi); haritada 700 m yarıçaplı yaklaşık daire çizilir, nokta yok.
- **Değerlendirme uydurulmadı.** Demo ilanların değerlendirmesi yok; sayfa "Henüz değerlendirme yok" der ve değerlendirmeyi yalnız gerçekten kiralayıp iade edenlerin yazabileceğini açıklar. Sahte puan, rozet ya da "doğrulanmış" işareti yok; sahip bölümünde "Kimlik doğrulaması ve mesajlaşma henüz yok" yazar.
- Demo ilan ve demo üye etiketleri görünür. Galeri ikinci görseli eşyanın kendisi değildir ve görselin altında bu yazar.

## 8. Erişilebilirlik ve etkileşim

- Takvim `role="grid"`: tek sekme durağı (gezici `tabindex`), ok tuşları, Home/End, PageUp/PageDown; her günün etiketi tarih + durum ("seçilemez", "müsait değil", "alış günü", "iade günü"). Tarih alanları takvimle aynı seçimi yapar; klavye ve ekran okuyucu için iki yol var.
- Döküm görünürken özet satırı yalnız ekran okuyucuya okunur (`role="status"`); diğer iletiler görünür.
- Pencereler native `<dialog>`: Escape kapatır, odak açan düğmeye döner. Büyütme penceresinde ok tuşları ve "Yakınlaştır" (`aria-pressed`).
- Telefon alt çubuğu (< 64em) fiyatı ve "Tarih seç / Talebi gözden geçir" düğmesini gösterir; panel ekrandayken gizlenir ve sayfanın sonunda içeriği kapatmaması için alta boşluk eklenir.
- Masaüstünde panel yapışkan; 1440×900'de seçili tarihlerle panelin tamamı iç kaydırma olmadan sığar. Daha kısa ekranlarda ve talep listesi eklenince panel kendi içinde kayar.

## 9. Bilinen sınırlar

- **Onay, ödeme, mesajlaşma yok.** Eşya sahibinin talebi görmesi P07, onaylaması P08, ödeme P09 (sandbox), mesajlaşma P10'da. O zamana kadar sahibe giden bildirim yalnız veri tabanında durur.
- **İptal ve iade koşulları belirlenmedi.** Onay penceresi bunu açıkça söyler.
- **İndirim ve hizmet bedeli 0.** Alanlar dökümde ve API'de hazır.
- **Benzer ilanlar** aynı kategoriden en yakın 4 ilan; demo katalogda aynı görseli paylaşan ilanlar yan yana çıkabilir.
- **Harita karoları** OpenStreetMap'ten gelir; internet yoksa haritanın üstünde ileti çıkar (P05 kuralları geçerli).
- **Talebi geri çekme onay sormaz;** bekleyen bir talep yeniden gönderilebildiği için tek tıkla geri çekilir.
