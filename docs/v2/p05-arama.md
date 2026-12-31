# P05 — Arama, konum, harita, filtreler ve favoriler

Bu belge P05'te verilen kararları, harita sağlayıcısının kurallarını, konum gizliliğini ve bilinen sınırları anlatır. API ayrıntıları `docs/v2/p04-api.md` › "Arama ve favoriler (P05)" bölümünde.

## 1. Kullanıcı kararları

- **Harita:** Leaflet + OpenStreetMap ("Leaflet + OpenStreetMap (Önerilen)", 2026-12-08). Ücretli harita ya da adres servisi kullanılmadı.

## 2. Ne yapıldı

| Parça | Dosya | Özet |
|---|---|---|
| Demo katalog | `server/db/demo-katalog.js`, `server/db/seed.js` | 9 konsept görselden 27 **sentetik** ilan, 5 sentetik demo üye. 25 ilan yayında, 1 duraklatılmış, 1 taslak. Birkaç ilanda kapalı günler. Tohumun "katalog" parçası ayrı yüklenir; P04 veri tabanına sonradan eklenebilir. |
| Semt listesi | `server/lib/bolgeler.js` | İstanbul'da 28 semt/ilçe (yaklaşık merkez, 2 ondalık). Öneri kutusu bu listeden beslenir. **Güncel:** 22 Aralık 2026’da pilot bölge Bandırma’nın mahalleleriyle değiştirildi. |
| Arama API'si | `server/routes/listings.js` | `GET /api/areas`, `GET /api/listings`. Metin, semt ya da cihaz konumu, yarıçap, kategori, fiyat, tarih, kondisyon, teslim, sıralama, sayfa. |
| Favoriler API'si | `server/routes/me.js` | Hesaba kayıtlı favoriler; giriş öncesi geçici favorilerin hesaba taşınması. |
| Arama sayfası | `urunler.html`, `js/arama.js`, `css/v2-arama.css` | Form, semt öneri kutusu, cihaz konumu, filtre penceresi, kartlar, sayfalama, harita, önizleme. |
| Giriş sayfası | `giris.html`, `js/giris.js` | Demo hesaplarla giriş; güvenli dönüş adresi. |
| Ortak başlık | 7 sayfa, `js/v2.js`, `css/v2.css` | "Hesabım" paneli oturuma göre değişir (giriş, favoriler, çıkış). Konum paneli metni güncellendi. |
| Ana sayfa | `index.html`, `js/v2.js` | Arama formu ve eşya kartları Keşfet sayfasına gider; eski `index.html?q=…` adresleri oraya yönlenir. |

## 3. Harita: OpenStreetMap kurallarına uyum

Kaynak: OSM Vakfı karo kullanım politikası (operations.osmfoundation.org/policies/tiles/), salt okunur incelendi.

