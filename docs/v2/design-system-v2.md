# BendeVar 2.0: Tasarım sistemi v2 (P02, P03, P05, P06)

Bu belge `docs/design-system.md` dosyasını **değiştirmez**, onun üzerine eklenen v2 kararlarını tutar. Header ve footer için kanonik kaynak artık bu belgedir. Eski belgedeki § 11 (eski header/footer işaretlemesi) tarihî kayıt olarak kalır.

Onaylanan yön: P01, **Konsept A "Mahalledeki keşif" + B'nin cümle biçimli araması** (`prototypes/p01/a2/`).

## 1. Dosyalar

| Dosya | Görev | Yükleyen |
|---|---|---|
| `css/tokens.css` § 17 | v2 token eklemeleri (mevcut değerler değişmedi) | 6 sayfa |
| `css/v2.css` | Yerel fontlar, ızgara, düğmeler, header, açılır paneller, çekmece, footer | 6 sayfa (`style.css`'ten sonra) |
| `css/v2-home.css` | Ana sayfa bölümleri ve hareket | yalnız `index.html` |
| `css/v2-sayfa.css` | İç sayfalar: giriş, bölüm, not kutusu, kapanış çağrısı; Hakkımızda, Galeri, İletişim düzenleri (P03); giriş sayfası (P05) | `hakkimizda`, `galeri`, `iletisim`, `giris` |
| `js/v2.js` | Header durumu, çekmece, konum, arama, şerit, dizin önizlemesi, imza sekansı | 6 sayfa (`script.js`'ten sonra, `defer`) |
| `css/v2-arama.css` | Keşfet: arama formu, araç çubuğu, kartlar, harita, filtre ve önizleme pencereleri (P05) | yalnız `urunler.html` |
| `js/arama.js` | Keşfet araması, harita, favoriler (P05) | yalnız `urunler.html` |
| `js/giris.js` | Giriş formu ve güvenli dönüş (P05) | yalnız `giris.html` |
| `css/v2-ilan.css` | İlan sayfası: galeri, büyütme penceresi, içerik bölümleri, rezervasyon paneli, takvim, fiyat dökümü, pencereler, telefon alt çubuğu (P06) | yalnız `ilan.html` (`v2-arama.css` ve `v2-sayfa.css`'ten sonra) |
| `js/ilan.js` | İlan yükleme, galeri, harita, takvim, fiyat, talep, favori, paylaş, bildir (P06) | yalnız `ilan.html` |
| `js/v2-iletisim.js` | İletişim formu doğrulaması, `POST /api/contact` gönderimi ve başvuru numarası; konu bağlantıları (P03, P14) | yalnız `iletisim.html` |
| `assets/fonts/*.woff` | Plus Jakarta Sans ve Inter, Türkçe alt küme (OFL; lisanslar aynı klasörde) | `v2.css` |

`style.css` ve `script.js` korunur. `script.js`'te yalnız bir seçici değişti: aktif sayfa denetimi `.site-header` yerine `[data-site-header]` arar. P06'da bu denetim `ilan.html`'i muaf tutar (ilan sayfası menüde bir bağlantıya karşılık gelmez). Eski header/footer kuralları `style.css`'te duruyor ama artık hiçbir sayfa kullanmıyor; temizliği P12'ye bırakıldı.

## 2. Token eklemeleri (`tokens.css` § 17)

| Token | Değer | Kullanım |
|---|---|---|
| `--ease-strong-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Giriş, panel, basma |
| `--ease-strong-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Ekranda yer değiştirme (güneş, klip) |
| `--dur-press` | 120 ms | Basma geri bildirimi |
| `--dur-panel` | 280 ms | Çekmece, açılır panel |
| `--dur-editorial` | 600 ms | Sekans renk ve kare geçişleri |
| `--wrap-max` / `--wrap-pad` | 90rem / `clamp(1rem, 0.4rem + 3vw, 4rem)` | 12 kolonlu editoryal ızgara |
| `--v2-header-h` / `-sm` | 4.5rem / 4rem | Header yüksekliği |
| `--v2-drawer-w` | `min(22rem, 88vw)` | Mobil çekmece |
| `--v2-hero-tasma` | 2.75rem (mobilde 0) | Arama panelinin hero'dan taşma payı |

Renk eklenmedi. `--color-accent` (#09AE50) yalnız güneş noktası, odak halkası (koyu zeminde) ve aktif menü alt çizgisinde kullanılır; açık zeminde küçük metin olarak kullanılmaz.

## 3. Tipografi

- Başlık: Plus Jakarta Sans, yerel değişken font (200–800). Hero 42 → 116 px, iç sayfa h1 40 → 96 px, h2 32 → 68 px, h3 24 → 36 px, sekans saati 200 ağırlık. `--v2-fs-h1/h2/h3` ve `.v2-h2` P03'te `v2.css` › 9'a taşındı (değerler aynı).
- Gövde: Inter, yerel değişken font (400–700, `opsz` 14'e sabitlendi).
- Google Fonts bağlantısı altı sayfadan kaldırıldı: dış istek yok. Kaynak dosyalar `prototypes/p01/fonts/` (google/fonts deposu, OFL); `fontTools` ile Türkçe alt küme WOFF üretildi (48 KB + 68 KB).

## 4. Bileşenler

### Header
- Masaüstü: logo · Keşfet, Nasıl çalışır, Galeri, Hakkımızda, İletişim · Konum seç · Asistan · **Eşyanı kirala**. Oturum yoksa "Giriş yap", varsa "Mesajlar" ve "Hesabım" görünür (`js/oturum.js`, `html[data-oturum]`).
- Ana sayfada `data-uzerinde`: fotoğrafın üstünde saydam başlar. Gözcü arama panelinin üst kenarındadır; panel header'ın altına girince krem dolu zemine geçer. JS yoksa header hero ile birlikte kayar.
- Diğer sayfalarda `position: sticky`, krem zemin. Kaydırınca hafif gölge (`script.js` › `is-scrolled`).
- `aria-current="page"` sayfa başına bir kez: ana sayfada logo, `kirala.html`'de "Eşyanı kirala" düğmesi, diğerlerinde menü bağlantısı.
- < 1024 px: menü bağlantıları, "Giriş yap"/"Hesabım" ve "Eşyanı kirala" çekmeceye taşınır; header'da logo, konum ve "Menü" kalır. JS yoksa bağlantılar header'ın altında yatay şerit olur.

### Konum ve hesap panelleri (native `popover`)
- **Konum:** Semt yalnız bu tarayıcıda (`localStorage: bendevar-konum`) saklanır, hiçbir yere gönderilmez. Ana sayfa aramasının "semtin" alanını doldurur. JS yoksa form `index.html?konum=…#ilanlar` olarak GET gönderir.
- **Hesap:** Üyelik yok. Favoriler, mesajlar ve profilin gelecekteki yerini anlatır; sahte giriş yok.
- Escape, dış tıklama ve kapat düğmesi tarayıcının popover davranışıyla çalışır.

### Mobil çekmece (native `<dialog>`)
- `showModal()`: odak içeride kalır, arka plan etkisizdir, Escape kapatır. Açılışta odak "Menüyü kapat" düğmesindedir.
- Dış tıklama (`::backdrop`) kapatır. **Geri tuşu** sayfadan çıkmaz, çekmeceyi kapatır (`history.pushState`). Kapanınca odak "Menü" düğmesine döner.
- Konum veya Hesap seçilirse çekmece kapanır, panel açılır, odak panelin içine geçer.
- ≥ 1024 px'e geçilince kendiliğinden kapanır.

### Cümle biçiminde arama
"Bana bir [eşya] lazım, [semt] civarında, [alış] ile [iade] arasında. [Komşularda ara]"

- **Form:** Gerçek GET formu, alan adları `q`, `konum`, `alis` ve `iade`. Ölçütler URL'ye yazılır; paylaşılabilir ve geri tuşuyla geri gelir.
- **Erişilebilirlik:** Her alanın gizli `<label>`'ı var. Hata alt çizgisi `--color-error` rengindedir, `aria-invalid` ve canlı durum mesajı eşlik eder.
- **Kurallar:**
  - Dört alan da boşsa hata verilir.
  - Alış tarihi bugünden önce olamaz (Türkiye saati).
  - İade, alıştan en az bir gün sonra olmalı: [alış, iade) aralığı, en az bir gün.
- **Süzme:** Demo katalogda Türkçe karakterden bağımsız ve kök duyarlı eşleşme yapılır (`çadırı` ~ `cadir`). Konum ve tarih verisi olmadığı için bunlarla süzülmez; bu durum ekranda açıkça yazılır.

### Eşya kartı (yakındaki eşyalar)
- Bilinçli olarak tutarlı: 4:3 görsel, kategori, ad, tek satır açıklama ve "Günlük bedel belirlenmedi".
- Yatay şerit: kaydırma, kaydırma yakalama (scroll-snap) ve önceki/sonraki okları. Oklar yalnız taşma varsa görünür.
- Bölüm başında "Demo veri" etiketi bulunur. Boş sonuçta katalogdaki dokuz eşyanın adı ve "Aramayı temizle" önerilir.

### Footer
- Koyu `--color-deep` zemin; beş grup: marka ve slogan, Keşif, Eşya sahibi, Yardım, Yasal.
- Yasal metinler henüz yok; bu durum metinle belirtilir, bağlantı uydurulmaz.
- Doğrulanmış tek dış bağlantı Instagram `@bendevarclub`. Telefon, e-posta ve adres yazılmaz.

## 5. Ana sayfa akışı

| # | Bölüm | Zemin | Not |
|---|---|---|---|
| 1 | Hero + cümle araması | Koyu fotoğraf / video | `hero-desktop(-1600)/mobile.webp` LCP öğesi. ≥ 48em'de `assets/video/hero.webm|mp4` fotoğraftan sonra gelir (çapraz geçiş, döngü dikişinde karartma, sağ üstte "Videoyu duraklat" düğmesi); telefonda, azaltılmış harekette ve veri tasarrufunda yalnız fotoğraf. Videoda BONY izi var: kullanıcı 2026-12-10'da açılmasına karar verdi (`docs/v2/p12-motion-plani.md`). |
| 2 | Yakınındaki eşyalar | Açık | Demo katalog, URL ölçütleriyle süzülür |
| 3 | Sokakta neler var? (3 kategori) | Krem | Tipografik dizin + tek önizleme çerçevesi; ada tıklamak o eşyayı arar |
| 4 | Marka hikâyesi | Açık | `hikaye.webp`, tek klip açılımı |
| 5 | Nasıl çalışır | Gömülü | Kiralayan ve eşya sahibi iki ayrı numaralı akış |
| 6 | Güvenli kiralama | Açık | Dört ilke + "Bugünkü kapsam" (sigorta/güvence yok) |
| 7 | Bir cumartesi, mahallede | Krem → gece | İmza sekansı, galeri fotoğrafları |
| 8 | Sık sorulanlar + Eşyanı kirala | Açık | Native `<details>` |
| 9 | Footer | Koyu | |

## 6. Hareket tablosu

| Öğe | Tetik | Başlangıç → bitiş | Süre / eğri | Yedek (reduced motion, JS yok, destek yok) |
|---|---|---|---|---|
| Hero fotoğrafı | Yükleme | `scale(1.06)` → 1 | 700 ms, strong-out | Hareketsiz |
| Hero başlık satırları | Yükleme | `translateY(105%)` → 0, 70 ms arayla | 700 ms, strong-out | Hareketsiz, görünür |
| Hero parallaks | Kaydırma (`view-timeline`) | Fotoğraf `translateY(14%)`, metin `-10vh` | Kaydırmaya bağlı | `@supports` yoksa ya da azaltılmışsa yok |
| Header dolu zemin | Gözcü (IO) | Saydam → krem | 250 ms | JS yoksa hero ile kayar |
| Çekmece | Menü düğmesi | `translateX(100%)` → 0, perde opaklığı | 280 ms, strong-out | Azaltılmışsa anında |
| Konum/Hesap paneli | Düğme | `opacity 0, scale(.97)` → 1 | 180 ms, strong-out | Anında |
| Basma | `:active` | `scale(.97)` | 120 ms | Azaltılmışsa yok |
| Kart görseli | Hover (yalnız fare) | `scale(1.03)` | 250 ms | Dokunmatikte yok |
| Hikâye görseli klibi | Kaydırma (`view()`) | `inset(9% 12% 9% 0)` → 0 | Kaydırmaya bağlı | Tam görsel |
| Sekans güneşi | Aktif adım (IO) | Gün çizgisinde 06–24 | 600 ms, strong-in-out | Azaltılmışsa 200 ms |
| Sekans kareleri | Aktif adım | Opaklık + `scale(1.06)` → 1 | 600 / 700 ms | Azaltılmışsa yalnız opaklık, 200 ms |
| Gece dönüşü | 4. adım | Krem → `--color-deep` | 600 ms | JS yoksa liste krem kalır |
| SSS işareti | `<details>` açılışı | `+` → `×` (45°) | 250 ms | Anında |

Tek animasyon sistemi: CSS (geçiş, keyframe, `view()` / adlandırılmış `view-timeline`) ve IntersectionObserver. Kütüphane yok, kaydırma ele geçirilmez.

## 7. İç sayfalar (P03)

Üç sayfa aynı 12 kolonlu ızgarayı (header ile aynı 90rem) ve aynı başlık ölçeğini kullanır; kart şablonu tekrar edilmez, her sayfa kendi düzenini kurar. P02'deki "iç sayfa içeriği header'dan dar" sorunu bu üç sayfada kapandı (Ürünler ve Kirala sonraki aşamalarda).

### Ortak parçalar (`v2-sayfa.css` › 1)
- **Giriş** `.v2-giris`: büyük h1 (800, -0.04em) + giriş metni; `--gorselli` varyantında sağda dikey fotoğraf.
- **Bölüm** `.v2-bolum` (+ `--krem`, `--gomulu`): dikey ritim `--space-section`. Aynı düz zeminli iki bölüm üst üste gelirse ikincinin üst boşluğu sıfırlanır.
- **Not kutusu** `.v2-not` (+ `--uyari`): demo, konsept ve eksik bilgi uyarıları. Sol iç çizgi; gömülü zeminde ikincil metin rengi kullanılmaz (4.22:1).
- **Kapanış çağrısı** `.v2-cagri`: krem zemin, solda h2, sağda kısa metin + birincil düğme ve ikincil bağlantı.
- **SSS** `.v2-sss` artık `v2.css` › 9'da; ana sayfa ve İletişim aynı `<details>` listesini kullanır. `.v2-sss--gruplu`: solda yapışkan başlık + grup menüsü, sağda gruplar.

### Hakkımızda
Giriş (hikâye fotoğrafı, LCP, eager) → Sorun (rakamsız) → Neden mahallede (üç büyük sözcük) → Misyon/vizyon (iki büyük cümle) + değerler (tablo satırları) → İki taraf (gal01 + iki kısa anlatım) → Güven yaklaşımı ("Bugün" / "Gerçek kiralamadan önce") → Kapanış. Ekip ve rakam yok: `docs/v2/eksik-bilgiler.md`.

### Galeri: İlham ve keşif
- Rota `galeri.html` aynı; menü adı "Galeri" (P02'de onaylanan header) korunur, sayfa başlığı "İlham ve keşif".
- Girişte konsept görsel uyarısı ve altı sahneye atlama menüsü.
- Altı sahne, ≥ 1024 px'te altı farklı yerleşim: geniş (8 kolon), sağa yaslı 16:10, dikey 4:5 + aşağı kaymış 4:3 çifti, tam genişlik 21:9, ortalanmış 6 kolon. < 1024 px'te doğal akış (fotoğraf üstte, metin altta).
- Kırpım yalnız ızgarada (`--oran`, `--odak`); büyük görünüm (`gallery.js`, değişmedi) her zaman fotoğrafın tamamını gösterir.
- Her sahne: başlık, kısa metin, "Bu sahnedeki eşyaları ara" bağlantıları → `urunler.html?q=<eşya>` (P05'ten beri Keşfet araması).
- "Büyüt" işareti dokunmatikte de görünür; hover büyütmesi yalnız fare ile.

### İletişim ve yardım
- **Konular**: altı satırlık editoryal liste; her biri ilgili SSS grubuna ve forma (konu seçili gelir) bağlanır.
- **Form**: konu, ad, e-posta, mesaj (20–1000 karakter, sayaç). Doğrulama `kirala.html` deseniyle aynı: boş alan yalnız gönderimde, dolu alan çıkışta, hatalı alan her tuşta. Hata özeti odak alır.
- **Üç durum**: boş (başlangıç), hata (özet + alan hataları), başarılı demo ("Mesajın hazır, ama gönderilmedi" + Instagram yönlendirmesi + "Formu temizle").
- Gizlilik: `fetch`/`action`/depolama yok; JS yoksa düğme devre dışı kalır (GET ile kişisel veri adres çubuğuna düşmez).
- **Kanallar**: yalnız doğrulanmış Instagram; e-posta ve telefon "Henüz yayımlanmadı."
- **SSS**: Kiralama, Ödeme, Hasar ve iade, Hesap ve veriler, İlan verme. Cevaplar bugünkü gerçek durumu yazar; onaylanmamış politika yazılmaz.

### Hareket (P03)
| Öğe | Tetik | Değişim | Yedek |
|---|---|---|---|
| Hakkımızda giriş fotoğrafı | Yükleme | `scale(1.03)` → 1, 700 ms strong-out (yalnız transform: LCP gecikmez) | Azaltılmışsa yok |
| İki taraf fotoğrafı | Kaydırma `view()` | `inset(6%)` → 0 klip | Destek yoksa / azaltılmışsa tam görsel |
| Sahne fotoğrafı | Hover (yalnız fare) | `scale(1.03)` | Dokunmatikte ve azaltılmışsa yok |
| Büyük görünüm | Düğme | Mevcut `style.css` geçişi | Değişmedi |

## 8. Keşfet, giriş ve hesap paneli (P05)

Kararlar, harita kuralları ve gizlilik: `docs/v2/p05-arama.md`. Stiller: `css/v2-arama.css` (Keşfet), `css/v2-sayfa.css` (giriş), `css/v2.css` › 5 (hesap paneli). Betikler: `js/arama.js`, `js/giris.js`, `js/v2.js` › 4b.

### Keşfet düzeni (`urunler.html`)
- **Üst:** h1 + demo notu; altında yaprak köşeli arama formu (Ne lazım? · Nerede? + "Konumumu kullan" · Alış · İade · Ara). < 40em'de alanlar alt alta, tarihler yan yana.
- **Araç çubuğu:** kategori çipleri (`aria-pressed`), "Filtreler" (etkin filtre sayısı rozeti), "Favorilerim", sıralama. ≥ 40em'de header'ın altına yapışır. Telefonda üç satır tuttuğu için yapışmaz, sayfayla kayar. Çipler taşarsa kendi satırında yatay kayar.
- **Gövde:** ≥ 64em'de sonuçlar 1–7. kolonda, harita 8. kolondan sona, yapışkan. < 64em'de harita gizli; altta yüzen "Haritayı göster / Listeyi göster" düğmesi (`aria-pressed`).
- **Sonuç başlığı:** "İlanlar, <semt> çevresinde" + sayaç (`role="status"`) + kuş uçuşu notu. Yeni aramada odak başlığa gider.

### Bileşenler
- **Semt öneri kutusu** (`role="combobox"`, `aria-activedescendant`): ok tuşları gezinir, Enter seçer, Escape kapatır. Liste dışı yazı gönderimde uyarı verir.
- **İlan kartı** `.v2-kart`: 4:3 görsel (ilk 2 kart `fetchpriority=high`, gerisi tembel), "Demo ilan" etiketi, kategori, başlık (önizleme düğmesi; `::after` ile kartın tamamı tıklanır), "Semt, İlçe · uzaklık, kuş uçuşu", kondisyon · teslim, günlük fiyat. Tarih seçildiyse "Seçtiğin günlerde müsait". Güven rozeti ve puan yok.
- **Favori düğmesi** `.v2-favori`: kart bağlantısından ayrı, 44 px. Adı sabit ("Favori: <ilan>"), durumu `aria-pressed` söyler.
- **Durumlar:** yüklenirken iskelet kartlar; boş sonuç kutusu (ipuçları + "Uzaklığı 25 km yap" / "Bütün ölçütleri temizle"); hata kutusu ("Yeniden dene"); sayfalama (Önceki · sayfa numaraları · Sonraki, `aria-current="page"`).
- **Filtre penceresi** `<dialog>`: uzaklık (radyo; konum yoksa kapalı), günlük fiyat en az/en çok, kondisyon, teslim. Altta "Filtreleri temizle" · "Uygula". < 40em'de alttan açılan sayfa.
- **Önizleme penceresi:** `urun-dialog` sınıflarını kullanır. Görsel, olgu listesi (günlük, depozito, kondisyon, süre, teslim, müsaitlik), açıklama. İlan sayfası P06'da.
- **Harita:** Leaflet. Fiyat işaretleri (`.v2-pin`) kartın üzerine gelince ya da kart odaklanınca vurgulanır (`.v2-pin--vurgu`). Merkez noktası `.v2-merkez`, yarıçap dairesi `.v2-yaricap` (kesikli). Hata iletisi haritanın üstünde, gizlilik notu altında. Kutu boyu değişince harita yeniden ölçülür ve sonuçlara yeniden sığar.

### Giriş sayfası (`giris.html`)
- `.v2-giris` başlığı + `.v2-yaz` iki kolon: solda not (yeni hesap henüz yok, demo hesaplar README'de) ve geçici favori açıklaması, sağda form (en çok 32rem).
- Parola alanında "Göster / Gizle" (`aria-pressed`). Alan hataları `.v2-alan__hata`; sunucu hatası `.v2-form__ozet` içinde, `role="alert"`, odak alır.
- JS yoksa "Giriş yap" düğmesi kapalı kalır ve bir not görünür.

### Hesap paneli (`popover`, 7 sayfada aynı)
- Girişsiz: "Hesabın · Giriş yap · Favorilerim". Girişli: "Merhaba, <ad> · Favorilerim · Çıkış yap".
- Satırlar tam genişlik, 44 px. Oturum panel ilk açılışta sorulur; API yoksa panel bunu söyler.

### Hareket (P05)
| Öğe | Tetik | Değişim | Yedek |
|---|---|---|---|
| Filtre penceresi | Açılış | Opaklık + `translateY(0.75rem) scale(0.98)` → 0, 220 ms strong-out | Azaltılmışsa anında |
| İskelet kart | Yükleme | Opaklık 1 ↔ 0.55, 1.2 s | Azaltılmışsa sabit |
| Harita | Sonuç değişimi | `fitBounds` kaydırması | Azaltılmışsa animasyonsuz |
| Kart görseli, çip, favori, işaret | Hover / basılı | Kısa geçiş | Azaltılmışsa geçiş yok |

## 9. İlan sayfası (P06)

Kararlar ve kurallar: `docs/v2/p06-ilan.md`. Stiller `css/v2-ilan.css`, betik `js/ilan.js`. Kart, rozet, düğme, not kutusu ve form alanı mevcut bileşenlerden gelir; yeni token eklenmedi.

### Düzen (`ilan.html?id=N`)
- **Üst:** sayfa yolu (Keşfet › kategori › ilan), demo etiketi + kategori, h1, "semt · yaklaşık konum". Sağda eylemler: Paylaş, Favori (`aria-pressed`), Bildir. Altında `role="status"` eylem iletisi.
- **≥ 64em:** 12 kolonlu ızgara. Galeri ve içerik 1–7. kolon; rezervasyon paneli 9. kolondan sona, iki satıra yayılır ve header'ın altına yapışır. Panel en çok ekran boyu kadar uzar, taşarsa kendi içinde kayar (1440×900'de tarih seçili panel iç kaydırmasız sığar).
- **< 64em:** tek kolon; sıra galeri → panel → içerik (tarih ve fiyat erken görünsün). Telefon alt çubuğu açılır.
- **< 48em:** ana görsel kenardan kenara, köşesiz; küçük resimler 5rem; harita 14rem.
- Yükleme sırasında `main` en az ekran boyundadır; altbilgi ilk ekranda görünüp içerik gelince itilmez (CLS ≈ 0).

### Bileşenler
- **Galeri** `.v2-galeri`: 4:3 ana görsel düğmesi (büyütme açar, "Büyüt" etiketi), altında görsel notu ve küçük resim şeridi (`aria-pressed`, 6rem). İkinci görsel konsept görseli olarak etiketlidir.
- **Büyütme penceresi** `.v2-isik` (`<dialog>`, tam ekran): başlık + "1 / 2" sayacı, "Yakınlaştır" (`aria-pressed`; yakınken görsel gerçek boyutunda kaydırılır), önceki/sonraki (ok tuşları da), görsel notu.
- **Olgular** `.v2-olgular` (`<dl>`): günlük, depozito, kondisyon, kiralama süresi, teslim.
- **İçerik bölümleri** `.v2-ilan__bolum`: h2 + metin; aralarda ince çizgi. Teslim seçenekleri ve "Henüz değerlendirme yok" `.v2-not` kutusunda.
- **Yaklaşık konum:** Leaflet, 700 m yarıçaplı kesikli daire, nokta yok, yakınlaştırma 11–15. Karo hatasında üstte ileti.
- **Eşya sahibi:** baş harfli yuvarlak (fotoğraf yok), ad + "Demo üye", semt, üyelik ayı, ilan sayısı, değerlendirme sayısı ve "Kimlik doğrulaması ve mesajlaşma henüz yok" notu. Güven rozeti yok.
- **Rezervasyon paneli** `.v2-rez__kutu` (yaprak köşe, yüksek gölge): günlük fiyat (1.75rem), depozito satırı (döküm görünürken gizlenir), iki tarih alanı (< 22.5em'de alt alta), ipucu ("1–7 gün kiralanabilir." / seçili aralık), takvim, hata (`role="alert"`), döküm, durum, gönder düğmesi ya da "Giriş yap ve talep gönder" bağlantısı, kısa koşul notu, "Bu ilan için taleplerin" listesi.
- **Takvim** `.v2-takvim`: ay başlığı + önceki/sonraki, `table role="grid"`, gün düğmeleri `.v2-gun` (2rem yükseklik, en çok 2.5rem genişlik). Durumlar: `--bas`/`--bit` dolu yeşil daire, `--ara` açık yeşil, `--kapali` çizgili + üstü çizili, `--disari` soluk, `--bugun` ince halka. Altta işaret anahtarı.
- **Fiyat dökümü** `.v2-dokum`: `<dl>` satırları (günlük × gün, indirim varsa, hizmet bedeli), kalın çizgiyle "Kira toplamı", altında depozito cümlesi. Başlık yalnız ekran okuyucuya.
- **Talep satırı** `.v2-talep`: tarih aralığı, durum etiketi (Yanıt bekliyor / Onaylandı / Geri çekildi), talep no · gün · kira, açıklama, "Talebi geri çek".
- **Pencereler** `.v2-pencere` (`<dialog>`, ortada; telefonda alttan): başlık + kapat, kayan gövde, sağa yaslı alt düğmeler. Talep onayı (döküm + bütün koşullar + Vazgeç / Talebi gönder) ve Bildir (neden radyoları, açıklama, giriş ya da tamam durumları).
- **Telefon alt çubuğu** `.v2-alt-cubuk`: sabit, altta; fiyat (tarih seçiliyse "₺X" + "N gün toplamı", dar ekranda alt alta) ve "Tarih seç" / "Talebi gözden geçir". Panel %15 göründüğünde gizlenir; açıkken altbilgiye 5rem boşluk eklenir.
- **Durum kutusu** `.v2-ilan__durum`: 404 / 410 / bağlantı hatası; h1 odak alır, Keşfet bağlantısı, gerekirse "Yeniden dene".

### Keşfet'e eklenenler (P06)
- Kart başlığı `a.v2-kart__ac` artık ilan sayfasına gider (seçili tarihlerle). Önizleme ayrı "Hızlı bak" düğmesinde (`.v2-kart__hizli`, kart altında, hap biçimli).
- Harita kartında "İlanı aç" bağlantısı + "Hızlı bak"; önizleme penceresinin sonunda "İlan sayfasını aç".

### Hareket (P06)
| Öğe | Tetik | Değişim | Yedek |
|---|---|---|---|
| Talep onayı, Bildir penceresi | Açılış | Opaklık + `translateY(0.75rem) scale(0.98)` → 0, `--dur-normal` strong-out | Azaltılmışsa anında |
| İskelet | Yükleme | Opaklık 1 ↔ 0.55, 1.2 s | Azaltılmışsa sabit |
| Eylem düğmeleri, küçük resimler | Hover / basılı | Kısa renk ve gölge geçişi | Azaltılmışsa geçiş yok |
| Sayfa kaydırma (alt çubuk → panel) | Tıklama | Yumuşak kaydırma | Azaltılmışsa anında |

Takvim, döküm ve talep listesi değişimleri animasyonsuzdur: sık kullanılan, bilgi taşıyan öğeler.

## 10. Hesap, eşya sahibi paneli ve ilan sihirbazı (P07)

Kararlar: `docs/v2/p07-hesap.md`. Stiller `css/v2-hesap.css` (v2.css ve v2-sayfa.css'ten sonra), ortak betik `js/bv-api.js` (`window.BV`: API, CSRF, biçimler, güvenli `el()`, durum rozeti, ay takvimi, kapalı gün yöneticisi, bağlam geçişi). Yeni token yok; alanlar, notlar ve düğmeler mevcut bileşenlerden. Hesap sayfaları `noindex`.

### Çalışma alanı düzeni (`hesap.html`, `panel.html`, `kirala.html`)
- Pazarlama sayfalarından sakin ve yoğun: h1 (2–3rem), altında tek satır açıklama, ince çizgi. Sağda **bağlam geçişi** `.v2-baglam` (hap biçimli iki bağlantı; etkin olan koyu zemin, `aria-current="page"`).
- **≥ 64em:** 14rem yapışkan bölüm menüsü `.v2-bolumler` + içerik. Etkin bölüm açık yeşil zemin ve solda 3px çizgi (`aria-current="true"`); sayı rozeti koyu hap; sonraki aşama bölümlerinde soluk "yakında".
- **< 64em:** menü header'ın altında yapışan yatay şerit (hap biçimli çipler); etkin çip koyu ve şeritte görünür tutulur.
- Bölümler `#bölüm` ile açılır, JS yoksa alt alta görünür. Bölüm değişince odak bölüm başlığına (h2) gider.
- Veri gelene kadar alan en az ekran boyundadır (altbilgi itilmez; ölçülen CLS: sihirbaz 0,001, panel 0,075).

### Bileşenler
- **Durum rozeti** `.v2-rozet--<durum>`: nokta + ad (renk tek başına bilgi taşımaz). Yayında/onaylı yeşil, inceleme/bekleyen amber, reddedildi/askıda/iptal kırmızı, duraklatıldı mavi, taslak/arşiv gri.
- **İlan satırı** `.v2-ilan-satir`: kapak (4:3, 6.5rem), rozet, başlık, kategori · ücret · semt · fotoğraf sayısı, talep sayısı bağlantısı, gerekçe kutusu (inceleme nedeni / ret gerekçesi), sağda sade düğmeler `.v2-mini` (ana: yeşil; tehlike: kırmızı yazı). Telefonda düğmeler alta iner. Görselsiz çeşidi `--metin` (adres, kapalı aralık, teslim listesi).
- **Süzgeç çipleri** `.v2-cipler` (`aria-pressed`, "Durum (n)"); yalnız ilanı olan durumlar görünür.
- **Sayı kartları** `.v2-sayilar` (`<dl>`, büyük rakam + bağlantılı etiket).
- **Tablo** `.v2-tablo` kendi kabında yatay kayar (`.v2-tablo-kap`); sayılar sağa yaslı, tabular.
- **Boş durum** `.v2-bos` (kesikli çerçeve, başlık, ne yapılacağı, tek eylem) ve **sonraki aşama** etiketi `.v2-sonraki` ("Sonraki aşama: P10").
- **Onay penceresi** `.v2-onay-pencere` (`<dialog>`): arşivle, sil (kalıcı olduğu yazar), incelemeden çek; "Vazgeç" varsayılan odak.

### İlan sihirbazı
- **Adım çizgisi** `.v2-adimlar` (6 sütun): üst kenar çizgisi + "N · tamam/eksik" + ad. Tamam yeşil, eksik amber yazı, şu anki koyu çizgi (`aria-current="step"`). Her düğmenin erişilebilir adı durumu söyler. **< 48em:** yalnız numara ve ✓ / !.
- **Form kartı** `.v2-sihirbaz__form` + sağda (≥ 64em) yapışkan **kart önizlemesi** (aramadaki kart gibi); telefonda formun altında.
- **Alt çubuk** `.v2-sihirbaz__alt` formun altına yapışır: Geri · kayıt durumu (`role="status"`: "Kaydedildi · 14:32", hata kırmızı) · Devam / Yayınla. Telefonda durum üstte tek satır, iki düğme yan yana (çubuk ≈ 95px).
- **Durum kartları** `.v2-kartsecim` (radyo kartlar, seçili yeşil kenar + açık yeşil zemin).
- **Fotoğraf** `.v2-yukle` (kesikli alan, "Fotoğraf seç" düğmesi, sürükle-bırak, kurallar) ve `.v2-foto` listesi (küçük resim, "Kapak fotoğrafı"/"N. fotoğraf", Öne al / Geriye al / Kaldır, açıklama alanı).
- **Kazanç tahmini** `.v2-tahmin`: 1/3/7 gün × kiracı öder / komisyon / sana kalır, altında "Tahmindir" notu.
- **Ay takvimi** `.v2-ay` (3 ay, Pazartesi başlar): kapalı gün koyu, onaylı kiralama yeşil, bekleyen talep amber çizgili; geçmiş soluk. Her gün hücresinin erişilebilir adı durumunu söyler; altında işaret anahtarı `.v2-lejant`. Kapatma formu `.v2-blok-form` (ilk gün, son gün, neden, not).
- **Son önizleme** `.v2-son-onizleme`: fotoğraflar (kapak büyük) + bilgi listesi; üstte eksikler listesi, her eksik ilgili adıma götüren düğme.

### Hareket (P07)
Yeni animasyon yok. Bağlam geçişi, çipler, sade düğmeler ve yükleme alanında kısa renk geçişi (`--dur-micro`); azaltılmış harekette geçiş yok. Bölüm ve adım değişimi anında (sık kullanılan çalışma ekranı); adım değişince sayfa sihirbazın başına kayar (azaltılmışsa anında).

## 11. Kiralama ayrıntısı (P08)

Kararlar: `docs/v2/p08-kiralama.md`. Stiller `css/v2-hesap.css` › 9 (`.v2-kira*`), betik `js/kiralama.js`. Yeni token yok; kart, not, alan, rozet, `.v2-mini` ve `.v2-onay-pencere` P07'den. Sayfa `noindex`.

### Düzen (`kiralama.html?id=N`)
- Üstte geri bağlantısı (rolüne göre "Kiralamalarım" / "Gelen talepler"), h1 ilan adı, tarih · gün · karşı taraf, sağda durum rozeti.
- **İlerleme çubuğu** `.v2-kira__adimlar` (`<ol>`, 7 adım: Talep, Onay, Ödeme (TEST), Teslim, Kirada, İade, Tamamlandı). Üst kenar çizgisi + ad + durum yazısı (tamamlandı / şu an / sırada / burada durdu). Tamam yeşil, şu an koyu çizgi ve kalın ad (`aria-current="step"`), iptal/ret/süre dolumu kırmızı "durdu". **< 48em** dört, **< 25em** üç sütun; durum yazısı hep görünür (renk tek başına bilgi taşımaz).
- **≥ 64em:** ana sütun + 21rem yapışkan yan sütun (Özet, Buluşma, Kurallar, Destek). Altında tek sütun.
- Veri gelene kadar ana alan ekran boyundadır ve başlık/özet gizlidir (uzun ilan adı iki satıra indiğinde kayma olmasın; ölçülen CLS 0,0006, Lighthouse mobil CLS geçer).

### Bileşenler
- **Sıradaki adım** `.v2-kira__simdi`: solda 4px yeşil çizgili kart; başlık ne beklendiğini söyler ("Talebi yanıtla", "Onaylandı: ödeme adımı", "Eşyayı teslim aldın mı?", "Karşı tarafın onayı bekleniyor"). İçinde tek birincil eylem, yanında ikincil (iptal), altında `role="status"` sonuç satırı. Eylemden sonra odak bu başlığa döner.
- **Onay formu** (sahip): teslim ve iade saati (`type="time"`), buluşma notu (≤ 300, "telefon yazma" ipucu), Onayla / Reddet.
- **Ödeme adımı** (P09): "Ödemeye geç (TEST)" bağlantısı `odeme.html`'e gider; son deneme başarısızsa amber not. Demo atlama kaldırıldı.
- **Erken iade** `.v2-kira__erken` (`<details>`): iade günü gelmeden iade onayı kapalı bölümde; özet satırı ≥ 44px, tarayıcının aç/kapa işareti görünür.
- **Onay kartları** `.v2-kira__onaylar`: Teslim / İade, her biri iki taraf × "Onayladı · saat" / "Bekleniyor"; ikisi tamamsa başlıkta "· tamam".
- **Fotoğraf kanıtı** `.v2-kira__kanitlar` (4:3 küçük resim ızgarası; aşama · kim · saat) + P07 yükleme alanı.
- **Hasar bildirimi**: açık/geri çekildi rozeti, aşama, bildiren, metin; bildirene "Bildirimi geri çek". Üstte "Otomatik bedel kesilmez" notu.
- **Tarihçe** `.v2-kira__tarihce`: en yeni üstte; nokta + olay + aktör + gerekçe + saat.
- **Onay penceresi**: ret (gerekçe isteğe bağlı), geri çekme, iptal (sahip için gerekçe zorunlu; kiracıya ücretsiz/geç iptal bilgisi). Açılınca odak gerekçe alanında; alan yoksa "Vazgeç"te.
- **Panel tablosu**: durum, son yanıt saati ve eylem aynı hücrede (`.v2-tablo__durum`); birincil düğme yalnız sahibi bekleyen adımda ("Yanıtla", "Adımı tamamla"), diğerlerinde "Aç".

### Hareket (P08)
Yeni animasyon yok. Adım değişimi anında (sık kullanılan iş ekranı); diyaloglar P07 penceresiyle aynı.

## 12. Ödeme ekranları (P09)

Kararlar: `docs/v2/p09-odeme.md`. Stiller `css/v2-hesap.css` › "ÖDEME" (`.v2-odeme*`) ve `css/odeme-test.css` (`.sim*`); betikler `js/odeme.js`, `js/odeme-test.js`. Yeni token yok. İki sayfa da `noindex`.

### Ödeme sayfası (`odeme.html?kiralama=N[&amac=depozito]`)
- Kiralama sayfasının düzeni: ana sütun + 21rem yan sütun (Kiralama özeti, "Kart bilgin nerede girilir?"). Başlığın altında her zaman amber **TEST notu** ("gerçek ödeme alınmaz").
- **Adım kutusu** (`.v2-kira__simdi`): başlık durumu söyler ("Ödemeyi tamamla", "Bankanın yanıtı bekleniyor", "Ödeme alındı (TEST), kiralama kesinleşti", "Depozito blokesi henüz alınmıyor"). İçinde tutar özeti `.v2-odeme__toplam` (şimdi ödenecek / kartında bloke, çekilmez), hold geri sayımı (30 sn'de bir yazılır, canlı bölge değildir), tek birincil düğme "Güvenli ödeme sayfasına git (TEST)". Dönüşte odak bu başlığa gelir; sonuç `role="status"` satırında.
- **Döküm** `.v2-odeme__dokum`: günlük × gün, indirim, hizmet bedeli, toplam (üst çizgi, kalın); depozito ayrı satırda "ayrı; çekilmez, bloke edilir". Rakamlar `tabular-nums`, sağa hizalı.
- **Depozito** ve **İptal ve iade** bölümleri düz metin; ücretsiz iptal süresi geçmişse ilk madde kalın uyarıya döner.
- Dar ekranda (< 25em) tutar satırları kırılır; düğme metni sarar (320 px'te yatay taşma yok).

### TEST ödeme sayfası (`odeme-test.html?token=…`)
- Kasıtlı olarak BendeVar arayüzünden farklı: marka yeşili ve site başlığı yok, bilgi mavisi (`--color-info`) üst çizgili tek kart, üstte çizgili amber **TEST bandı**. Gerçek ödeme sayfası sanılmasın diye.
- Kart alanı yok; senaryolar ≥ 44px radyo satırları, seçili satır mavi çerçeve. "Sonucu gönder ve mağazaya dön".
- Oturum kapalı ya da sağlayıcı kapalıysa tek açıklama + "Kiralamalarına dön".

### Kiralama ayrıntısındaki eklemeler
- Yan sütunda **Ödeme (TEST)** kutusu `.v2-odeme__liste`: ödenen, iadeler (−), depozito durumu, sahibe payı ve durumu; altında bloke bitişi ve aktarım tarihi.
- Hasar bölümünde **kesinti teklifi** kartı (tutar, gerekçe, durum, son yanıt saati); kiracıya "Kabul et" / "Kabul etmiyorum" (onay penceresiyle), sahibe tutar (TL) + gerekçe formu.
- İptal penceresi iade kuralını tutarla söyler (tam / %50).

### Hareket (P09)
Yeni animasyon yok. Ödeme sayfasından TEST sayfasına ve geri dönüş tam sayfa yönlendirmedir.

## 13. Mesajlar, destek, ekip kuyruğu ve güven rehberi (P10)

Kurallar: `docs/v2/p10-iletisim.md`. Stiller `css/v2-mesaj.css` (mesajlar, destek, ekip kuyruğu, değerlendirme) ve `css/v2-rehber.css` (güven rehberi); betikler `js/mesajlar.js`, `js/destek.js`, `js/yonetim.js`, `js/bildir.js`. Yeni tasarım token'ı yok. Tek yerel değişken `--v2-ikincil-zeminde`: renkli zemin (`--color-primary-tint`, `--color-surface-sunken`) üstündeki ikincil metin için `--color-text-muted`'ın ana metne doğru koyulaştırılmış karışımı. `--color-text-muted` bu zeminlerde 4.22–4.26:1'de kalıyordu (Lighthouse bulgusu); karışım ≥ 6:1.

### Mesajlar (`mesajlar.html[?konusma=N | ?kiralama=N]`)
- **Düzen:** iki sütun. Solda 20rem konuşma listesi, sağda akış kartı. ≤ 47.9375em'de tek görünüm: liste ya da akış (`.v2-mesaj--akista`), akışın üstünde "Konuşmalar" geri bağlantısı.
- **Liste satırı:**
  - kişi adı + rol, ilan başlığı, son mesaj önizlemesi ("Sen: …", "Fotoğraf", "Mesaj gizlendi"), zaman;
  - okunmamış sayısı yeşil sayaç;
  - seçili satır `--color-primary-tint` zemin ve 3px sol çizgi (`aria-current="true"`).
- **Akış başlığı:** kişi, rol · ilan · tarih aralığı · durum rozeti. Altında "Kiralamayı aç", "Kişiyi bildir" ve kırmızı metinli "Engelle" düğmeleri.
- **Kesinleşmemiş kiralama notu:** sol çizgili not kutusu, "telefon, e-posta ve IBAN otomatik gizlenir".
- **Balonlar:**
  - karşı tarafın balonu solda, `--color-surface-sunken`;
  - kendi mesajın sağda, `--color-primary-tint` (sayfadaki tek vurgu);
  - gizlenen mesaj kesik çerçeveli, italik açıklama;
  - balon altında saat ve "İletişim bilgisi gizlendi";
  - gün ayırıcı ortada hap biçiminde.
- **Yazma alanı:**
  - etiketli `textarea` ve 0/2000 sayaç;
  - ipucu: "Ctrl + Enter ile gönder. Kimlik, kart ya da parola bilgisi yazma.";
  - "Fotoğraf ekle" (gizli dosya girdisi + görünür etiket) ve birincil "Gönder".

  Konuşma kapalıysa ya da engel varsa form gizlenir ve nedeni yazar.
- **Pencereler:** "Engelle" ve "Bildir" yerel `<dialog>`. Odak açılışta ilk seçeneğe gider, kapanınca açan düğmeye döner.

### Destek (`destek.html[?talep=N][&kiralama=N]`)
- **Üst bölüm:** başlık ve amber not: "Hayati tehlike ya da suç varsa önce 112'yi ara".
- **Düzen:** ana sütun ve yan sütun.
  - Ana sütun: "Taleplerim" kartları (durum rozeti, kategori · #no, başlık bağlantısı, son güncelleme · ileti sayısı) ya da talep ayrıntısı.
  - Yan sütun: "Yeni talep" formu (konu türü, ilgili kiralama `optgroup`'larla "Kiraladıklarım" / "İlanlarıma gelenler", başlık, açıklama) ve güven rehberi bağlantıları.
- **Geçmiş** (`.v2-gecmis`): sıralı kartlar. Ekip yanıtı `--color-primary-tint` zeminli ve yeşil çerçeveli (`.v2-gecmis--ekip`), yazar "BendeVar destek".
- **Durum rozetleri:**
  - Açık ve İnceleniyor (şikâyet): amber;
  - Yanıtını bekliyor ve İnceleniyor (talep): mavi;
  - Çözüldü: yeşil;
  - Kapandı: gri.

  Öncelik rozetleri (ekipte): Acil kırmızı, Yüksek amber, Normal/Düşük gri. Renk tek başına bilgi taşımaz; her rozette metin var.
- **Doğrulama:** form hataları alanın altında. Odak ilk hatalı alana gider.

### Ekip kuyruğu (`yonetim.html#talepler | #sikayetler`)
- **Sekmeler:** iki sekme bağlantısı (`.v2-sekmeler`, `aria-current="page"`). Yetkisiz kullanıcıya yalnız "Bu sayfaya erişimin yok".
- **Talepler:**
  - tablo (Talep, Kullanıcı, Öncelik, Durum, İlk yanıt hedefi, Güncelleme), dar ekranda kendi kabında yatay kayar;
  - sağda seçili talep: geçmiş, yanıt + "yanıttan sonra durum", öncelik seçimi, Üstlen, Kapat;
  - ekip görünümünde durum adı "Kullanıcıyı bekliyor".
- **Şikâyetler:**
  - kartlar: durum, hedef · neden · #no · tarih;
  - bildirilen / bildiren; bildirilen içerik alıntı kutusunda (`.v2-alinti`);
  - karar notu alanı;
  - "İncelemeye al", "Haklı bul ve gizle" (tehlike stili), "Haklı bul", "Reddet".

  İlan bildirimleri ayrı listede.

### Değerlendirme (kiralama ayrıntısı)
- Kiralama sayfasının ana sütununda "Değerlendirme" bölümü.
- **Puan:** 5 radyo düğmesi hap biçiminde (`.v2-yildizlar`). Her biri "4 · İyi" gibi metinle; yıldız simgesi yok, puan sayıyla okunur.
- **Formun altında:** yorum alanı ve görünürlük açıklaması.
- **Yayımlanınca kendi kartın:** puan, metin, "Yayımlandı · düzenlendi". 48 saat içinde "Düzenle", her zaman "Kaldır" (onay penceresi).
- **Karşı tarafın değerlendirmesi:** ayrı kart.
- **Yan sütun:** "Mesajlar" kutusu (okunmamış sayısı, "Mesajları aç", gizleme notu, "Kişiyi bildir"). Özet listesinde karşı tarafın aldığı puan.

### Güven rehberi (`guven.html`)
- **Düzen:** uzun okuma sayfası. Solda yapışkan "Bu sayfada" içindekiler (≥ 44px satırlar), sağda en çok 68ch okuma sütunu. 64em altında içindekiler üstte, ızgara hâlinde.
- **İçerik:** başta amber "Taslak kurallar" notu. Güvenli teslim numaralı adımlar (gerçek bir sıra); diğer bölümler madde listesi. Sonda "Bir sorun mu var?" kutusu.

### Hareket (P10)
Yeni animasyon yok. Pencereler mevcut `<dialog>` davranışını kullanır; mesaj akışı yeni mesajda kaydırmayı yalnız kullanıcı en alttaysa yapar.

## 14. Yönetim alanı (P11)

Dosyalar: `css/v2-yonetim.css`, `js/yonetim.js` (çekirdek, `window.BVY`), `js/yonetim-kayitlar.js`, `js/yonetim-analitik.js`.

- **Düzen:** ≥ 64em'de solda yapışkan, gruplu gezinme (Genel, Müşteriler, Kiralamalar, Hizmet, Pazarlama ve analitik, Güvenlik); altında yatay kayan sekme şeridi. Rolün göremediği bağlantılar ve boş gruplar gizlenir.
- **Bileşenler:**
  - Süzgeç formu (`[data-filtre]`): etiketli alanlar, tek "Ara" düğmesi; sonuç sayısı `role="status"`.
  - Tablo (`BVY.tablo`): kendi kabında kayar (`role="region"`, odaklanabilir), ilk hücre satır başlığı, kayıt adı düğme olarak ayrıntıyı açar. Boş durumda ne yapılacağını söyleyen kesik çerçeveli kutu.
  - Ayrıntı penceresi: tek `<dialog class="v2-yonetim-detay">`, sabit başlık + kayan gövde; 48em altında tam ekran. Pencere içinde her öğe tek sütundur (sayfa ızgara kuralları geçersiz).
  - Form (`BVY.form`): alan altı ipucu ve hata, ilk hatalı alana odak, tehlikeli işlemde kırmızı çerçeveli ikincil düğme ("Askıya al"). Sonuç pencere başındaki durum şeridinde.
  - Kuyruk kartları (Genel bakış): sayı + tek bağlantı; sıfırsa "Bekleyen yok".
- **Analitik:**
  - KPI kartı: ad, değer, önceki döneme göre ok + kelime + yüzde. İyi yön yeşil, kötü yön kırmızı (açık talep ve çözüm süresinde artış kötü); renk tek başına anlam taşımaz. Payda sıfırsa "Hesaplanamaz" ve nedeni.
  - Grafik renkleri: tek seri `--grafik-1: #08783B` (marka yeşili); ikinci seri `--grafik-2: #7A5CC8`. Palet dataviz doğrulayıcısından açık zeminde geçti (CVD, kroma, kontrast).
  - İşaretler: ≤ 24px sütun, 4px yuvarlak uç, 2px çizgi, %10 alan dolgusu, ince ızgara. Seçici etiket (son değer, en yüksek). 2 seride lejant. Her grafiğin "Tablo olarak gör" açılır tablosu.
  - Etkileşim: ay bandı ve kategori çubuğu klavyeyle odaklanır, ipucu gösterir, tıklanınca ayrıntı listesine iner. Yeniden yüklemede eski çerçeve soluklaşır (`.v2-soluk`).
  - Sentetik kaynakta kaynak adı, "üretim kayıtlarıyla karışmaz" ve komisyon kuralı (%10, Ders 11) yazan uyarı notu (`role="note"`).
- **Erişilebilirlik:** `forced-colors` altında çubuk ve çizgiler sistem renkleriyle çizilir; `prefers-reduced-motion` geçişleri kapatır. Site yalnız açık temadır.

### Hareket (P11)
Yeni animasyon yok; yalnız soluklaşma (opaklık) geçişi, hareket azaltıldığında kapalı.

## 15. Son tasarım ve hareket turu (P12)

Ayrıntı ve gerekçe: `docs/v2/p12-motion-plani.md` › 4.

- **İmza sekansı:** güneş kaydırmaya bağlı sürekli ilerler (`.gunes-surekli`, `--saat-surekli`); kareler, dev saat ve akşam rengi adım adım kalır. Yalnız ≥ 64em ve hareket serbestken.
- **Nasıl çalışır:** adımları bağlayan çizgi CSS kaydırma zaman çizelgesiyle çizilir (`@supports (animation-timeline: view())`).
- **SSS:** `::details-content` + `interpolate-size` ile 240 ms yükseklik açılımı; desteklenmezse anında.
- **Sayfa geçişi:** `@view-transition { navigation: auto; }`, kök çapraz geçiş 180 ms; yalnız `prefers-reduced-motion: no-preference`.
- **Metin:** ana sayfa, İletişim SSS, Keşfet filtresi ve ilan sayfasındaki "sonraki aşamada / yakında" metinleri sitenin bugünkü demo kapsamına göre yeniden yazıldı (TEST ödemesi, hesap açma, ilan verme, depozito blokesi, %12 demo komisyonu).
- Sık kullanılan çalışma ekranlarına (panel, sihirbaz, hesap, yönetim) yeni hareket eklenmedi.

## Asistan girişi (P17)

Başlıkta konum ile Hesabım arasında `.v2-arac--asistan` bağlantısı (`asistan.html`, `data-asistan-ac`), çekmecede ve altlıkta metin bağlantısı. 544 px altında yalnız simge (44×44). Sağ altta ayrıca yüzen `.v2-balon` vardır (64 px, telefonda 56 px, `css/v2.css`); ilan sayfasının alt çubuğunun üstünde durur, form ve ödeme sayfalarında yoktur. `js/v2.js` pencere kodunu ilk tıklamada yükler; JS yoksa bağlantı sayfayı açar.

### Asistan sohbeti (`css/v2-asistan.css`)

- Pencere 25,5rem, köşe 1,5rem; 40em altında tam ekran. `asistan.html` ve Windows uygulaması aynı bileşeni ortada gösterir.
- Başlık `--color-deep`; kullanıcı balonu `--color-primary`; asistan balonu ve kartlar beyaz yüzey.
- Sohbetin içindeki her şey `.as-kutu` yüzeyindedir. Bir yanıtta tek dolu düğme bulunur; "Değiştir" ve "Çıkar" metin düğmesidir.
- Hareket: pencere balonun köşesinden 240 ms'de büyür, son mesaj belirir; azaltılmış harekette kapalı.

## Ortak dil (2026-12-23)

Bütün iç sayfalar ana sayfayla aynı üç parçayı kullanır (`css/v2-kapi.css` › D, `js/kapi.js` › 4):

1. **Kapı önü** (`.kp-bas`): içerik sayfaları ve Keşfet koyu yeşil girişle açılır; başlık maskeden yükselir, alt kenar kaldırım çizgisidir, varsa çizim çizginin üstünde durur (`.kp-bas__cizim[data-cizim]`).
2. **Krem şerit** (`.v2-calisma__bas`, `.v2-profil__ust`, `.v2-ilan__ust`): uygulama ekranları. Sık açıldığı için başlık hareketsizdir, yalnız çizgi çizilir. Çizim 48em altında gizlenir.
3. **Kaydırma**: ekranın altında kalan başlık ve listeler görününce bir kez yerine oturur (`data-gir`). Bekletmeyi yalnız betik yapar; betik ya da hareket kapalıysa içerik baştan görünür.

Ana sayfadaki "Hangi kapıda ne var" bölümü ve kepenk görselleri kaldırıldı.
