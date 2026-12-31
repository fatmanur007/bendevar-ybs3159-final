# Hero videosu düzeltmesi ve P12 hareket planı

Tarih: 2026-12-10 · Dal: `v2/p07-hesap` (P07 onaylandıktan sonra, P08 başlamadan)

Bu belge iki şeyi kaydeder:
1. Hero videosunun neden oynamadığı ve nasıl düzeltildiği (yapıldı, tarayıcıda doğrulandı).
2. Sitedeki hareketin bugünkü durumu ve **P12'de uygulanacak** hareket planı (henüz uygulanmadı).

---

## 1. Hero videosu

### Teşhis (Chrome DevTools MCP, gerçek tarayıcı, `127.0.0.1:8766`)

| Denetim | Sonuç |
|---|---|
| Sayfada `<video>` öğesi | **Yok.** Ana sayfanın P02 işaretlemesinde video hiç yoktu. |
| Dosya yolu | `assets/video/hero.mp4` (3,56 MB) ve `hero.webm` (1,62 MB) var. Sunucu ikisini de `206`, doğru `Content-Type` (`video/mp4`, `video/webm`) ve `Accept-Ranges: bytes` ile veriyor. |
| Biçim ve çözme | 1920×1080, 10 sn. Tarayıcıda oluşturulan sessiz bir `<video>` iki dosyayı da hatasız oynattı. |
| autoplay / muted / playsinline | Video öğesi olmadığı için uygulanmıyordu. Sessiz + satır içi otomatik oynatma tarayıcıda izinli. |
| CSP | `media-src 'self'` engel değil. |
| JavaScript | Eski `script.js`'teki video kodu `[data-home-hero]` ve `.home-hero__media` seçicilerini arıyor. P02'de bu işaretleme değişti, kod sessizce atlıyordu. `v2.js`'te video kodu yoktu. |
| Konsol | Hata yok. |

**Kök neden:** teknik bir arıza değil, bir tasarım kararıydı. P01'de (`docs/v2/p01-art-direction.md` › 5) videodaki fotoğraf makinesinde "BONY" logosu ve α işareti bulundu. Kullanıcının "BONY gibi marka izleri nihai tasarımda olmasın" isteğine göre hero fotoğrafla kuruldu, video eklenmedi.

Bu kez video kare kare incelendi: logo 10 saniyenin tamamında görünüyor ve makine karenin ortasında. Kırparak çıkarmak mümkün değil. Pilin üstünde bozuk bir "Bendar Z" yazısı da var.

### Kullanıcı kararı
2026-12-10: **"Videoyu olduğu gibi aç."** Marka izinin sitede görüneceği kabul edildi.

### Yapılan düzeltme
- `index.html`: hero'ya `data-hero-video` eklendi, açıklama yorumu güncellendi.
- `js/v2.js` › 7b. V1'deki sağlam yaklaşım v2'ye taşındı:
  - Video HTML'e yazılmaz, betik ekler. Fotoğraf her zaman LCP öğesi kalır; video fotoğraf yüklendikten sonra eklenir.
  - **Yalnız ≥ 48em.** Telefonda, "hareketi azalt" açıkken ve veri tasarrufunda (`Save-Data`) video **hiç indirilmez**; fotoğraf kalır.
  - Sırayla WebM, sonra MP4. `muted`, `playsinline`, `aria-hidden`, `tabindex=-1`.
  - **Çift pozlama yok:** video gerçekten oynayınca fotoğraf koyu zemine söner, sonra video belirir.
  - **Döngü dikişi:** son kare ilk kareden çok farklı. Bitişe 0,5 sn kala video koyu zemine söner, başa sarılır, yeniden belirir.
  - **Duraklat / oynat** gerçek bir düğme (WCAG 2.2.2). Görsel olarak header ızgarasının sağ kenarında; klavye sırasında başlık ve aramadan önce gelir. Kullanıcı duraklattıysa kaydırma sonrasında da durgun kalır.
  - Hero ekrandan çıkınca ve sekme gizlenince durur, dönünce sürer.
  - Oynatılamazsa (engel, dosya hatası) video ve düğme kaldırılır, fotoğraf kalır.
