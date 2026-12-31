# BendeVar — Kalite ve Erişilebilirlik Denetimi (I10)

**Tarih:** 2026-12-07
**Kapsam:** 6 sayfa (`index`, `hakkimizda`, `urunler`, `galeri`, `iletisim`, `kirala`), masaüstü öncelikli.
**Test ortamı:** Yerel HTTP sunucusu (`python -m http.server`, `http://127.0.0.1:8765`), Claude masaüstü uygulamasının yerleşik Chromium tabanlı tarayıcısı. Dosya önizlemesi (`file://`) **kullanılmadı**.
**Genişlikler:** 1280, 1024, 768, 390 ve 320 px.

## Yöntem ve sınırlar

- Ölçümler tarayıcıda çalıştırılan betiklerle yapıldı: bağlantı durumları, `aria-current`, taşma, yazı boyutu, karşıtlık, odak halkası ve görsel yükleme.
- Etkileşimler **gerçek klavye ve fare olaylarıyla** denendi: Tab, Enter, Space, Escape, ok tuşları ve tıklama. Programla tetiklenen testler ayrıca belirtildi.
- Test tarayıcısının paneli dar olduğu için ekran görüntüleri küçültülmüş geldi; görsel kontroller kaba düzeyde, ölçümler ise sayısaldır.
- Tek tarayıcı motoru (Chromium) kullanıldı. Firefox ve Safari'de test **yapılmadı**.
- Gerçek ekran okuyucu (NVDA, VoiceOver) ile test **yapılmadı**; erişilebilirlik ağacı ve ARIA öznitelikleri incelendi.
- Pane `prefers-reduced-motion` emülasyonu sunmadığı için:
  - JS yolu, `matchMedia` taklit edilerek iframe'de test edildi.
  - CSS yolu, stil kurallarının incelenmesiyle doğrulandı.

---

## 1. Kontroller

Her kontrol şu sırayla yazıldı: **Beklenen** · **Gözlem** · **Neden** · **Düzeltme** · **Yeniden test**.