- **Kütüphane:** Leaflet 1.9.4 (BSD-2-Clause, bağımlılığı yok). npm ile kuruldu, kendi sunucumuzdan `/vendor/leaflet/` altında sunulur. Yalnız `leaflet.js`, `leaflet.css` ve `images/*.png` açık; başka dosya 404.
- **Karo adresi:** `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. CSP `img-src` yalnız bu kökene izin verir.
- **Atıf:** Haritanın köşesinde "© OpenStreetMap katkıda bulunanlar" ve `openstreetmap.org/copyright` bağlantısı her zaman görünür.
- **Referer:** OSM geçerli bir Referer ister. Site genelinde `Referrer-Policy: no-referrer` kalır. Yalnız karo isteklerinde `strict-origin-when-cross-origin` kullanılır: OSM'e yalnız site kökü gider, sayfa yolu ve arama ölçütleri gitmez.
- **Toplu indirme yok:** Önceden yükleme ya da çevrimdışı karo kaydı yok. Yakınlaştırma 9–17 ile sınırlı.
- **Yüksek trafik:** OSM politikası yoğun ticari kullanımı garanti etmez ve haber vermeden engelleyebilir. Yayına çıkmadan önce bir karo sağlayıcısı (ücretli olabilir) ya da kendi karo sunucusu kararı gerekir; bu ayrı onay ister.
- **Yazdıkça adres önerisi yok:** OSM'nin Nominatim servisi otomatik tamamlamayı kurallarında yasaklar. Öneri kutusu bu yüzden yerel semt listesinden beslenir; hiçbir dış adres servisi çağrılmaz.

## 4. Konum ve adres gizliliği

- **Cihaz konumu** yalnız "Konumumu kullan" düğmesine basılınca istenir. İzin reddedilirse ya da alınamazsa anlaşılır bir ileti çıkar ve odak semt kutusuna gider.
- Konum tarayıcıda **2 ondalığa (~1 km)** yuvarlanır; sunucu da yeniden yuvarlar.
- Konum **adres çubuğuna yazılmaz** (yalnız `konum=cihaz`). Yuvarlanmış değer sekme kapanınca silinen `sessionStorage`'da durur; sunucuda saklanmaz ve günlüğe yazılmaz (günlüğe yalnız yol düşer, sorgu dizgisi düşmez).
- **Haritadaki noktalar** ilanın semtini gösterir: semt merkezi + küçük bir kaydırma, 2 ondalık. Eşya sahibinin adresi (`private_addresses`) arama kodunda hiç sorgulanmaz. Test bunu doğrular: beş farklı arama yanıtının hiçbirinde özel adres satırı, sahip kimliği, e-posta ya da 2 ondalıktan hassas koordinat yok.
- **Başlıktaki "Konum seç"** semt adı bu tarayıcıda (`localStorage`) saklanır. Arama yapıldığında yalnız semt adı sunucuya gider. Panel metni buna göre değiştirildi ("hiçbir yere gönderilmez" artık doğru değildi).
- **Uzaklık kuş uçuşudur** ve her yerde öyle yazılır. 1 km'nin altı "1 km'den yakın" olarak gösterilir; ~1 km yuvarlamayla "0 km" yanıltıcı olurdu.

## 5. Müsaitlik ve arama kuralları

- Tarih aralığı yarı açık: `[alış, iade)`. Onaylı ya da süren kiralamalarla veya sahibin kapattığı günlerle kesişen ilan elenir. Bekleyen talepler müsaitliği etkilemez (P08'de netleşecek).
- Kiralama süresi ilanın en az/en çok gün kuralına uymuyorsa ilan elenir.
- **Tarih seçilmezse müsaitlik iddiası yok:** kartta "Tarih seçince gösterilir" yazar.
- Tarihler Türkiye saatine göre; geçmiş tarih, tek taraflı tarih ve 365 günden uzun aralık reddedilir.
- **Uygunluk sıralaması:** başlıkta eşleşen kelime sayısı, sonra uzaklık, sonra ilan numarası. Türkçe harf ve ek farkları yok sayılır ("çadırı" ~ "cadir").
- **Anında rezervasyon** ve **puan** filtresi yok: altyapı ve gerçek değerlendirme verisi yok. Filtre penceresi bunu açıkça söyler. Sahte rozet, puan ya da güven işareti eklenmedi.

## 6. Favoriler

- **Hesapla:** Kalp düğmesi `PUT/DELETE /api/me/favorites/:id` çağırır (CSRF belirteciyle); arayüz hemen güncellenir, hata olursa geri alınır.
- **Girişsiz:** En çok 50 favori bu tarayıcıda (`localStorage`) **geçici** olarak durur. Favoriler görünümünde ve giriş sayfasında bu açıkça yazar.
- **Birleştirme:** Giriş yapıldıktan sonra Keşfet sayfası geçici favorileri `POST /api/me/favorites/merge` ile hesaba taşır ve tarayıcıdakini siler. Yayında olmayan ya da var olmayan ilanlar atlanır.
- Yayından kalkan ilan favori listesinden kendiliğinden düşer (kayıt silinmez).

## 7. Giriş ve hesap paneli

- `giris.html` P04'teki `POST /api/auth/login` ucunu kullanır. Hata iletisi hesabın var olup olmadığını söylemez. Yanlış parolada parola alanı temizlenir; çok denemede 429 iletisi çıkar.
- **Dönüş adresi (`?donus=`):** Yalnız aynı kökende, `.html` ile biten bir site sayfası olabilir (ör. `urunler.html?favoriler=1`). `https://…`, `//…`, `/\…`, `javascript:` ve `giris.html` reddedilir; bu durumda Keşfet'e gidilir. Açık yönlendirme yok.
- Kayıt ve parola sıfırlama ekranları P07'de. API uçları P04'ten beri hazır.
- "Hesabım" paneli oturumu panel ilk açıldığında sorar (her sayfa yüklemesinde değil). API'ye ulaşılamazsa (ör. yalnız statik sunucu) bunu söyler; bağlantılar yine çalışır.

## 8. Dayanıklılık

| Durum | Davranış |
|---|---|
| Leaflet yüklenemezse | Harita yerine ileti; liste, filtreler ve favoriler çalışır. |
| OSM karoları yüklenemezse | 4 karo hatasından sonra haritanın üstünde ileti; noktalar ve liste çalışır. |
| Arama API'si yanıt vermezse | "İlanlar yüklenemedi" kutusu ve "Yeniden dene" düğmesi. 400 ve 429 için ayrı iletiler. |
| Eski yanıt geç gelirse | İstek numarasıyla atılır; ekrandaki sonuç hep son aramanındır. |
| JavaScript yoksa | Arama formu GET ile çalışmaz ama sayfa bir `noscript` notu gösterir; ana sayfa formu doğrudan Keşfet adresine gider. |

## 9. Bilinen sınırlar

- **Semt listesi yaklaşık:** Koordinatlar elle girildi, resmî mahalle ya da sınır verisiyle doğrulanmadı. O gün yalnız İstanbul'da 28 kayıt vardı; 22 Aralık 2026'da Bandırma mahalleleriyle değiştirildi. Yayından önce resmî bir veri setiyle değiştirilmeli.
- **Uzaklık filtreleme bellekte yapılır:** Bütün yayındaki ilanlar SQL'den gelir, metin ve uzaklık süzmesi JS'te yapılır. 27 ilan için yeterli; büyük katalogda PostGIS ya da uzamsal dizin gerekir (P13).
- **Yoğun bölgede noktalar üst üste biner.** Kümeleme eklenmedi (yeni paket gerektirirdi).
- **Tarihsiz uygunluk sıralaması** semt seçilmezse ilan numarasına göre gelir.
- **Arama uç noktası herkese açık:** dakikada 240 istek sınırı var; sayfalama en çok 1000.
- **Haritada klavye:** Leaflet klavye kaydırması açık. Fiyat işaretleri klavye sırasına girmez; aynı bilgiler ve önizleme listedeki kartlarda var.