- `css/v2-home.css`:
  - Video ve düğme stilleri eklendi.
  - Videoya fotoğrafla aynı kaydırma paralaksı verildi.
  - Metin perdesi (`::after`) videonun da üstünde kalır.

### Doğrulama (gerçek tarayıcı)
- **1440×900, 1920×1080, 768×1024:**
  - Video oynuyor (`hero.webm`, `readyState 4`); fotoğraf opaklığı 0, video 1.
  - Başlık solda okunur, ürünler sağda.
  - Yatay taşma yok. CLS 0,001–0,002.
- **Döngü:** 9,7 sn'de video söndü, 0'da yeniden belirdi.
- **Ekran dışı:** hero ekran dışına çıkınca durdu, geri gelince sürdü.
- **Duraklatma:** düğme "Videoyu duraklat ↔ Videoyu oynat" arasında değişiyor; kullanıcı duraklatması kaydırmadan sonra da korunuyor.
- **1920'de hizalama:** düğmenin sağ kenarı header'ınkiyle aynı (1616 px).
- **390×844 (mobil öykünme):** `<video>` yok, video isteği 0, taşma yok.
- **Azaltılmış hareket (1440):** `<video>` yok, video isteği 0, çalışan animasyon 0.
- **Konsol:** hata ya da uyarı yok.
- **Ekran görüntüleri:** `docs/v2/hero-video/` (1440, 1920, 768). DevTools oynayan videonun karesini yakalayamıyor, bu yüzden görüntüler duraklatılmış karedir.

### NOT RUN
- **LCP:** bu test penceresinde tarayıcı LCP kaydı üretmedi (pencere kare çizmediğinde LCP raporlanmıyor). Tasarım gereği fotoğraf LCP öğesidir; ölçüm P12'deki performans izine kaldı.
- Safari/iOS ve Firefox'ta oynatma; gerçek cihaz; düşük güçte otomatik oynatma engeli.
- Yavaş ağda (3G) videonun gelişi.

---

## 2. Hareket: bugünkü durum

### Soruların yanıtları
| Soru | Yanıt |
|---|---|
| GSAP projeye entegre edildi mi? | **Hayır.** `package.json`'da yok; hiçbir sayfa yüklemiyor (`window.gsap` tanımsız, tarayıcıda denetlendi). P00 skill planı: "GSAP yalnız CSS yetmezse". Yeni paket kullanıcı onayı ister. |
| ScrollTrigger aktif mi? | **Hayır.** Kaydırmaya bağlı hareketler yerleşik CSS Scroll-Driven Animations (`animation-timeline: view()`) ve `IntersectionObserver` ile yapıldı. |
| Scroll Craft önerileri uygulandı mı? | **Kısmen, yalnız ilkeleri.** Motoru (`scrollcraft.js`, ffmpeg, playwright, kie.ai görsel üretimi) P01'de kullanılmadı (`progress.md` › P01). Uygulananlar ve uygulanmayanlar aşağıda. |

**Scroll Craft ilkeleri:**

| İlke | Durum |
|---|---|
| Scrolljacking yok, doğal kaydırma | Uygulandı |
| Tek imza hareketi ("Bir cumartesi" yapışkan sekansı) | Uygulandı, ama adım adım (kesikli); kaydırmaya bağlı sürekli değil |
| Duygu eğrisi ve doruk | P01 belgesinde yazıldı; doruk (adım 4: akşam rengi + kırpma açılımı) uygulandı |
| Azaltılmış harekette içerik görünür | Uygulandı ve doğrulandı |
| JS hatasında içerik görünür | Uygulandı (başlangıç durumu hep görünür) |
| **Katmanlı hero** (arka plan / özne / ön plan / atmosfer düzlemleri, alfa kesimler) | **Uygulanmadı.** Tek fotoğraf düzlemi + metin. Kesim görseller üretim ya da düzenleme aracı ister. |
| En az 4 farklı hareket türü, art arda aynı tür yok | **Kısmen.** Çok bölüm hareketsiz (aşağıda). |
| Kaydırma konumlarında kare kare doğrulama (kontak sayfası) | **Uygulanmadı.** Yalnız seçilmiş konumlarda ölçüm ve görüntü. |
| Mobil için ayrı kompozisyon | Kısmen: mobilde hero fotoğrafı ayrı kırpım, sekans sadeleşir. |