### 1.1 Bağlantı hedefleri ve dosya yolları
- **Beklenen:** Her bağlantı, görsel, betik ve stil dosyası var olan bir dosyaya göreli yolla gider.
- **Gözlem:**
  - 6 sayfa, 2 CSS, 5 JS, favicon ve 21 görsel yolunun tamamı HTTP 200 döndü (video dosyaları da 200).
  - Kök-göreli (`/...`), mutlak (`C:\`) ya da `file:` yolu yok.
  - Sayfa içi çapalarda (`#icerik`) kırık hedef yok.
  - Tek dış bağlantı Instagram (`https://www.instagram.com/bendevarclub/`, `rel="noopener"`); I09'da hesabın doğru olduğu tarayıcıda doğrulandı.
- **Neden / Düzeltme:** Gerekmedi.
- **Yeniden test:** Proje başka bir klasöre kopyalanıp ikinci bir sunucuda (port 8766) açıldı. 6 sayfa da kırık görsel olmadan yüklendi, CSS uygulandı, hero videosu oynadı. Yolların büyük/küçük harf eşleşmesi tek tek kontrol edildi (Linux/macOS uyumu); dosya adlarında Türkçe karakter veya boşluk yok.

### 1.2 Her sayfada tek `aria-current`
- **Beklenen:** Her sayfada tam olarak bir `aria-current="page"`, doğru bağlantıda.
- **Gözlem:**
  - index → `index.html`, hakkimizda → `hakkimizda.html`, urunler → `urunler.html`, galeri → `galeri.html`, iletisim → `iletisim.html`.
  - kirala → `kirala.html`: header'daki "Eşyanı Kirala" CTA'sı; belgelenmiş karar.
  - Footer'da `aria-current` yok.
- **Sonuç:** Başarılı.

### 1.3 Header ve footer tutarlılığı
- **Beklenen:** Header işaretlemesi altı sayfada `aria-current` dışında aynı; footer birebir aynı.
- **Gözlem:**
  - Header, `aria-current` çıkarıldığında 6 sayfada aynı uzunlukta (1395 karakter).
  - Footer 6 sayfada aynı (2969 karakter).
  - Footer bağlantıları header ile aynı 6 hedef ve aynı sıradadır.
- **Sonuç:** Başarılı.

### 1.4 Yapışkan (sticky) header
- **Beklenen:** Header kaydırma boyunca üstte kalır ve odaklanan öğeleri örtmez (WCAG 2.4.11).
- **Gözlem:**
  - `position: sticky; top: 0` altı sayfada da var.
  - Kaydırma sırasında üst kenar 0 px'de kalıyor; `is-scrolled` sınıfı ile gölge ekleniyor.
  - `scroll-padding-top` 100 px, header yüksekliği 85 px; Tab ile odaklanan öğe header'ın altında kalmıyor.
- **Sonuç:** Başarılı.

### 1.5 Mobil menü
- **Durum:** **Uygulanmış** (I03). Ekip kararıyla ertelenmedi; yeni menü geliştirilmedi.
- **Beklenen:** Düğme açar ve kapatır; `aria-expanded` gerçek durumu yansıtır.
- **Gözlem** (390 px, gerçek tıklama ve tuşlarla):
  - Düğme açtı: `aria-expanded=true`, panel görünür, 6 bağlantı header ile aynı sırada.
  - İkinci tıklama kapattı (`false`).
  - Escape kapattı ve odağı düğmeye geri verdi.
  - Sayfa içeriğine tıklama kapattı.
  - Tab ile son bağlantıdan çıkınca menü kapandı.
  - Masaüstü genişliğine geçince durum sıfırlandı ve düğme gizlendi.
  - Düğmenin erişilebilir adı "Menü"; ☰ simgesi `aria-hidden`.
- **Sonuç:** Başarılı.

### 1.6 Hero videosu: durdurma ve `prefers-reduced-motion`
- **Beklenen:**
  - Masaüstünde video gerçekten oynar ve durdurulabilir (WCAG 2.2.2).
  - "Hareketi azalt" açıkken oynamaz.
  - Oynatılamazsa fotoğraf görünür kalır.
- **Gözlem:**
  - **Oynatma (1280 px):** `hero.webm` oynuyor; 1 saniyede 1.00–1.01 sn ilerledi; video opaklığı 1, fotoğraf 0.
  - **Duraklat/oynat düğmesi:** gerçek `<button>`, 176×44 px. Enter ile duraklattı (zaman durdu, etiket "Videoyu oynat" oldu), Space ile yeniden başlattı. Odak halkası görünür.
  - **Hareketi azalt (JS yolu):** video öğesi hiç oluşturulmadı, düğme yok, fotoğraf opaklığı 1.
  - **Hareketi azalt (CSS yolu):** hareket içeren her kural (`scale`, `translate`, `view()` animasyonları, `scroll-behavior: smooth`) `prefers-reduced-motion: no-preference` koşuluna bağlı. Koşulsuz kalan geçişler yalnızca renk, zemin, gölge, kenarlık ve opaklık değişimi.
  - **Video yüklenemezse:** iki kaynak da 404 aldı (sunucu günlüğünde doğrulandı); video ve düğme kaldırıldı, fotoğraf opaklığı 1.
  - **Video oynarken hata alırsa:** fotoğraf doğru şekilde geri geldi, **ancak konsolda yakalanmamış bir `TypeError` oluştu** → bkz. Hata H2.
- **Sonuç:** H2 düzeltildikten sonra başarılı.

### 1.7 Hero fotoğrafı ile video katmanı; döngü geçişi
- **Beklenen:** Farklı sahneler olan fotoğraf ve video hiçbir an üst üste görünmez; döngüde sert sıçrama olmaz.
- **Gözlem:**
  - Video sonuna sarılıp 2.6 sn boyunca 50 ms aralıkla 45 örnek alındı; iki katmanın aynı anda görünür olduğu an **0**.
  - Döngü "koyuya sönme" ile geçiyor: video opaklığı 9.35 sn'de 1 → 9.68 sn'de 0.17 → başa sarma → 0.38 sn'de 0.64 → 0.71 sn'de 1.
  - Sıçrama yerine kısa ve kasıtlı bir karartma var (I04 revizyonundaki tasarım kararı).
- **Sonuç:** Başarılı. Karartmanın estetik açıdan "rahatsız edici" olup olmadığı öznel bir değerlendirmedir; ölçümle hüküm verilmedi.

### 1.8 Ürün detay penceresi
- **Beklenen:** Açılır; ×, Escape ve dış tıklamayla kapanır; odak tetikleyiciye döner.
- **Gözlem** (1280 px, gerçek klavye ve tıklama):
  - Enter ile açıldı: `:modal`, `aria-labelledby` → "Matkap", odak "Kapat" düğmesinde.
  - Escape, × ve arka plana tıklama: üçü de kapattı ve her seferinde odak "Detayı gör, Matkap" düğmesine döndü.
  - Dokuz pencerenin hepsinde görsel yüklendi ve anlamlı alt metin var.
  - Fiyat alanı "— ₺ / gün" ile "Yer tutucu: fiyat henüz belirlenmedi" açıklamasını gösteriyor.
- **Sonuç:** Başarılı.

### 1.9 Dokuz ürün kartı ve kategori filtreleri
- **Gözlem:**
  - Kart sayısı 9. Filtre sonuçları: Tümü 9, Ev ve Tamirat 3, Kamp ve Outdoor 3, Teknoloji 3; doğru ürünler.
  - Her seferinde tek düğme `aria-pressed="true"`.
  - Durum metni güncelleniyor ("Teknoloji: 3 eşya gösteriliyor.").
  - Kartlarda fiyat yok; sayfa notu "Günlük bedeller henüz belirlenmedi" diyor.
- **Sonuç:** Başarılı.

### 1.10 Galeri ve klavye gezinmesi
- **Gözlem** (gerçek tuşlarla):
  - 6 görsel, 3 sütun (1280 px).
  - 2. görselde Enter ile pencere açıldı: sayaç "2 / 6", odak "Kapat" düğmesinde.
  - → ile 3/6'ya geçti; ← üç kez basılınca başa sarıp 6/6'ya geldi.
  - Tab, odağı pencere içinde tuttu ("Önceki görsel" düğmesinde halka var).
  - Escape kapattı ve odak 2. görsele döndü.
  - Görseldeki alt metin ve altyazı her geçişte güncelleniyor.
- **Not:** İlk denemede, sayfa açılır açılmaz basılan Enter pencereyi açmadı. Sayfa yeniden yüklenip 1 saniye beklenince iki ayrı denemede de açıldı; hata **tekrar üretilemedi**. Test aracının, odak sayfaya geçmeden tuşu göndermesinden kaynaklandığı tahmin ediliyor (doğrulanmadı).
- **Sonuç:** Başarılı.

### 1.11 İlan formu doğrulaması ve hata mesajları
- **Gözlem:**
  - **Boş gönderim:** hata özeti 6 maddeyle göründü, odak özete geçti, 6 alan `aria-invalid="true"`.
  - **Geçersiz değerler ve mesajları:**
    - "A" → "Ad soyad en az 2 karakter olmalı."
    - "12345" → "Telefon numarası 10 haneli olmalı…"
    - "ad@ornek" → "E-posta adresi geçerli görünmüyor…"
    - Dünün tarihi → "Başlangıç tarihi bugünden önce olamaz…"
    - "-20" ve "0" → "Günlük bedel sıfırdan büyük olmalı."
    - "abc" → "Bedeli yalnızca rakamla yaz…"
  - **Kabul edilen değerler:** "Ayşe Yılmaz", "0532 123 45 67", "ad@ornek.com", bugünün tarihi, "150,50".
  - **Geçerli gönderim:** `role="status"` içinde "Bilgileriniz biçimsel olarak geçerli. Bu bir ders projesidir; gerçek bir kiralama ilanı oluşturulmadı." Girilen değerler silinmiyor.
- **Sonuç:** Başarılı.

### 1.12 Yanıltıcı mesaj ve kişisel veri
- **Gözlem:**
  - Sayfa metninde "yayınlandı / onaylandı / tamamlandı" ifadesi yok.
  - Gönderimden sonra yeni ağ isteği 0, `localStorage` ve `sessionStorage` 0 kayıt, çerez yok, adres değişmedi.
  - Formun `action` ve `method` özniteliği yok; JS kapalıyken gönder düğmesi `disabled`.
  - Sunucu günlüğünde bütün oturum boyunca **0 POST** isteği var.
- **Sonuç:** Başarılı: veri kaydedilmiyor ve dışarı gönderilmiyor.

### 1.13 Klavye odağının görünürlüğü
- **Gözlem:** Altı sayfadaki 127 odaklanabilir öğenin her biri klavyeyle odaklandığında `:focus-visible` eşleşti ve en az 2 px düz çizgi halka çizildi (20 + 16 + 29 + 22 + 16 + 24). Halka renkleri: açık zeminde #08783B, koyu zeminde logo yeşili #09AE50 (5.5:1, I09).
- **Ek:** "İçeriğe geç" atlama bağlantısı ilk Tab'da görünüyor ve odağı `main` içine taşıyor.
- **Sonuç:** Başarılı.

### 1.14 320 px'te yatay taşma
- **Gözlem:** 6 sayfa × 5 genişlik = 30 kombinasyonun hiçbirinde belge taşması ya da görünür öğe taşması yok. Düzeltmelerden sonra yeniden ölçüldü; sonuç aynı.
- **Sonuç:** Başarılı.

### 1.15 Görsellerin alt metinleri
- **Gözlem:**
  - **Anlamlı ve betimleyici alt metin:** 9 ürün, 6 galeri, hikâye görseli ve header logosu (`alt="BendeVar"`).
  - **Bilinçli `alt=""`:** footer logosu (bağlantının adı `aria-label` ile veriliyor) ve hero fotoğrafı (`aria-hidden` kap içinde; mesajı başlık taşıyor, `index.html` içinde belgelenmiş).
  - Pencerelerin görselleri açılınca JS ile doğru `src` ve `alt` alıyor.
- **Bulgu (düşük):** Ürün ve galeri pencerelerindeki `<img>` öğeleri sayfa yüklenince `src` özniteliği olmadan duruyor; HTML standardı `src` ister. Kullanıcıya etkisi yok (pencere kapalıyken gizli, açılınca doldurulur). **Düzeltilmedi:** yer tutucu bir `src` eklemek gereksiz görsel indirmesine yol açabilir; davranış değişikliği bu denetimin kapsamı dışında bırakıldı.

### 1.16 Görsellerin dosya yolları ve WebP biçimi
- **Gözlem:**
  - 20 `.webp` dosyasının hepsi dosya imzasına göre gerçek WebP (`RIFF…WEBP`, VP8 veya VP8L).
  - `logo.jpeg` gerçek JPEG; `favicon.png` gerçek PNG; `hero.webm` gerçek WebM; `hero.mp4` gerçek MP4.
  - Bütün görseller HTTP 200 ile ve doğru yoldan yükleniyor; kırık görsel yok.
- **Sonuç:** Başarılı.

### 1.17 Orijinal logonun rengi ve oranı
- **Gözlem:**
  - `logo.jpeg` 1254×1254, footer'da 48×48 kare, `filter: none`.
  - Header'daki `logo-header.webp` 1:1 kopya (I01'de belgelenmiş).
  - Logo dosyalarına bu aşamada dokunulmadı.
- **Sonuç:** Başarılı.

### 1.18 Fiyatlar ve doğrulanmamış işletme bilgileri
- **Gözlem:**
  - Fiyatlar "— ₺ / gün" ve "Yer tutucu" etiketiyle gösteriliyor.
  - Footer'daki adres, telefon, e-posta, destek bilgisi ve destek saatleri köşeli parantezli, italik yer tutucu.
  - Sahte sosyal medya bağlantısı ya da `href="#"` yok.
- **Sonuç:** Başarılı.

### 1.19 JavaScript konsol hataları
- **Gözlem:**
  - Altı sayfanın normal yüklenmesinde JS hatası yok.
  - Video oynarken yükleme hatası alınırsa `script.js:243` satırında `TypeError` oluşuyor → **H2**.
  - Konsolda görülen `/favicon.ico` 404'ü sayfadan değil, test tarayıcısının kendi isteğinden geliyor. Sayfalar `<link rel="icon" href="assets/images/favicon.png">` tanımlıyor. Yeni bir ikon dosyası üretmek görsel üretme yasağına gireceği için dokunulmadı.
  - `Permissions-Policy` uyarıları Instagram ziyaretinden kalma; sitenin hatası değil.
- **Sonuç:** H2 düzeltildikten sonra başarılı.