### Mevcut hareketler (tarayıcıda ölçüldü, Chromium, 1440×900)
**Ana sayfa**

| # | Öğe | Hareket | Tetik | Ölçüm |
|---|---|---|---|---|
| 1 | Hero fotoğrafı | Ölçek 1,06 → 1, 700 ms | Yükleme | — |
| 2 | Hero başlık satırları | Maskeden yükselme, 120/190/260 ms arayla | Yükleme | — |
| 3 | Hero görseli (fotoğraf ve video) | Paralaks: aşağı kayma + %4 büyüme | Kaydırma (CSS `view-timeline`) | kaydırma 0 → 900 px: 10 → 116 px |
| 4 | Hero metni | Yukarı kayma −10vh | Kaydırma | 0 → 900 px: −8 → −90 px |
| 5 | Hero videosu (yeni) | Çapraz geçiş, döngü dikişinde karartma | Video olayları | yukarıda |
| 6 | Header | Saydam → dolu zemin | IntersectionObserver | — |
| 7 | Eşya şeridi | Oklarla yumuşak yatay kaydırma, kart görselinde hover büyümesi | Tıklama / hover | — |
| 8 | Kategori dizini | Önizleme görseli değişimi (opaklık) | Hover / odak | — |
| 9 | Hikâye görseli | Klip açılımı `inset(9% 12% 9% 0)` → `inset(0)` | Kaydırma (`view()`) | 2036 → 2636 px'te tamamlandı |
| 10 | "Bir cumartesi" sekansı | Yapışkan sahne. Adım değişince güneş kayar, kare çapraz geçer, dev saat değişir; 4. adımda akşam rengi ve kırpma açılımı | IntersectionObserver (ekran ortası) | adım 1 → 4: 5470 → 7609 px |

**Ortak ve diğer sayfalar**
- Mobil çekmece kayarak girer; açılır paneller ölçek ve opaklıkla gelir.
- Düğmelerde basma (0,97).
- Hakkımızda: giriş fotoğrafı oturur, iki fotoğrafta klip açılımı.
- Keşfet: iskelet nabzı, filtre paneli girişi, kart hover'ı.
- İlan sayfası: pencere girişi, iskelet.
- Hesap / panel / sihirbaz: yalnız renk geçişleri (bilerek; sık kullanılan çalışma ekranları).

**Hareketsiz bölümler:** Nasıl çalışır, Güven, SSS, Kapanış, altbilgi.

**Desteklemeyen tarayıcılarda** CSS kaydırma animasyonları (3, 4, 9) hiç çalışmaz, görseller sabit ve tam görünür kalır. Firefox ve Safari'de denenmedi.

### Sonraki aşamalara bırakılanlar (belgelerde kayıtlı)
- P12: son hareket turu, `review-animations` incelemesi, hareket kaydı.
- P12: video döngüsünün başlangıç/bitiş kalitesi (bu düzeltmede karartmayla yumuşatıldı; dosyada dikiş hâlâ var).
- P12: mobilde ağır paralaks ve yapışkan sekansın sadeleşmesinin yeniden gözden geçirilmesi.
- P12: gerekiyorsa sayfa geçişleri (geri/ileri, odak ve kaydırma konumu korunarak).
- Firefox/Safari ve gerçek cihaz denemeleri (P12–P13).