### 1.20 Diğer WCAG 2.2 AA kontrolleri
| Ölçüt | Gözlem | Sonuç |
|---|---|---|
| 1.4.3 Metin karşıtlığı | 6 sayfa × 2 genişlikte (1280 ve 390 px) metin öğelerinin hiçbiri eşiğin altında değil | Başarılı* |
| 1.4.10 Yeniden akış | 320 px'te taşma yok | Başarılı |
| 2.4.1 Blokları atlama | "İçeriğe geç" bağlantısı | Başarılı |
| 2.4.2 Sayfa başlığı | 6 sayfada ayrı ve anlamlı `<title>` | Başarılı |
| 2.4.6 Başlıklar | Her sayfada tek `h1`, başlık düzeyi atlaması 0 | Başarılı |
| 2.4.11 Odak örtülmemesi | `scroll-padding-top` > header yüksekliği | Başarılı |
| 2.5.8 Hedef boyutu | 24 px altında etkileşimli hedef yok (inline metin bağlantıları hariç) | Başarılı |
| 3.1.1 Sayfa dili | `lang="tr"` | Başarılı |
| 3.3.1 / 3.3.3 Hata tanımlama ve öneri | Alan altında, `aria-describedby` ile bağlı, nasıl düzeltileceğini söyleyen mesajlar | Başarılı |
| 4.1.2 Ad, rol, değer | Adsız düğme 0, etiketsiz form alanı 0, yinelenen `id` 0 | Başarılı |

\* Karşıtlık, metnin arkasındaki ilk opak zemin rengine göre hesaplandı. Hero metninin video ve fotoğraf karelerinin **gerçek pikselleri** üzerindeki karşıtlığı bu denetimde yeniden ölçülmedi. I04'te 20 kare üzerinden ölçülmüş değerler `design-system.md` § 11b'dedir.

**Gözlem (hata değil):** Ana sayfadaki "Temsilî görsel" altyazısı 13 px (`--fs-caption`). WCAG AA'da asgari yazı boyutu ölçütü yoktur; karşıtlığı yeterli. Tasarım tercihi olarak bırakıldı.

---

## 2. Tespit edilen hatalar

| # | Önem | Hata | Durum |
|---|---|---|---|
| H1 | Orta | Ana sayfadaki iki kaydırma efekti hiç çalışmıyordu: hero görselinin %6 yaklaşması (I04) ve hikâye fotoğrafının "yerine oturması" (I05) | Düzeltildi |
| H2 | Orta | Hero videosu oynarken yüklenemezse konsolda yakalanmamış `TypeError` | Düzeltildi |
| H3 | Düşük | Pencere `<img>` öğelerinde `src` özniteliği eksik (HTML uygunluğu) | Kayıt altına alındı, düzeltilmedi (§ 1.15) |

**Kritik hata yok:** hiçbir hata içeriğe, gezinmeye veya forma erişimi engellemiyordu.

### H1 — Kaydırma efektleri çalışmıyordu
- **Gözlem:**
  - Hero ekrandan çıkarken `.home-hero__media` `scale` değeri 0, 200, 400 ve 600 px kaydırmada hep 1 kaldı; animasyon ilerlemesi hep 0.
  - `.story__frame img` ölçeği baştan beri 1'de sabitti.
- **Neden:**
  - `.home-hero` ve `.story__frame` üzerindeki `overflow: hidden`, bu öğeleri **kaydırma kabı** (scroll container) yapıyor.
  - `animation-timeline: view()` en yakın kaydırma kabına bağlanır. Bu kaplar hiç kaymadığı için zaman çizelgesi sayfa kaydırmasına değil, hareketsiz kaba bağlandı ve efekt hiç ilerlemedi.
  - Aynı bölümdeki `story-photo-in` ve `story-line-in` etkilenmedi, çünkü hedefleri bu kapların içinde değil.
- **Düzeltme:** İki kurala `overflow: clip` eklendi; `overflow: hidden` eski tarayıcılar için yedek olarak bir satır üstte bırakıldı.
  - `clip` aynı kırpmayı yapar ama kaydırma kabı oluşturmaz.
  - Modern Web Guidance'a göre `overflow: clip` 2022'den beri Baseline (yaygın).
  - Parallax kılavuzu kaydırma efektli sarmalayıcılar için de `overflow: clip` öneriyor.
  - İki kabın içinde yapışkan öğe yok, dolayısıyla kılavuzun "sticky bağlamında kullanma" kısıtı geçerli değil.