### Geçişler neden sınırlı?
1. **Bilinçli kapsam.** Ana sözleşme ve P01 hareket dili şunları istiyordu: scrolljacking yok, düşük hareketli paralaks, tek imza sekans, sınırlı klip/maske, "birden fazla animasyon sistemini gereksiz yükleme". P01 hareket tablosu P02'de uygulandı (`progress.md` › P02). Tablonun kendisi dar tutulmuştu.
2. **Kütüphane yok.** GSAP/ScrollTrigger yeni paket ve onay demekti. Bu oturumun kuralı "yeni paket kurulumu yapma" (P07'de yalnız iki paket onaylandı). CSS ile yapılabilenle sınırlı kalındı.
3. **Sekans kesikli.** "Bir cumartesi" adımları ekranın ortasında aniden değişiyor; hareket kaydırmayla sürekli ilerlemiyor (scrub yok). Bölümler arası "kopukluk" hissinin ana kaynağı bu.
4. **Hero'nun en güçlü hareket kaynağı kapalıydı.** Video BONY yüzünden kaldırılmıştı; katmanlı hero için kesim görseller yoktu.
5. **Scroll Craft motoru ve araçları yoktu:** ffmpeg yok; görsel üretimi ve playwright onaysızdı. Katman kesimleri, kaydırmaya bağlı video ve kare kare doğrulama yapılamadı.
6. **Öncelik işlevdi.** P02–P07 arama, ilan, talep, hesap ve güvenliğe ayrıldı; hareket turu plan gereği P12'de.
7. **Tarayıcı desteği.** CSS kaydırma zaman çizelgesi her tarayıcıda yok; desteklemeyenlerde sahne durağan.

---

## 3. P12 uygulama planı (henüz uygulanmadı)

### 3.1 P12 başında kullanıcı kararları
| # | Karar | Önerim | Neden |
|---|---|---|---|
| K1 | **GSAP + ScrollTrigger** eklensin mi? (`gsap` npm paketi, yerelden `/vendor/gsap/` ile sunulur, CDN yok) | **Evet**: imza sekansı, hero çıkışı ve "Nasıl çalışır" için | Kaydırmaya bağlı sürekli zaman çizelgeleri (scrub), sabitleme (pin), `gsap.matchMedia()` ile mobil ve azaltılmış hareket ayrımı, tarayıcılar arası tutarlılık. Basit hover/geçişler CSS'te kalır. Lisans ve boyut P12 başında resmî kaynaktan doğrulanır. |
| K2 | Hero katmanları için **alfa kesim görseller** (ön plan bitki, özne) | Video açık kaldıkça gerek yok; fotoğraf hero'ya dönülürse evet | Katmanlı derinlik Scroll Craft'ın temel önerisi; araç ya da üretim onayı ister. |
| K3 | Kaydırmaya bağlı (scrub) video için **yoğun anahtar kareli yeniden kodlama** (ffmpeg) | İsteğe bağlı | Normal web kodlaması ileri-geri sararken takılır. Yalnız sekansta video kullanılacaksa gerekir. |
| K4 | **Sayfa geçişleri** (View Transitions, kart görseli → ilan sayfası) | Evet, yalnız ilerletici iyileştirme | Paket gerekmez. Desteklemeyen tarayıcıda normal gezinme; geri/ileri doğal kalır. |
| K5 | Yumuşak kaydırma kütüphanesi (Lenis vb.) | **Hayır** | Ana sözleşme: kontrolsüz smooth scroll ve scroll lock yok. |

### 3.2 Ana sayfa duygu eğrisi (hedef)
| Bölüm | Duygu | Ekranda ne yapar | Hareket türü |
|---|---|---|---|
| Hero | Merak | Video, başlık maskeden yükselir; çıkışta video uzaklaşır, başlık hızla kalkar | Video + kaydırma paralaksı (scrub) |
| İlanlar | Yakınlık | Kartlar bir kez, 40 ms arayla belirir | Kademeli giriş (bir kez) |
| Kategori dizini | Keşif | Önizleme görseli kliple yön değiştirerek geçer | Etkileşimli klip |
| Hikâye | Sıcaklık | Klip açılımı + görselin içi ters yönde hafif kayar | Klip + iç paralaks |
| Nasıl çalışır | Netlik | İki yol (kiralayan / sahip) adımları birleştiren çizgi kaydırmayla çizilir | SVG çizgi scrub |
| Güven | Sükûnet | **Bilinçli sessizlik**, hareket yok | — |
| Bir cumartesi (doruk) | Tanınma | Sabitlenmiş sahne; güneş yayı, saat, kare geçişleri ve günden akşama renk kaydırmayla **sürekli** ilerler | Pin + scrub zaman çizelgesi (en uzun bölüm) |
| SSS | Rahatlama | Yanıtlar yükseklik geçişiyle açılır | CSS `::details-content` |
| Kapanış | Karar | Büyük başlık tek maske açılımıyla gelir, CTA'da basma | Tek maske |

### 3.3 İş paketleri
Her pakette yazılı olarak bulunacak: başlangıç/bitiş değerleri, tetik, süre/eğri, mobil davranış, azaltılmış hareket, JS yok/hata yedeği. Bu bilgiler `design-system-v2.md` hareket tablosuna da işlenir.

1. **Altyapı** (K1 onaylanırsa):
   - `gsap` + ScrollTrigger yerelden yüklenir, yalnız ana sayfada ve sona `defer` ile; tek modül `js/v2-hareket.js`.
   - `gsap.matchMedia()` üç durum: masaüstü, mobil, azaltılmış hareket.
   - Başlangıç durumları CSS'te değil, JS çalışınca verilir. Betik yüklenmezse içerik görünür kalır.
   - Mevcut CSS kaydırma animasyonları korunur ya da GSAP sürümüyle çakışmayacak şekilde kaldırılır; aynı öğeye iki sistem uygulanmaz.
2. **Hero:**
   - Kaydırmayla video ölçek 1 → 1,08 ve hafif kararma; başlık satırları farklı hızlarda kalkar.
   - Arama paneli sabit kalır ve hep kullanılabilir.
   - Mobil: fotoğraf, paralaks yok.
3. **İlanlar ve kategori dizini:**
   - Kartlarda bir kerelik kademeli giriş (opaklık + 12 px, 300 ms, 40 ms ara). Veri geç gelirse yalnız yeni kartlar.
   - Dizinde yönlü klip geçişi, 250 ms.
4. **Hikâye:** mevcut klip korunur; görselin içine ters yönlü %6 iç paralaks (scrub).
5. **Nasıl çalışır:**
   - İki akışta adımları bağlayan SVG çizgi kaydırmayla çizilir (`stroke-dashoffset`); adım numaraları çizgi ulaşınca vurgulanır.
   - Mobil: çizgi dikey, yalnız bir kez.
6. **Bir cumartesi (imza, doruk):**
   - IntersectionObserver'lı adım değişimi yerine sabitlenmiş, kaydırmaya bağlı tek zaman çizelgesi:
     - güneş yay boyunca sürekli ilerler;
     - kareler çapraz geçişle değişir;
     - dev saat rakamları kayar;
     - zemin rengi günden akşama geçer;
     - 4. adımda kırpma açılımı.
   - Snap yok.
   - Adım metinleri DOM'da sırayla okunur; ekran okuyucu ve klavye için içerik aynı kalır.
   - Mobil: sabitleme yok; adımlar alt alta, her biri tek giriş hareketiyle.
7. **SSS ve kapanış:** `details` yükseklik geçişi (desteklenmezse anında açılır); kapanış başlığında tek maske açılımı.
8. **Sayfa geçişleri (K4):** Keşfet ve ana sayfa kartından ilan sayfasına görsel geçişi (`@view-transition { navigation: auto; }` + ortak `view-transition-name`). Geri/ileri, odak ve kaydırma konumu doğal kalır.
9. **Mikro etkileşimler:**
   - Favori kalbi 0,9 → 1 (160 ms).
   - Filtre çipleri, panel ve talep onayı mevcut sürelerle gözden geçirilir.
   - Sık kullanılan ekranlarda (panel, sihirbaz, hesap) yeni hareket **eklenmez**.
10. **Video döngüsü:** karartma süresi ve noktası gözle ayarlanır; K3 onaylanırsa dikişsiz döngü için türev dosya.

### 3.4 Sınırlar ve bütçeler
- Yalnız `transform`, `opacity`, `clip-path`. Yerleşim özelliği canlandırılmaz.
- Yükleme anında tek koordineli hareket; bölüm girişlerinde tekrar eden "aşağıdan belir" kalıbı yok.
- Süreler: mikro 120–220 ms, panel 200–350 ms, editoryal 450–700 ms. Eğriler `--ease-strong-out` / `--ease-strong-in-out`.
- **Performans hedefleri:** LCP ≤ 2,5 sn, INP ≤ 200 ms, CLS ≤ 0,1. Eklenen JS'nin sıkıştırılmış boyutu ölçülüp raporlanır. Ana sayfa dışında GSAP yüklenmez.
- **Azaltılmış harekette:** konum ve ölçek değişimi yok; renk ve opaklık geçişleri 200 ms; video yok; sekans adımları yine değişir.
- Kaydırma kilitlenmez, hız değiştirilmez; klavye ile Space/PgDn gezinmesi aynı sonucu verir.

### 3.5 Doğrulama (P12'de çalıştırılacak, şu an NOT RUN)
- **Kare kare kaydırma:** her bölüm altı konumda; 1440, 1920, 768, 390, 320'de görüntü ve kontak sayfası.
- **Hareket kaydı** (DevTools ekran kaydı).
- **Yavaşlatma ve sağlamlık:** 2–5× yavaşlatılmış izleme; azaltılmış hareket geçişi; JS kapalı ve betik yükleme hatası durumları.
- **Erişilebilirlik:** klavye ile sonuna kadar gezinme, %200 yakınlaştırma.
- **Performans:** LCP, INP ve CLS izi (performans kaydı); CPU yavaşlatmalı (4×) ölçüm.
- **Tarayıcılar:** Firefox ve Safari (erişilemezse NOT RUN); gerçek telefon.
- **İnceleme:** `review-animations` skill'i (kullanıcı çağırır); önce/sonra kanıtı ve kullanıcı görsel onayı.

### 3.6 Riskler
- GSAP yalnız ana sayfaya eklense bile bakım ve güncelleme yükü getirir. CSS ile yapılabilen yerde CSS kalır.
- Sabitlenmiş sekans küçük ekranda ve %200 yakınlaştırmada içerik kırpabilir; mobilde sabitleme kapalı tutulur.
- Videodaki BONY logosu marka/telif açısından risk; yayına almadan (P13) önce yeniden değerlendirilmeli.

---

## 4. P12'de uygulananlar (2026-12-19)

### Kararlar
| # | Karar | Sonuç | Neden |
|---|---|---|---|
| K1 | GSAP + ScrollTrigger | **Eklenmedi** | Oturum kuralı: yeni paket kurulumu yok. Kaydırmaya bağlı hareketler tarayıcının kendi özellikleriyle (CSS kaydırma zaman çizelgesi, küçük `requestAnimationFrame` döngüsü) yapıldı. |
| K2 | Alfa kesim hero katmanları | Yapılmadı | Video hero açık; görsel üretim/düzenleme aracı yok. |
| K3 | Scrub için yeniden kodlanmış video | Yapılmadı | ffmpeg yok; sekansta video kullanılmıyor. |
| K4 | Sayfa geçişleri | **Yapıldı**, yalnız kök çapraz geçiş | Paket gerekmez. Kart → ilan görsel geçişi yapılmadı: ilan görseli veri gelince çizildiği için yeni sayfanın ilk karesinde yok; yarım bir geçiş yerine sade geçiş seçildi. |
| K5 | Yumuşak kaydırma kütüphanesi | Hayır | Sözleşme gereği. |

### Uygulanan hareketler
| Öğe | Hareket | Tetik | Mobil | Azaltılmış hareket | JS/destek yoksa |
|---|---|---|---|---|---|
| "Bir cumartesi" güneşi | Gün çizgisinde **sürekli** ilerler; saat, ekran ortasının iki adım merkezi arasındaki konumundan ara değerlenir (10.33 → 21.25) | Kaydırma (`requestAnimationFrame`, pasif dinleyici) | Sahne yok (≥ 64em) | Kapalı; adım adım geçiş kalır | Eski adım geçişi; içerik listede |
| "Nasıl çalışır" çizgisi | Adım numaralarını bağlayan 2px çizgi `scaleY 0 → 1` | CSS `view-timeline` (`entry 40%` → `cover 60%`) | Aynı | Çizgi yok | Çizgi yok |
| SSS yanıtları | Yükseklik açılımı 240 ms, `--ease-strong-out` | Tıklama / klavye | Aynı | Anında açılır | Anında açılır |
| Sayfa geçişi | Kök çapraz geçiş 180 ms | Aynı kökenli gezinme | Aynı | Yok | Normal gezinme |

Yalnız `transform`, `opacity` ve tarayıcının kendi `::details-content` yüksekliği canlandırılır. Kaydırma kilitlenmez, hız değişmez; Space/PgDn ile aynı sonuç.