- **Yeniden test:**
  - Hero ölçeği kaydırmayla 1.001 → 1.021 → 1.040 → 1.059 → 1.06; hikâye görseli 1.0575 → 1.0392 → 1.0208 → 1.0024 → 1.
  - Durağan kompozisyon değişmedi: dinlenme konumunda ölçek 1, hero fotoğraf yerleşimi aynı.
  - 30 sayfa-genişlik kombinasyonunda yatay taşma yok.
  - Hareket azaltma açıkken efektler yine çalışmıyor (kurallar `no-preference` içinde).

### H2 — Video hatasında konsol `TypeError`
- **Gözlem:** Video oynarken `error` olayı gelince konsolda `Uncaught TypeError: Cannot read properties of null (reading 'duration') @ script.js:243` oluştu. Fotoğraf yine de geri geldi; kullanıcının gördüğü sonuç doğruydu.
- **Neden:**
  - `giveUp()` paylaşılan `video` değişkenini `null` yapıp öğeyi DOM'dan kaldırıyor.
  - HTML standardına göre oynamakta olan bir medya öğesi belgeden kaldırılınca duraklatılır ve `timeupdate` ile `pause` olaylarını tetikler.
  - `timeupdate` dinleyicisi artık `null` olan `video.duration` değerine erişiyordu.
- **Düzeltme:** `timeupdate` ve `pause` dinleyicilerinin başına `if (!video) return;` koruması eklendi.
- **Yeniden test:**
  - Aynı senaryoda konsol temiz; video ve düğme kaldırıldı, fotoğraf opaklığı 1.
  - Normal oynatma, döngü geçişi (sona sarma → 1.32 sn'de görünür) ve duraklat düğmesi çalışıyor.
  - Ana sayfada video 1 saniyede 1.00 sn ilerliyor.

---

## 3. Skill denetimleri

### 3.1 Taste Skill — **kullanılmadı**
Güvenlik uyarısı nedeniyle devre dışı bırakılmıştır. Kullanıcı talimatı gereği çalıştırılmadı veya yeniden etkinleştirilmedi; bu yüzden "Taste Skill ön kontrolü" **yapılamadı**. Aşağıdaki maddeler Taste Skill çıktısı değil, denetim sırasında gözüme çarpan ve **hata olarak değerlendirilmeyen** tasarım gözlemleridir:
- İki büyük harfli, aralıklı eyebrow etiketi ("Paylaşım ekonomisinin yeni hali", "Bizim hikâyemiz") klişe listesinde geçen bir kalıp. Ancak I04 ve I05 briflerinin açık isteğidir ve `design-system.md`'de istisna olarak belgelenmiştir.
- `design-dna.json` "overline büyük harf değildir" diyor ama bu istisnayı anmıyor. Belgeler arasında küçük bir tutarsızlık var; içerik değiştirilmedi.
- Telif satırındaki orta nokta ("© BendeVar · Ders projesi") I09 brifinin metnidir ve belgelenmiştir.

### 3.2 Design DNA — token dışı değer taraması
- `style.css`'te yorum dışı satırlarda düz renk (`#…`, `rgb()`, `hsl()`) veya düz font adı **yok**. Bütün renk, font, boşluk ve radius değerleri `var(--…)` ile geliyor.
- Token dışı kalan sayısal değerler yalnızca iki yerde:
  - `@media` koşullarındaki `em` kırılma noktaları: CSS değişkenleri media query içinde kullanılamaz.
  - `.visually-hidden` içindeki standart `1px` deseni.
- `tokens.css`'te yorum dışında geçen 17 rengin **hepsi** `design-dna.json`'da tanımlı. Font aileleri DNA ile aynı (Plus Jakarta Sans, Inter; mono yalnızca kod için).
- HTML'de satır içi `style` ya da `<style>` yok. JS'te tek satır içi stil, görünmez "gözcü" öğesinin konumlandırması (`script.js`); işlevsel, görsel değil.
- **Sonuç:** DNA dışı değer yok.

### 3.3 Scrollcraft — kaydırma efektleri ve hareket azaltma
- **Ana sayfa:**
  - Hikâye fotoğrafının "clip" açılışı ve metin satırlarının sırayla gelişi çalışıyor: kaydırmayla 0 → 0.48 → 1.
  - Hero yaklaşması ve fotoğrafın "yerine oturması" çalışmıyordu → **H1**, düzeltildi ve yeniden ölçüldü.
- **Galeri:** satır satır giriş 0 / 250 / 500 / 900 px kaydırmada sırasıyla 0.85 → 1, 0 → 0.47 → 1. Tamamen görünen öğe her zaman tam opak.
- **Ekran görüntüsü:** 1280 px'te 0, 450 ve 900 px kaydırma konumlarında alındı. Kompozisyon bozulmadı; hero metni, video düğmesi ve hikâye düzeni yerinde. 450 ve 900 px görüntüleri aynı geldi, pane görüntüyü kaydırma tamamlanmadan almış olabilir; bu yüzden sayısal ölçümler esas alındı.
- **Hareket azaltma:** § 1.6'da açıklandı. Scrollcraft'ın Playwright tabanlı `shoot.mjs` aracı kullanılmadı; bu, projeye harici paket (`playwright-core`) kurmayı gerektirirdi.

### 3.4 Modern Web Guidance — `legacy-scan`
- **Güvenlik ön kontrolü:**
  - Paket npm'de `modern-web-guidance`, GoogleChrome deposundan, Apache-2.0 lisanslı, bakımcıları Chrome geliştirici ekibinden.
  - Kurulum betiği (`scripts`) ve bağımlılığı yok; yalnızca tek bir `bin` dosyası içeriyor.
  - İncelenen sürüm yüklü eklentiyle aynı (1.0.3). `@latest` yerine `@1.0.3` sabitlenerek çalıştırıldı; şu an ikisi aynı sürüm.
- **Komut:** `npx modern-web-guidance@1.0.3 legacy-scan . --json`. 13 dosya ve 52 belirleyici kural (katalogun yaklaşık %20'si) tarandı.
- **Bulgular (2):** `js/gallery.js:97` ve `js/urunler.js:197` satırlarındaki × düğmeleri `dialog.close()` çağrısını JS tıklama dinleyicisiyle yapıyor. Araç bunun yerine bildirimsel `commandfor` / `command="close"` öneriyor.
- **Karar: değiştirilmedi.**
  - Bu bir hata değil, modernleştirme önerisi; mevcut kod her tarayıcıda çalışıyor.
  - Kılavuza göre Invoker Commands yalnızca 2025-12-12'den beri Baseline ("yeni") ve eski tarayıcılar için polyfill **zorunlu**.
  - Polyfill bir kütüphane veya CDN bağımlılığıdır; brif kütüphane eklemeyi yasaklıyor.
- **Kullanılan diğer kılavuzlar:** H1 düzeltmesi için `overflow-clipping-control` ve `parallax-scroll-effects`.

### 3.5 UI UX Pro Max — önem sırasına göre (danışman)
Sorgulanan kurallar: odak örtülmemesi, hedef boyutu, hareket azaltma, otomatik oynayan video, hata özeti, alt metin.

| Önem | Kural | Durum |
|---|---|---|
| Yüksek | Focus Not Obscured (AA) — sticky UI'ı `scroll-padding` ile dengele | Karşılanıyor |
| Yüksek | Target Size (AA) — 24 CSS px | Karşılanıyor |
| Yüksek | Reduced Motion | Karşılanıyor (video ve kaydırma efektleri kapanıyor) |
| Yüksek | Focusable Error Summary; girilenleri koru | Karşılanıyor |
| Yüksek | Alt Text | Karşılanıyor; iki bilinçli `alt=""` belgelenmiş |
| Orta | Auto-Play Video — durdurma düğmesi, ekran dışında durma, hareket azaltmaya uyma | Karşılanıyor. Altyazı önerisi geçerli değil: video sessiz ve dekoratif (`aria-hidden`) |
| Orta | Premature Validation — boş alandan geçince hata gösterme | Karşılanıyor (I08) |
| Düşük | H3 (`src`'siz `img`) | Kayıt altında |

---

## 4. Özet listeler

### Tespit edilen kritik hatalar
- Yok. Orta düzey iki hata (H1, H2) bulundu ve düzeltildi.

### Uygulanan düzeltmeler
1. **H1:** `.home-hero` ve `.story__frame` kurallarına `overflow: clip` eklendi (yedek `overflow: hidden` korundu).
2. **H2:** `script.js` içinde `timeupdate` ve `pause` dinleyicilerine `if (!video) return;` koruması eklendi.

### Başarıyla doğrulanan koşullar
- 100 göreli referansın tamamı geçerli; HTTP 200; büyük/küçük harf eşleşmesi doğru; başka klasöre taşınınca çalışıyor.
- Her sayfada tek `aria-current`; header ve footer tutarlı.
- Sticky header; odak örtülmüyor.
- Mobil menü: açma, kapama, Escape, dış tıklama, Tab ile çıkış, `aria-expanded`.
- Hero videosu masaüstünde gerçekten oynuyor; duraklat/oynat düğmesi çalışıyor; fotoğraf ve video asla aynı anda görünmüyor; döngüde sıçrama yok; yüklenemeyince fotoğraf kalıyor.
- Ürün penceresi: ×, Escape, dış tıklama, odak dönüşü; 9 kart, 4 filtre.
- Galeri: 6 görsel; klavyeyle aç, ← →, başa sarma, sayaç, Escape, odak dönüşü.
- Form: Türkçe hata mesajları, hata özeti, geçerli gönderim mesajı; veri kaydı ve ağ isteği yok.
- 127 odaklanabilir öğede görünür odak halkası.
- 30 sayfa-genişlik kombinasyonunda yatay taşma yok.
- WebP dosyaları gerçek WebP; logo korunmuş; yer tutucular açık.
- Normal yüklemede JS konsol hatası yok.
- Design DNA dışı renk veya font yok.

### Doğrulanamayan koşullar
- Firefox ve Safari'deki davranış (yalnızca Chromium test edildi). Özellikle `closedby="any"` için Safari yedeği ve `view()` animasyonlarının desteklenmediği tarayıcılardaki görünüm.
- Gerçek ekran okuyucuyla (NVDA, VoiceOver, TalkBack) duyurular ve okuma sırası.
- Gerçek `prefers-reduced-motion` sistem ayarıyla test: emülasyon yok; JS yolu taklitle, CSS yolu kod incelemesiyle doğrulandı.
- Hero metninin video ve fotoğraf karelerinin gerçek pikselleri üzerindeki güncel karşıtlığı (I04 ölçümleri esas alındı).
- Gerçek dokunmatik cihazda dokunma davranışı ve 200–400 % tarayıcı yakınlaştırması.
- Tarih alanına klavyeyle değer yazma (test aracı tarih alanına yazamıyor; değer betikle verildi).
- Taste Skill ön kontrolü (güvenlik nedeniyle kullanılmadı).
- Döngü geçişindeki karartmanın estetik açıdan rahatsız edici olup olmadığı (öznel).
- Galerideki ilk Enter denemesinin başarısızlığının kesin nedeni (tekrar üretilemedi).

### Ekip kararı nedeniyle ertelenen özellikler
- **Yok.** Mobil menü I03'te uygulanmıştır ve bu denetimde çalıştığı doğrulanmıştır.
- Bilinçli olarak kapsam dışında bırakılanlar (erteleme değil, proje kısıtı): gerçek sunucu, veri tabanı, üyelik, ödeme, gerçek fiyat ve iletişim bilgileri, yayına alma.

### Değişen dosyalar ve satır aralıkları
| Dosya | Satırlar | Değişiklik |
|---|---|---|
| `css/style.css` | 888–891 | `.home-hero`: yorum güncellendi, `overflow: clip` eklendi (H1) |
| `css/style.css` | 1151–1153 | `.story__frame`: yorum ve `overflow: clip` eklendi (H1) |
| `js/script.js` | 243–246 | `timeupdate` dinleyicisine koruma ve açıklama (H2) |
| `js/script.js` | 259 | `pause` dinleyicisine koruma (H2) |
| `README.md` | yeni dosya | Proje tanıtımı, klasör yapısı, yerel sunucuda çalıştırma, önbellek notu |
| `docs/quality-audit.md` | yeni dosya | Bu rapor |
| `docs/design-system.md` | sürüm satırı ve § 16 | 1.8.1 (I10) notu ve skill satırları |

HTML dosyalarına, görsellere, videolara, logoya, metinlere ve `tokens.css`'e dokunulmadı.
