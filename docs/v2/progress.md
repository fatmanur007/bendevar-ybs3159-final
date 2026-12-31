# BendeVar 2.0 — İlerleme Kaydı

Master belge: `BendeVar_2.0_Claude_Prompt_Paketi.md` · Sözleşme § 0.8 gereği her aşama sonunda güncellenir.

## Durum özeti

| Aşama | Durum | Branch |
|---|---|---|
| P00 — Ön kontrol | Tamamlandı · rapor sunuldu · yedek düzeni onaylandı ve uygulandı | `v2/p00-on-kontrol` |
| P01 — Art direction | Onaylandı: A + B'nin cümle araması (`prototypes/p01/a2`) | `v2/p01-art-direction` |
| P02 — Görsel temel, ortak navigasyon, ana sayfa | Tamamlandı · kullanıcı onayladı (2026-12-07) | `v2/p02-ana-sayfa` |
| P03 — Hakkımızda, Galeri/İlham, İletişim ve yardım | Tamamlandı · kullanıcı onayladı (2026-12-07) | `v2/p03-sayfalar` |
| P04 — Backend, veri tabanı, kimlik, ortak API | Tamamlandı · kullanıcı onayladı (2026-12-07) | `v2/p04-backend` |
| P05 — Arama, konum, harita, filtreler, favoriler | Tamamlandı · kullanıcı onayladı (2026-12-08) | `v2/p05-arama` |
| P06 — İlan sayfası, kiralama talebi | Tamamlandı · kullanıcı onayladı (2026-12-10) | `v2/p06-ilan` |
| P07 — Eşya sahibi merkezi, hesap alanı | Tamamlandı · kullanıcı onayladı (2026-12-10) | `v2/p07-hesap` |

## P00 — Ön kontrol, yedekleme ve teknik strateji (2026-12-07)

**Rapor:** `docs/v2/p00-on-kontrol-raporu.md` · **Baseline:** `docs/v2/baseline/`

### Yedek ve çalışma düzeni (kullanıcı onayıyla uygulandı)

1. **Arşiv kopya:** `Desktop\BendeVars_v1_ders_2026-12-07`, yani v1'in dokunulmamış tam kopyası. `diff -r` ile birebir aynı olduğu doğrulandı (44 dosya, 9 MB). Bu klasör üzerinde çalışılmaz.
2. **Yerel git:** `BendeVars` içinde `git init`, uzak sunucu yok, push yok.
   - `main` → `v1 baseline` commit'i, etiket `v1-ders-baseline`.
   - `v2/p00-on-kontrol` → bu belgeler ve baseline görüntüleri.
   - Depo ayarı: `core.autocrlf=false`. Sistem genelindeki `true` ayarı branch değişiminde LF dosyaları CRLF'ye çevirip site dosyalarını değiştirecekti.
   - Commit kimliği: global git kimliği tanımlı olmadığı için commit başına geçici, yerel bir kimlik kullanıldı (`BendeVar Yerel <bendevar-yerel@localhost>`). Kalıcı ayar yapılmadı.

### Değişen / eklenen dosyalar
- Eklendi: `docs/v2/progress.md`, `docs/v2/p00-on-kontrol-raporu.md`, `docs/v2/baseline/**` (65 PNG, 2 trace, Lighthouse raporu).
- Site dosyalarında (HTML, CSS, JS, görseller, video, mevcut belgeler) **değişiklik yok**.

### Çalıştırılan testler ve gerçek sonuçlar
- 6 sayfa × 5 genişlik: ilk ekran ve tam sayfa görüntüleri. Yatay taşma yok. Kırık görsel yok (dialog `<img>` src eksik, bilinen H3).
- Ürün filtresi, ürün dialog'u (odak, Escape, scrollTop), galeri lightbox (Enter, →, Escape, odak dönüşü), mobil menü (Enter/Escape), hero video duraklat, reduced-motion, form boş/geçerli gönderim ve ağ isteği kontrolü: **PASS**.
- Performans (localhost, lab): LCP 225 ms masaüstü / 328 ms mobil CPU 4×, CLS 0.
- Lighthouse urunler: A11y 100 / BP 96 / SEO 100; CLS 0,215 (kısıtlamasız tekrar ölçümde 0; **doğrulanmadı**).
- **NOT RUN:** gerçek ağ kısıtlama (MCP izin listesiyle desteklenmiyor), Firefox/Safari, ekran okuyucu, JS kapalı tarayıcı testi (yalnız kod incelemesi), `320_hakkimizda_tam.png` (zaman aşımı), gerçek fontlarla görüntü.

### Kalan riskler
Video/posterdeki marka izleri; Google Fonts dış bağımlılığı; `view()` animasyonlarının tam sayfa yakalamada içeriği gizlemesi; urunler CLS şüphesi; doğrulanmış işletme bilgisi yok; resmî belge araştırması yapılmadı.

### Geri alma noktası
- Arşiv kopya: `Desktop\BendeVars_v1_ders_2026-12-07`.
- Git: `git switch main` (etiket `v1-ders-baseline`).

### Açık kararlar (kullanıcıda)
1. Esas alınacak klasör `BendeVars` mı (masaüstünde `BendeVars son` da var)?
2. Teknoloji kararından önce resmî belge araştırması için web erişimine izin.
3. Video/hero görsellerindeki marka izlerinin ele alınışı.
4. Mimari seçenek (öneri: C — hibrit).

### Sonraki aşama
P01 — Art direction. Kullanıcının açık istemi olmadan başlanmaz.

### Kullanıcı kararları (P00 sonrası)
- Esas klasör `BendeVars`; `BendeVars son` ve ZIP'e dokunulmaz.
- Yalnız resmî belgelerde salt okunur web araştırması; proje dosyası ve kişisel veri dışarı gönderilmez; MCP güvenlik ayarları değişmez.
- Hero videosundaki BONY gibi yabancı marka izleri nihai tasarımda kullanılmaz; orijinaller şimdilik değişmez.
- Mimari C değerlendirilmeye devam eder; kesin yığın ayrıca onaya sunulur.
- Git kimliği ve satır sonu ayarları olduğu gibi kalır.

## P01 — Art direction (2026-12-07)

**Belge:** `docs/v2/p01-art-direction.md` · **Prototipler:** `prototypes/p01/` · **Önizlemeler:** `docs/v2/p01/onizleme/` (28 PNG)

### Yapılanlar
- Kullanılan skill'ler: frontend-design, scroll-craft (yalnız ilkeleri; motoru ffmpeg/playwright/kie.ai istediği için kullanılmadı), animate.
- Kullanıcı onayıyla izole prototip: `prototypes/p01/a` (Mahalledeki keşif) ve `prototypes/p01/b` (Bir eşyanın ikinci hayatı), seçim sayfası `prototypes/p01/index.html`.
- Kullanıcı isteğiyle hibrit önizleme: `prototypes/p01/h` (B'nin açılışı ve sekansı + A'nın arama paneli ve envanteri).
- Kullanıcı A'yı seçti, B'nin cümle aramasını istedi: `prototypes/p01/a2` (A'nın kopyası + `a2.css`).
- Önizleme paneli için `.claude/launch.json` (yerel `python -m http.server 8765`); commit edilmedi.
- Kullanıcı onayıyla yerel OFL fontlar: Plus Jakarta Sans, Inter, Fraunces (yalnız B). Kaynak: `github.com/google/fonts`; lisanslar `prototypes/p01/fonts/`.
- BONY çözüm seçenekleri ve ek görsel riskleri belgelendi.

### Değişen / eklenen dosyalar
- Eklendi: `prototypes/p01/**` (4 HTML, 4 CSS, 1 JS, 3 font + 3 lisans), `docs/v2/p01-art-direction.md`, `docs/v2/p01/onizleme/*.png`.
- Güncellendi: `docs/v2/progress.md`.
- Site dosyalarında (HTML, CSS, JS, görseller, video, mevcut belgeler) **değişiklik yok**. `css/tokens.css` yalnız `<link>` ile okunuyor.

### Çalıştırılan testler ve gerçek sonuçlar
- 1440, 1920, 390, 320 genişliklerde yatay taşma yok (a2 dahil).
- Arama: 1440, 1920 ve 390'da tamamı ilk ekranda; **320×640'ta yalnız ilk alan** görünüyor.
- Arama doğrulaması, ağ isteği 0, imza sekansı adımları, envanter önizleme, klavye odağı, azaltılmış hareket (0 animasyon), `IntersectionObserver` yokken yedek düzen: **PASS**.
- Konsol temiz.
- Test sırasında bulunup düzeltilenler: güneş çizgisinin yatay taşması, JS'siz başlığın açık zeminde okunmaması, başa sıçramada sekansın sıfırlanmaması, gömülü zeminde ikincil metin kontrastı, B maske görsellerinin yanlış ölçeklenmesi.
- **NOT RUN:** Firefox/Safari, gerçek cihaz, ekran okuyucu, ağ kısıtlama/LCP, tamamen kapalı JS, video kare incelemesi, Lighthouse.

### Kalan riskler
- `field-sizing` Safari'de yok (B ve a2 araması; yedek `size` var).
- Cümle araması P05'te filtrelerle uzayabilir.
- Hero matkabı, gal04 ve gal03'te olası marka izleri.
- Tam sayfa görüntüleri sticky sahneyi temsil etmez.

### Geri alma noktası
`git switch v2/p00-on-kontrol` ya da `main`; prototipler yalnız `prototypes/p01/` altında, silinmesi siteyi etkilemez.

### Açık kararlar (kullanıcıda)
1. ✅ Konsept onaylandı (2026-12-07): A + B'nin cümle araması, `prototypes/p01/a2` bu hâliyle; B'den başka parça eklenmeyecek.
2. Fraunces: A seçildiği için gerekmiyor.
3. Hero videosu: öneri fotoğraf hero, video kullanılmaz.
4. Görsel riskleri P02'de ele alınsın mı?

### Sonraki aşama
P02 — kullanıcının açık onayı olmadan başlanmaz.

## P02 — Görsel temel, ortak navigasyon ve ana sayfa (2026-12-07)

**Belge:** `docs/v2/design-system-v2.md` · **Sonra görüntüleri:** `docs/v2/p02/sonra/` · **Önce:** `docs/v2/baseline/` (aynı viewport ve dosya adları)

### Yapılanlar
- P01'de onaylanan yön (A + cümle araması) canlı ana sayfaya uygulandı.
- Ortak header (masaüstü sticky, ana sayfada fotoğraf üstü saydam; mobilde native `<dialog>` çekmece) ve footer altı sayfaya uygulandı. Altı rota ve bağlantıları korundu.
- Konum paneli (yalnız `localStorage`) ve hesap paneli (üyelik yok, gelecekteki yerleşim) native `popover` ile eklendi.
- Ana sayfa 9 bölüm: hero + cümle araması, yakınındaki eşyalar (demo veri), 3 kategori dizini, hikâye, iki akışlı "Nasıl çalışır", güvenli kiralama ilkeleri + bugünkü kapsam, "Bir cumartesi" imza sekansı, SSS + "Eşyanı kirala" çağrısı, footer.
- Arama gerçek GET URL ölçütlerine bağlı (`?q=&konum=&alis=&iade=#ilanlar`); demo katalogda süzer, konum ve tarihin süzmede kullanılamadığını açıkça yazar.
- Google Fonts kaldırıldı: Plus Jakarta Sans ve Inter yerel, Türkçe alt küme WOFF (48 KB + 68 KB, OFL).

### Mimari kararlar
- Vanilla HTML/CSS/JS korundu; yeni bağımlılık yok. Font alt kümesi bilgisayarda zaten kurulu olan `fontTools` ile üretildi (yeni paket kurulmadı).
- `style.css` değiştirilmedi; v2 kuralları ayrı `css/v2.css` (6 sayfa) ve `css/v2-home.css` (ana sayfa) dosyalarında. Eski header/footer kuralları kullanılmıyor, temizliği P12'de.
- `tokens.css`'e yalnız yeni adlar eklendi (§ 17); mevcut değer değişmedi.
- `script.js`'te tek satır: aktif sayfa denetimi `[data-site-header]` seçicisine geçti. Eski menü ve hero video kodu yeni işaretlemede çalışmaz, sessizce atlanır.
- **Hero videosu kullanılmıyor** (BONY marka izi; P01 önerisi). `assets/video/` dosyaları silinmedi, değiştirilmedi.
- Sıra, master paketteki 9 bölümlük akışı izler; imza sekansı (a2'de 2. sıradaydı) 7. bölüme taşındı.

### Değişen / eklenen dosyalar
- Değişti: `index.html` (yeniden kuruldu), `hakkimizda.html`, `urunler.html`, `galeri.html`, `kirala.html`, `iletisim.html` (yalnız `<head>` font/stil/betik satırları, header ve footer), `css/tokens.css` (§ 17 eklendi), `js/script.js` (1 seçici).
- Eklendi: `css/v2.css`, `css/v2-home.css`, `js/v2.js`, `assets/fonts/` (2 WOFF + 2 OFL), `docs/v2/design-system-v2.md`, `docs/v2/p02/sonra/*.png` (13).
- Orijinal görsel, video, logo ve `docs/design-system.md` / `docs/design-dna.json` **değişmedi**.

### Çalıştırılan testler ve gerçek sonuçlar (Chrome DevTools MCP, Chromium, localhost)
- **Viewport'lar:** 1440×900, 1920×1080, 768×1024, 390×844, 320×640; ilk ekran ve tam sayfa, önce kaydırılıp lazy görseller yüklendikten sonra çekildi. Yatay taşma yok, kırık görsel yok.
- **Arama:** İlk ekranda.
  - 1440, 1920, 768 ve 390'da tamamı görünüyor.
  - 320×640'ta alanlar görünüyor, düğme ekranın altında.
- **Arama davranışı:**
  - Boş gönderim hata verir ve odağı eşya alanına taşır.
  - "kamp çadırı" ve "CADIR" ile g04, "kamera" ile g07 bulunur.
  - "bisiklet" boş durum mesajını gösterir.
  - Aynı gün ve geçmiş tarih hata verir.
  - Geçerli arama URL'ye yazılır ve sonuçlara gidilir.
  - Geri tuşu önceki ölçütü geri getirir; "Aramayı temizle" çalışır.
  - Dizindeki ada tıklamak o eşyayı arar.
  - **PASS.**
- **Header:** Ana sayfada arama paneli header'ın altına girince dolu zemine geçer. Diğer 5 sayfada sticky. `aria-current` her sayfada tek ve doğru. **PASS.**
- **Çekmece (390):**
  - Açılış, odak kapat düğmesinde ve `aria-expanded` doğru.
  - Escape, geri tuşu ve dış tıklama kapatır.
  - Çekmeceden konum paneline geçiş çalışır; konum kaydı başlık ve arama alanına yansır.
  - **PASS.**
- **Klavye (1440):** Atla bağlantısı → logo → 5 menü → Konum (Enter ile panel açılır, Tab panel içine girer). **PASS.**
- **Azaltılmış hareket:** Yüklemede ve sekansta çalışan animasyon 0, `scroll-behavior: auto`, sekans adımları yine değişir. **PASS.**
- **JS kapalı** (sandbox iframe, 1440 ve 390):
  - `js` sınıfı yok.
  - Menü bağlantıları görünür, "Menü" düğmesi gizli.
  - Sekans liste düzeninde, satır görselleriyle.
  - 9 kart görünür.
  - **PASS.**
- **Mevcut işlevler:** Ürün detay penceresi (`urunler.html`), galeri büyük görünümü (`galeri.html`) ve ilan formu doğrulaması (`kirala.html`, 6 hatalı alan + özet odağı). **PASS.**
- **Konsol:** 6 sayfada hata ya da uyarı yok.
- **Lighthouse (mobil, ana sayfa):** Erişilebilirlik 100, En iyi uygulamalar 100, SEO 100. Performans kategorisini bu araç ölçmüyor.
- **Performans izi (localhost, kısıtlamasız):**
  - LCP 207 ms, CLS 0.00. Ağ kısıtlama bu ortamda desteklenmedi; bu sayı gerçek kullanıcı deneyimini temsil etmez.
  - "Image delivery" ~765 KB tasarruf öneriyor (hero görselleri). Mevcut görseller değiştirilmedi.
- **NOT RUN:** Firefox/Safari, gerçek cihaz, ekran okuyucu, ağ kısıtlamalı LCP/INP, Lighthouse performans skoru. Diğer 5 sayfanın tam sayfa sonra görüntüleri alınmadı; yalnız 1440 ilk ekran ve 390 `urunler` incelendi.

### Kalan riskler
- `field-sizing` Safari ve Firefox'ta yok; arama alanları `size` özniteliğiyle sabit genişlikte kalır.
- `@starting-style`, `allow-discrete` ve `popover` geçişleri eski tarayıcılarda animasyonsuz çalışır (işlev aynı).
- Header 90rem ızgarada, diğer 5 sayfanın içeriği 75rem kapta: masaüstünde sol kenarlar hizalı değil. P03 sayfa yeniden tasarımında giderilecek.
- Konum ve tarih yalnız gösterim; gerçek süzme P05'te.
- Hero görselinde matkap (olası marka izi), gal03 ve gal04 riskleri açık (P01 § görsel riskleri).
- Tam sayfa görüntüleri sticky sekansın yalnız bir anını gösterir.

### Geri alma noktası
`git switch v2/p01-art-direction` (P02 öncesi). P02 tek commit'tir; `git revert` ile geri alınabilir. Orijinal varlıklara dokunulmadı.

### Onay
✅ Kullanıcı yeni ana sayfayı onayladı (2026-12-07): "Onaylıyorum".

### Sonraki aşama
P03 (Hakkımızda, Galeri/İlham, İletişim). Kullanıcının açık isteği olmadan başlanmaz.

## P03 — Hakkımızda, Galeri/İlham, İletişim ve yardım (2026-12-07)

**Belgeler:** `docs/v2/design-system-v2.md` › 7 · `docs/v2/eksik-bilgiler.md` · **Sonra:** `docs/v2/p03/sonra/` · **Önce:** `docs/v2/baseline/` (aynı viewport ve dosya adları) · **Lighthouse:** `docs/v2/p03/lighthouse/`

### Kullanıcı kararları (2026-12-07)
- gal03 ve gal04'teki olası marka izleri: **olduğu gibi kullan** (orijinaller değişmedi, risk açık kayıt).
- Doğrulanmış ekip, rakam ve iletişim bilgisi: **yok, uydurma**. Tek kanal Instagram @bendevarclub.

### Yapılanlar
- **Hakkımızda:** Mevcut başlık ve giriş metni korundu. Hikâye fotoğrafı (giriş, LCP), sorun (rakamsız), "Neden mahallede kiralamak?", misyon/vizyon/değerler (güven, sürdürülebilirlik, samimiyet), iki taraflı paylaşım (gal01), güven yaklaşımı (bugün / gerçek kiralamadan önce), kapanış çağrısı.
- **Galeri → "İlham ve keşif":** Rota aynı. Konsept görsel uyarısı en başta; altı sahne asimetrik editoryal ritimde, her birinde açıklama ve "Bu sahnedeki eşyaları ara" bağlantıları (ana sayfadaki demo aramaya). Büyük görünüm (`gallery.js`, değişmedi) klavyeyle çalışır ve fotoğrafın tamamını gösterir. Mobilde doğal akış.
- **İletişim ve yardım:** Altı yardım konusu (SSS grubuna ve konusu seçili forma bağlı), doğrulanmış kanal listesi, erişilebilir form (boş / hata / başarılı demo durumları ayrı), beş gruplu SSS, yasal metinlerin henüz olmadığına dair not.
- Üç sayfa header ile aynı 90rem ızgarada: P02'deki sol kenar hizasızlığı bu sayfalarda kapandı.

### Mimari kararlar
- Yeni bağımlılık yok. Yeni dosyalar: `css/v2-sayfa.css` (3 iç sayfa), `js/v2-iletisim.js` (yalnız İletişim).
- Ortak parçalar tekrar yazılmadı: `--v2-fs-h2/h3`, `.v2-h2` ve `.v2-sss` `v2-home.css`'ten `v2.css` › 9'a taşındı (değerler birebir aynı). Ana sayfa ölçüleri taşımadan önce ve sonra aynı ölçüldü.
- `validation.js` kirala formuna sıkı bağlı olduğu için değiştirilmedi; iletişim formu aynı deseni izleyen ayrı, küçük bir dosya kullanır.
- Form hiçbir veri göndermez ve saklamaz (`fetch`, `action`, `localStorage` yok). JS yoksa düğme devre dışı: GET ile kişisel veri URL'ye düşmez.
- Menü adı "Galeri" korundu (P02'de onaylanan header); sayfa başlığı ve `<title>` "İlham ve keşif".
- Hareket: yalnız Hakkımızda giriş fotoğrafında yükleme (transform, LCP'yi geciktirmez) ve iki taraf fotoğrafında kaydırmaya bağlı klip; galeride yalnız fareyle hover. Sahne başına giriş animasyonu yok.

### Değişen / eklenen dosyalar
- Değişti: `hakkimizda.html`, `galeri.html`, `iletisim.html` (yalnız `<head>` ve `<main>`; header/footer aynı), `css/v2.css` (§ 9 eklendi), `css/v2-home.css` (taşınan kurallar çıkarıldı), `docs/v2/design-system-v2.md`, `docs/v2/progress.md`.
- Eklendi: `css/v2-sayfa.css`, `js/v2-iletisim.js`, `docs/v2/eksik-bilgiler.md`, `docs/v2/p03/sonra/*.png` (34), `docs/v2/p03/lighthouse/` (3 rapor).
- `style.css`, `script.js`, `gallery.js`, `validation.js`, orijinal görseller, logo, video **değişmedi**.

### Çalıştırılan testler ve gerçek sonuçlar (Chrome DevTools MCP, Chromium, localhost)
- **Viewport'lar:** 1440×900, 1920×1080, 768×1024, 390×844, 320×640; üç sayfa için ilk ekran ve tam sayfa (lazy görseller kaydırılarak yüklendikten sonra). Yatay taşma yok, kırık görsel yok (Galeri'de "kırık" sayılan tek öğe, açılmamış büyük görünümün boş `<img>`'i). Tam sayfa görüntülerinde kaydırmaya bağlı klip ara durumda görünebilir.
- **Etkileşim görüntüleri:** `1440_galeri_lightbox`, `1440_iletisim_hata-ozeti`, `1440_iletisim_demo-basari`, `390_galeri_menu-acik`.
- **İletişim formu:**
  - Boş gönderim: 4 alanlı özet, odak özette, 4 alan `aria-invalid`, hata metni `aria-describedby`'da ipucundan önce.
  - Özet bağlantısı alanı odaklar. "Bu konuda yaz" konuyu seçer ve odağı konu alanına verir.
  - Hatalı e-posta ve kısa mesaj doğru mesajları verir; sayaç güncellenir.
  - Düzeltilince başarılı demo durumu görünür ve odak alır; URL değişmez; `localStorage`'da yalnız önceden var olan `bendevar-konum`.
  - **PASS.**
- **Galeri:** Enter ile açılır, → ile "4 / 6", Escape kapatır, odak açan fotoğrafa döner. Dokuz eşya bağlantısının hepsi ana sayfa aramasında ilgili eşyayı buluyor ("Kamp çantası" aramasında çadır da çıkıyor: P02 aramasının kök eşleşmesi). **PASS.**
- **Çekmece (390, Galeri):** Açılır, odak "Menüyü kapat"ta, aktif sayfa "Galeri", Escape kapatır, odak "Menü"ye döner. **PASS.**
- **Azaltılmış hareket (Hakkımızda):** Yüklemede ve kaydırmada animasyon 0, klip yok. **PASS.**
- **JS kapalı** (sandbox iframe): içerik ve tüm fotoğraflar görünür, menü bağlantıları görünür, iletişim düğmesi devre dışı. **PASS.**
- **Bağlantılar:** 6 sayfada yinelenen `id` yok, kırık sayfa içi ya da sayfalar arası çapa yok, tüm iç sayfalar 200. Her sayfada tek `h1`.
- **Konsol:** 6 sayfada hata ya da uyarı yok.
- **Lighthouse (mobil):** Hakkımızda, Galeri, İletişim: Erişilebilirlik / En iyi uygulamalar / SEO 100. İlk ölçümde İletişim SSS grup başlıkları gömülü zeminde 4.22:1 kaldı (96); ana metin rengine çekildi, yeniden ölçümde 100. Hakkımızda ve Galeri'de CLS 0.04 (hedef ≤ 0.1).
- **Ana sayfa gerilemesi:** SSS ve "Nasıl çalışır" yükseklikleri, SSS başlık/satır ölçüleri ve sayfa yüksekliği taşımadan önce ve sonra aynı (1440).
- **NOT RUN:** Firefox/Safari, gerçek cihaz, ekran okuyucu, ağ kısıtlamalı performans ölçümü, Tab tuşuyla üç sayfanın baştan sona yürünmesi (odak sırası DOM sırasından ve hedefli testlerden çıkarıldı).

### Kalan riskler
- Galeri 2. sahnede (raf) masaüstünde metin solda, fotoğraf sağda görünür ama DOM ve Tab sırası fotoğraf → metin.
- CLS 0.04 kaynağı ayrıştırılmadı (font değişimi olası).
- gal03, gal04 ve hero matkabı marka izi riskleri açık (kullanıcı kararıyla).
- Gerçek bilgi eksikleri `docs/v2/eksik-bilgiler.md`'de; yasal metinler yok.
- `urunler.html` ve `kirala.html` hâlâ 75rem kapta (P05/P07'de).

### Geri alma noktası
`git switch v2/p02-ana-sayfa` (P03 öncesi). P03 tek commit'tir; `git revert` ile geri alınabilir.

### Onay
✅ Kullanıcı üç sayfayı onayladı (2026-12-07): "Onaylıyorum".

### Sonraki aşama
P04 (backend, veri tabanı, kimlik). Kullanıcı üç sayfayı onaylamadan ve mimari C teknoloji seçimi onaya sunulmadan başlanmaz.

## P04 — Backend, veri tabanı, kimlik ve ortak API temeli (2026-12-07)

**Belgeler:** `docs/v2/p04-teknoloji-onerisi.md` (onaylı karar) · `docs/v2/p04-veri-modeli.md` (veri sözlüğü, ilişkiler, saklama) · `docs/v2/p04-api.md` (API sözleşmesi) · `README.md` (çalıştırma)

### Kullanıcı kararları (2026-12-07)
- Mimari C (hibrit) teknoloji seçimi ve beş npm paketinin kurulması: **"Onaylıyorum"**.

### Yapılanlar
- **Önce belge, sonra kod:** veri modeli ve API sözleşmesi yazıldı, kod onlara göre kuruldu.
- **Sunucu:** Node.js 26 + Fastify 5. Onaylı statik sayfalar ve `/api/*` aynı kökenden (`npm start` → `http://127.0.0.1:8765/`). Sunucu yalnız kökteki `.html` sayfalarını ve `css/`, `js/`, `assets/` klasörlerini sunar; `server/`, `docs/`, `.env`, `node_modules/`, `.git/` dışarıya kapalı.
- **Veri tabanı:** Node'un yerleşik SQLite'ı, `STRICT` tablolar. 4 göç (up + down), 29 uygulama tablosu: paketteki listenin tamamı + erişim için gereken `user_roles`, `sessions`, `auth_tokens`, `conversation_participants`, `support_ticket_messages`, `dev_mail_outbox`, `app_meta`.
  - Para tam sayı kuruş; kiralamada fiyat ve komisyon anlık görüntüsü.
  - Dört ayrı durum ekseni ve `rental_status_events` tarihçesi.
  - Özel adres ve koordinat kamusal ilandan ayrı tabloda. İlandaki kamusal koordinat en fazla 2 ondalık (~1 km, CHECK).
  - Yumuşak silme; saklama politikası önerisi ve `npm run db:retention`.
- **Veri tabanı düzeyindeki kurallar** (uygulama koduna ek savunma):
  - Kimse kendi ilanını kiralayamaz ve kendine yetki veremez.
  - Kiralamanın sahibi, ilanın sahibidir.
  - Ara toplam, %12/%88 bölüşüm ve gün sayısı tutarlı olmak zorunda.
  - Etkin kiralamalar `[start, end)` aralığında birbiriyle ya da kapalı günlerle çakışamaz.
  - İade toplamı ödemeyi aşamaz; hak ediş yalnız eşya sahibine yazılır.
  - Değerlendirme yalnız tamamlanmış kiralamanın tarafları tarafından, taraf başına bir kez yazılır.
  - Mesajı yalnız konuşmanın katılımcısı gönderebilir; aynı bildirim iki kez oluşmaz; denetim kaydı değiştirilemez.
- **Kimlik:**
  - Akış: kayıt → e-posta doğrulama → giriş → çıkış; parola sıfırlama ve parola değiştirme.
  - Parolalar Argon2id ile saklanır (yerleşik `crypto.argon2`, 19 MiB / 2 tur / paralellik 1). Parola kuralı: 12–128 karakter.
  - Doğrulama ve sıfırlama kodları tek kullanımlık ve süreli (24 saat / 30 dakika); veri tabanında yalnız SHA-256 özetleri tutulur.
  - Oturum sunucu tarafında tutulur. Çerez HttpOnly, SameSite=Lax; üretimde `__Host-` önekli ve Secure. Ömür 7 gün, 24 saat hareketsizlikte düşer.
  - CSRF koruması:
    - Köken / `Sec-Fetch-Site` denetimi;
    - oturuma bağlı `X-CSRF-Token`;
    - yalnız JSON gövde kabul edilir (form gönderimi 415).
  - Hız sınırı:
    - IP başına dakikada 10 kimlik isteği;
    - aynı e-postayla 15 dakikada 5 hatalı girişten sonra bekleme.
  - Hesabın varlığı sızmaz:
    - Kayıt, yeniden doğrulama ve sıfırlama isteği her durumda 202 döner.
    - Var olmayan hesapla giriş de aynı süreyi harcar.
    - Hata mesajı tek ve genel: "E-posta veya parola hatalı."
- **Roller:** Bir hesap hem kiralayan hem eşya sahibi olabilir; bunun için rol gerekmez. Personel rolleri her istekte sunucuda veri tabanından okunur:
  - **admin:** kullanıcılar, yetki verme/alma, denetim kaydı. Kendi yetkisini değiştiremez.
  - **ops:** kullanıcı listesini salt okur.
  - **marketing:** yalnız toplu izin özetini görür.
- **Demo / sandbox:** Gerçek e-posta, hesap ya da anahtar gerekmez. E-postalar yalnız development/test ortamında yerel posta kutusuna yazılır (`/api/dev/mailbox`, yalnız bu bilgisayardan); üretimde bu uç hiç yoktur. Beş sentetik demo hesabı var (`@demo.bendevar.test`); adresleri sentetik ve koordinatsız.
- **Ortam ayrımı:** `NODE_ENV` development / test / production. Her veri tabanı ait olduğu ortamı kaydeder; başka ortamın veri tabanıyla sunucu, göç ve tohum çalışmaz. Testler kendi geçici veri tabanlarını kullanır.
  - Tohum üretimde ya da üretime ait bir veri tabanında çalışmaz.
  - Üretimde otomatik geri alma kapalı.
  - Üretimde `DATABASE_PATH` ve `https://` `APP_ORIGIN` zorunlu.
- **Gizli değerler:** Bugün hiçbir gizli anahtar gerekmiyor. `.env` git dışında; `.env.example` yalnız isimleri içerir.
- **Günlük kaydı:** Günlüğe yalnız API yolu, durum kodu ve süre yazılır. Gövde, sorgu dizgisi, çerez ve CSRF belirteci yazılmaz; denetim kaydına e-posta, parola ve kod girmez.
- **Güvenlik başlıkları:**
  - CSP: betikler yalnız aynı kökenden, artı tek satır içi betiğin özeti. Satır içi `style="--değişken"` için yalnız `style-src-attr` izni var.
  - `frame-ancestors 'none'`, `nosniff`, `no-referrer`; HSTS yalnız üretimde.
  - API yanıtları `no-store`.

### Mimari kararlar
- Onaylı yığın: Node 26 LTS, Fastify 5.12.8 ve dört resmî eklenti (static 11.0.0, cookie 11.1.5, rate-limit 11.3.0, helmet 13.2.1).
  - `npm install --ignore-scripts`: 75 paket, kurulum betiği yok, `npm audit` 0 açık.
  - Lisanslar: MIT 60, ISC 5, BSD-3-Clause 4, BlueOak-1.0.0 6; hepsi serbest.
- `.npmrc`: `ignore-scripts=true`, `save-exact=true`, `engine-strict=true`.
- ORM yok. Düz SQL göçleri ve ~150 satırlık kendi çalıştırıcımız var. Çalıştırıcı, uygulanmış bir göç dosyası değişirse durur (SHA-256 denetimi, satır sonları normalize edilir).
- `node:sqlite` ve `crypto.argon2` Node 26'da "release candidate". Erişim tek dosyalarda: `server/db/database.js`, `server/lib/password.js`.
- Tablo ve sütun adları İngilizce (paketteki veri sözlüğü); kullanıcıya görünen bütün mesajlar Türkçe.
- Başkasının kaydına erişim **404** döner (403 değil): kaydın varlığı sızmaz.
- Takvim günleri `YYYY-MM-DD` biçiminde ve Türkiye takvim günü; zaman damgaları ISO-8601 UTC.
- Bekleyen (`pending`) talep ve süreli tutma (hold) kuralı P08'e bırakıldı. Veri tabanı yalnız `confirmed` / `in_progress` çakışmasını engelliyor.
- Kullanıcı arayüzü değişmedi: hiçbir HTML, CSS ya da ön yüz JS dosyasına dokunulmadı. Formlar API'ye P05–P07'de bağlanacak.

### Değişen / eklenen dosyalar
- Eklendi:
  - Proje kökü: `package.json`, `package-lock.json`, `.npmrc`, `.gitignore`, `.env.example`.
  - `server/` (`index.js`, `app.js`, `config.js`, `security.js`, `routes/` 5 dosya, `lib/` 2 dosya, `db/` 6 dosya, `db/migrations/` 8 SQL dosyası, `test/` 8 test + yardımcı, `data/.gitkeep`).
  - Belgeler: `docs/v2/p04-teknoloji-onerisi.md`, `docs/v2/p04-veri-modeli.md`, `docs/v2/p04-api.md`.
- Değişti: `README.md` (tek README: kurulum, komutlar, demo hesapları, ortamlar), `docs/v2/progress.md`.
- **Değişmedi:** 6 HTML sayfası, `css/`, `js/`, `assets/`, logo, video.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **86 test, 86 geçti, 0 başarısız** (Node 26.14.0, `node:test`, gerçek HTTP; 8 dosya, ~18 sn).

| Dosya | Test | Kapsam |
|---|---|---|
| `migrations.test.js` | 18 | 29 tablo kuruluyor. Bütün göçleri geri alıp yeniden uygulayınca şema birebir aynı. Tek adım geri alma çalışıyor. Değişmiş göç dosyası, başka ortamın veri tabanı ve üretimde geri alma reddediliyor. Bölüm "Veri tabanı düzeyindeki kurallar"daki kısıtların her biri SQL ile ihlal edilmeye çalışıldı; hepsi reddedildi. |
| `seed.test.js` | 7 | İki ayrı veri tabanında aynı kayıtlar (parola özetleri bilinçli olarak farklı). Demo hesapları sentetik. Tohum ikinci kez yüklenmiyor. Üretim ayarıyla, üretime ait veri tabanında ve göçsüz veri tabanında reddediliyor. Saklama temizliği doğru kayıtları siliyor. |
| `auth.test.js` | 19 | Kayıt (202), argon2id özeti, doğrulanmamış girişe 403. Kod tek kullanımlık; süresi dolan ve yenisiyle geçersizleşen kod reddediliyor. Var olan e-postayla kayıt sızdırmıyor. Türkçe alan hataları. Yanlış parola ve olmayan hesap aynı yanıtı veriyor. Çerez bayrakları doğru; ham belirteç veri tabanında yok. Çıkış CSRF istiyor ve çalınmış eski çerez de geçersiz. Yeniden girişte eski oturum kapanıyor. 5 hatalı girişten sonra 429; askıdaki hesap giremiyor. Sıfırlama bütün oturumları kapatıyor. Parola değiştirme diğer oturumları kapatıyor. IP hız sınırında 429 + `Retry-After`. |
| `security.test.js` | 12 | X-CSRF-Token'sız, yanlış ya da başka oturumun belirteciyle istek 403. Yabancı `Origin` ve `Sec-Fetch-Site: cross-site` 403. text/plain, form ve multipart gövdeler 415; büyük gövde 413. Hareketsiz ve süresi dolmuş oturum düşüyor; değiştirilmiş çerez geçmiyor. API başlıkları doğru; hata gövdesinde yığın izi yok; denetim kaydında kişisel veri yok. |
| `idor.test.js` | 9 | **B, A'nın adresini okuyamıyor, değiştiremiyor, silemiyor (404).** A'nın kaydı aynı kalıyor. Kimlik numarası taraması yalnız kendi kaydını buluyor. Gövdeye `userId` eklemek işe yaramıyor. Silinen kayıt görünmüyor. Sunucu doğrulaması çalışıyor. Profil yalnız sahibinde değişiyor. |
| `roles.test.js` | 9 | Rolsüz kullanıcıya 403, oturumsuz isteğe 401. ops okuyor ama yetki veremiyor. marketing yalnız toplu sayıları görüyor. admin kendi yetkisini değiştiremiyor; verdiği yetki bir sonraki istekte etkili oluyor, geri alınıyor ve denetim kaydına düşüyor. Personel isteklerinde de CSRF zorunlu. Aramada joker karakterler kaçışlanıyor. |
| `static.test.js` | 9 | 6 sayfa ve `/` 200 dönüyor. Sayfa ve CSS içindeki bütün yerel kaynaklar 200 (kırık bağlantı yok). Satır içi betikler CSP özetiyle eşleşiyor. 19 yasak yol (geçiş denemeleri dahil) 403/404. Üretimde posta kutusu yok, çerez `__Host-` önekli ve Secure, HSTS açık, yerel kökenler reddediliyor, zorunlu ayarlar denetleniyor. |
| `restart.test.js` | 3 | **Gerçek sunucu süreci kapatılıp yeniden açıldı:** hesap, oturum çerezi ve adres yerinde. Göçsüz ya da başka ortamın veri tabanıyla sunucu açılmıyor. |

- **Komut satırı duman testi:**
  - Göç, durum, tohum, ikinci tohum (reddedildi), hepsini geri alma, yeniden göç.
  - Başka ortamın veri tabanına tohum reddedildi.
  - Eksik üretim ayarında anlaşılır hata verdi.
- **Kullanıcı arayüzü gerilemesi (Claude Browser, Chromium, yeni sunucu ile eski Python sunucusu karşılaştırması):**
  - 6 sayfa yeni sunucuda açıldı. `js` sınıfı ekleniyor (CSP satır içi betiği engellemiyor) ve her iki yazı tipi yükleniyor.
  - Ana sayfa kaydırılınca kırık görsel yok; `style="--saat"` değerleri uygulanıyor.
  - Keşfet sayfasında filtre "Teknoloji: 3 eşya" gösteriyor.
  - Galeri'de büyük görünüm açılıyor.
  - İletişim'de boş gönderim 4 alanlı hata özeti veriyor.
  - Hakkımızda'da giriş fotoğrafı yükleniyor.
  - Konsolda CSP ihlali yok. Görülen tek hata, çerçeveleme denememin `frame-ancestors 'none'` tarafından engellenmesi; bu beklenen davranış.
  - Galeri'deki boş büyük görünüm `<img>`'i, kirala formu sonucu ve ana sayfa videosu eski sunucuyla aynı sonucu veriyor.
  - 1 ekran görüntüsüyle görünüm kontrol edildi; tasarım değişmedi.
- **NOT RUN:**
  - Tam görsel karşılaştırma (5 viewport): HTML ve CSS değişmediği için yalnız örnek kontrol yapıldı.
  - Firefox/Safari, gerçek cihaz.
  - Yük ve eşzamanlılık testi (P08).
  - Gerçek e-posta sağlayıcısı (seçilmedi).
  - Bağımsız güvenlik denetimi ya da sızma testi (P13).

### Kalan riskler
- `node:sqlite` ve `crypto.argon2` "release candidate"; Node güncellemesinde API değişebilir (tek dosyada izole).
- Node 26.x için 2026-12-09 civarı güvenlik sürümü duyuruldu. Kurulu sürüm v26.14.0; güncelleme kullanıcının kararı.
- Hız sınırı ve e-posta başına giriş kilidi bellekte tutuluyor: yeniden başlatmada sıfırlanıyor, birden çok sunucu arasında paylaşılmıyor.
- Üretimde e-posta sağlayıcısı yok: üretimde yeni hesap doğrulanamaz. Sağlayıcı seçimi ayrı onay ister.
- SQLite tek yazıcılı; canlıya çıkışta PostgreSQL geçişi gerekecek (P13).
- Saklama süreleri öneridir; KVKK aydınlatma metni ve hukuki onay yok (`docs/v2/eksik-bilgiler.md`).
- Parola kuralı 12 karakter (bileşim kuralı yok); sızmış parola listesi denetimi yok.
- Bekleyen talepler arasında çakışma ve süreli tutma kuralı P08'de.
- Demo parolası depoda (`server/db/seed.js`); yalnız yerel demo hesaplarını açar, tohum üretimde çalışmaz.

### Geri alma noktası
- Kod: `git switch v2/p03-sayfalar` (P04 öncesi). P04 tek commit; `git revert` ile geri alınabilir.
- Veri tabanı: `npm run db:rollback -- all` (development/test) ya da `server/data/` içindeki SQLite dosyasını silip `npm run db:migrate`.
- Paketler: `node_modules/` klasörünü silmek yeterli. Sistem genelinde hiçbir şey kurulmadı.

### Onay
✅ Kullanıcı P04'ü onayladı (2026-12-07): "Onaylıyorum".

### Sonraki aşama
P05 (arama, konum, harita, filtreler, favoriler). Kullanıcı P04'ü onaylamadan başlanmaz. P05'te harita ve adres sağlayıcısı seçimi ayrıca onaya sunulacak.

## P05 — Arama, konum, harita, filtreler ve favoriler (2026-12-08)

**Belgeler:** `docs/v2/p05-arama.md` (kararlar, OSM kuralları, konum gizliliği, bilinen sınırlar) · `docs/v2/p04-api.md` › "Arama ve favoriler (P05)" · `docs/v2/design-system-v2.md` › 8 · **Ekran görüntüleri:** `docs/v2/p05/sonra/` · **Lighthouse:** `docs/v2/p05/lighthouse/`

### Kullanıcı kararları (2026-12-08)
- Harita sağlayıcısı: **"Leaflet + OpenStreetMap (Önerilen)"**. Ücretli harita, adres ya da karo servisi kullanılmadı; yeni paket olarak yalnız Leaflet eklendi.

### Yapılanlar
- **Demo katalog:** 9 konsept görselden 27 **sentetik** ilan ve 5 sentetik eşya sahibi. 25 ilan yayında, 1 duraklatılmış, 1 taslak; birkaç ilanda kapalı günler. Her kartta ve önizlemede "Demo ilan" etiketi, sayfa başında demo notu. Tohum iki parçalı: P04 veri tabanına `npm run db:seed` yalnız eksik ilan kataloğunu ekler.
- **Arama API'si** (`GET /api/listings`): metin, semt ya da cihaz konumu, 1/5/10/25 km yarıçap (kuş uçuşu, sunucuda hesaplanır), kategori, fiyat aralığı, tarih, kondisyon, teslim; uygunluk / fiyat / uzaklık sıralaması; sayfa başına 12 ilan. Geçersiz ölçütte alan bazlı Türkçe 400.
- **Müsaitlik:** `[alış, iade)`. Onaylı/süren kiralama ve sahibin kapattığı günlerle kesişen ilan elenir; en az/en çok gün kuralı uygulanır. Tarih yoksa müsaitlik iddiası yok.
- **Keşfet sayfası** (`urunler.html`, yeniden yazıldı):
  - Arama formu, semt öneri kutusu (yerel liste, klavyeyle kullanılır), "Konumumu kullan" (yalnız tıklayınca, izin reddine hazır).
  - Kategori çipleri, filtre penceresi, favoriler görünümü, sıralama.
  - Bütün ölçütler adres çubuğunda: paylaşılabilir; geri/ileri çalışır.
  - Sonuç sayısı, sayfalama, iskelet, boş sonuç (ipuçlarıyla), hata + "Yeniden dene".
  - Kartlar: 4:3 görsel, ad, semt + kuş uçuşu uzaklık, TL/gün, kondisyon, teslim, tarih seçildiyse müsaitlik. Favori düğmesi kart bağlantısından ayrı. Önizleme penceresi (ilan sayfası P06'da).
  - Harita: masaüstünde listeyle eşzamanlı (karta gelince işaret vurgulanır), mobilde liste/harita geçişi. Yalnız yaklaşık semt noktası.
- **Favoriler:** hesapta kalıcı (`/api/me/favorites`). Girişsiz en çok 50 favori bu tarayıcıda geçici durur ve bu açıkça yazar; girişten sonra hesaba taşınır.
- **Giriş sayfası** (`giris.html`): demo hesaplarla giriş, genel hata iletisi, parolayı göster, güvenli dönüş adresi (açık yönlendirme yok). Kayıt ve parola sıfırlama ekranları P07'de.
- **Ortak başlık (7 sayfa):** "Hesabım" paneli artık gerçek: girişsiz "Giriş yap · Favorilerim", girişli "Merhaba, <ad> · Favorilerim · Çıkış yap". Konum paneli metni düzeltildi: semt adı arama yapılınca sunucuya gidiyor ("hiçbir yere gönderilmez" artık doğru değildi). Başlıktan semt seçmek Keşfet aramasını da günceller.
- **Ana sayfa ve Galeri:** arama formu, eşya kartları ve "Bu sahnedeki eşyaları ara" bağlantıları Keşfet'e gider. Eski `index.html?q=…#ilanlar` adresleri Keşfet'e yönlenir. Ana sayfadaki sayfa içi demo süzme kaldırıldı.
- **Metin düzeltmeleri:** SSS'deki "demo katalogda fiyat yok" ve "üyelik sistemi yok" cevapları güncellendi. Depozito "iade edilebilir güvence" olarak yazıldı (pakette geçen ifade); iade politikası vaadi yok.

### Mimari kararlar
- **Leaflet 1.9.4** (BSD-2-Clause, bağımlılığı yok) npm ile kuruldu ve kendi sunucumuzdan sunuluyor (CDN yok). `npm audit`: 77 paket, 0 açık.
- **OpenStreetMap karo kuralları** (salt okunur incelendi): atıf her zaman görünür; karo isteklerinde yalnız site kökü Referer olarak gider (site geneli `no-referrer` kalır); toplu indirme yok. CSP `img-src` yalnız `tile.openstreetmap.org` için genişletildi.
- **Adres önerisi yerel listeden:** Nominatim yazdıkça öneriyi yasaklıyor. 28 semtlik yaklaşık liste (`server/lib/bolgeler.js`); dış adres servisi yok.
- **Konum gizliliği:** cihaz konumu ~1 km'ye yuvarlanır (tarayıcıda ve sunucuda), adres çubuğuna yazılmaz (`konum=cihaz`), sekme oturumunda kalır, sunucuda saklanmaz ve günlüğe girmez. Arama kodu özel adres tablosunu hiç sorgulamaz.
- **Uzaklık ve metin süzmesi bellekte:** 27 ilan için yeterli; büyük katalogda uzamsal dizin gerekir (P13).
- Anında rezervasyon ve puan filtresi eklenmedi (altyapı ve gerçek veri yok); filtre penceresi bunu söyler.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Sayfa ve ön yüz: `giris.html`, `css/v2-arama.css`, `js/arama.js`, `js/giris.js`.
  - Sunucu: `server/routes/listings.js`, `server/lib/bolgeler.js`, `server/db/demo-katalog.js`.
  - Testler: `server/test/search.test.js` (14), `server/test/favorites.test.js` (5).
  - Belgeler: `docs/v2/p05-arama.md`, `docs/v2/p05/sonra/*.png` (11), `docs/v2/p05/lighthouse/` (2 rapor).
  - Yerel araç ayarı `.claude/launch.json` (önizleme sunucusu, 8766 portu) commit'e girmedi.
- **Değişti:**
  - `urunler.html` (yeniden), `index.html`, `galeri.html`, `hakkimizda.html`, `iletisim.html`, `kirala.html` (ortak hesap ve konum paneli, bağlantılar, SSS).
  - `js/v2.js` (hesap paneli, ana sayfa araması Keşfet'e), `css/v2.css` (hesap paneli), `css/v2-sayfa.css` (giriş formu).
  - `server/app.js` (arama uçları, `/vendor/leaflet/`), `server/security.js` (CSP `img-src`), `server/routes/me.js` (favoriler), `server/db/seed.js` ve `cli.js` (katalog).
  - Testler: `seed.test.js`, `roles.test.js`, `static.test.js` (yeni demo üyeler, 7. sayfa).
  - `package.json`, `package-lock.json` (leaflet), `README.md`, `docs/v2/p04-api.md`, `docs/v2/design-system-v2.md`.
- **Değişmedi:** logo, görseller, video, `urun-data.js` ve `urunler.js` (artık yüklenmiyor; dosyalar duruyor), `BendeVars/` klasörü ve ZIP.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **107 test, 107 geçti, 0 başarısız** (Node 26.14.0; P04'teki 86 + 21 yeni).

| Dosya | Test | Kapsam |
|---|---|---|
| `search.test.js` | 14 | Sayfalama (25 → 12/12/1). Her filtre tek tek ve birlikte. Yarıçap sonuçları haversine ile bağımsız hesaplanıp karşılaştırıldı. Cihaz konumu yuvarlanıyor. Kapalı günlerin sınırları (`[başlangıç, bitiş)`: bitiş günü kiralanabilir). Bekleyen talep müsaitliği etkilemiyor, onaylı kiralama etkiliyor. En az/en çok gün kuralı. Türkçe metin ("çadırı", "CADIR", "kamp çadır" aynı üç çadırı buluyor; semt adıyla da aranıyor). Fiyat artan/azalan ve uygunluk sıralaması. Yayında olmayan ilan `ids` ile de gelmiyor. Geçersiz ölçütlerde 400 + alan iletisi. **Gizlilik:** beş farklı yanıtta özel adres, sahip kimliği, e-posta ya da 2 ondalıktan hassas koordinat yok. Semt listesi. Leaflet dosya izin listesi ve CSP. |
| `favorites.test.js` | 5 | Girişsiz 401. Ekleme/silme CSRF istiyor, tekrarlanabilir. Duraklatılmış, taslak ve olmayan ilan eklenemiyor; yayından kalkan listeden düşüyor. Kullanıcılar birbirinin favorisini görmüyor. Birleştirme geçersizleri atlıyor; 50'den fazla, yanlış tür ve CSRF'siz istek reddediliyor. |
| P04 dosyaları | 88 | Tohum testleri yeni katalog ve kısmi tohum için genişletildi; statik test 7 sayfayı ve yeni bağlantıları denetliyor (kırık bağlantı yok). |

**Tarayıcıda (Claude Browser, gerçek internet; Chrome DevTools MCP, internetsiz test penceresi):**
- **Akış:** ana sayfadan "çadır + Moda" araması → Keşfet'te Moda çevresinde 3 ilan. Eski `index.html?q=matkap#ilanlar` → Keşfet. Başlıktan semt seçimi aramayı güncelliyor; geri tuşu eski aramaya dönüyor.
- **Semt kutusu klavyeyle:** "fe" → ↓ → Enter → Fenerbahçe seçildi, liste kapandı, `aria-expanded` doğru.
- **Konum izni reddedildi** (tarayıcının konum servisi sayfa açılmadan taklit edildi): "Konum izni verilmedi. Sorun değil: semtini listeden seçebilirsin."; odak semt kutusunda; liste çalışıyor.
- **Konum izni verildi** (taklit 40.987654, 29.026789): adres `?konum=cihaz&sirala=mesafe`, API'ye giden 40.99/29.03, kalıcı depolamada konum yok.
- **Sıfır sonuç:** "denizaltı" → boş durum ve ipuçları. **Sayfalama:** 2/3 sayfa, geri tuşu 1. sayfaya döndü. **Geri/ileri:** ölçütler ve form birlikte değişiyor.
- **API hatası** (ilk istek bilerek bozuldu): "İlanlar yüklenemedi" kutusu → "Yeniden dene" → 3 ilan.
- **Harita hatası:** internetsiz pencerede OSM karoları yüklenmedi → haritanın üstünde ileti; 12 kart ve 12 işaret çalışıyor (`1440_urunler_harita-hatasi.png`). Gerçek internette 12 karo yüklendi, atıf görünür, yarıçap dairesi kutunun içinde.
- **Filtre penceresi:** 100 TL+ ve elden teslim → doğru sonuç (API ile çapraz kontrol), rozet "2", odak düğmeye döndü. **Önizleme:** olgular doğru, kapanınca odak karta döndü.
- **Favoriler:** girişsiz 2 favori → giriş (yanlış parolada genel hata, parola alanı temizlendi) → doğru parola → dönüş adresine gidildi, favoriler hesaba taşındı (sunucuda [3, 1], tarayıcıdaki silindi) → "Favorilerim" 2 ilan → çıkış → oturum kapandı, "geçici" notu göründü.
- **Dönüş adresi saldırıları:** `https://evil.example/x.html`, `//evil.example/a.html`, `/\evil.example/a.html`, `javascript:alert(1)` → hepsi `urunler.html`. `urunler.html?favoriler=1` kabul edildi.
- **5 viewport** (1440×900, 1920×1080, 768×1024, 390×844, 320×640): yatay taşma yok (çip satırı kendi içinde kayıyor; ana sayfa eşya şeridi tasarım gereği yatay kayıyor). Ekran görüntüleri `docs/v2/p05/sonra/`.
- **Lighthouse (mobil):** Keşfet: erişilebilirlik 100, en iyi uygulamalar 96 (tek eksik: internetsiz pencerede yüklenemeyen OSM karolarının konsol hataları), SEO 100. Giriş: erişilebilirlik 100, en iyi uygulamalar 100, SEO 63 (giriş sayfası bilerek `noindex`).
- **Konsol:** CSP ihlali yok. Görülen iki hata benim testlerimin beklenen sonucu: yanlış parolanın 401'i ve çerçeveleme denemesinin `frame-ancestors` engeli.

**QA'da bulunup düzeltilenler:**
- 390 px'te İade tarih alanı formun iç kenarından taşıyordu → tarih alanı daralabiliyor.
- Telefonda yapışkan araç çubuğu ekranın %28'ini kaplıyordu → telefonda sayfayla kayıyor.
- Harita hata iletisi görünür alanın altında kalıyordu → haritanın üstüne alındı; harita ileti için kısalıyor.
- Harita kutusu boyut değiştirince yarıçap dairesi kutudan taşıyordu → kutu izleniyor, yeniden sığdırılıyor.
- 320 px'te "Haritayı göster" iki satıra bölünüyordu.
- Filtre penceresinde kapat düğmesinin odak halkası kenarda kesiliyordu.
- Favori düğmesinin adı ve basılı durumu birlikte değişiyordu (ekran okuyucuda çelişkili) → ad sabit, durum `aria-pressed`.
- Arayüz örneği olan "Moda" semt listesinde yoktu → eklendi.
- "0 km kuş uçuşu" yanıltıcıydı → "1 km'den yakın".
- Boş sonuç ipucunun dili düzeltildi.

**NOT RUN:**
- Gerçek cihazda konum izni (izin akışı taklit edilerek denendi); Firefox ve Safari.
- Ekran okuyucuyla (NVDA/VoiceOver) uçtan uca deneme; yalnız erişilebilirlik ağacı, odak ve Lighthouse denetlendi.
- İnternetli kayıtlı ekran görüntüsü: test penceresinin interneti olmadığı için kayıtlı görüntülerde karolar yok, harita yedek durumunda. Karolu görünüm uygulama içi tarayıcıda kontrol edildi.
- Yük testi (P08/P13).

### Kalan riskler
- **OSM karo sunucusu** yoğun kullanımı garanti etmez ve haber vermeden engelleyebilir. Yayından önce karo sağlayıcısı kararı gerekir (ücretli olabilir; ayrı onay).
- **Semt listesi yaklaşık ve yalnız İstanbul:** elle girilmiş 28 nokta, resmî veriyle doğrulanmadı.
- **Yoğun bölgede fiyat işaretleri üst üste biniyor;** kümeleme yok (yeni paket gerektirir).
- Bellekte süzme küçük katalog için; büyüyünce uzamsal dizin (PostGIS) gerekir.
- Bekleyen talepler müsaitliği etkilemiyor; süreli tutma kuralı P08'de.
- Girişsiz favoriler `localStorage`'da: tarayıcı temizlenirse kaybolur (sayfa bunu söylüyor).
- Kayıt ekranı yok: yeni kullanıcı giriş yapamıyor; yalnız demo hesaplar (P07).

### Geri alma noktası
- Kod: `git switch v2/p04-backend` (P05 öncesi). P05 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:reset` (development) P04 tohumuna ek olarak katalogu yeniden kurar; yalnız P04 verisi için P04 dalında `npm run db:reset`.
- Paket: `npm uninstall leaflet` ya da `node_modules/` silinip P04 dalında `npm install`.

### Onay
✅ Kullanıcı P05'i onayladı (2026-12-08): "Onaylıyorum".

### Sonraki aşama
P06 (ilan detayları ve kiralama ön rezervasyonu). Kullanıcı P05'i onaylamadan başlanmaz.

## P06 — İlan sayfası ve kiralama talebi (2026-12-10)

**Belgeler:** `docs/v2/p06-ilan.md` (kararlar, fiyat ve müsaitlik kuralları, talep akışı, bilinen sınırlar) · `docs/v2/p04-api.md` › "İlan sayfası ve kiralama talebi (P06)" · `docs/v2/design-system-v2.md` › 9 · **Ekran görüntüleri:** önce `docs/v2/p06/once/`, sonra `docs/v2/p06/sonra/` · **Lighthouse:** `docs/v2/p06/lighthouse/`

### Yapılanlar
- **İlan sayfası** (`ilan.html?id=N`, yeni): pencere değil, paylaşılabilir ayrı bir sayfa. Seçilen tarihler adrese yazılır (`&alis=…&iade=…`), geri tuşunu kirletmez.
  - Galeri ve büyütme penceresi (ok tuşları, yakınlaştırma). Her ilanın ikinci görseli galeri konsept görseli; altında "ilandaki eşya değil" yazar.
  - Bölümler: Bu eşya hakkında (olgu listesiyle), Kutuda neler var, Kondisyon, Güvenli kullanım, Kiralama kuralları, Teslim seçenekleri, Yaklaşık konum (Leaflet, 700 m daire, nokta yok), Eşya sahibi, Değerlendirmeler ("Henüz değerlendirme yok"), Benzer ilanlar (aynı kategori, en yakın 4).
  - Paylaş (paylaşım penceresi → panoya kopyala → bağlantıyı göster), Favori (hesap ya da geçici), Bildir (gerçek API, giriş gerekir).
  - Durumlar: yükleniyor, 404 "bulunamadı", 410 "şu an yayında değil", bağlantı hatası + "Yeniden dene". Başlık ve h1 değişir, odak h1'e gider.
- **Rezervasyon paneli:** masaüstünde yapışkan; telefonda galeriden hemen sonra gelir, ayrıca içeriği kapatmayan bir alt çubuk (panel görünürken gizli).
  - Alış/iade alanları ve klavyeyle kullanılan müsaitlik takvimi (aynı seçim). En az/en çok gün ve kapalı günler seçilemez.
  - Fiyat dökümü sunucudan: günlük × gün, indirim (bugün yok), hizmet bedeli ("Alınmıyor"), kira toplamı, toplama dahil olmayan iade edilebilir depozito.
  - "Kiralama talebi gönder" → onay penceresi: döküm ve bütün koşullar **göndermeden önce** (ödeme değil, kesin rezervasyon değil, başka talepler olabilir, ücretsiz geri çekme, onay sonrası iptal koşulları henüz yok).
  - Girişsizse "Giriş yap ve talep gönder": giriş sonrası aynı ilana aynı tarihlerle dönülür.
  - Gönderilen talepler panelin altında listelenir; bekleyen talep geri çekilebilir.
- **Sunucu (yeni uçlar):** `GET /api/listings/:id`, `GET /api/listings/:id/quote`, `POST /api/listings/:id/reports`, `POST /api/rentals`, `POST /api/rentals/:id/withdraw`.
  - Fiyat yalnız sunucuda, kuruşla. Tarayıcının gördüğü toplam sunucununkiyle tutmazsa talep oluşmaz (409 `PRICE_CHANGED` + yeni döküm).
  - Talep tek `BEGIN IMMEDIATE` işlemiyle: aynı `requestKey` tekrarı aynı talebi döner (çift tıklama güvenli); kendi ilanı 403; yayında olmayan 404/410; araya başka kiralama girdiyse anlamlı 409 `DATES_UNAVAILABLE`; çakışan kendi talebi 409; en çok 10 bekleyen talep.
  - Talep `pending`/`unpaid` oluşur; durum geçmişi, eşya sahibine bildirim kaydı ve denetim kaydı aynı işlemde yazılır. **Ödeme yok.**
- **Göç 0005:** `listing_reports` (kişi başına ilan başına tek açık bildirim; kendi ilanını bildirme veri tabanı tetikleyicisiyle de engelli).
- **Keşfet:** kart başlığı artık ilan sayfasına gider (seçili tarihlerle). Önizleme "Hızlı bak" düğmesinde; önizlemede ve harita kartında "İlan sayfasını aç".

### Mimari kararlar
- **Bekleyen talepler takvimi kapatmaz.** Aynı günlere birden çok talep gelebilir, eşya sahibi birini seçer (P08). Takvimi yalnız onaylı/süren kiralama ve sahibin kapattığı günler kapatır. Onay penceresi bunu söyler.
- **Komisyon** (%12, `config.commissionRateBp`) sahibin payından düşülür; kiralayana gönderilmez, talep kaydında saklanır.
- Tarih ve fiyat kuralları `server/lib/tarih.js` ve `server/lib/kiralama.js`'te; arama (P05) ve talep aynı kodu kullanır.
- Yeni paket yok. `npm audit`: 0 açık.
- Değerlendirme ve güven işareti **uydurulmadı**: tohumda değerlendirme yok; sahip bölümünde "Kimlik doğrulaması ve mesajlaşma henüz yok" yazar.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Sayfa ve ön yüz: `ilan.html`, `css/v2-ilan.css`, `js/ilan.js`.
  - Sunucu: `server/routes/ilan.js`, `server/routes/rentals.js`, `server/lib/kiralama.js`, `server/lib/tarih.js`, `server/db/migrations/0005_ilan_bildirim.up.sql` / `.down.sql`.
  - Test: `server/test/ilan.test.js` (22).
  - Belgeler: `docs/v2/p06-ilan.md`, `docs/v2/p06/once/*.png` (2), `docs/v2/p06/sonra/*.png` (12), `docs/v2/p06/lighthouse/` (1 rapor).
- **Değişti:**
  - `urunler.html`, `js/arama.js`, `css/v2-arama.css` (ilan bağlantıları, "Hızlı bak").
  - `js/script.js` (aktif menü uyarısı `ilan.html`'de susturuldu: ilan sayfası menüde bir bağlantı değil).
  - `server/app.js` (yeni uçlar), `server/routes/listings.js` (tarih yardımcıları ortak dosyaya taşındı), `server/db/demo-katalog.js` ve `seed.js` (ikinci görsel).
  - Testler: `migrations.test.js` (5. göç), `seed.test.js` (ikinci görseller), `static.test.js` (8. sayfa).
  - `README.md`, `docs/v2/p04-api.md`, `docs/v2/design-system-v2.md`.
- **Değişmedi:** logo, özgün görseller ve video, diğer sayfalar, `package.json`, güvenlik ayarları (CSP değişmedi), `BendeVars/` klasörü ve ZIP.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **129 test, 129 geçti, 0 başarısız** (Node 26.14.0; P05'teki 107 + 22 yeni). `npm audit` → 0 açık.

| Dosya | Test | Kapsam |
|---|---|---|
| `ilan.test.js` | 22 | İlan ayrıntısı ve bölümler. **Gizlilik:** e-posta, adres, sahip kimliği yok; koordinat en çok 2 ondalık. Duraklatılmış 410; taslak, silinmiş, olmayan 404; hatalı numara 400. Sahip için `isOwner`. Takvim kapatma nedenini göstermiyor. Fiyat dökümü. Geçersiz tarihler, en az gün kuralı. Kapalı günle çakışma ve `[başlangıç, bitiş)` sınırları. Girişsiz 401, CSRF'siz 403. Geçerli talep ve veri tabanındaki yan kayıtları (durum geçmişi, bildirim, denetim). Bekleyen talep başkasını engellemiyor; aynı kişinin çakışan talebi 409. Aynı anahtarla tekrar ve **eşzamanlı** iki istek (tek talep oluşuyor). Kendi ilanı 403; duraklatılmış 410, taslak 404. `PRICE_CHANGED`. Teklif ile talep arasında onaylanan kiralama → `DATES_UNAVAILABLE`. Geçersiz gövde; istekteki fiyat alanları yok sayılıyor. Geri çekme (yalnız kendi bekleyen talebi). Bildirim (giriş, kendi ilanı, tekrar). |
| P04–P05 dosyaları | 107 | Göç testi 5 göçü ve tek adım geri almayı; tohum testi ikinci görselleri; statik test 8 sayfayı ve bütün bağlantıları denetliyor. |

**Tarayıcıda (Chrome DevTools MCP, internetsiz test penceresi; uygulama içi tarayıcı):**
- **Düzen, 5 viewport** (1440×900, 1920×1080, 768×1024, 390×844, 320×640): yatay taşma yok, 24 px'ten küçük dokunma hedefi yok. 1440×900'de tarih seçili panel iç kaydırma olmadan sığıyor.
- **Giriş dönüşü:** girişsiz "Giriş yap ve talep gönder" → `giris.html?donus=ilan.html?id=1&alis=…&iade=…` → girişten sonra aynı ilan, aynı tarihler, aynı döküm.
- **Talep:** onay penceresi koşulları gösterdi; Escape kapattı, odak düğmeye döndü; "Talebi gönder" → talep oluştu, odak "Bu ilan için taleplerin" başlığına gitti. Aynı günlerle ikinci talep → "Bu ilan için bu günlerle çakışan bir talebin zaten var." Geri çekme → "Geri çekildi".
- **Fiyat değişimi:** onay penceresi açıkken veri tabanında günlük fiyat 60 → 75 TL yapıldı → "Fiyat güncellendi: yeni kira toplamı ₺150. Kontrol edip yeniden gönder.", döküm yenilendi, talep oluşmadı. Fiyat geri alındı.
- **Kendi ilanı** (Ayşe, ilan 3): "Bu senin ilanın" notu; tarih formu ve Bildir gizli.
- **Durumlar:** ilan 24 → "Bu ilan şu an yayında değil" (410); 25 → "Bu ilan bulunamadı" (404); `id=abc` → adres hatası; ilk istek bilerek bozuldu → "İlan yüklenemedi" → "Yeniden dene" → ilan açıldı.
- **Takvim klavyesi:** ↓ Enter → → Enter ile 15–17 Aralık seçildi; adres, alanlar ve döküm güncellendi. 9 Aralık alışta 17 Aralık (8 gün) seçilemiyor, nedeni yazıyor.
- **Tarih hataları:** geçmiş alış, aynı gün, 10 gün (en çok 7), araya kapalı gün giren aralık → anlaşılır iletiler; eski döküm kalkıyor. Bağlantıdaki artık seçilemeyen tarihler → "Bağlantıdaki tarihler artık seçilemiyor."
- **Büyütme penceresi:** sayaç 1/2 → → 2/2, konsept notu, "Yakınlaştır" basılı; kapanınca odak galeriye döndü.
- **Favori** ekle/çıkar (hesaba); **paylaş** (tarayıcı paylaşımı kapatılınca) → "İlan bağlantısı kopyalandı."; **bildir:** neden seçmeden uyarı, "Başka bir sorun"da açıklama istendi, "Yanlış kategori" → kaydedildi.
- **Keşfet:** kart başlığı → ilan 4; geri tuşu Keşfet'e aynı kaydırma konumunda döndü. "Hızlı bak" önizlemesinde "İlan sayfasını aç".
- **Lighthouse (mobil, ilan 1):** erişilebilirlik 100, en iyi uygulamalar 96 (tek eksik: internetsiz pencerede yüklenemeyen OSM karolarının konsol hataları), SEO 100. İlk ölçümde CLS 0,347 çıktı (aşağıda) → düzeltmeden sonra kayma ölçümünde ≈ 0,002.
- **Konsol:** CSP ihlali yok. Görülen hatalar beklenen sonuçlar: internetsiz karo istekleri, bilerek denenen 404/409/410 ve çerçeveleme denemesinin `frame-ancestors` engeli.

**QA'da bulunup düzeltilenler:**
- Galeri tam genişlikteydi, panel ilk ekranın altında kalıyordu → galeri sol kolona alındı, panel yanında.
- 1440×900'de panel iç kaydırmayla açılıyordu (~200 px fazla) → koşul listesi onay penceresine taşındı, tekrar eden satırlar gizlendi, takvim sıkıştırıldı.
- Kapalı gün içeren aralık elle yazılınca eski fiyat dökümü hatanın yanında kalıyordu → döküm ve adresteki tarihler siliniyor.
- Takvim en çok 7 günü aşan iade gününü seçtiriyor, sunucu 400 dönüyordu → o günler seçilemez; elle yazılırsa istek atılmadan uyarı.
- **Yükleme kayması (CLS 0,347):** iskelet kısa olduğu için altbilgi ilk ekranda görünüp itiliyordu → sayfa yüklenirken en az ekran boyunda.
- Telefonda başlık ile galeri arasında 72 px boşluk vardı → 32 px.
- 320 px'te alt çubuk fiyat metni bölünüyordu.
- Paylaşım sonrası eski "Favorilerinden çıkarıldı" iletisi kalıyordu.
- Bildirim metinleri olmayan bir "ekip" vaat ediyordu → "İnceleme için kaydedildi".
- İlan sayfasında aktif menü uyarısı konsola düşüyordu.
- Keşfet önizlemesindeki "Tarih seçince gösterilir" (önizlemede tarih seçilemez) → "İlan sayfasındaki takvimde".

**NOT RUN:**
- İşletim sisteminin paylaşım penceresi: açıldı ama içeriği otomasyonla doğrulanamadı; yedek yol (panoya kopyalama) denendi.
- Ekran okuyucuyla (NVDA/VoiceOver) uçtan uca deneme; yalnız erişilebilirlik ağacı, odak ve Lighthouse denetlendi.
- Firefox ve Safari; gerçek telefon.
- İnternetli kayıtlı ekran görüntüsü: test penceresinin interneti olmadığı için harita kayıtlı görüntülerde yedek durumunda (P05'te internetli görünüm kontrol edilmişti; harita kodu aynı).
- Lighthouse performans puanı (bu araç performansı ölçmüyor) ve yük testi (P13).

### Kalan riskler
- **Talep onaylanamıyor:** eşya sahibinin talebi görmesi P07, onaylaması P08'de. O zamana kadar talepler hep "Yanıt bekliyor".
- **İptal/iade koşulları yok;** onay penceresi bunu açıkça söylüyor. Ödeme P09'da (sandbox).
- Bekleyen talepler süresiz duruyor; süreli tutma ve otomatik düşme P08'de.
- Bildirimler kaydediliyor ama inceleme ekranı yok (P10/P11).
- Demo katalogda benzer ilanlar aynı görseli paylaşabiliyor (9 görselden 27 ilan).
- Talep listesi eklenince panel kendi içinde kayıyor (ekran yüksekliğini aşıyor).

### Geri alma noktası
- Kod: `git switch v2/p05-arama` (P06 öncesi). P06 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:rollback` 0005'i (ilan bildirimleri) geri alır; `npm run db:reset` P06 tohumunu yeniden kurar. P05 tohumu için P05 dalında `npm run db:reset`.

### Onay
✅ Kullanıcı P06'yı onayladı (2026-12-10): "Onaylıyorum".

### Sonraki aşama
P07 (eşya sahibi merkezi ve kullanıcı hesap alanı). Kullanıcı P06'yı onaylamadan başlanmaz.

## P07 — Eşya sahibi merkezi ve kullanıcı hesap alanı (2026-12-10)

**Belgeler:** `docs/v2/p07-hesap.md` (sayfalar, sihirbaz, ilan durumları, hibrit moderasyon, fotoğraf güvenliği, kazanç, bilinen sınırlar) · `docs/v2/p04-api.md` › "Eşya sahibi ve hesap (P07)" · `docs/v2/design-system-v2.md` › 10 · **Ekran görüntüleri:** önce `docs/v2/p07/once/` (3), sonra `docs/v2/p07/sonra/` (8) · **Lighthouse:** `docs/v2/p07/lighthouse/` (2 rapor)

### Kullanıcı kararları (bu aşamada)
- Fotoğraf için iki yeni paket: `@fastify/multipart@10.1.9`, `sharp@0.35.6` — "İki yeni paket ekle".
- Kayıt, e-posta doğrulama ve parola sıfırlama ekranları P07'de — "Evet, P07'de".
- Hibrit moderasyon (kullanıcının yazdığı kurallar `docs/v2/p07-hesap.md` › 4'te madde madde karşılandı): düşük riskli ilan hemen yayında, şüpheli/yasaklı içerik incelemede, eksik ilan yayınlanmaz, bildirme var, sahip durumu ve gerekçeyi görür, altı durum (+ duraklatıldı), yönetici ekranı P11, incelemedeki ilan aramada görünmez, olmayan otomatik denetim varmış gibi gösterilmez, harici/ücretli servis yok.

### Yapılanlar
- **Yeni sayfalar:** `kayit.html` (hesap aç → doğrulama kodu), `sifre.html` (parola sıfırlama), `hesap.html` (kiralayan bağlamı), `panel.html` (eşya sahibi bağlamı). Giriş sayfası artık kayıt ve sıfırlamaya bağlanıyor; header menüsünde girişliyken "Hesabım" ve "Eşya sahibi paneli".
- **`kirala.html` altı adımlı sihirbaz oldu** (eski statik form ve `validation.js` kullanımı kaldırıldı): eşya → fotoğraflar → ücret ve tahmini kazanç → bölge, teslim ve özel adres → takvim ve kurallar → önizleme ve yayın. Taslak sunucuda; otomatik kayıt; ağ hatasında yerel yedek (özel adres metni hariç) ve yeniden yüklemede geri getirme.
- **Tek hesap, iki bağlam:** "Kiralayan / Eşya sahibi" geçişi; son kullanılan yüz hesapta saklanıyor.
- **Panel:** Özet, İlanlarım (durum süzgeci; yayınla, duraklat, yeniden yayınla, incelemeden çek, arşivle, taslağa geri al, sil), Talepler (görüntüleme), Takvim (kapalı günler), Teslim ve iade (tarih listesi), Kazançlar (kayıtlardan, **tahmini**).
- **Hesabım:** Profil, Favoriler, Kiralamalarım (geri çekme), Bildirimler (okundu işaretleme), Ayarlar (bağlam, e-posta tercihleri, pazarlama izni geçmişli, özel adresler, parola). Mesajlar (P10), Ödeme geçmişi (P09), Yorumlar (P10) "Sonraki aşama" etiketiyle.
- **Sunucu:** `/api/owner/*` (ilan CRUD, durum geçişleri, fotoğraf yükleme/sıra/açıklama/silme, kapalı günler, talepler, teslim listesi, kazanç, özet, sınırlar), `/api/images/:anahtar` (yetkili sunum), `/api/me/settings`, `/api/me/rentals`, `/api/me/notifications`.
- **Göç 0006** (`listings` yeniden kuruldu; `listing_status_events`, `user_settings`), 12 alt kategori (tohum parçası `alt-kategori`). İlan sayfası marka/model, alt kategori, sahibin kuralları ve götürme mesafesini gösteriyor.

### Mimari kararlar
- **Fotoğraf:** gerçek dosya imzası, 10 MB, 8 adet, kısa kenar ≥ 320 px, 50 MP sınırı; sharp ile çözülüp WebP olarak **yeniden kodlanıyor** (EXIF/GPS/cihaz bilgisi atılır). Rastgele 128 bit ad, statik kökün dışında (`UPLOAD_DIR`), `0600`. Yayında değilse yalnız sahibi görür.
- **Moderasyon** anahtar kelime ve iletişim bilgisi kurallarıyla, sürümlü (`p07-2026-12`), her karar gerekçe ve kural koduyla kayıtlı. Fotoğraflar otomatik incelenmez; ekranlar bunu söylüyor. Yönetici geçişleri tanımlı, uç ve ekran P11'de.
- **Sahiplik:** her sahip sorgusu `owner_id` ile; başkasının ilanı ile olmayan ilan aynı 404 gövdesi. Başkasının adresi seçilemez.
- **Kazanç** yalnız kayıtlardan; `paymentsLive: false`, tahsil edilen her zaman 0, her tutar "tahmini".
- Haftalık ücret desteklenmiyor → alan gösterilmiyor (`weeklyPrice: false`).
- Güvenlik ayarı değişiklikleri: `onSend` artık uç kendi `Cache-Control`'ünü verdiyse `no-store` ile ezmiyor (yalnız yayındaki ilan fotoğrafı `public, max-age=600`); 415 iletisi genelleştirildi. CSP değişmedi.
- Yeni paketler yukarıda; `npm audit` → 0 açık.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Sayfa ve ön yüz: `kayit.html`, `sifre.html`, `hesap.html`, `panel.html`, `css/v2-hesap.css`, `js/bv-api.js`, `js/kayit.js`, `js/hesap.js`, `js/panel.js`, `js/ilan-sihirbaz.js`.
  - Sunucu: `server/routes/owner.js`, `server/lib/gorsel.js`, `server/lib/moderasyon.js`, `server/db/migrations/0006_ilan_yonetimi.up.sql` / `.down.sql`.
  - Test: `server/test/sahip.test.js` (22).
  - Belgeler: `docs/v2/p07-hesap.md`, `docs/v2/p07/once/*.png` (3), `docs/v2/p07/sonra/*.png` (8), `docs/v2/p07/lighthouse/` (2 rapor).
- **Değişti:**
  - `kirala.html` (sihirbaz), `ilan.html` + `js/ilan.js` + `css/v2-ilan.css` (yeni alanlar), `giris.html` (kayıt/sıfırlama bağlantıları), 8 sayfanın header hesap menüsü, `js/v2.js`, `js/script.js` (aktif menü uyarısı hesap sayfalarında susturuldu).
  - `server/app.js`, `server/config.js` (`UPLOAD_DIR`), `server/security.js`, `server/db/migrate.js` (yabancı anahtar kapalı göç), `server/db/seed.js`, `server/routes/{ilan,listings,me,public}.js`.
  - Testler: `migrations.test.js`, `security.test.js`, `seed.test.js`, `static.test.js`.
  - `package.json`, `package-lock.json`, `.env.example`, `README.md`, `docs/v2/p04-api.md`, `docs/v2/design-system-v2.md`.
- **Değişmedi:** logo, özgün görseller ve video, CSP, `BendeVars/` klasörü ve ZIP.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **151 test, 151 geçti, 0 başarısız** (Node 26.14.0; P06'daki 129 + 22 yeni). `npm audit` → 0 açık.

| Dosya | Test | Kapsam |
|---|---|---|
| `sahip.test.js` | 22 | **Kabul akışı** (taslak → fotoğraf → düzenleme → yayın → duraklatma; ikinci kullanıcı aramada görüyor, duraklatınca görmüyor, ilan 410, fotoğraf 404, yeniden yayın). EXIF/GPS siliniyor. Fotoğraf erişimi (sahip/başkası/anonim). **IDOR:** başkasının ilanı ile olmayan ilan aynı 404; başkasının adresi reddediliyor; CSRF'siz 403, girişsiz 401. SVG, MZ çalıştırılabilir, metin, bozuk JPEG, GIF → 415; küçük görsel 422; 10 MB üstü 413; JSON gövde 415. 8 fotoğraf sınırı, sıra, açıklama, son fotoğraf kuralı, taslak silinince dosyalar siliniyor. Moderasyon (kural → inceleme, aramada yok; reddedilen yeniden gönderilince inceleme; yayındaki ilan düzenlenince inceleme), eksik yama 400, arşiv/geri alma, `DRAFT_INCOMPLETE`. Veri tabanı CHECK'leri. Kapalı günler. Talepler, kazanç, kiralamalarım, bildirimler, ayarlar ve izin geçmişi. Kural birim testleri. 0006 geri alma. |
| P04–P06 dosyaları | 129 | Göç testi 6 göçü; tohum testi alt kategori parçasını; statik test 12 sayfayı ve bütün bağlantıları; güvenlik testi 15 kategoriyi denetliyor. |

**Tarayıcıda (uygulama içi tarayıcı ve Chrome DevTools MCP, yalnız yerel sunucu; iki test hesabı bu oturumda yerel kayıt akışıyla açıldı):**
- **Kayıt:** boş gönderimde üç alan hatası; kayıt → doğrulama adımı (odak başlıkta) → yerel kutudan kod → "E-posta adresin doğrulandı" → giriş → `kirala.html`'e dönüş.
- **Sihirbaz, uçtan uca:** kategori + alt kategori, başlık, marka, model, durum, açıklama → otomatik kayıt taslağı açtı (`?ilan=28`). **Yeniden yükleme** her alanı geri getirdi.
- **Form kaybı:** PATCH istekleri bilerek düşürüldü, model değiştirildi → "Kaydedilemedi… bu tarayıcıda saklandı"; sayfa yeniden açılınca "Kaydedilmemiş değişikliklerin geri yüklendi" ve sunucuya kaydedildi, yerel yedek silindi.
- **Fotoğraflar:** iki JPEG yüklendi, `kotu.svg` tarayıcıda reddedildi; SVG içerikli `tatil.jpg` sunucuda imzadan reddedildi. Açıklama kaydedildi, sıralama değişti (kapak değişti).
- **Ücret:** "abc" → adım geçişi durdu, ileti; 150 TL → 1/3/7 gün tablosu (132 / 396 / 924 TL, sunucuyla aynı).
- **Bölge ve teslim:** semt ilçeye göre gruplu; boş adres formu dört hata; adres eklendi ve seçildi; götürme 5 km. Yerel yedekte adres metni yok.
- **Takvim:** geçmiş gün reddedildi; 15–17 Aralık kapatıldı, hücrelerin erişilebilir adı "15 Aralık, kapalı".
- **Yayın:** önizleme doğru; "Yayınla" → yayında. İlan sayfası alt kategori, marka/model, kurallar ve "5 km'ye kadar" gösteriyor.
- **İkinci kullanıcı** (ayrı oturum, API): ilan 28 aramada; sahip uçlarına GET/PATCH/duraklat/gün kapatma → hepsi olmayan ilanla aynı 404. Panelden **duraklat** → aramada yok, ilan 410, fotoğraflar 404. **Yeniden yayınla** → yayında.
- **Moderasyon:** yayındaki ilanın açıklamasına telefon numarası eklendi → adım geçişinde "İnceleme bekliyor" ve neden; aramada yok, ilan 404; panel kartında gerekçe ve P11 notu. "İncelemeden çek" (onay penceresi) → taslak; numara silinip yayınlandı → yayında.
- **Düzen:** 320, 390, 768, 1440, 1920 px'te hesap (8 bölüm), panel (6 bölüm), sihirbaz (6 adım), kayıt, sıfırlama, giriş ve ilan sayfasında yatay taşma yok (320 px gerçek mobil öykünmeyle ayrıca ölçüldü).
- **Lighthouse:** sihirbaz (masaüstü, adım 6) erişilebilirlik 100, en iyi uygulamalar 100, SEO 100, CLS 0,001. Panel (mobil) erişilebilirlik 100, en iyi uygulamalar 100, CLS 0,075; SEO 63 yalnız hesap sayfalarının bilerek `noindex` olmasından.
- **Konsol:** hata ya da uyarı yok (bilerek düşürülen istek ve otomasyonun engellenen `beforeunload` iletisi dışında).

**QA'da bulunup düzeltilenler:**
- Telefonda panel ve hesap bölümleri ekrandan taşıyordu (684 px): tek sütunlu ızgaralar geniş tabloyla büyüyordu → `minmax(0, 1fr)`; tablo kendi kabında kayıyor.
- Sihirbazda içerik gelene kadar altbilgi görünüp itiliyordu: **CLS 0,474** → çalışma alanı en az ekran boyunda, 0,001.
- Yayındaki ilan düzenlenip incelemeye alınınca bildirim 6. adımın içinde kalıyor, başka adımda görünmüyordu → form üstüne taşındı, odak alıyor.
- 320 px'te sihirbazın alt çubuğu ≈ 190 px yer kaplıyordu → durum tek satır, iki düğme yan yana (≈ 95 px); adım çizgisi yalnız numara ve ✓ / !.
- Günlük ücret alanı yanındaki uzun ipucu yüzünden depozito alanından yüksek görünüyordu → ızgara öğeleri üste hizalı.
- "Devam" düğmesi masaüstünde sağa yaslanmıyordu.
- Telefonda etkin bölüm çipi şeridin dışında kalıyordu → şerit etkin çipe kayıyor.
- Semt listesinde ilçe adı her seçenekte tekrarlanıyordu.

**NOT RUN:**
- "Önce" ekran görüntülerinden 1440 tam sayfa, 390 tam sayfa ve 1440 ilk ekran (DevTools ekran görüntüsü zaman aşımı); 3 "önce" görüntüsü kayıtlı.
- Tam sayfa "sonra" görüntüleri (aynı zaman aşımı); görünür alan görüntüleri kayıtlı.
- Lighthouse performans puanı (araç ölçmüyor), INP ölçümü ve yük testi (P13).
- Ekran okuyucuyla (NVDA/VoiceOver) uçtan uca deneme; erişilebilirlik ağacı, odak ve Lighthouse denetlendi.
- Gerçek telefon kamerasından fotoğraf (HEIC desteklenmiyor; iPhone genelde JPEG'e çevirerek gönderir, denenmedi), Firefox ve Safari.
- Dosya sürükle-bırak gerçek fareyle denenmedi (programla `DataTransfer` ile denendi).

### Kalan riskler
- Talep onayı/reddi ve teslim adımları yok (P08); talepler "Onay bekliyor"da kalıyor.
- İncelemedeki ilanı onaylayacak ekran yok (P11): kurala takılan ilan, sahibi düzeltip yeniden gönderene kadar yayına çıkamaz. Anahtar kelime kuralları yanlış pozitif verebilir.
- Fotoğraflar tek sunucuda yerel diskte; yedekleme ve kalıcı depolama P13'te.
- Statik dosyalar tarayıcı önbelleğinde kalabiliyor: QA sırasında güncel betik için önbelleksiz yenileme gerekti (yayına almada sürüm parmak izi, P13).
- Test sırasında yerel veri tabanına iki test hesabı, bir ilan (28), bir adres ve bir talep eklendi; `npm run db:reset` temizler.

### Geri alma noktası
- Kod: `git switch v2/p06-ilan` (P07 öncesi). P07 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:rollback` 0006'yı geri alır (eksik taslakları siler, inceleme/ret durumlarını taslağa çevirir). Yüklenen fotoğraf dosyaları `server/data/uploads/` altında kalır; elle silinebilir.

### Onay
✅ Kullanıcı P07'yi onayladı (2026-12-10): "Onaylıyorum".

### Sonraki aşama
P08 (kiralama akışı: talep onayı, teslim ve iade). Kullanıcı P07'yi onaylamadan başlanmaz.


## Ara düzeltme — Hero videosu ve hareket denetimi (2026-12-10, P07 sonrası)

**Belge:** `docs/v2/p12-motion-plani.md` (teşhis, düzeltme, hareket envanteri, P12 uygulama planı) · **Ekran görüntüleri:** `docs/v2/hero-video/` (1440, 1920, 768)

### İstek
Kullanıcı: hero videosu oynamıyor; kaydırmaya bağlı animasyonlar ve bölüm geçişleri beklentinin altında. Videonun nedenini gerçek tarayıcıda bul ve düzelt; GSAP, ScrollTrigger ve Scroll Craft sorularını yanıtla; kapsamlı animasyonu P12 için plana dönüştür.

### Bulgular (Chrome DevTools MCP)
- Video dosyaları sağlam: sunucu 206 ve doğru tür döndürüyor; tarayıcı sessiz otomatik oynatıyor. **Sayfada `<video>` öğesi yoktu:** P01/P02'de BONY marka izi yüzünden video bilerek kaldırılmıştı. Eski `script.js` video kodu v2 işaretlemesini bulamıyordu. Konsol hatası yok.
- Kare incelemesi: "BONY" logosu ve α işareti 10 saniyenin tamamında, karenin ortasında; kırparak çıkarılamıyor.
- GSAP ve ScrollTrigger projede **yok**. Kaydırma hareketleri CSS `animation-timeline` ve `IntersectionObserver` ile. Scroll Craft'ın yalnız ilkeleri uygulandı, motoru kullanılmadı.

### Kullanıcı kararı
"Videoyu olduğu gibi aç" (2026-12-10). Bu, P01'deki "BONY izi nihai tasarımda olmasın" kararının yerini alır.

### Yapılanlar
- `js/v2.js` › 7b, `index.html` (`data-hero-video`), `css/v2-home.css`: video ≥ 48em'de fotoğraf yüklendikten sonra eklenir.
  - Fotoğraf LCP öğesi kalır.
  - Çift pozlamasız çapraz geçiş; döngü dikişinde karartma.
  - Duraklat/oynat düğmesi; ekran dışında ve gizli sekmede durur.
  - Telefonda, azaltılmış harekette ve veri tasarrufunda video indirilmez.
- `docs/v2/design-system-v2.md` › 5 güncellendi. P12 planı yazıldı (uygulanmadı).

### Çalıştırılan testler ve gerçek sonuçlar
- **1440, 1920, 768:**
  - Video oynuyor; düğme metni durumla değişiyor.
  - Döngüde 9,7 sn'de söndü, 0'da belirdi.
  - Ekran dışında durdu, dönünce sürdü; kullanıcı duraklatması korunuyor.
  - Taşma yok, CLS ≤ 0,002.
- **390 mobil ve azaltılmış hareket:** video öğesi ve video isteği yok.
- **Konsol:** temiz.
- **Kaydırma animasyonları ölçüldü:**
  - Hero paralaksı 10 → 116 px, metin −8 → −90 px.
  - Hikâye klibi 2036 → 2636 px'te açıldı.
  - Sekans adımı 1 → 4.
  - İlk ölçüm sayfanın `scroll-behavior: smooth` ayarı yüzünden yanlış "değişmiyor" gösterdi; anında kaydırmayla tekrarlandı.
- `npm test` → **151 geçti, 0 başarısız.**

**NOT RUN:**
- LCP ölçümü (test penceresi LCP kaydı üretmedi).
- Safari/iOS, Firefox, gerçek cihaz, yavaş ağ.
- Oynayan videonun ekran görüntüsü: DevTools yakalayamıyor; görüntüler duraklatılmış kare.

### Kalan riskler
- Videoda yabancı marka (BONY) ve bozuk "Bendar Z" yazısı görünüyor; P13'te yayın öncesi yeniden değerlendirilmeli.
- Video dosyasındaki döngü dikişi karartmayla gizleniyor, giderilmedi.
- Kapsamlı hareket geliştirmeleri P12'de; GSAP için paket onayı gerekecek.

### Geri alma noktası
`git revert` ile bu commit geri alınır; video yeniden kapanır, fotoğraf hero kalır.


## P08 — Rezervasyon motoru, teslim ve iade operasyonları (2026-12-10)

**Belgeler:** `docs/v2/p08-kiralama.md` (kararlar, durumlar, yetkili taraflı geçiş tablosu, süreler, "kesin geçerli kiralama" tanımı, eşzamanlılık, zaman aşımı işi, teslim/iade, adres, uyuşmazlık, göç, bilinen sınırlar) · `docs/v2/p04-api.md` › "Kiralama akışı (P08)" · `docs/v2/design-system-v2.md` › 11 · **Ekran görüntüleri:** `docs/v2/p08/` (6) · **Lighthouse:** `docs/v2/p08/lighthouse/` (1 rapor)

### Kullanıcı kararları (bu aşamada)
- Ödeme boşluğu: **"Hold + demo atlama (Önerilen)"**. Onaydan sonra "Onaylandı · ödeme bekleniyor", günler süreli tutulur; kiracı "Demo: ödeme adımını atla" ile kesinleştirir. Ödeme `unpaid` kalır, "ödendi" hiçbir yerde yazmaz. Üretimde kapalı.
- Süreler: **"24 sa yanıt / 12 sa hold"**.
- İptal: **"24 saate kadar ücretsiz (Önerilen)"**. Sonrası "geç iptal" kaydı; sahip iptali ayrı kayıt ve kiracıya bildirim.
- Teslim doğrulama: **"Çift taraf onayı"** (teslim ve iade).

### Yapılanlar
- **Durum makinesi:** `pending → approved → confirmed → in_progress → completed`, ayrıca `rejected`, `cancelled`, `expired`. Rezervasyon, ödeme, depozito ve uyuşmazlık ayrı alanlar. Her geçişin yetkili tarafı `docs/v2/p08-kiralama.md` › 3'te.
- **Takvim koruması:** takvimi `confirmed`, `in_progress` ve süresi dolmamış `approved` (hold) kapatır. Üç katman: uçta durum ve taraf denetimi, tek `BEGIN IMMEDIATE` işlem, veri tabanı tetikleyicileri (geçiş tablosu ve hold'a duyarlı takvim çakışması). Süresi dolan hold, iş çalışmadan da takvimi açar.
- **Zaman aşımı işi** (tekrar güvenli): süresi dolan talep ve hold → `expired`, dönemi biten ve teslim edilmemiş kiralama → sistem iptali, iade günü geçen kiralamaya gecikme olayı. Açılışta, her 60 sn'de ve her kiralama/hesap/panel ucundan önce çalışır.
- **Teslim ve iade:** sahip onaylarken buluşma saatleri ve notu; planlanan ve gerçekleşen zamanlar; iki tarafın ayrı onayı; erken iade; geç iade uyarısı (otomatik ücret yok); fotoğraf kanıtı (P07 güvenli hattı, aşama başına 6, yalnız iki tarafa); hasar/eksik bildirimi ve geri çekme; destek bağlantısı.
- **Adres:** kayıtlı özel adres yalnız kiracıya, yalnız `confirmed`/`in_progress` durumunda. Taraf olmayan her istek 404.
- **Uyuşmazlık:** hasar bildirimi uyuşmazlığı açar; otomatik bedel yok; açık uyuşmazlıkta hak ediş veri tabanında kilitli (`payouts` tetikleyicileri), panelde ayrı "hak ediş beklemede" grubu.
- **Yeni sayfa `kiralama.html?id=N`:** iki taraf aynı sayfayı görür, eylemler role göre. İlerleme çubuğu, sıradaki adım kutusu, teslim/iade kartları, kanıt, hasar, tarihçe; yanda özet, buluşma, kurallar, destek. Ret, geri çekme ve iptal onay penceresiyle.
- **Hesabım ve panel:** kiralama satırları ayrıntıya bağlanıyor; sıradaki adım, ödeme etiketi, gecikme ve uyuşmazlık rozeti; birincil düğme yalnız kullanıcıyı bekleyen adımda. Panel talep tablosunda son yanıt saati ve eylem; teslim listesinde onay durumları ve gecikenler; kazançta uyuşmazlık grubu. Bütün yeni bildirim türlerinin Türkçe metni var.
- **Göç 0007** (`rentals` yeniden kuruldu, `approved` ve akış alanları, bütünlük CHECK'leri; `rental_events`, `rental_evidence`, `damage_reports`; tetikleyiciler). Geri alma betiği var.
- **Metinler:** ilan sayfasındaki talep penceresi ile İletişim SSS'sindeki iptal ve hasar cevapları P08 kurallarıyla güncellendi.
- **P07'den kalan hata düzeltildi:** `hesap.html`, `panel.html`, `kayit.html`, `sifre.html` `script.js` ve `v2.js`'i iki kez yüklüyordu; tekrarlar kaldırıldı. Menü çekmecesi dört sayfada 390 px'te açılıp kapanıyor (ana sayfayla aynı davranış).

### Mimari kararlar
- Kurallar tek yerde: `server/lib/kiralama-akis.js` (süreler, etiketler, `ENGELLEYEN` ifadesi, `eylemler()`, zaman aşımı işi). Ekranlar `actions` listesini sunucudan alır; sunucu her uçta aynı koşulu yeniden denetler.
- Hata sözleşmesi: taraf değilse 404, yanlış taraf 403 `WRONG_PARTY`, durumu uymayan adım 409 `INVALID_STATE` (ve `EXPIRED`, `HOLD_EXPIRED`, `TOO_EARLY`, `DATES_UNAVAILABLE`, `EVIDENCE_LIMIT`, `REPORT_LIMIT`), aynı adımın tekrarı 200 + `replay: true`.
- Bildirimler tekilleştirme anahtarıyla (`rental:{id}:{anahtar}`), tek seferlik olaylar kısmi benzersiz dizinle bir kez yazılır.
- **"Kesin geçerli kiralama"** P08'de `confirmed`/`in_progress`/`completed` + `confirmed_at`; hepsi `payment_waived = 1` (ödemesiz demo onayı) taşır. P09'da tanım "ödeme alınmış ve kesinleşmiş" olacak, demo atlama kapanacak.
- Yeni ayar `DEMO_PAYMENT_SKIP` (geliştirmede varsayılan açık; `0` kapatır; üretimde her zaman kapalı). Yeni paket yok, CSP ve güvenlik ayarları değişmedi.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Sayfa ve ön yüz: `kiralama.html`, `js/kiralama.js`.
  - Sunucu: `server/lib/kiralama-akis.js`, `server/db/migrations/0007_kiralama_akisi.up.sql` / `.down.sql`.
  - Test: `server/test/kiralama-akis.test.js` (20).
  - Belgeler: `docs/v2/p08-kiralama.md`, `docs/v2/p08/*.png` (6), `docs/v2/p08/lighthouse/` (1 rapor).
- **Değişti:**
  - `server/routes/rentals.js` (akış uçları), `server/routes/{owner,me,ilan,listings}.js`, `server/lib/kiralama.js` (hold'a duyarlı takvim), `server/config.js` (`demoPaymentSkip`), `server/app.js` (zamanlayıcı).
  - `hesap.html`, `panel.html`, `kayit.html`, `sifre.html` (yinelenen betikler, P08 notları), `ilan.html`, `iletisim.html`, `js/hesap.js`, `js/panel.js`, `js/ilan.js`, `js/script.js`, `css/v2-hesap.css`, `css/v2-ilan.css`.
  - Testler: `migrations.test.js`, `ilan.test.js`, `sahip.test.js`, `search.test.js`, `seed.test.js`, `static.test.js`.
  - `.env.example`, `README.md`, `docs/v2/p04-api.md`, `docs/v2/design-system-v2.md`.
- **Değişmedi:** logo, özgün görseller ve video, CSP ve güvenlik yapılandırması, paketler, `BendeVars/` klasörü ve ZIP.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **171 test, 171 geçti, 0 başarısız** (Node 26.14.0; P07'deki 151 + 20 yeni).

| Dosya | Test | Kapsam |
|---|---|---|
| `kiralama-akis.test.js` | 20 | **Eşzamanlılık:** aynı aralığa iki onay aynı anda → biri 200, öteki 409, takvimde tek kayıt. **Ret**, **iptal** (ücretsiz, geç, sahip gerekçeli), **hold süresi dolunca** takvimin açılması, **geç iade** olayı, dönem içinde teslim edilmeyen kiralamanın **sistem iptali**, iadeden sonra **48 saatlik kanıt penceresi**, **yetkisiz geçiş** (yanlış taraf 403, taraf olmayan 404, veri tabanı tetikleyicisi), **çift onay ve tekrar** (`replay`, tek olay/bildirim/denetim kaydı), **zaman aşımı işinin tekrar güvenliği**, adres görünürlüğü, kanıt erişimi, hasar → uyuşmazlık → hak ediş kilidi, **"Kiralamalarım" ile sahip panelinde aynı durum ve etiket**, demo atlama kapalıyken 403. |
| P04–P07 dosyaları | 151 | Kendi ilanına talep 403 (`ilan.test.js`); göç testi 7 göçü ve hold'lu takvimi; statik test 13 sayfayı ve bütün bağlantıları; eski test kayıtları yeni zorunlu alanlarla. |

**Tarayıcıda (uygulama içi tarayıcı ve Chrome DevTools MCP, yalnız yerel sunucu, iki demo hesabı):**
- **Uçtan uca iki rol:** Mert ilan 3'e talep gönderdi → Ayşe panelden "Yanıtla", saat ve buluşma notuyla onayladı (hold alış günü sonuna kısaldı) → Mert "Demo: ödeme adımını atla" (ödeme "alınmadı (demo onayı)") → adres yalnız Mert'te göründü → iki taraf teslimi onayladı → Mert teslim fotoğrafı ekledi (sahip görebildi; `private, no-store`, WebP) → Ayşe "Erken iade" bölümünden hasarlı iade onayı verdi (hasar bildirimi ve uyuşmazlık açıldı) → Mert iadeyi onayladı → Tamamlandı. Tarihçe her adımı doğru sırada gösterdi.
- **Tutarlılık:** aynı kiralama Kiralamalarım, panel ve ayrıntı sayfasında aynı durum ve ödeme etiketiyle; panel kazançlarında "Uyuşmazlık: hak ediş beklemede · 96,8 TL".
- **Geri çekme:** onay penceresi açılınca odak "Vazgeç"te; geri çekince durum "İptal edildi", odak sonuç başlığında.
- **Düzen:** 320, 390, 768, 1440, 1920 px'te yatay taşma yok; düğmeler 48 px. 24 px'ten küçük üç hedef metin bağlantısı ve aralık istisnasını karşılıyor.
- **Lighthouse (kiralama sayfası, mobil):** erişilebilirlik 100, en iyi uygulamalar 100, CLS geçti; SEO 63 yalnız sayfanın bilerek `noindex` olmasından.
- **Web vitals (yerel, kısıtlamasız):** LCP 192 ms, CLS 0,0006; iptal penceresini açan tıklama 80 ms.
- **Konsol:** hata yok.

**QA'da bulunup düzeltilenler:**
- Lighthouse mobilde **CLS 0,107**: uzun ilan adı gelince başlık iki satıra iniyor, kısa sayfada altbilgi kayıyordu → yüklenirken alan ekran boyunda ve başlık gizli; yavaş yanıt taklidiyle 0, Lighthouse geçti.
- Panel talep tablosunda 1024 px'te "Yanıtla" düğmesi yatay kaydırmanın arkasında kalıyordu → gün sayısı tarihin altına, eylem durum hücresine alındı.
- Buluşma kutusunda adresin altında "null" yazıyordu.
- Tamamlanmış ve iptal edilmiş kiralamada "adres kiralama kesinleşince görünür" yazıyordu → duruma göre metin.
- Sahibi ya da kiracıyı beklemeyen satırlarda (ödeme bekleyen, tamamlanmış) birincil "Adımı tamamla" düğmesi çıkıyordu → yalnız gerçekten bekleyen adımda.
- Kirada iken iade onayı iade gününden önce birincil düğmeydi → "Erken iade" açılır bölümü.
- 320 px'te adım çubuğunda "Tamamlandı" heceden bölünüyordu → üç sütun.
- Alan içermeyen onay penceresinde ilk odak geri dönülmez düğmedeydi → "Vazgeç".
- Tarihçede aynı anda yazılan kayıtlarda neden-sonuç sırası ters görünüyordu.
- "Sıradaki adım" kutusunda paragraf ile düğme arası sıkışıktı.

**NOT RUN:**
- Gerçek saat geçişiyle süre dolumu (24 sa yanıt, 12 sa hold, 48 sa kanıt penceresi), geç iade ve sistem iptali tarayıcıda beklenmedi/görülmedi; hepsi testlerde saat parametresiyle doğrulandı.
- Yavaş ağ ve CPU kısıtlamasıyla ölçüm: DevTools MCP'nin ağ kısıtlaması güvenlik ayarı (ağ engelleme listesi) yüzünden kapalı; ayar değiştirilmedi. LCP/INP yalnız yerel ve kısıtlamasız ölçüldü; Lighthouse performans puanı araçta yok.
- Ekran okuyucuyla (NVDA/VoiceOver) uçtan uca deneme; erişilebilirlik ağacı, odak ve Lighthouse denetlendi.
- Firefox, Safari, gerçek telefon; iki ayrı cihazdan aynı anda onay (eşzamanlılık testte).
- Ödeme, depozito ve hak ediş ödemesi (P09); hasar incelemesi (P11).

### Kalan riskler
- Kesinleşmiş kiralamalar ödemesiz (demo). P09'da demo atlama kapanmazsa ödeme alınmadan kesinleşme sürer.
- Hasar bildirimini yalnız bildiren kapatabiliyor; personel kararı P11'e kadar yok, açık uyuşmazlık hak edişi süresiz bekletir.
- Teslim doğrulaması iki tarafın beyanına dayanıyor (kod/QR yok).
- Zaman aşımı işi tek süreçte; çok sunuculu kurulumda tek çalıştırıcı gerekecek (P13).
- Test sırasında yerel veri tabanına üç kiralama (5 tamamlandı + açık hasar, 6 ödeme bekliyor, 7 geri çekildi) ve bir kanıt fotoğrafı eklendi; `npm run db:reset` temizler.

### Geri alma noktası
- Kod: `git switch v2/p07-hesap` (P08 öncesi, `d62edea`). P08 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:rollback` 0007'yi geri alır (yeni tablolar silinir, `approved` → `pending`). Geliştirme veri tabanının göç öncesi yedeği oturum çalışma klasöründe alındı. Kanıt fotoğrafları `server/data/uploads/` altında kalır; elle silinebilir.

### Onay
✅ Kullanıcı P08'i onayladı (2026-12-10): "onaylıyorum".

### Sonraki aşama
P09 (ödeme altyapısı, test ortamı). Kullanıcı başlatmadan başlanmaz.

## P09 — Ödeme, komisyon, depozito, iade ve hak ediş (TEST simülasyonu) (2026-12-10)

**Belgeler:** `docs/v2/p09-odeme.md` (entegrasyon türü, kaynaklı araştırma özeti, kararlar, para modeli, akışlar, güvenlik, doğrulanmayanlar) · `docs/v2/p04-api.md` › "Ödeme (P09)" · `docs/v2/design-system-v2.md` › 12 · **Ekran görüntüleri:** `docs/v2/p09/` (3) · **Lighthouse:** `docs/v2/p09/lighthouse/` (2 rapor)

**Entegrasyon türü:** yerel **TEST simülasyonu** (`PAYMENT_PROVIDER=simulation`), iyzico pazaryeri modeline göre tasarlandı. Barındırılan ödeme sayfası, sunucudan sonuç sorgusu, imzalı webhook, ön provizyon, alt üye ve onaylı aktarım var. **Gerçek kuruluş hesabı, canlı anahtar, gerçek tahsilat ve gerçek aktarım yok.** Hiçbir dış servise istek gönderilmedi.

### Kullanıcı kararları (bu aşamada)
- Depozito: **"Ön provizyon (Önerilen)"**. Bloke edilir, çekilmez; en çok 25 gün. İleri tarihli ya da uzun kiralamada teslimden önce ayrı adımda alınır.
- Geç iptal: **"%50 iade (Önerilen)"**. Sahip ve sistem iptali her zaman tam iade.
- Hasar kesintisi: **"İki taraf anlaşırsa (Önerilen)"**. Sahip önerir, kiracı kabul ederse kısmi tahsil yapılır; ret ya da yanıtsızlıkta personel kararı beklenir (P11).
- Hak ediş: **"İadeden 48 saat sonra (Önerilen)"**. Açık uyuşmazlıkta tutulur.

### Yapılanlar
- **Ödeme akışı:**
  - Ödeme niyeti ve istek anahtarı; aynı anahtar aynı niyeti döner, başka kiralamada 409.
  - Tutar, bloke ve para birimi sunucuda yeniden hesaplanır; fark varsa 409 `PRICE_CHANGED`.
  - Barındırılan TEST ödeme sayfasında kart alanı yok.
  - **Tarayıcı dönüşü tek başına başarı sayılmaz:** sunucu sağlayıcıya kendisi sorar. Webhook da aynı sorguyu tetikler.
  - Kiralama başına tek kabul edilmiş ödeme; `approved → confirmed` yalnız ödeme `paid` iken (veri tabanı tetikleyicisi).
  - **P08'in demo ödeme atlaması kaldırıldı** (uç 404).
- **Webhook:** ham gövde üzerinden HMAC-SHA256, sabit süreli karşılaştırma, 5 dk tolerans. Olay kimliği benzersiz: tekrar zararsız, sıra dışı olay zararsız. Hatalı işlenen olay yeniden işlenebilir. Olay kaydında yalnız gerekli dört alan tutulur.
- **Başarısızlık / yeniden deneme / zaman aşımı:**
  - Kart reddi, 3DS hatası ve bloke reddi kiralamayı değiştirmez; yeniden denenebilir.
  - Gecikmeli sonuç "işleniyor" olarak görünür; sayfa ve dakikalık iş sonucu sorgular.
  - Hold bittikten sonra gelen ödeme ve mükerrer ödeme kabul edilmez; tamamı iade edilir, blokesi çözülür.
- **İadeler:** ücretsiz iptal tam iade; geç iptal %50 (kiralama `partially_refunded`, komisyon ve pay kalan tutar üzerinden); sahip ve sistem iptali tam iade. Dış çağrı işlem dışında, tekrar güvenli; en çok 5 deneme.
- **Depozito:**
  - Bloke ödemeyle ya da teslimden önce ayrı adımda alınır.
  - Bloke yoksa teslim onaylanamaz (409 `DEPOSIT_REQUIRED`).
  - İadeden 48 sa sonra bloke çözülür; süresi dolan bloke `expired` olur ve iki tarafa bildirim gider.
- **Kesinti:** sahibin hasar bildirimine bağlı teklif; kiracı kabul ederse kısmi tahsil, kalan bloke çözülür, tutar hak edişe eklenir. Ret ya da süre dolumunda bloke ve hak ediş tutulur. Otomatik kesinti yok.
- **Komisyon ve defter:**
  - %12 komisyon, %88 sahip payı (kuruş, yarım yukarı).
  - Komisyon içindeki KDV, kuruluş ücreti, iade ve geri kayıtlar, depozito ve aktarım ayrı kayıtlar.
  - Defter değiştirilemez ve silinemez (tetikleyici), anahtarı benzersiz.
- **Hak ediş:** `pending → released → paid` (TEST), açık uyuşmazlıkta `on_hold`. Panelde "Aktarım onaylandı (TEST)" ve "Aktarıldı (TEST; gerçek para yok)" grupları.
- **Mutabakat:** `GET /api/admin/payments/reconciliation` (admin, ops). Tahsil edilen, iade edilen, ücret ve eksik kayıt farklarını raporlar.
- **Yeni sayfalar:**
  - `odeme.html`: tarihler, ilan, döküm, depozito açıklaması, iptal ve iade koşulları, hold geri sayımı, her zaman görünen TEST notu, "Güvenli ödeme sayfasına git (TEST)", dönüşte doğrulama, işleniyor/başarısız/başarılı durumları.
  - `odeme-test.html`: kasıtlı olarak BendeVar'dan farklı görünen TEST sağlayıcı sayfası, yalnız senaryo seçimi.
- **Güncellenen ekranlar:**
  - Kiralama ayrıntısı: ödeme adımı bağlantısı, Ödeme (TEST) kutusu, depozito adımı, kesinti teklifi ve yanıtı, iade tutarlı iptal penceresi.
  - Hesabım: "Ödemeye geç" ve "Depozitoyu bloke et" doğrudan ödeme ekranına; ödeme geçmişi bölümü artık gerçek kayıtları gösteriyor; 12 yeni bildirim türünün Türkçe metni.
  - Panel: kazanç grupları.
  - P09'u "gelecek" diye anan metinler güncellendi.
- **Göç 0008:** hiç kullanılmamış 0003 ödeme tabloları yeniden kuruldu, yeni tablolar ve tetikleyiciler eklendi. Geri alma betiği 0003/0007 hâlini birebir kurar.

### Mimari kararlar
- İş kuralları tek yerde (`server/lib/odeme.js`), sağlayıcı ayrı adaptörde (`server/lib/odeme-simulasyon.js`). Gerçek kuruluş aynı yöntemleri sunan yeni bir adaptörle eklenir; ön yüz değişmez.
- Dış çağrılar veri tabanı işleminin dışında; kararlar işlemin içinde. Bekleyen dış adımları tekrar güvenli iş (`isleriCalistir`, tek sıra) tamamlar. Bu iş açılışta, her 60 sn'de ve ödeme/kiralama uçlarından önce çalışır.
- Ayarlar:
  - `PAYMENT_PROVIDER` (geliştirme `simulation`, üretim `none`; üretimde simülasyon seçilirse sunucu açılmaz);
  - `PAYMENT_WEBHOOK_SECRET` (≥ 32 karakter, boşsa rastgele);
  - `COMMISSION_VAT_BP`;
  - `SIM_PROVIDER_FEE_*`.

  `DEMO_PAYMENT_SKIP` kaldırıldı. **Yeni paket yok;** CSP ve güvenlik yapılandırması değişmedi.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Sayfalar: `odeme.html`, `odeme-test.html`.
  - Ön yüz: `js/odeme.js`, `js/odeme-test.js`, `css/odeme-test.css`.
  - Sunucu: `server/lib/odeme.js`, `server/lib/odeme-simulasyon.js`, `server/routes/odeme.js`, `server/db/migrations/0008_odeme.up.sql` / `.down.sql`.
  - Test: `server/test/odeme.test.js` (15).
  - Belgeler: `docs/v2/p09-odeme.md`, `docs/v2/p09/*.png` (3), `docs/v2/p09/lighthouse/` (2 rapor).
- **Değişti:**
  - Sunucu: `server/app.js`, `server/config.js`, `server/lib/kiralama-akis.js`, `server/routes/{rentals,owner,me}.js`.
  - Ön yüz: `kiralama.html`, `hesap.html`, `panel.html`, `kirala.html`, `js/{kiralama,hesap,panel,ilan-sihirbaz}.js`, `css/v2-hesap.css`.
  - Testler: `helpers.js`, `kiralama-akis.test.js`, `migrations.test.js`, `sahip.test.js`, `seed.test.js`, `static.test.js`.
  - Belgeler: `.env.example`, `README.md`, `docs/v2/{p04-api,p04-veri-modeli,p08-kiralama,design-system-v2}.md`.
- **Değişmedi:** logo, özgün görseller ve video, CSP ve güvenlik yapılandırması, paketler, `BendeVars/` klasörü ve ZIP.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **186 test, 186 geçti, 0 başarısız** (Node 26.14.0; P08'deki 171 + 15 yeni).

| Dosya | Test | Kapsam |
|---|---|---|
| `odeme.test.js` | 15 | Sunucu doğrulamadan kesinleşme yok; tek ödeme; %12 komisyon, %88 pay, KDV, ücret ve depozito ayrımı. Kart/3DS/bloke reddi ve yeniden deneme. Idempotency (eşzamanlı aynı anahtar, başka kiralama, tutar uyuşmazlığı, eski denemenin kapanması). Webhook (imzasız, yanlış anahtar, eski zaman, erken olay, geçerli olay, tekrar, sıra dışı, bilinmeyen belirteç, fazla alanın kaydedilmemesi). Gecikmeli sonuç. Hold sonrası ödeme → tam iade. Mükerrer ödeme → tam iade. Ücretsiz/sahip/geç/sistem iptali iadeleri. Ayrı adımdaki bloke ve `DEPOSIT_REQUIRED`. Kesinti kabul (kısmi tahsil, hak edişe ekleme, 48 sa sonra aktarım) ve ret (bloke ve hak ediş tutulur, 25 gün sonra bloke dolar). Sorunsuz iade → bloke çözülür, bakiye = sahip payı. Mutabakat (yetki, fark yok, elle bozulan kayıtta fark). |
| `kiralama-akis.test.js` | 20 | P08 senaryoları simülasyon ödemesiyle; demo ucu 404; sağlayıcı kapalıyken 503 ve sandbox 404. |
| Diğer | 151 | Göç testi 8 göç ve 0008 kısıtları; üretimde sağlayıcı `none`, simülasyon/bilinmeyen sağlayıcı/kısa anahtar reddi; statik test 15 sayfa. |

**Tarayıcıda (uygulama içi tarayıcı ve Chrome DevTools MCP, yalnız yerel sunucu, demo hesapları):**
- **Kiracı akışı:** kiralama → "Ödemeye geç (TEST)" → ödeme sayfası → TEST sayfası "Kart reddedildi" → dönüşte "Ödeme tamamlanmadı" ve neden, günler tutuluyor → yeniden deneme "Ödeme başarılı" → "Ödeme alındı (TEST), kiralama kesinleşti". Kiralama ayrıntısında Ödeme (TEST) kutusu.
- **Gecikmeli sonuç:** "Bankanın yanıtı bekleniyor" → ~15 sn sonra sayfa kendiliğinden "Ödeme alındı".
- **İleri tarihli kiralama:** bloke ödemede alınmadı; depozito sayfası "henüz alınmıyor" ve açılış tarihini gösterdi.
- **Geç iptal:** iptal penceresi "%50, yaklaşık 110 TL"; sonuçta iade 110 TL (TEST), bloke çözüldü. Sahip panelinde kalan pay 96,8 TL "Aktarıldı (TEST)".
- **Hesabım:** ödeme geçmişi iki kaydı gösterdi.
- **Düzen:** 320, 390 ve 1440 px'te yatay taşma yok. Konsolda hata yok.
- **Lighthouse (mobil):**
  - `odeme.html`: erişilebilirlik 100, en iyi uygulamalar 100; SEO 63 yalnız bilinçli `noindex`'ten.
  - `odeme-test.html`: 100/100/100.
- **Web vitals (yerel, kısıtlamasız, 390 px):** `odeme.html` LCP 60 ms, CLS 0.

**QA'da bulunup düzeltilenler:**
- Dar ekranda (≈300 px) ödeme kutusu yatay taşıyordu (kaymayan düğme metni) → ızgara sütunu sınırlandı, düğme metni sarıyor.
- Ücretsiz iptal süresi geçmişken metin geçmiş tarihe "kadar tam iade" diyordu → kalın "süre geçti, %50 iade" uyarısı.
- Özetteki "Depozito (iade edilir)" ifadesi bloke modeline uymuyordu → "bloke edilir, çekilmez".
- Kurallar listesinde boş öğe "null" yazabilirdi → süzüldü.

**NOT RUN / DOĞRULANMADI:**
- **Gerçek ödeme kuruluşu:** hesap, sandbox bağlantısı, gerçek imza şeması (`X-IYZ-SIGNATURE-V3`), pazaryeri + ön provizyon uyumu, gerçek bloke ömrü, kısmi iade dağıtımı, alt üye KYC/IBAN, gerçek hata kodları, aktarım süreleri. Ayrıntı: `docs/v2/p09-odeme.md` › 8.
- KDV ve vergi hesabı, fatura (e-Arşiv), mesafeli satış ve iade sözleşme metinleri. Varsayım; muhasebe/hukuk onayı gerekir.
- Kesinti teklifi ve yanıtı tarayıcıda uçtan uca denenmedi (iade aşaması gerçek günü gerektiriyor); testlerde doğrulandı.
- Bloke süresi dolumu, 48 saatlik hak ediş ve hold sonrası ödeme gerçek saatle beklenmedi; testlerde saat parametresiyle doğrulandı.
- Ağ ve CPU kısıtlamalı ölçüm; ekran okuyucuyla deneme; Firefox, Safari, gerçek telefon.
- 768 ve 1920 px'te ödeme sayfası ayrıca ölçülmedi (kiralama sayfasıyla aynı düzen; P08'de ölçüldü).

### Kalan riskler
- Gerçek kuruluşa geçişte adaptör, imza doğrulama ve olay eşlemesi yeniden yazılacak; simülasyonun anında aktarımı gerçekte günler sürebilir.
- Dış adımlar "çağır, sonra güncelle" düzeninde; çökme arasında kalan adım bir sonraki iş turunda tekrar denenir, outbox yok.
- Uzun kiralamada bloke kiralama sürerken dolabilir; yeniden bloke alma akışı yok.
- Kiracı ayrı adımdaki blokeyi vermezse kiralama dönem sonunda sistem iptaliyle tam iade edilir. Bu bir iş kuralı kararıdır; onay gerekir.
- Reddedilen kesinti P11'e kadar bloke ve hak edişi bekletir.
- Yerel geliştirme veri tabanına 0008 göçü uygulandı. Testte dört kiralama eklendi: 8 geç iptal, 9 kesinleşti, 10 ödeme bekliyor (ve bir kullanılmamış ödeme oturumu). `npm run db:reset` temizler.

### Geri alma noktası
- Kod: `git switch v2/p08-kiralama` ya da P08 onay commit'i `6e231a1`. P09 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:rollback` 0008'i geri alır (0003 ödeme tabloları ve 0007 tetikleyicileri birebir geri kurulur). Geliştirme veri tabanının göç öncesi yedeği oturum çalışma klasöründe.

### Onay
✅ Kullanıcı P09'u onayladı (2026-12-14): "Onaylıyorum". Bu onay TEST simülasyonunu kapsar; gerçek ödeme kuruluşu seçimi, hesap, canlı anahtar, gerçek tahsilat ve aktarım ayrı ve açık onay gerektirir.

### Sonraki aşama
P10. Kullanıcı P09'u onaylamadan başlanmaz.

## P10 — Mesajlar, bildirimler, güven, değerlendirmeler ve destek (2026-12-14)

**Belgeler:** `docs/v2/p10-iletisim.md` · `docs/v2/p04-api.md` › "İletişim, güven ve destek (P10)" · `docs/v2/p04-veri-modeli.md` › 4.5 · `docs/v2/design-system-v2.md` › 13 · **Ekran görüntüleri:** `docs/v2/p10/` (11) · **Lighthouse:** `docs/v2/p10/lighthouse/` (6 rapor)

**Kapsam:** yerel geliştirme. E-posta yalnız yerel geliştirme kutusuna yazılır, SMS yok. Kimlik belgesi toplanmaz. Güven kuralları ve yasaklı eşya politikası taslaktır; hukuk incelemesinden geçmedi. Sigorta ya da garanti iddiası yok. Hiçbir dış servise istek gönderilmedi, yeni paket kurulmadı, CSP ve güvenlik yapılandırması değişmedi.

### Kullanıcı kararları (bu aşamada)
- Mesajlaşma: **"Talepten sonra (Önerilen)"**. Konuşma yalnız bir kiralama talebiyle açılır.
- İletişim bilgisi: **"Kesinleşene dek gizle (Önerilen)"**. Kiralama kesinleşmeden mesajdaki telefon, e-posta ve IBAN sunucuda gizlenir; asıl metin saklanmaz.
- Değerlendirme: **"Hemen yayımla"**. Gönderilince görünür.
- Fotoğraf: **"Evet, güvenli hatla"**. Yeniden kodlama, konum silme, yalnız taraflara `no-store`.

### Yapılanlar
- **Mesajlaşma** (`mesajlar.html`):
  - Kiralama başına tek konuşma; yalnız iki taraf erişir, diğer herkes (personel dahil) 404 alır.
  - Liste: okunmamış sayısı, son mesaj önizlemesi, zaman.
  - Akış: gün ayırıcıları, eski mesajları yükleme, 10 sn yoklama, okundu işareti, Ctrl+Enter.
  - Fotoğraf, mesajı bildirme, kişiyi bildirme, engelleme.
  - Kapanan kiralamada 14 gün sonra konuşma yalnız okunur.
  - Spam koruması:
    - dakikada 20, günde 200 mesaj;
    - aynı metin 10 dk içinde tekrar gönderilemez;
    - istemci anahtarıyla tekrar güvenli gönderim.
  - Metin temizleme: NFC, denetim ve bidi karakterleri silinir.
- **Engelleme:** iki yönlü yazma engeli (veri tabanı tetikleyicisi); engellenen kişi yeni talep gönderemez (403 `BLOCKED`). Liste ve kaldırma Hesabım › Ayarlar'da.
- **Şikâyet ve moderasyon:**
  - Kişi, mesaj ve değerlendirme bildirimi (`js/bildir.js`, ortak pencere). Bildiren gizli kalır.
  - Ekip kuyruğu `yonetim.html#sikayetler` (admin, ops): incelemeye al, haklı bul (+ içeriği gizle, notla), reddet.
  - İlan bildirimleri de aynı ekranda.
- **Değerlendirmeler:**
  - Yalnız ödenmiş ve tamamlanmış kiralamanın tarafları, taraf başına bir; veri tabanı tetikleyicisiyle de korunur.
  - İadeden sonra 30 gün içinde yazılır; yazıldıktan sonra 48 saat düzenlenebilir; yumuşak silme.
  - Ekip gizleyebilir; gizlenen ve kaldırılan değerlendirmeler ilan puanına girmez.
  - Kiralama sayfasında form ve iki tarafın kartı; Hesabım › Değerlendirmeler'de bekleyen, hakkımda ve yazdıklarım.
  - İlan sayfasında her değerlendirmede "Bildir" ve "düzenlendi" işareti.
- **Destek merkezi** (`destek.html`):
  - Kategori, isteğe bağlı ilgili kiralama, başlık ve açıklama; öncelik sunucuda belirlenir.
  - Durum, yanıt geçmişi, fotoğraf kanıtı (10), kapatma ve 7 gün içinde yeniden açma.
  - En çok 5 açık talep; 112 notu.
  - Ekip kuyruğu `yonetim.html#talepler`:
    - öncelik ve ilk yanıt hedefi sıralaması;
    - yanıt + sonraki durum, öncelik değiştirme, üstlenme, kapatma;
    - kullanıcı ekip yanıtını "BendeVar destek" adıyla görür.
  - Çözülen talep 7 gün sonra kendiliğinden kapanır.
- **Bildirimler:**
  - Yeni türler: `message.new` (okunmamış seri başına bir), `rental.handover_soon` / `rental.return_soon` (iki tarafa bir kez), `review.received`, `review.hidden`, `support.replied`, `support.resolved`, `report.closed`. Hepsi tekrarsız (`dedupe_key`).
  - Hesabım'da Türkçe metin ve doğru sayfaya bağlantı.
  - E-posta kopyası: yalnız doğrulanmış adrese, kullanıcı tercihine göre, yerel kutuya; gövdede içerik değil yalnız bağlantı.
- **Güven ve güvenlik sayfası** (`guven.html`): güvenli teslim, ödeme ve iletişim, yasaklı/kısıtlı eşya taslağı, bildirme ve engelleme, değerlendirme kuralları, hasar ve uyuşmazlık, hesap doğrulama. Alt bilgide "Güven ve güvenlik" ve "Destek" bağlantıları (19 sayfa).
- **Güncellenen ekranlar:**
  - Kiralama ayrıntısı: Mesajlar kutusu, "Kişiyi bildir", Değerlendirme bölümü, karşı tarafın puanı, kiralamaya bağlı destek talebi bağlantısı.
  - Hesabım: Mesajlar, Değerlendirmeler, Engellediklerim; "yakında" etiketleri kaldırıldı.
  - İlan sayfası: değerlendirme bildirimi, mesajlaşma notu.
  - İletişim sayfası: destek merkezine yönlendirme.
  - "P10'da gelecek" diyen metinler güncellendi.
- **Göç 0009:** hiç kullanılmamış 0004 iletişim tablolarını yeniden kurar. Ekler:
  - `conversation_reads`, `user_blocks`, `reports`;
  - `notifications.email_state`.

  Geri alma 0004'ü birebir kurar.

### Mimari kararlar
- İş kuralları `server/lib/iletisim.js`'te: gizleme, temizleme, yazılabilirlik, değerlendirme penceresi, kiralama özeti, e-posta işi. Uçlar `server/routes/iletisim.js` (mesaj, engel, şikâyet, değerlendirme) ve `server/routes/destek.js` (destek ve ekip).
- Taraf/erişim kuralları hem uçta hem veri tabanı tetikleyicilerinde:
  - mesaj gönderen taraf mı;
  - engel;
  - mesaj değiştirilemez;
  - değerlendirme yalnız uygun kiralamada;
  - destek ekibi rolü;
  - talep durum geçişi.
- Dakikalık iş, P09'un iş döngüsüne eklendi: e-posta kopyaları, teslim/iade hatırlatmaları, çözülen talebin kapanması. Test ortamında çalışmaz; testler saati parametreyle verir.
- Gerçek zamanlı bağlantı yok (yoklama). Ön yüz yalnız `textContent` yazar.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Sayfalar: `mesajlar.html`, `destek.html`, `yonetim.html`, `guven.html`.
  - Ön yüz: `js/mesajlar.js`, `js/destek.js`, `js/yonetim.js`, `js/bildir.js`, `css/v2-mesaj.css`, `css/v2-rehber.css`.
  - Sunucu: `server/lib/iletisim.js`, `server/routes/iletisim.js`, `server/routes/destek.js`, `server/db/migrations/0009_iletisim_guven.up.sql` / `.down.sql`.
  - Test: `server/test/iletisim.test.js` (15).
  - Belgeler: `docs/v2/p10-iletisim.md`, `docs/v2/p10/*.png` (11), `docs/v2/p10/lighthouse/` (6 rapor).
- **Değişti:**
  - Sunucu: `server/app.js`, `server/lib/kiralama-akis.js`, `server/routes/{rentals,me,ilan}.js`.
  - Ön yüz: `kiralama.html`, `hesap.html`, `ilan.html`, `iletisim.html`, `js/{kiralama,hesap,ilan,script}.js`, `css/v2-ilan.css`; alt bilgi için diğer tüm sayfalar.
  - Testler: `migrations.test.js`, `sahip.test.js`, `static.test.js`.
  - Belgeler: `README.md`, `docs/v2/{p04-api,p04-veri-modeli,design-system-v2}.md`.
- **Değişmedi:** logo, görseller ve video, CSP ve güvenlik yapılandırması, paketler, `.env.example` (yeni ayar yok), `BendeVars/` klasörü ve ZIP.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **201 test, 201 geçti, 0 başarısız** (Node 26.14.0; P09'daki 186 + 15 yeni). `server/` içinde `node --test` 202 gösterir; fark, test içermeyen `helpers.js`'in de dosya olarak sayılmasıdır.

| Dosya | Test | Kapsam |
|---|---|---|
| `iletisim.test.js` | 15 | Gizleme ve temizleme kuralları. Kapanan kiralamada konuşmanın 14 gün sonra salt okunur olması. Erişim: yabancı hesap 404, girişsiz 401, ekip uçlarında pazarlama 403. İki yetkili hesap mesajlaşır. Bildirim tekrarsızlığı ve okununca kapanma. Kesinleşme öncesi/sonrası iletişim bilgisi. XSS metni düz saklanır. Idempotency ve spam (tekrar metin, dakika sınırı). Fotoğraf: EXIF silinir, yalnız taraflar görür, herkese açık yoldan erişilmez. Engelleme (iki yön, yeni talep 403, kaldırma). Değerlendirme: tamamlanmamış/ödenmemiş kiralamada yok, taraf başına bir, 30 gün, 48 sa düzenleme, silme, gizlenince puandan düşme. Şikâyet ve moderasyon (tekrar, "diğer" kuralı, gizleme notu, bildirene sonuç). Destek akışı (öncelik, ilk yanıt, durum geçişleri, yeniden açma, 7 gün kapanma), ekler ve açık talep sınırı. Teslim/iade hatırlatmaları ve e-posta kopyası (içerik yok, tercih ve doğrulanmış adres). |
| `migrations.test.js` | — | 9 göç; 0009 kısıtları ve tetikleyicileri; 0009'un tek adım geri alınması. |
| Diğer | 186 | P09'a kadar olanlar; statik test 19 sayfa. |

**Tarayıcıda (uygulama içi tarayıcı ve Chrome DevTools MCP; yalnız yerel sunucu, demo hesapları `mert`, `ayse`, `operasyon`):**
- **Gerçek API akışıyla veri:** `mert` 3 numaralı ilana bugün–yarın talep gönderdi → `ayse` onayladı → TEST ödemesi → iki taraf teslim ve iade onayı → kiralama 11 tamamlandı. Ayrıca bekleyen talep 12 açıldı. Veri tabanına elle kayıt yazılmadı.
- **Mesajlar:**
  - `kiralama.html` › "Mesaj yaz" ile konuşma açıldı.
  - `<img src=x onerror=alert(1)>` içeren mesaj düz metin göründü.
  - Bekleyen talepte telefon ve e-posta "[telefon gizlendi]" / "[e-posta gizlendi]" oldu; kesinleşmiş kiralamada numara olduğu gibi kaldı.
- **Değerlendirme:**
  - `mert` 4/5 yazdı: "Değerlendirmen yayımlandı", yorumdaki numara gizlendi, odak bölüm başlığına döndü.
  - `ayse`'nin değerlendirmesi ayrı kartta göründü.
  - İlan sayfasında yeni değerlendirme, "Bildir" düğmesiyle.
- **Destek:**
  - Boş gönderimde iki alan hatası ve odak ilk hatalı alanda.
  - Talep açıldı (#1, kiralama 11 seçili).
  - `operasyon` kuyrukta yanıtladı; kullanıcı yanıtı "BendeVar destek" olarak ve bildirimde gördü.
- **Şikâyet:**
  - "Diğer" + kısa açıklama reddedildi.
  - Platform dışı ödeme nedeniyle mesaj bildirildi; ekipte göründü.
  - Notsuz gizleme 400 aldı; notla "Haklı bul ve gizle" yapıldı.
  - Mesaj iki tarafta "gizlendi" oldu; bildirene "sonuçlandı" bildirimi gitti.
- **Engelleme:** pencere → form gizlendi, not göründü. Engelliyken mesaj 403 ve yeni talep 403 `BLOCKED`. Ayarlar'dan engel kaldırıldı.
- **Erişim:**
  - Taraf olmayan `operasyon` için konuşma ve kullanıcı talebi 404.
  - `mert` için `yonetim.html` "erişimin yok", ekip uçları 403.
- **Düzen:**
  - Yatay taşma 320 px'te yok: mesajlar, destek, güven, kiralama, ilan.
  - 390 ve 768 px'te mesajlar tek görünümde çalıştı.
  - 1440 px'te tüm yeni ekranlar.
  - Konsolda hata ya da uyarı yok (beklenen 400/403 yanıtları dışında).
- **Lighthouse:**

  | Sayfa | Erişilebilirlik | En iyi uygulamalar | SEO |
  |---|---|---|---|
  | `guven.html` (mobil, gezinme) | 100 | 100 | 100 |
  | `mesajlar.html` (mobil, anlık görüntü) | 100 | 100 | 100 |
  | `destek.html` (mobil, anlık görüntü) | 100 | 100 | 100 |
  | `yonetim.html` (masaüstü, anlık görüntü) | 100 | 100 | 100 |
  | `kiralama.html` (masaüstü, anlık görüntü) | 100 | 100 | 100 |
  | `hesap.html#yorumlar` (masaüstü, anlık görüntü) | 100 | 100 | 100 |

  Anlık görüntü modu girişli sayfaların gerçek durumunu ölçer; performans içermez.
- **Web vitals (yerel, kısıtlamasız, 390 px):**
  - `mesajlar.html`: LCP 152 ms, CLS 0;
  - `destek.html`: LCP 116 ms, CLS 0;
  - `guven.html`: LCP 128 ms, CLS 0.

**QA'da bulunup düzeltilenler:**
- **Kontrast:** renkli zemin üstündeki ikincil metin (balon saati, liste satırı, gün ayırıcı, ekip yanıtı saati) 4.22–4.26:1'di. Yerel koyu ikincil renk eklendi (≥ 6:1).
- **Liste yapısı:** mesaj listesinde `role="presentation"` öğe liste yapısını bozuyordu; kaldırıldı.
- **"null" metni:** talep ve ekip başlığında boş öğe "null" yazıyordu; süzüldü.
- **Türkçe küçük harf:** "İptal" küçültülünce "i̇ptal" oluyordu; `toLocaleLowerCase("tr-TR")` kullanıldı.
- **Engel kaldırma** yanlış kimlikle çağrılıyordu (kullanıcı kimliği yerine engel kaydı kimliği olmalı); düzeltildi.
- **E-posta türleri:** kopya listesinde var olmayan iki tür vardı. İptal e-postaları hiç gitmeyecekti; `rental.cancelled_by_owner` / `rental.cancelled_by_renter` olarak düzeltildi.
- **Ekip durum adı:** ekip kuyruğunda kullanıcıya göre yazılmış "Yanıtını bekliyor" yerine "Kullanıcıyı bekliyor".
- **Eski metinler:** kiralama sayfasında "Yorumlar P10'da gelecek", hasar bölümünde "P11'de gelecek" ve ilan sayfasında "mesajlaşma yakında" metinleri kaldı; güncellendi.
- **Konsol uyarısı:** üst menü denetimi menüde olmayan yeni sayfalar ve P09'dan kalan `odeme.html` için uyarı veriyordu; listeye eklendi.
- **Hesabım satırları:** aynı kişiyle aynı ilan için birden çok konuşma ayırt edilemiyordu; satıra tarih aralığı eklendi.
- **README:** P09'dan kalan "Demo: ödeme adımını atla" anlatımı güncellendi.

**NOT RUN / DOĞRULANMADI:**
- Gerçek e-posta ve SMS sağlayıcısı, izin metinleri, abonelikten çıkma (bu aşamada yok).
- Mesaj ve destek fotoğrafı tarayıcıdan yüklenmedi. Fotoğraf hattı, EXIF silme ve erişim testlerde doğrulandı.
- Değerlendirme düzenleme penceresinin (48 sa) ve 30 günlük sürenin dolması, 14 günlük salt okunur konuşma, 7 günlük otomatik kapanma gerçek saatle beklenmedi; testlerde saat parametresiyle doğrulandı.
- Teslim/iade hatırlatması ve e-posta kopyası tarayıcıda gözlenmedi; testlerde doğrulandı.
- Ekran okuyucuyla deneme; Firefox, Safari, gerçek telefon; ağ ve CPU kısıtlamalı ölçüm; 1920 px.
- `yonetim.html` 320 px'te ayrıca ölçülmedi (tablo kendi kabında kayar; ekip ekranı masaüstü öncelikli).

### Kalan riskler
- Gizleme kuralı 10+ haneli her sayıyı telefon sayar; sipariş/seri numarasını da gizleyebilir. Yazıyla yazılmış numaralar yakalanmaz.
- Otomatik içerik filtresi yok; kötüye kullanım bildirime ve ekip kararına dayanır.
- Yasaklı eşya politikası, değerlendirme ve destek süreleri iş kararı varsayımıdır; hukuk ve işletme onayı gerekir.
- Kullanıcı askıya alma, ilan kaldırma ve uyuşmazlık kararı P11'de. O zamana dek "haklı bulunan" şikâyetin tek yaptırımı içeriği gizlemektir.
- Yoklama 10 sn'de bir sorgu yapar. Çok kullanıcılı yükte SSE/WebSocket ve önbellek gerekebilir.
- **Yerel geliştirme veri tabanına 0009 göçü uygulandı.** QA'da şunlar eklendi:
  - kiralama 11 (tamamlandı, iki değerlendirme) ve 12 (bekliyor);
  - konuşma 1–3;
  - destek talebi #1;
  - bir sonuçlanmış şikâyet (gizlenen mesaj).

  `npm run db:reset` temizler.

### Geri alma noktası
- Kod: `git switch v2/p09-odeme` ya da P09 onay commit'i `15a6668`. P10 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:rollback` 0009'u geri alır; 0004 iletişim tabloları birebir kurulur, `notifications.email_state` kaldırılır. Diskteki mesaj ve destek fotoğrafları silinmez. Bu aşamada geliştirme veri tabanının göç öncesi yedeği alınmadı; QA verisi `db:reset` ile yeniden üretilebilir.

### Onay
✅ Kullanıcı P10'u onayladı (2026-12-14): "Onaylıyorum". Bu onay yerel geliştirme kapsamını kapsar; gerçek e-posta/SMS sağlayıcısı, izin metinleri ve güven kurallarının hukuk onayı ayrı karar gerektirir.

### Sonraki aşama
P11. Kullanıcı başlatmadan başlanmaz.

## P11 — Yönetim alanı: moderasyon, kayıtlar, uyuşmazlık, kampanya ve analitik (2026-12-19)

**Belgeler:** `docs/v2/p11-yonetim.md` · `docs/v2/p11-crm-eslemesi.md` · `docs/v2/p04-api.md` › "Yönetim alanı (P11)" · `docs/v2/p04-veri-modeli.md` › 4.6 · `docs/v2/design-system-v2.md` › 14 · **Ekran görüntüleri:** `docs/v2/p11/` (6) · **Lighthouse:** `docs/v2/p11/lighthouse/` (2 rapor)

**Kapsam:** yerel geliştirme. Ödeme ve depozito kararları P09'un TEST simülasyonu üzerinden yürür; gerçek para hareketi yok. Kampanya gönderim sağlayıcısı yok; hiçbir mesaj gönderilmez. Ders 11 CRM prototipine dokunulmadı; sentetik veri ayrı dosyada. Hiçbir dış servise istek gönderilmedi, yeni paket kurulmadı, CSP ve güvenlik yapılandırması değişmedi.

### Kullanıcı kararları (bu aşamada)
- Askıya alma: **"Girişi kapat, ilanları gizle (Önerilen)"**. Oturumlar kapanır, bekleyen talepler kapanır, ilanlar aramadan ve ilan sayfasından çekilir; hiçbir şey silinmez.
- Uyuşmazlık: **"Yalnız yönetici (Önerilen)"**. Ops inceler ve not yazar; kesinti tutarına (0 – talep edilen) ve gerekçeye yalnız yönetici karar verir.
- Analitik: **"Gerçek kayıt + ayrı demo veri (Önerilen)"**. Aynı hesaplama katmanı iki kaynağa uygulanır; demo ayrı SQLite dosyasıdır ve açıkça etiketlenir.

### Yapılanlar
- **Yönetim alanı** (`yonetim.html`): gruplu gezinme (Genel, Müşteriler, Kiralamalar, Hizmet, Pazarlama ve analitik, Güvenlik), 11 bölüm, rolün göremediği bölümler gizli; tek ayrıntı penceresi; ortak tablo, süzgeç, sayfalama ve form yardımcıları (`window.BVY`). P10'un destek ve şikâyet kuyrukları aynı alana taşındı.
- **Genel bakış:** bekleyen işler (incelemedeki ilan, açık uyuşmazlık, talep, şikâyet, askıdaki hesap) ve son 30 günün KPI özeti.
- **Hesaplar:** arama, durum ve tür süzgeci; ayrıntıda kiracı/sahip hareket özeti, son kiralamalar, askı geçmişi, ekip notları; askıya alma ve askıyı kaldırma (gerekçe ≥ 10).
- **İlanlar:** inceleme kuyruğu, ayrıntı (fotoğraflar, geçmiş, bildirimler), onay / ret / askı / yeniden yayın; sahibe bildirim. Şikâyet ekranındaki ilan bildirimleri ilanı doğrudan açar.
- **Kiralama kayıtları ve finans:** salt okunur; tutarlar, zaman çizelgesi, hasar/teklif/depozito, ödeme, iade, hak ediş, defter, ilgili talepler. Ödeme, iade ve hak ediş listeleri durum süzgeciyle.
- **Uyuşmazlıklar:** açık ve karara bağlanmış kuyruk; yönetici karar formu (TL tutar ≤ sınır, gerekçe ≥ 20). Karar depozitoyu tahsil eder ya da çözer, hak edişi serbest bırakır, iki tarafa `dispute.resolved` gönderir.
- **Kampanyalar:** pazarlama taslak oluşturur ve düzenler; kanal izin amacını belirler; kitle önizlemesi izinsiz ve askıdaki hesapları saymaz; taslak dışında ad/kanal/kitle kilitli; arşiv son durumdur. Yönetici salt okunur görür.
- **Analitik:** 8 KPI, önceki dönem karşılaştırması, 5 grafik (her birinin tablo görünümü), ay/kategori seçerek anonim ayrıntı listesi, demo için 18 veri kalitesi denetimi, tanımlar. Kaynak, tarih ve kanal süzgeci; hazır dönemler.
- **Denetim kaydı:** işlem, hedef türü/no ve yapan süzgeci; yapanın adı; metadata'da hassas anahtarlar süzülür.
- **Bildirim metinleri** (Hesabım): `dispute.resolved`, `listing.approved/rejected/suspended/reinstated`.
- **"P11'de açılacak" metinleri** güncellendi: ilan sihirbazı, eşya sahibi paneli, moderasyon ve destek açıklamaları.
- **Göç 0010:** `user_moderation_events`, `staff_notes`, `dispute_decisions` eklenir; `campaigns` yeni durum ve kitle alanlarıyla yeniden kurulur (eski satırlar taşınır). Değiştirilemezlik ve silinemezlik tetikleyicileri.
- **Sentetik veri:** `npm run analytics:demo` → `analitik-demo.sqlite` (Ders 11 şeması; 800 müşteri, 100 ilan, 2.500 kiralama, 120 talep, 6 kampanya; seed 20261207; %10 komisyon). Üretimde kapalı.

### Mimari kararlar
- Uçlar `server/routes/yonetim.js`; KPI ve grafik hesabı `server/lib/analitik.js` (saf fonksiyonlar, olgu biçimi). Rol denetimi uçta (`requireRoles`) ve kritik kurallarda veri tabanı tetikleyicisinde (kendine işlem, personel hedefi, yalnız admin karar, tutar sınırı).
- Karar para hareketini yalnız `odeme.uyusmazlikKarari` üzerinden yazar; aynı işlemde karar satırı, defter ve bildirim.
- KPI saklanmaz; her istekte hesaplanır. Demo olguları dosya değişmedikçe bellekte tutulur.
- Kişisel veri analitik ayrıntısına ve denetim ekranına çıkmaz; askı nedeni, not ve karar gerekçesi denetim kaydına yazılmaz.
- Ön yüz yalnız `textContent` yazar; grafikler elle SVG/HTML, kütüphane yok.

### Değişen / eklenen dosyalar
- **Eklendi:**
  - Ön yüz: `css/v2-yonetim.css`, `js/yonetim-kayitlar.js`, `js/yonetim-analitik.js`.
  - Sunucu: `server/routes/yonetim.js`, `server/lib/analitik.js`, `server/db/analitik-demo.js`, `server/db/migrations/0010_yonetim.up.sql` / `.down.sql`.
  - Test: `server/test/yonetim.test.js` (8).
  - Belgeler: `docs/v2/p11-yonetim.md`, `docs/v2/p11-crm-eslemesi.md`, `docs/v2/p11/*.png` (6), `docs/v2/p11/lighthouse/` (2).
- **Değişti:**
  - Sunucu: `server/app.js`, `server/routes/admin.js`, `server/routes/destek.js`, `server/lib/odeme.js`, `server/lib/moderasyon.js`.
  - Ön yüz: `yonetim.html`, `js/yonetim.js`, `js/hesap.js`, `js/panel.js`, `js/ilan-sihirbaz.js`.
  - Testler: `migrations.test.js`, `sahip.test.js`.
  - Diğer: `package.json` (yalnız `analytics:demo` betiği; bağımlılık yok), `README.md`, `docs/v2/{p04-api,p04-veri-modeli,design-system-v2}.md`.
- **Değişmedi:** logo, görseller ve video, CSP ve güvenlik yapılandırması, paketler, `.env.example`, `BendeVars/` klasörü ve ZIP'ler, Ders 11 projesi.

### Çalıştırılan testler ve gerçek sonuçlar
`npm test` → **210 test, 210 geçti, 0 başarısız** (Node 26; P10'daki 201 + 8 yeni + 1 yeni göç testi).

| Dosya | Test | Kapsam |
|---|---|---|
| `yonetim.test.js` | 8 | **Rol matrisi:** girişsiz 401, müşteri 403, her uç için admin/ops/marketing durumları; rol verme/alma; kendine rol `SELF_ROLE_CHANGE` ve veri tabanı CHECK'i. **Askı:** oturum silinir, giriş 401, talepler kapanır, karşı tarafa bildirim, ilan aramada yok ve ilan sayfası 410, tekrar istek `replay`, olay değiştirilemez; `SELF_MODERATION`, `STAFF_TARGET`, pazarlama 403. **İlan kararı:** geçişler, askıdaki ilan 410 ve aramada yok, bildirim, not sızmaz. **Uyuşmazlık:** `CLAIM_PENDING`, ops 403, sınır üstü ve kısa gerekçe 400; 600 TL kesinti → `partially_captured`, hak edişe +600, iki tarafa bildirim; `ALREADY_DECIDED`; sıfır kararında depozito çözülür. **Kampanya:** ulaşılabilir kitle bağımsız SQL sayımıyla aynı; kilit, arşiv ve silme kuralları. **Analitik (gerçek):** KPI'lar bağımsız SQL hesabıyla aynı; boş paydada null; ayrıntıda kişi bilgisi yok. **Analitik (demo):** demo dosyası üzerinde bağımsız SQL ile aynı; önceki dönem; Ocak'ta önceki dönem yok; 18 veri kalitesi denetimi geçer; aynı seed aynı içerik özeti. **Denetim:** süzgeçler; e-posta, argon2 özeti, IBAN, telefon yok; neden/not/gövde anahtarı yok. |
| `migrations.test.js` | +1 | 10 göç; 0010 tek adım geri alma (kampanya satırı korunur, durum eşlenir, silme engelli, kanal/izin uyumsuzluğu CHECK'e takılır, yeniden uygulanınca geri gelir). |
| Diğer | 201 | P10'a kadar olanlar. |

**Tarayıcıda (uygulama içi tarayıcı ve Chrome DevTools MCP yalıtılmış bağlam; yalnız yerel sunucu, demo hesapları `yonetici`, `pazarlama`):**
- **Yönetici:** Genel bakış kuyrukları (1 açık uyuşmazlık, 1 ilan bildirimi). Hesaplar listesi (13 hesap) ve Ayşe ayrıntısı: hareket özeti, kiralamalar, askı formu, not formu. Uyuşmazlık #5 ayrıntısı: TEST notu, tutarlar, zaman çizelgesi, karar formu; 50 TL + kısa gerekçe gönderiminde iki alan hatası ve odak ilk hatalı alanda (bu kiralamada tutulan depozito yok, sınır 0).
- **Analitik (demo, Ekim 2026):** 8 KPI ve önceki dönem farkları, 5 grafik, ayrıntı tablosu (2.156 kayıt), veri kalitesi 18/18. Gerçek kaynakta son 30 gün: net gelir 13,2 TL, 1 geçerli kiralama; çözüm süresi "Hesaplanamaz" (payda sıfır).
- **Pazarlama:** yalnız Genel bakış, Kampanyalar, Analitik görünür. Kampanya taslağı oluşturuldu ("Kış bakım haftası", e-posta): kitle önizlemesi "2 ulaşılabilir / 10 kitlede"; kayıttan sonra ayrıntı açıldı, durum şeridi "Gönderim yapılmadı", odak başlıkta.
- **Düzen:** 1440 (genel, analitik, uyuşmazlık), 768 (kiralamalar; gezinme yatay kayar), 390 (analitik), 320 (uyuşmazlık penceresi tam ekran). 390 ve 320'de yatay taşma yok (pencerede tablo kabı dışında taşan öğe 0).
- **Konsol:** hata ya da uyarı yok.
- **Lighthouse (`yonetim.html`, gezinme):**

  | Görünüm | Erişilebilirlik | En iyi uygulamalar | SEO |
  |---|---|---|---|
  | Masaüstü (`#uyusmazliklar`) | 100 | 100 | 63 |
  | Mobil (`#odemeler`) | 100 | 100 | 63 |

  SEO 63'ün tek nedeni sayfanın bilerek `noindex` olmasıdır (yönetim alanı aramada görünmemeli). Masaüstü raporu aşağıdaki etiket düzeltmesinden önce alındı; düzeltmeden sonraki mobil raporda erişilebilirlik hatası yok.
- **Web vitals (yerel, kısıtlamasız, 1440):** `yonetim.html#genel` LCP 88 ms, CLS 0.

**QA'da bulunup düzeltilenler:**
- **Pencere düzeni:** başka sayfanın `.v2-form { grid-column: 6 / -1 }` kuralı formu 6. sütuna itip pencere gövdesini 5 sütuna bölüyordu; pencere ve bölüm içindeki her öğe tek sütuna sabitlendi. Başlık kaydırmada kayboluyordu; başlık sabit, yalnız gövde kayar.
- **Rol gezinmesi:** pazarlamada boş menü grupları görünüyordu (seçici dış grubu da eşliyordu); düzeltildi.
- **Ham durum kodları:** hesap özetinde "cancelled: 2" gibi kodlar Türkçe adlara çevrildi.
- **Erişilebilir ad:** kayıt düğmesinin `aria-label`'ı görünen metni içermiyordu (Lighthouse `label-content-name-mismatch`); görünen metin ada eklendi.
- **Sıfır sınır metni:** depozitosuz uyuşmazlıkta "Kesinti en çok 0 TL olabilir" yerine "yalnız 0 olabilir" ve nedenini söyleyen ipucu.
- **Kitle adı:** "İzinli herkes" yanıltıcıydı (kitle izinden bağımsız); "Bütün etkin müşteriler". İzin ayrıca ulaşılabilir sayıda düşülür.
- Önceki turda: bölüm açılmadan adres değişince çökme, karşılaştırma notunun her kartta tekrarı, yatay çubukların aynı uzunlukta kalması, boş paragraf boşlukları, uyuşmazlık listesinde boş form hatası, kayıt sayısının Türkçe biçimlenmemesi.

**NOT RUN / DOĞRULANMADI:**
- Tarayıcıda askıya alma, ilan kararı, uyuşmazlık kararı (geçerli tutarla) ve kampanya durum geçişleri **gönderilmedi**; bu akışlar sunucu testlerinde uçtan uca doğrulandı.
- Ops rolüyle tarayıcıda giriş yapılmadı (karar formunun görünmemesi ve 403 testte doğrulandı).
- Finans ve denetim ekranları bu turda ekran görüntüsüyle ayrıca incelenmedi.
- 1920 px ekran görüntüsü alınmadı.
- Ekran okuyucuyla deneme; Firefox, Safari, gerçek telefon; ağ ve CPU kısıtlamalı ölçüm; INP ölçümü.
- Gerçek gönderim sağlayıcısı, CRM entegrasyonu ve dışa aktarım (bu aşamada yok; tasarımı `p11-crm-eslemesi.md` › 4).

### Kalan riskler
- Askıya alınan kişinin kesinleşmiş ya da süren kiralamaları kendiliğinden iptal edilmez; ekip izler. Bu bir iş kuralı varsayımıdır.
- Uyuşmazlık kararı geri alınamaz (tasarım gereği); yanlış kararın düzeltilmesi için ayrı bir iade/düzeltme akışı gerekir.
- Gerçek veride kanal yalnız `web`; edinme kanalı toplanmıyor. Ders 11'deki kanal analizleri yalnız demo veride anlamlı.
- Demo komisyonu %10 (Ders 11), BendeVar %12; ekranlarda etiketli ama karşılaştırma yapılırken karıştırılabilir.
- Kitle sayımı ve analitik her istekte SQL/bellek hesabıdır; büyük veride önbellek ya da özet tablo gerekebilir (P13).
- **Yerel geliştirme veri tabanına 0010 göçü uygulandı.** QA'da bir kampanya taslağı ("Kış bakım haftası") eklendi; `analitik-demo.sqlite` üretildi. `npm run db:reset` uygulama verisini temizler; demo dosyası `npm run analytics:demo` ile yeniden üretilir ya da silinebilir.

### Geri alma noktası
- Kod: `git switch v2/p10-iletisim` ya da P10 onay commit'i `74d1b6a`. P11 tek commit; `git revert` ile geri alınabilir.
- Veri: `npm run db:rollback` 0010'u geri alır: üç tablo kaldırılır, `campaigns` 0004 biçimine döner (satırlar korunur). Askı geçmişi, notlar ve kararlar geri alma ile silinir; kullanıcıların `status` alanı olduğu gibi kalır. Bu aşamada geliştirme veri tabanının göç öncesi yedeği alınmadı.

### Onay
✅ Kullanıcı P11'i onayladı (2026-12-19): "Onaylıyorum". Bu onay yerel geliştirme kapsamını kapsar; gerçek gönderim sağlayıcısı, CRM entegrasyonu ve askı/uyuşmazlık iş kurallarının işletme ve hukuk onayı ayrı karar gerektirir.

### Sonraki aşama
P12. Kullanıcı onaylayıp başlatmadan başlanmaz.

## P12 — Son tasarım turu, hareket ve bütünsel görsel QA (2026-12-19)

**Belgeler:** `docs/v2/p12-motion-plani.md` › 4 · `docs/v2/design-system-v2.md` › 15 · **Ekran görüntüleri:** `docs/v2/p12/` (15 sayfa × 1440 ve 390, hareket ve sonrası görüntüleri)

**Kapsam:** yerel geliştirme. Yeni paket yok (GSAP eklenmedi), dış servise istek yok, CSP ve güvenlik yapılandırması değişmedi. P01'de onaylanan görsel karakter korunmuştur; renk, tipografi ve logo değişmedi.

### Kararlar
- **GSAP / ScrollTrigger eklenmedi.** Oturum kuralı yeni paket kurulumuna izin vermiyor. Kaydırmaya bağlı hareketler tarayıcının kendi özellikleriyle yapıldı.
- **Sayfa geçişi** yalnız kök çapraz geçiş (180 ms). Kart → ilan görsel geçişi yapılmadı: ilan görseli veri gelince çizildiği için yarım kalırdı.
- Alfa kesim hero katmanları ve yeniden kodlanmış video yapılmadı (araç yok).
- Not: modern-web-guidance yönergesi `npx` ile internetten paket indirdiği için çalıştırılmadı (kural gereği). Hareket kararlarında yerel animate yönergesi uygulandı.

### Yapılanlar
- **Hareket:**
  - "Bir cumartesi" güneşi kaydırmaya bağlı sürekli ilerler (10.33 → 21.25); önceden adım adım sıçrıyordu.
  - "Nasıl çalışır" adımlarını bağlayan çizgi kaydırmayla çizilir (CSS kaydırma zaman çizelgesi; desteklenmezse çizgi yok).
  - SSS yanıtları 240 ms yükseklik geçişiyle açılır (desteklenmezse anında).
  - Sayfalar arası kısa çapraz geçiş.
  - Hepsi hareket azaltıldığında kapalıdır; panel, sihirbaz, hesap ve yönetim ekranlarına hareket eklenmedi.
- **Metin (eskimiş "sonraki aşamada / yakında" anlatımları):** ana sayfa (Nasıl çalışır, Güven, SSS), İletişim SSS (teslim, ödeme, depozito, iptal, üyelik, saklanan veriler, ilan verme, komisyon), Hakkımızda "Bugün" listesi, Keşfet filtresi, ilan sayfasındaki "düzenleme yakında" notu. İletişim'deki "sunucuya hiçbir bilgi gönderilmiyor" cümlesi artık yanlıştı; hesapta saklanan bilgiler doğru yazıldı.
- **Görsel QA düzeltmeleri** (yardımcı ajanın 15 sayfa × 5 genişlik taramasından):
  - `.v2-form { grid-column: 6 / -1 }` kuralı iletişim formu dışındaki kutulara da sızıyordu. Kural yalnız sayfa ızgarasının doğrudan çocuğuna daraltıldı. Destek sayfasındaki dar "Önce bunlara bakabilirsin" kutusu (199 px → 384 px) düzeldi.
  - Güven sayfası: içindekiler ve metin iki sütuna döndü (önce üst üste yığılıp sayfanın %40'ı boş kalıyordu).
  - Header "Konum seç": 1× ekranda ç'nin kuyruğu kesiliyordu; satır yüksekliği düzeltildi.
  - Eşya sahibi paneli: altı özet kartı 5+1 yerine 3+3.
  - Kiralama geçmişi: "deposit: released", "payment: paid" gibi ham kodlar Türkçe adlara çevrildi.
  - Kutu başlıkları ile içerik arasındaki boşluk (Özet, Kurallar, Taleplerim) ve iki değerlendirme kartı arası boşluk.
  - Mesajlar: aynı kişi ve ilana ait konuşmalar tarih aralığıyla ayırt edilir.
  - Mobilde büyük başlıklarda ş, ğ kuyruklarının alt satıra değmesi (satır yüksekliği 0,9 → 1).

### Değişen dosyalar
- CSS: `v2.css`, `v2-home.css`, `v2-sayfa.css`, `v2-rehber.css`, `v2-hesap.css`.
- JS: `v2.js` (sürekli güneş), `kiralama.js` (durum adları), `mesajlar.js` (tarih aralığı).
- HTML: `index.html`, `iletisim.html`, `hakkimizda.html`, `urunler.html`, `ilan.html`, `hesap.html` (yorum satırı).
- Belgeler: `docs/v2/p12-motion-plani.md`, `docs/v2/design-system-v2.md`, `docs/v2/p12/*.png`.

### Çalıştırılan testler ve gerçek sonuçlar
- `npm test` → **210 test, 210 geçti, 0 başarısız** (sunucu testleri; ön yüz değişikliklerini kapsamaz).
- **Görsel tarama (Chrome DevTools MCP, yalıtılmış bağlam, yardımcı ajan):** 15 sayfa × 1440 / 1920 / 768 / 390 / 320. Yatay taşma **hiçbir yerde yok**; yerel kırık görsel 0; konsol hatası yok. Yalnız Keşfet ve ilan haritasında OpenStreetMap karoları yüklenmedi (ortamda internet yok; sayfa kendi "harita yüklenemedi" notunu gösteriyor).
- **Düzeltme sonrası doğrulama (1440 ve 390):** güven iki sütun; destek yan kutusu 384 px; kiralama geçmişinde Türkçe adlar, başlık/kart boşlukları 16 px; panel 3+3; mesaj satırlarında tarih; iletişim formu 1440'ta 6. sütunda, giriş formu 390'da tam genişlik, taşma yok; konsolda hata yok.
- **Hareket:** güneş saati kaydırmayla tekdüze artar (10.33 → 10.45 → 11.88 → 13.56 → 16.46 → 18.93 → 19.98 → 21.04 → 21.25). Çizgi `scaleY` kaydırmayla ilerler. Hareket azaltıldığında: sürekli güneş yok, çizgi yok, video yok, çalışan animasyon 0.
- **Performans (ana sayfa, yerel, CPU 4× yavaşlatma, 1440):** LCP 760 ms (hero görseli), CLS 0,003, INP 56 ms (klavyeyle SSS aç/kapa). Ek JS: sürekli güneş için ~30 satır; yeni dosya yok.
- **Ekran görüntüleri:** `docs/v2/p12/<sayfa>-1440.png` ve `-390.png` (15 sayfa; ajan tarafından, düzeltmelerden **önce** alındı), `hareket-nasil-1440.png`, `hareket-cumartesi-1440.png`, `sonra-index-390.png`.

### Açık sorunların kapatılması (kullanıcı isteğiyle, ikinci tur)
1. `kirala.html`: "Devam" çubuğu artık yapışkan değil, formun sonunda duruyor; alanları örtmüyor, kart altındaki boşluk kalktı. Bedeli: düğmeye ulaşmak için formun sonuna inilir.
2. `ilan.html`: rezervasyon kutusunda iç kaydırma kalktı; kutu ekrana sığmıyorsa (ör. 640 px yükseklik) yapışkanlık bırakılır. Mobilde "Tarih seç" çubuğu yalnız rezervasyon paneli geçildikten sonra çıkar. İçerik yolundaki "›" satır başına düşmez.
3. `urunler.html`: mobilde "Haritayı göster" araç çubuğu ekranın altındayken gizli, kaydırınca görünür. Fiyat etiketleri çakışınca birkaç piksel kayarak ayrılır (konumlar zaten yaklaşık). 12 etiket, 390'da üç yakınlaştırma düzeyi ve 1440'ta: çakışma 0.
4. `mesajlar.html`: kısa içerikte satırlar esniyordu; H1 üst boşluğu 48 px, `kirala.html` ile aynı.
5. `giris.html` / `kayit.html` / `sifre.html`: 390'da form ilk ekranda (kayıtta ilk alan 407 px). Notlar HTML'de formun arkasına alındı; klavye sırası görselle aynı.

Doğrulama: `npm test` 210/210 (ön yüzü kapsamaz); değişen 7 sayfada yaklaşık 320 px pencerede yatay taşma yok. Ekran görüntüleri: `docs/v2/p12/sonra-*.png`.

### NOT RUN / DOĞRULANMADI
- Önce/sonra ekran görüntüleri tüm sayfalar için yeniden alınmadı; düzeltmeler ölçümle doğrulandı, yalnız mobil ana sayfa yeniden çekildi.
- 1920, 768 ve 320'de düzeltme sonrası görsel inceleme (ilk taramada taşma yoktu).
- Hareket kaydı (video), 2–5× yavaşlatılmış izleme, JS kapalı durumu.
- Renk kontrastı ölçümü, %200 yakınlaştırma, ekran okuyucu, Firefox / Safari / gerçek telefon.
- Lighthouse bu turda çalıştırılmadı.
- Sayfa geçişinin tarayıcıda gözle izlenmesi (CSS kuralı yüklendi; geçiş anı yakalanmadı).

### Kalan riskler
- Videodaki BONY logosu marka/telif riski olarak duruyor (P13 öncesi karar).
- CSS kaydırma zaman çizelgesi ve `::details-content` her tarayıcıda yok; desteklemeyenlerde hareket yok, içerik aynı.

### Geri alma noktası
- Kod: `git switch v2/p11-yonetim` ya da P11 onay commit'i `ef17caa`. P12 iki commit (`9063fd2` ve açık sorun düzeltmeleri); `git revert` ile geri alınabilir. Veri tabanı değişmedi.

### Onay
✅ Kullanıcı onayladı (2026-12-19).

### Sonraki aşama
P13. Kullanıcı onaylayıp başlatmadan başlanmaz.

---

## P13: Uçtan uca test, güvenlik ve yayına hazırlık

Tarih: 2026-12-19. Dal: `v2/p13-yayin-hazirligi`. **Canlı dağıtım, gerçek ödeme, gerçek kayıt ya da dışa veri aktarımı yapılmadı.**

### Yapılanlar
- **Test:** iki yeni sentetik kullanıcıyla 10 adımlı uçtan uca regresyon testi; aynı ana akış tarayıcıda da yürütüldü.
- **Arama motorları:** site varsayılan olarak `noindex`. `robots.txt`, isteğe bağlı `sitemap.xml` ve canonical; kişisel sayfalar ve demo ilanlar her durumda kapalı. Altı tanıtım sayfası ve ilan sayfasına paylaşım etiketleri.
- **Hata sayfaları:** Türkçe 404 ve 500; API yanıtları JSON kalır.
- **Yedek:** `npm run db:backup` ve `npm run db:restore`; geri yükleme var olan verinin üstüne yazmaz.
- **Düzeltilen hatalar:** ana sayfa başlığında kesilen ş, ğ, y, p kuyrukları; eski belirteçle "Çıkış yap"ın hep başarısız olması.

### Mimari kararlar
- Dizine açılış tek bir açık ayara (`SITE_INDEXABLE`) bağlıdır ve yalnız üretimde verilebilir.
- Yedek `VACUUM INTO` ile alınır; yeni paket eklenmedi. Yeni veri tabanı göçü yok.
- `trustProxy` güvenlik ayarı olduğu için değiştirilmedi, risk olarak yazıldı (R2).

### Değişen dosyalar
- Sunucu: `server/lib/yayin.js`, `server/db/yedek.js` (yeni); `server/app.js`, `server/config.js`, `server/db/cli.js`, `package.json`, `.env.example`.
- Ön yüz: `404.html`, `500.html` (yeni); `css/v2-sayfa.css`, `css/v2-home.css`, `js/v2.js`; paylaşım etiketleri için yedi HTML.
- Test: `server/test/yayin.test.js`, `server/test/uctan-uca.test.js` (yeni), `static.test.js`.
- Belge: `docs/v2/p13-*.md`, `docs/v2/p13/`, `README.md`, `eksik-bilgiler.md`.

### Çalıştırılan testler ve gerçek sonuçlar
- `npm test`: **227 test, 227 geçti, 0 başarısız.** Son kod üzerinde çalıştırıldı.
- Tarayıcı: ana akış, kart reddi, konum reddi, boş sonuç, üç hatalı tarih, yetkisiz yönetim sayfası, 404 (1440 ve 390) geçti.
- Lighthouse (mobil, dört sayfa): erişilebilirlik 100. SEO 66, nedeni bilerek konan `noindex`.
- Yerel hız (390, işlemci 4× yavaş): LCP 424, 464 ve 1136 ms; CLS 0.
- Yedek alma, boş hedefe geri yükleme ve dolu hedefin reddi elle de denendi.
- Ayrıntı ve tekrar adımları: `docs/v2/p13-test-matrisi.md`. Görseller: `docs/v2/p13-gorsel-rapor.md`.

### NOT RUN
- `npm audit` (paket listesini npm'e gönderir; izin verilmedi). Güncel açık taraması yok.
- Firefox, Safari, Edge, gerçek telefon, ekran okuyucu, %200 yakınlaştırma, gerçek harita karoları.
- Tarayıcının gerçek çevrimdışı kipi (yalnız ödeme isteğinde benzetildi); her düğmenin tek tek dökümü.
- HTTPS, ters vekil, üretim sunucusu, yük ve sızma testi. Hizmet fiyatları araştırılmadı.

### Kalan riskler
Tam liste: `docs/v2/p13-guvenlik-ve-riskler.md`. Gerçek yayını engelleyenler (P0): yasal metinler ve şirket bilgisi, e-posta sağlayıcısı, ödeme kuruluşu, üretimde ilk yönetici hesabı.

### Geri alma noktası
P12 onayı `9c26fc9`: `git switch v2/p12-tasarim` ya da P13 commit'ine `git revert`. Veri tabanı şeması değişmedi.

### Onay
✅ Kullanıcı onayladı (2026-12-19).

### Sonraki aşama
Paketteki son aşamadır. Gerçek yayın ayrı bir karar ve ayrı onay gerektirir.

---

## P14: İletişim formu ve CRM back-end entegrasyonu

Tarih: 2026-12-20. Dal: `v2/p14-iletisim-backend`. Ayrıntı, kabul kriterleri ve test sonuçları: `docs/v2/p14-iletisim-backend.md`.

- **Form:** `POST /api/contact` mesajı kaydeder ve başvuru numarası verir. Gerçek e-posta gönderilmez; arayüz bunu söyler.
- **CRM:** `yonetim.html#mesajlar`; okundu, sorumlu ve çözüm durumu kalıcı. Yalnız yönetici ve operasyon.
- **Veri tabanı:** `0011` iki yeni tablo ekler; mevcut kayıt silinmedi. Öncesinde yerel yedek alındı.
- **Test:** 248 test, 248 geçti. Form → veri tabanı → CRM akışı ve sunucu yeniden başlatma tarayıcıda doğrulandı.
- **Açık kalan:** aydınlatma metninin hukuki onayı, e-posta sağlayıcısı, CRM'den yanıt gönderme.
- **Geri alma noktası:** P13 onayı `f7838c1`.

### Onay
Kullanıcı onayladı (2026-12-20).

---

## P15: Destek kutusuna e-posta bildirimi

Tarih: 2026-12-20. Dal: `v2/p15-eposta`. Ayrıntı ve test sonuçları: `docs/v2/p15-eposta-entegrasyonu.md`.

- **Gönderim:** Nodemailer 10.6.8 (kullanıcı onayıyla kuruldu) ve Gmail SMTP. Varsayılan kapalı; alıcı yalnız sunucu ayarından.
- **Kuyruk:** başvuru başına tek bildirim, sınırlı yeniden deneme, belirsiz sonuçta otomatik tekrar yok.
- **CRM:** bekliyor, gönderildi (Gmail kabul etti), başarısız; başarısız için yeniden deneme.
- **Veri tabanı:** `0012`, mevcut başvurular ve işler korunur.
- **Test:** 274 test, 274 geçti; hiçbiri gerçek e-posta göndermez.
- **Gerçek gönderim:** kullanıcı onayıyla tek sentetik ileti (`BV-D7UK-V38P`); Gmail kabul etti.
- **Kutuya ulaşma:** kullanıcı destek kutusunda gördüğünü bildirdi.
- **Geri alma noktası:** P14 onayı `b9d13e0`.

### Onay
Kullanıcı onayladı (2026-12-20).

---

## P16: BendeVar CRM 3.0

Tarih: 2026-12-20. Dal: `v2/p16-crm`. Rapor, kabul kriterleri ve test sonuçları: `docs/v2/p16-crm-raporu.md`.

| Alt aşama | Durum | Dosyalar |
|---|---|---|
| P16.1 Hazırlık, yedek, dal | Tamamlandı | yedek: `server/data/yedekler/` |
| P16.2 Veri mimarisi, sentetik yükleyici, API'ler | Tamamlandı (`87fa49e`) | `0013`, `server/lib/crm-*.js`, `server/routes/crm.js` |
| P16.3–16.11 Arayüz ve modüller | Tamamlandı | `crm/index.html`, `css/crm.css`, `js/crm*.js` |
| P16.12 Uçtan uca doğrulama | Tamamlandı | rapor § 4 |
| Belgeler ve görseller | Tamamlandı | `docs/kpi-tanimlari.md`, `docs/crm-veri-sozlugu.md`, `docs/crm-tasarim-sistemi.md`, `docs/v2/p16/` |

- **Adres:** `/crm/`, yalnız ekip hesapları. Eski `yonetim.html` çalışıyor.
- **Komisyon:** yeni işlemler %10, eski kayıtlar %12 kalır.
- **Test:** 292 test, 292 geçti; hiçbiri gerçek e-posta göndermez.
- **NOT RUN:** Firefox, Safari, gerçek telefon, ekran okuyucu, yük ve sızma testi, `npm audit`.
- **Geri alma noktası:** P15 onayı `08a6b9f`; veri tabanı için `npm run db:rollback`.

### Düzeltme: göstergeler değişmiyordu (2026-12-20)
Kullanıcı bildirdi. Neden: sentetik veri 31 Ekim'de donuktu; web tarafında da ödemesi alınıp tamamlanmış tek kiralama vardı.
- Sentetik veri artık bugüne kadar gün gün ilerliyor (`server/db/crm-canli.js`, ayrıntı `docs/crm-veri-sozlugu.md` § 4).
- "Bugünün işleri" seçili kaynağı izliyor; açık ekran gün değişince dönem seçeneklerini de yeniliyor.
- Test: 328/328. Geçici veri tabanında Chrome ile 18/18 adım (1440, 390, 320 px); saat ve gün ileri alınarak kendiliğinden yenilenme görüldü. Firefox, Safari ve gerçek telefon: NOT RUN.
- `yonetim.html` içindeki eski analitik sekmesi ders döneminde sabit kaldı.

### Onay
Ayrı bir onay cümlesi yazılmadı; kullanıcı 2026-12-20'de P17 brifini göndererek sonraki aşamayı başlattı.

---

## P17: Akıllı Kiralama Asistanı

Tarih: 2026-12-20. Dal: `v2/p17-ai-asistan`. Rapor: `docs/v2/p17-ai-entegrasyonu.md`.

| Alt aşama | Durum | Dosyalar |
|---|---|---|
| P17.1 Ders 08 uygulamasının denetimi | Tamamlandı | rapor § 1 |
| P17.2 Görevler ve araçlar | Tamamlandı | `ai-app/src/`, `server/routes/asistan.js`, `0014` |
| P17.3 Bilgi dosyası ve istemler | Tamamlandı | `ai-app/knowledge/`, `ai-app/prompts/` |
| P17.4 Web ve CRM arayüzü | Tamamlandı | `asistan.html`, `js/asistan.js`, `js/crm-asistan.js` |
| P17.5 Windows uygulaması | Tamamlandı | `ai-app/src/masaustu.py` |
| P17.6 Güvenlik ve testler | Tamamlandı | `server/test/asistan.test.js` |
| Gerçek Gemini testi | Tamamlandı (2026-12-20), bulunan 5 sorun düzeltildi | rapor § 6 |
| P17.7 İkinci sürüm (kullanıcı isteği): plan kuran ajan, yeni arayüz, CRM brifingi | Tamamlandı | `ai-app/src/plan.js`, `araclar.js`, `js/asistan.js`, `css/v2-asistan.css` |
| P17.8 Üçüncü sürüm (kullanıcı seçimi): köşede sohbet balonu, tek paket kartı | Tamamlandı | `js/asistan.js`, `css/v2-asistan.css`, `js/v2.js`, `css/v2.css` |

- **Test:** 325 test, 325 geçti; hepsi sahte modelle. Tarayıcı (21 senaryo) simülasyonla, Windows uygulaması simülasyonla ve gerçek modelle geçti.
- **Yeni paket:** yok.
- **Geri alma noktası:** P16 `7aebb17`; veri tabanı için `npm run db:rollback`.

### Onay
Kullanıcı 2026-12-20 tarihinde üçüncü sürümü (`5cec58f`) onayladı.

### Düzeltme: destek talebi e-postası (2026-12-20)
Hesap içi destek talepleri de destek kutusuna bildiriliyor (göç 0015). Ayrıntı: `docs/v2/p15-eposta-entegrasyonu.md` sonundaki ek. Test: 331/331.

### Düzeltme: asistan soruyu yanıtlıyor (2026-12-20)
Kullanıcı "18 yaşından küçüğüm, matkabı tek başıma kullanabilir miyim?" diye sordu, simülasyon kipi matkap planı gösterdi.

- Bilgi dosyasına "18 yaş altı" ve "Güvenli kullanım" bölümleri, müşteri istemine "önce soruyu yanıtla" kuralı eklendi.
- Simülasyonda eşya adı geçen soru artık plana dönüşmez; bilmediği soruda yapay zekânın bağlı olmadığını söyler.
- Gerçek Gemini ile 7 sentetik soru denendi: ilk soru "Hayır" ile yanıtlandı, yalnız "Yarın için matkap lazım" ilan getirdi.
- Yaş sınırı bir ürün kararıdır ve henüz belirlenmedi; asistan bunu açıkça söyler.

## P18-A: Sentetik veri sürüm 2, veri kalitesi ve iade dönemi (2026-12-21)

**Durum:** Tamamlandı, kullanıcı onayı bekleniyor. B ve C onaysız başlatılmayacak. **Rapor:** `docs/v2/p18-a-veri-raporu.md` (karşılaştırma: `docs/v2/p18-crm-hoca-karsilastirma.md`).

- **Yedek:** iki yedek (`yedek-2026-12-20T20-55-14-408Z`, `yedek-2026-12-20T21-14-33-005Z`), ikisi de denetlendi.
- **Veri:** Davranışa dayalı üretici (`server/db/crm-uretici.js`, sürüm 2). Sahibin onayı, reddi ve süre dolumu ayrıldı; onaydan sonraki iptalde iptal eden kayıtlı. Sürüm 1 silinmedi, arşivde (`is_reference = 0`).
- **Şema:** Göç 0016 (geri alınabilir). Eklenen sütunlar: `decision`, `decided_at`, `cancelled_by`, `first_response_at`. Görünümler yalnız referans sürümü okur; `refunded_at` eklendi.
- **Kalite:** Ders denetimleri K01–K16 (Geçti / Kaldı / Çalıştırılmadı, görülen değer, sorunlu örnek), veri profili ve sürüm karşılaştırması Sistem › Veri durumu ekranında.
- **İade:** İade, kiralamanın tamamlandığı dönemden bir kez düşer. Finans ekranı iade tarihini ve iadenin gerçekleştiği dönemi ayrıca gösterir. Kural KPI sözlüğünde yazılı.
- **Testler:** `npm test` 346/346. Yeni `crm-altin.test.js` (12 test). `crm.test.js` dosyasına yalıtım ve iki dönemli iade testleri eklendi.
- **Açık kalan:** Geliştirme veri tabanına yükleme yapılmadı, çünkü kullanıcının 8765 sunucusu açıktı. Kopya veri tabanında doğrulandı. Komutlar: sunucuyu durdur, `migrate`, `crm-seed`, yeniden başlat.

## P18-A onay sonrası kontroller ve P18-B: Yönetici paneli (2026-12-21)

**A:** Kullanıcı genel olarak onayladı. B'den önce istenen kontroller yapıldı; sonuçlar `docs/v2/p18-a-veri-raporu.md` › Ek bölümünde:
- Hedef ve gerçekleşen karşılaştırıldı.
- 2.500 hedefinden sapmanın nedeni yazıldı.
- 1.656 ile 1.661 farkı bulundu: geriye tarihli onay hatası. Düzeltildi, iki ortamda da 1.656.
- İptal oranının paydası netleştirildi: sahibin onayladığı talepler.
- Sürüm 1'in korunduğu satır satır doğrulandı.

**B:** Durum: tamamlandı, kullanıcı onayı bekleniyor. Rapor: `docs/v2/p18-b-panel-raporu.md`.
- **Yedek:** `yedek-2026-12-20T21-28-47-274Z`.
- **Ekran:** Genel bakışta 10 gösterge; aktif eşya sahibi tanımlandı. Önceki dönem değeri ve iyi/kötü yön renkleri, tanım bölümü eklendi.
- **Grafikler:** 5 grafik (3'ü yeni). "Bugünün işleri" korundu.
- **Deneme ortamı:** yedeğin kopyası, port 8767 (`bendevar-deneme`).
- **Testler:** `npm test` 350/350.

## P18-C: Müşteri yönetimi ve Customer 360° (2026-12-21)

**Durum:** Tamamlandı, kullanıcı onayı bekleniyor. D onaysız başlatılmayacak. **Rapor:** `docs/v2/p18-c-musteri-raporu.md`.

- **Yedek:** `yedek-2026-12-20T21-37-58-767Z`. Deneme ortamı: port 8767 (`bendevar-deneme`).
- **Liste:** Rol, yaşam durumu (aktif kiracı / aktif eşya sahibi / yeni / pasif / tamamlanmamış / hiç işlem yok), hesap durumu, arşiv ve RFM ayrı. Yeni süzgeçler ve sahip kazancı sıralaması. Yetkiye ve süzgece uygun CSV.
- **Arşiv:** Göç 0017 (`crm_customer_archive_events`). Gerekçeli, geri alınabilir, kayıt silmez, hesabı askıya almaz.
- **360:** "Kiracı olarak / Eşya sahibi olarak" özeti, arşiv geçmişi, yaşam durumu. Memnuniyet puanı kaynakta yok diye yazılır.
- **Testler:** `npm test` 354/354. CSV yetkisi, arşiv, filtreleme, yeni müşterinin sıfır geçmişi testleri eklendi.
- **Açık kalan:** Geliştirme veri tabanında 0016 ve 0017 bekliyor (sunucu açık).

### P18-C ek doğrulama ve nihai kabul raporu (2026-12-21)

**Rapor:** `docs/v2/p18-c-kabul-raporu.md`. Uygulama koduna dokunulmadı.

- **Excel:** Gerçek Excel'de açıldı. Türkçe karakterler doğru, formül hücresi 0.
- **CSV yetkisi:** yönetici/operasyon 200 (e-posta yalnız yöneticide), pazarlama 403, girişsiz 401.
- **Görünüm:** Masaüstü, tablet ve mobil ekran görüntüleri alındı; taşma yok.
- **Testler:** 354 test, 23 dosyaya göre dökümlendi.
- **Geliştirme veri tabanı:** Yeni yedek alındı (`yedek-2026-12-20T23-56-13-307Z`). Geri yükleme, göç ve geri alma kopyada provadan geçti.
- **A ve B'ye etki:** B ve C kodu aynı veriyle 56 uçta karşılaştırıldı; ölçü farkı yok.

### P18-C: geliştirme veri tabanına göç aktarımı (2026-12-21)

**Rapor:** `docs/v2/p18-c-goc-raporu.md`.

- **Sunucu:** Kullanıcının izniyle yalnız PID 19052 durduruldu.
- **Yedek:** `yedek-2026-12-21T00-34-07-589Z` alındı; bütünlük denetimi geçti.
- **Göç:** 0016 ve 0017 uygulandı. 66 tablonun 65'i yedekle aynı; tek fark göç kaydı. Site kayıtları ve sentetik sürüm 1 birebir korundu.
- **A, B, C:** Kopyada 49 uçla doğrulandı. K14, sürüm 1'de beklendiği gibi "çalıştırılmadı".
- **Açık kalan:** `crm-seed` kullanıcı onayı bekliyor. Sunucu kapalı.

### P18-C: sürüm 2 yüklemesi ve nihai rapor (2026-12-21)

**Durum:** C tamamlandı, kullanıcı onayı bekleniyor. **Rapor:** `docs/v2/p18-c-nihai-rapor.md`.

- **Yedek:** Tohum öncesi yedek `yedek-2026-12-21T00-39-51-839Z`.
- **`crm-seed`:** Kullanıcı onayıyla bir kez çalıştırıldı.
- **Korunanlar:** Site kayıtları ve sürüm 1 satır satır korundu.
- **Ayrım:** v1 ve v2 ayrı; sürümler arası ve web bağı 0.
- **Tekrar çalıştırma:** Kopyada denendi ("Zaten yüklü", 67/67 tablo aynı).
- **Doğrulama:** A, B ve C kopyada yeniden doğrulandı. 26/26 denetim geçti; Ekim tekrar oranı %21,5.
- **Açık kalan:** C4 (profilde ilk kiralama tarihi ve aralığı) yapılmadı. Sunucu kapalı; başlatılmadı.

### P18-C: C4 ve güncel kabul raporu (2026-12-21)

**Durum:** C güncel hâliyle kullanıcı onayı bekliyor. **Rapor:** `docs/v2/p18-c-guncel-kabul-raporu.md`.

- **C4:** Planın C maddesi olduğu doğrulandı ve tamamlandı. Profil, liste ve CSV'de ilk kiralama ve ortalama kiralama aralığı gösteriliyor.
- **Testler:** `npm test` 357/357.
- **A ve B'ye etki:** 56 uç karşılaştırıldı; değer değişmedi.
- **`.claude/launch.json`:** Yalnız deneme ayarının veri tabanı yolu yeni kopyaya çevrildi. Git'te değil; uygulamayı ve gerçek veri tabanını etkilemez.
- **Veri tabanı ve sunucu:** Gerçek veri tabanına yazılmadı. Sunucu kapalı.

## P18-C: Kullanıcı onayı (2026-12-21)

**Durum:** **P18-C tamamlandı ve kullanıcı tarafından nihai olarak onaylandı.**

**Nihai teslim raporu:** `docs/v2/p18-c-guncel-kabul-raporu.md`. Belge zinciri:

| Belge | Konu |
|---|---|
| `docs/v2/p18-c-musteri-raporu.md` | Geliştirme ve testler |
| `docs/v2/p18-c-kabul-raporu.md` | Excel, CSV yetkisi, görünüm ve geri dönüş doğrulaması |
| `docs/v2/p18-c-goc-raporu.md` | Geliştirme veri tabanına 0016 ve 0017 göçleri |
| `docs/v2/p18-c-nihai-rapor.md` | Sürüm 2 sentetik veri yüklemesi |
| `docs/v2/p18-c-guncel-kabul-raporu.md` | C4 ve `launch.json` açıklaması |

**Teslim edilen durum:**
- **Testler:** `npm test` 357/357. A ve B değerleri korunuyor (56 uç karşılaştırması).
- **Geliştirme veri tabanı:** 17 göç uygulandı ve sürüm 2 yüklü.
- **Yedekler:** `yedek-2026-12-21T00-34-07-589Z` (göç öncesi), `yedek-2026-12-21T00-39-51-839Z` (tohum öncesi).

**Sıradaki:** D aşaması (teslim/iade takvimi, destek çözüm hedefleri, ilk yanıt süresi, açık talep tanımı).
- D, A, B ve C'nin üzerine kurulacak; mevcut özellikler korunacak.
- Kullanıcının ayrı onayı olmadan başlatılmayacak.
- Sunucunun nasıl başlatılacağı kullanıcıya sorulacak.

## P18-D hazırlığı: ayrı test ortamı (2026-12-21)

**Durum:** Test ortamı hazır ve doğrulandı. D başlatılmadı; kullanıcının D talimatı bekleniyor. **Rapor:** `docs/v2/p18-d-test-ortami.md`.

- **Kullanıcı kararı:** Sunucu D boyunca kapalı kalır. D, gerçek veri tabanının kopyasında geliştirilir. Yeni göçler yalnız test veri tabanına uygulanır.
- **Test veri tabanı:** `server/data/d-test/bendevar-d.sqlite`. Yanında değişmez başlangıç kopyası ve fotoğraf kopyası var; hepsi git dışında.
- **Doğrulama:** 67/67 tablo gerçek veri tabanıyla aynı. A, B ve C'nin 56 ucu C kabulüyle aynı.
- **Gerçek veri tabanı:** SHA özeti aynı kaldı. Deneme sunucusu yalnız kopyaya yazdı.
- **Önizleme ayarı:** `.claude/launch.json` içindeki `bendevar-deneme` (port 8767) artık test klasörünü gösteriyor. Ayar git dışında.

## P18-D: kiralama takvimi ve müşteri hizmetleri (2026-12-21)

**Durum:** **Tamamlandı; kullanıcı onayladı (2026-12-21)**, test ortamındaki geliştirme ve testler açısından. E aşamasına geçilmedi. **Rapor:** `docs/v2/p18-d-rapor.md`.

- **Kullanıcı kararları:**
  - Teslim ve iade türü B seçeneğiyle CRM'de ekipçe girilir, iki alan bağımsızdır, kayıt yoksa "Belirtilmemiş".
  - Saatsiz kiralama gün boyu gösterilir.
  - Talep yönetici ve operasyona atanır.
  - Ekip notları değiştirilemez.
  - Sentetik talepler salt okunurdur.
  - Hedefler iç hedeftir, garanti değildir.
  - Bugünün İşleri korunur; uyuşmazlık uydurulmaz.
- **Eklenenler:**
  - Takvim modülü (gün, hafta, ay, aralık ve süzgeçler) ve teslim ve iade planı.
  - Bugünün İşleri'ne 3 kart.
  - Talep ataması, ekip notu, işlem geçmişi, müşteri adına talep.
  - İlk yanıt ve çözüm hedefleri, destek analitiği.
- **Veri tabanı:** göç 0018 (iki yeni tablo; mevcut tablolar değişmedi). **Yalnız D test veri tabanına uygulandı.**
- **Testler:** `npm test` 374/374. A, B ve C'nin 56 ucu aynı. Mobil 375 px'te taşma yok.
- **Gerçek veri tabanı:** SHA özeti aynı, 0018 uygulanmadı. Gerçek sunucu 0018 uygulanana kadar açılmaz; uygulama ayrı onay ister.

### P18-D onayı ve açık kalan konular (2026-12-21)
- **Onay:** D aşaması test ortamındaki geliştirme ve testler açısından nihai olarak onaylandı (374/374 test, A/B/C korunuyor, masaüstü ve mobil denetimi, gerçek veri tabanı değişmedi).
- **Gerçek veri tabanı:** 0018 göçü **uygulanmadı** ve şimdilik uygulanmayacak. Önce yedek ve göç etki analizi hazırlanacak; her değişiklik için kullanıcının açık onayı gerekir. Bu yapılana kadar gerçek geliştirme sunucusu (8765) açılmaz.
- **Açık kalan:** ~~tablet genişliği (768 px) denenmedi~~ → tablet denetimi sonradan yapıldı (aşağıda).
- **Sıradaki:** E aşaması, yalnız kullanıcının ayrı onayıyla başlar.

### P18-D tablet denetimi (2026-12-21)
- **Kapsam:** D onayındaki eksik tablet denetimi. D onayı korunuyor; E aşamasına geçilmedi.
- **Ortam:** yalnız D test sunucusu (8767) ve D test veri tabanı. Gerçek sunucu (8765) açılmadı.
- **Denetlenen:** 11 ekran, 768, 820 ve 1024 px. Sonuç: 33/33 GEÇTİ (düzeltmeden sonra).
- **Bulunan ve düzeltilen 3 sorun:**
  - 1024 px'te haftalık ve aylık takvim taşıyordu. Takvim artık kutu genişliğine göre 7, 2 ya da 1 sütun dizilir.
  - Destek talepleri tablosu üç genişlikte de kutusuna sığmıyordu. Hücre boşlukları ve yazı boyu daraltıldı; hiçbir sütun gizlenmedi.
  - Telefonda (375 px) takvim gün ve liste tablosu taşıyordu; ilk teslimden kalan bir sorundu. Telefonda kart düzenine geçer.
- **Değişen dosyalar:** `css/crm.css`, `js/crm-takvim.js`, `js/crm-hizmet.js`, `js/crm-cekirdek.js`. Sunucu kodu ve veri tabanı değişmedi.
- **Testler:** `npm test` 374/374. Telefon ve masaüstü geri kontrolü taşmasız.
- **Gerçek veri tabanı:** SHA özeti önce ve sonra aynı; 0018 uygulanmadı. İki sunucu da kapalı.
- **Kalan küçük not:** tablo başlıklarındaki sıralama düğmeleri parmakla dokunmak için küçük. Bu ortak A/B/C bileşeni; D kapsamı dışında, değiştirilmedi.
- **Ayrıntı:** `docs/v2/p18-d-rapor.md` 14. bölüm; görüntüler `docs/v2/ekran/p18-d/tablet/`.

### P18-D kapanış öncesi son kontroller (2026-12-21)
- **A/B/C 56 veri noktası:** şimdiki kodla yeniden karşılaştırıldı. Tablet düzeltmesinden önceki sonuçla ve D başlangıcıyla aynı; tek fark her girişte değişen "son giriş zamanı". Kaldırılan alan yok.
- **A/B/C ekranları:** 11 ekran, 1440, 768 ve 375 px. Taşma yok, hata yok. Tablet düzeltmesinin yeni kuralları bu ekranların hiçbir öğesine uygulanmıyor. B panelinin 10 göstergesi sunucu değerleriyle aynı; B ve C aşamasının ekran görüntüleriyle görsel olarak aynı.
- **0018:** yalnız D test veri tabanında var (18 göç). Gerçek veri tabanında yok (17 göç, son 0017). Kontrol kopyalar üzerinde yapıldı.
- **Gerçek veri tabanı:** SHA özeti önce ve sonra aynı; hiçbir işlem yapılmadı. İki sunucu da kapalı.
- **Ayrıntı:** `docs/v2/p18-d-rapor.md` 15. bölüm; görüntüler `docs/v2/ekran/p18-d/abc-son/`.

## P18-D: Kullanıcı onayı, nihai kabul (2026-12-21)

**Durum:** **P18-D tamamlandı ve kullanıcı tarafından nihai olarak onaylandı.**

**Rapor:** `docs/v2/p18-d-rapor.md`. Kabulün dayandığı bölümler:

| Bölüm | Konu |
|---|---|
| Baş kısım ve 1–13 | D geliştirmesi, test sonuçları (374/374), A/B/C regresyonu, ilk onay ve kararlar |
| 14 | Tablet denetimi: 768, 820 ve 1024 px, 33/33 geçti; 3 arayüz sorunu düzeltildi |
| 15 | Kapanış öncesi kontroller: A/B/C 56 veri noktası ve ekranlar aynı; 0018 yalnız D test veri tabanında |

**Geçerliliğini koruyan kararlar:**
- 0018 göçü gerçek geliştirme veri tabanına **uygulanmadı** ve kullanıcının ayrı, açık onayı olmadan uygulanmayacak.
- Gerçek veri tabanı için önce yedek ve göç etki analizi hazırlanacak.
- 0018 uygulanana kadar gerçek geliştirme sunucusu (8765) açılmaz.

**Sıradaki:** E aşaması. Kullanıcının ayrı onayı olmadan başlanmayacak.

## P18-E: Analitik ve kampanya (2026-12-21)

**Durum:** **Geliştirme ve testler tamamlandı; kullanıcının nihai kabulü bekleniyor.** Kabul edildi olarak işaretlenmedi. F ve G aşamalarına geçilmedi.

**Rapor:** `docs/v2/p18-e-rapor.md`. Ekran görüntüleri: `docs/v2/ekran/p18-e/` (14).

| No | İş | Sonuç |
|---|---|---|
| E1 | Kohort hücrelerinde pay/payda, görünür "Gözlenmedi"; ekran okuyucu aynı bilgiyi okur | Yapıldı; 78 hücrede 0 uyuşmazlık, "200 kişiden 76" testi |
| E2 | RFM gözlem penceresi 90 / 180 / 365 gün | Yapıldı; F ve M değişir, R değişmez (test ve ekran) |
| E3 | Segment karşılaştırması: Şampiyonlar ve Risk altındakiler, teklif alan/almayan, 30 günlük dönüş, dönen başına maliyet | Yapıldı; maliyet yoksa "Hesaplanamaz" |
| E4 | Pasifleşme sinyali (kişinin kendi aralığı ve kategori ortancası) | Yapıldı; kural sözlükte, ekranda "tahmin değil, kural" |
| E5 | Çok kalemli kiralama oranı, tamamlayıcı öneri kabulü (sentetik) | Yapıldı; sözlükte, pay/payda görünür |

- **Testler:** E için 17 yeni test; `npm test` 391/391. A/B/C/D 56 veri noktası aynı (yalnız `lastLoginAt`); RFM yanıtına iki yeni alan eklendi, kaldırılan alan yok. Altı analitik sekmesi 1440, 768 ve 375 px'te taşmasız.
- **Veri tabanı:** yeni göç yok, şema değişmedi. E öncesi test veri tabanı yedeği alındı. Gerçek veri tabanı SHA özeti her adımda aynı; 0018 uygulanmadı; 8765 açılmadı; 8767 yalnız ekran denetimi için açılıp kapatıldı.
- **Kalan riskler:** öneri kabulü gerçek öneri kaydı değil, sentetik veriden kural sayımı (%0,9); segment karşılaştırması nedensellik göstermez; pasifleşme eşikleri varsayım; web verisi bu ölçüler için çok az. Ayrıntı raporun 9. bölümünde.

**Sıradaki:** kullanıcının E için nihai kabulü. F aşamasına ayrı onay olmadan geçilmeyecek.

## P18-E: Kullanıcı onayı, nihai kabul (2026-12-21)

**Durum:** **P18-E tamamlandı ve kullanıcı tarafından nihai olarak onaylandı.**

**Rapor:** `docs/v2/p18-e-rapor.md` (commit `f2c5210`). Kabulün dayandığı bölümler:

| Bölüm | Konu |
|---|---|
| 5 | Kabul koşulları: E1–E5'in beşi de GEÇTİ |
| 7 | Test sonuçları: `npm test` 391/391 (iki çalışma), 17 yeni E testi; A/B/C/D 56 veri noktası aynı; 1440, 768 ve 375 px'te taşma yok |
| 9 | Kalan riskler: öneri kabulü sentetik kural sayımı; segment karşılaştırması nedensellik göstermez; pasifleşme eşikleri varsayım; web verisi az; pasifleşme Müşteri 360'ta yok; RFM penceresi müşteri listesine taşınmadı |

**Geçerliliğini koruyan kararlar:**
- E yeni göç eklemedi. 0018 göçü gerçek geliştirme veri tabanına **uygulanmadı** ve kullanıcının ayrı, açık onayı olmadan uygulanmayacak.
- Gerçek veri tabanı için önce yedek ve göç etki analizi hazırlanacak.
- 0018 uygulanana kadar gerçek geliştirme sunucusu (8765) açılmaz.
- Hiçbir şey GitHub'a gönderilmedi.

**Sıradaki:** F aşaması. Kullanıcının ayrı onayı olmadan başlanmayacak.

## P18-F: Görev ve yetki (2026-12-21) · onay bekleniyor

**Durum:** **Onay bekleniyor.** F aşaması kabul edilmiş olarak işaretlenmedi. G aşamasına geçilmedi.

**Rapor:** `docs/v2/p18-f-rapor.md`. **Ekran görüntüleri:** `docs/v2/ekran/p18-f/` (13 dosya).

| No | İş | Sonuç |
|---|---|---|
| F1 | Görev listesi (CRM › Görevler): açık destek talepleri, geciken iadeler, incelenecek ilanlar; "Bana ata" ve "Sorumluyu değiştir" | Yapıldı. Görev sahibinin "Bana atanan" listesinde görünür; her değişiklik denetim kaydına ayrı yazılır |
| F2 | Rol ve erişim matrisi (Sistem › Rol ve erişim): rol başına modül, işlem ve uç | Yapıldı. Uçlar sunucu açılırken her ucun rol korumasından toplanır; modül ve işlem kuralları oturumla aynı tek dosyadan (`server/lib/crm-yetki.js`) gelir. Test her GET ucunu üç rolle çağırıp matrisle karşılaştırır |

- **Testler:** F için 9 yeni test; `npm test` 400/400. 0019 nedeniyle dört eski göç testinde yalnız göç sayısı güncellendi (D'deki 0018 değişikliğinin aynısı). Aynı veride E kodu ile F kodu 56 veri noktasında aynı (yalnız `lastLoginAt`). Görevler ve Rol ve erişim 1440, 768 ve 375 px'te taşmasız.
- **Veri tabanı:** yeni göç **0019** (`crm_task_assignments`; var olan tablolara sütun eklenmedi). Yalnız test veri tabanına ve geçici kopyalara uygulandı; kopyada geri alma ve yeniden uygulama denendi. F öncesi test veri tabanı yedeği alındı. Gerçek veri tabanı SHA özeti her adımda aynı; 0018 ve 0019 gerçek veri tabanına uygulanmadı; 8765 açılmadı; 8767 yalnız ekran denetimi için açılıp kapatıldı.
- **Kalan riskler:** gerçek veri tabanı iki göç geride (0018, 0019); atama satırı görev kapandıktan sonra da kalır; sentetik veride görev yok, geciken iade ekranda gösterilemedi (yalnız testte); matris yalnız rol korumalı uçları kapsar, bazı işleyici içi yönetici kontrolleri işlem tablosunda yok; operasyon ve pazarlama görünümü ekranla değil testle doğrulandı. Ayrıntı raporun 8. bölümünde.

**Sıradaki:** kullanıcının F için nihai kabulü. G aşamasına ayrı onay olmadan geçilmeyecek.

## P18-F: Kullanıcı onayı, nihai kabul (2026-12-21)

**Durum:** **P18-F tamamlandı ve kullanıcı tarafından onaylandı.** Kullanıcı, kabulü bir koşula bağladı: müşteri dışa aktarma ve pasifleşme listesindeki yalnız-yönetici kuralı doğrulanacak ve matristeki eksik giderilecekti. Bu yapıldı ve testle doğrulandı.

- **Doğrulama:**
  - Müşteri CSV'si yönetici ve operasyona açık; e-posta sütunu yalnız yöneticide.
  - Pasifleşme kişi listesi yalnız yöneticide; pazarlama yalnız sayıları görür.
  - Davranış değiştirilmedi. İki kural `crm-yetki.js`'e taşındı (`exportEmails`, `churnPersons`) ve Rol ve erişim matrisinde görünüyor.
  - Yeni test eklendi; F testleri 10/10.
- **Rapor:** `docs/v2/p18-f-rapor.md` (5. bölüm kabul, 6. test, 8. riskler, 10. kabul öncesi doğrulama).
- **Geçerliliğini koruyan kararlar:**
  - 0018 ve 0019 gerçek veri tabanına uygulanmadı.
  - Gerçek sunucu (8765) açılmaz.
  - Push yok.

**Sıradaki:** G aşaması (belgeler ve son sürüm).

## P18-G: Belgeler ve son sürüm (2026-12-21) · onay bekleniyor

**Durum:** **Onay bekleniyor.** G aşaması kabul edilmiş olarak işaretlenmedi. Rapor: `docs/v2/p18-g-rapor.md`.

- [x] **G1:** `docs/kpi-tanimlari.md` 8. bölüm. 21 gösterge Hafta 11 biçiminde: iş sorusu, formül, tablo.alan, tarih alanı, istisnalar, örnek. Tablo ve sütun adları test şemasından doğrulandı.
- [x] **G2:** `docs/crm-veri-sozlugu.md` 7. bölüm. MOLO'nun 10 varlığı ↔ BendeVar web ve sentetik tabloları, bağ anahtarları ve uyarlamalar. Tablo adları şemadan doğrulandı.
- [x] **G3:** `docs/v2/p18-g-uctan-uca.md`: Hafta 11 biçiminde 35 satır; 28 PASS, 0 FAIL, 7 NOT RUN (nedenleri yazılı).
- [x] **G4 (ekran):** `docs/v2/ekran/p18-g/` 9 görüntü: site ana sayfası, CRM Genel bakış, CRM Görevler × 1440, 390, 320 px. Yatay taşma yok, gerçek adlı hesap görünmüyor.
- [x] **G4 (ZIP ve rapor):** `BendeVar-2.0-P18.zip` (75,7 MB, 3.814 dosya; `.env` ve veri tabanı yok; paketin kendi kurulumu ve uçları denendi). Rapor `docs/v2/p18-g-rapor.md`.
- **Testler:** `npm test` 401/401. 1440, 390 ve 320 px taşmasız. Gerçek veri tabanı SHA aynı; 0018/0019 uygulanmadı; 8765 açılmadı; push yok.
- **Kalan riskler:** paket çift tıklamayla denenmedi (8765 yasağı); gerçek veri tabanı iki göç geride; Mac başlatıcısı denenmedi; eski aşama görüntüleri pakette yok.

**Sıradaki:** kullanıcının G için nihai kabulü.

## P18-G: Kullanıcı onayı, nihai kabul (2026-12-21)

**Durum:** **P18-G tamamlandı ve kullanıcı tarafından nihai olarak onaylandı.** P18 planının bütün aşamaları (A–G) böylece kapandı.

- **Rapor:** `docs/v2/p18-g-rapor.md` (commit `8263c07`). Uçtan uca tablo `docs/v2/p18-g-uctan-uca.md`: 28 PASS, 0 FAIL, 7 NOT RUN.
- **Testler:** `npm test` 401/401.
- **Paket:** `BendeVar-2.0-P18.zip` (75,7 MB, 3.814 dosya).
- **Geçerliliğini koruyan kararlar:**
  - 0018 ve 0019 gerçek geliştirme veri tabanına uygulanmadı; kullanıcının ayrı, açık onayı olmadan uygulanmayacak. Önce yedek ve etki analizi hazırlanacak.
  - Bu göçler uygulanana kadar gerçek sunucu (8765) açılmaz.
  - Hiçbir şey GitHub'a gönderilmedi.
- **Açık öneri:** teslimden önce ZIP başka bir klasöre açılıp BASLAT ile bir kez denenmeli.

## Site değişiklikleri (2026-12-22) · tamamlandı ve kullanıcı tarafından onaylandı

Yedek: git etiketi `yedek-site-degisiklik-oncesi`. Commit'ler: `6f3b881`, `8165fb9`, `6471f65`.

- **Ana sayfa:**
  - Hero videosu kapatıldı; yalnız fotoğraf gösteriliyor. Videodaki marka yazıları ffmpeg olmadan silinemedi; fotoğrafta yazı yok.
  - "Yakınındaki eşyalar" yerine "Kategoriler" (3 kategori kartı) geldi.
  - "Sokakta neler var?" görselleri 4:3, kırpmasız.
  - Nasıl çalışır bölümü ana sayfadan kaldırıldı.
  - SSS ana sayfada; "Hangi semtlerde?" cevabı Bandırma.
- **Nasıl çalışır:** yeni `nasil-calisir.html` sayfası, yalnız bu bölüm. Giriş paragrafı kaldırıldı. Bütün menü bağlantıları bu sayfaya gidiyor.
- **Hakkımızda:**
  - Değerler 4 kart: Komşuluk, Açıklık, Sorumluluk, Sürdürülebilirlik.
  - "Bir eşya, iki komşu" metinleri ve güven başlığı yeniden yazıldı.
- **İletişim:**
  - Giriş yalnız ilk cümle.
  - Telefon satırı kaldırıldı.
  - SSS bölümü ve konu kartlarındaki SSS bağlantıları kaldırıldı.
- **Favoriler:**
  - Keşfet'teki "Favorilerim" düğmesi kaldırıldı; favoriler yalnız Hesabım › Favoriler'de.
  - Menüdeki bağlantı Hesabım'a gidiyor ve yalnız girişte görünür.
- **Bölge:**
  - Hizmet alanı Bandırma (Balıkesir) ve 20 merkez mahallesi. Adlar Vikipedi'den alındı; resmî listeyle doğrulanmalı.
  - Mahalle koordinatı yok; hepsi ilçe merkezini kullanıyor.
  - Eski İstanbul slug'ları Bandırma'ya çözülür.
  - Demo tohum Bandırma. CRM sentetik veri seti değişmedi.
- **Mesajlar:** telefon, e-posta, IBAN, bağlantı, başka uygulama adı (WhatsApp, Instagram vb.) ve numara isteği her durumda engellenir (422, `CONTACT_INFO_BLOCKED`). Mesaj saklanmaz.
- **Hesabım:**
  - Profil fotoğrafı yükleme ve kaldırma (`/api/me/avatar`, mevcut `avatar_path` alanı; göç yok).
  - Profil kartı: seviye, üyelik, doğrulama.
  - Sadakat puanı (`/api/me/summary`): kiralama 10, değerlendirme 5; seviyeler Yeni komşu / Güvenilir komşu / Mahalle elçisi. Ödeme ve komisyona etkisi yok.
- **Testler:** `npm test` 401/401; yeni test dosyası ayrıca 3/3. Gerçek veri tabanı SHA aynı, 0018/0019 uygulanmadı, 8765 açılmadı, push yok.
- **Geçici link** güncellendi. Link veri tabanı yeniden kuruldu; eskisi `canli-eski-1222.sqlite` olarak saklandı.

**2026-12-22:** Kullanıcı site değişikliklerini onayladı. Açık kalanlar: Bandırma mahalle adlarının resmî listeyle doğrulanması, mahalle koordinatları, videonun marka yazısız yeni sürümü (istenirse).

## Site değişiklikleri 2 (2026-12-22) · onay bekleniyor

Yedek: git etiketi `yedek-site-2-oncesi`. Commit'ler: `a9a881c` (çıkış düzeltmesi), `20a75f0`.

- **Çıkış:** gövdesiz POST tünel arkasında 415 alıyordu; istemci artık boş JSON gönderiyor.
- **Mesajlar:**
  - Başlıkta ve mobil menüde "Mesajlar" bağlantısı, okunmamış rozetiyle (yalnız girişte).
  - Konuşmada "<kişi> ile önceki konuşmalar" listesi.
  - "Sohbeti temizle": yalnız kendi görünümünden kaldırır; mesajlar silinmez. Yeni göç `0020_sohbet_temizle` yalnız D test ve link kopyasına uygulandı, gerçek veritabanına uygulanmadı.
- **Favori:** girişsiz tıklayan giriş sayfasına gider.
- **Eşya sahibi profili:** yeni `profil.html?ilan=N` sayfası, `/api/listings/:id/owner` ucuyla.
  - Gösterilenler: ad, foto, seviye, puan, yorum sayısı, yanıt oranı ve süresi (mesajlardan hesaplanır), değerlendirmeler (süzgeçli) ve ilanları.
  - Kullanıcı numarası ya da e-posta yok.
- **Keşfet kartları:** puan ve sahip adı.
- **Demo verisi:** `cli.js demo-yorumlar` geçmiş kiralama, değerlendirme ve mesaj üretir.
  - Gerçek veritabanında çalışmayı reddeder.
  - Ödeme kaydı üretmez; CRM sayıları bu kiralamalarla değişebilir.
- **Harita:** 20 mahallenin koordinatı Türkçe Vikipedi'den alındı.
  - İğne mahalle merkezine konur, ilan numarasına göre ~80 m kaydırılır.
  - Kayıtlı konum 2 ondalık kalır (0002 CHECK).
  - Gizlilik testleri "2 ondalık" yerine "mahalle merkezi" kuralına güncellendi.
- **Video:** yeniden açıldı. Marka yazıları, video üstündeki bir tuvalde ölçülmüş ve zamanla kayan kutularla bulanıklaştırılıyor. Video dosyası değişmedi.
- **Kategoriler:** büyük görselli kart düzeni; ilan sayısı ve başlangıç fiyatı API'den gelir.
- **Güven sayfası:**
  - Güvenlik adımları, projeksiyon örneği ve "İade koşulları ve depozito" yeni modele göre yazıldı.
  - DİKKAT: sistemdeki iade/hasar akışı hâlâ eski kuralla çalışıyor (48 saatlik bildirim penceresi, kısmi depozito tutma yok). Metin ile davranış uyumlu değil; uygulanması ayrı iş.
- **Testler:** `npm test` 404/404. Göç ve gizlilik testleri güncellendi. Gerçek veritabanı SHA aynı, push yok.
- **Link:** veritabanı korunarak güncellendi (0020 + demo-yorumlar). Önceki hâli `canli-yedek-2212b.sqlite`.

## E-posta doğrulama (2026-12-23) · kullanıcı kodun geldiğini doğruladı

Yedek: git etiketi `yedek-eposta-dogrulama-oncesi`.

- **Neden:** kayıt kodu P04'ten beri yalnız `dev_mail_outbox` tablosuna yazılıyordu; Gmail (P15) yalnız destek bildirimine bağlıydı. Ekran yine de "gönderdik" diyordu.
- **Kod:** 6 haneli, 5 dakika, tek kullanımlık, en çok 5 deneme. Yeni göç `0021_eposta_kodu`; yalnız Argon2id özeti saklanır.
- **Gönderim:** `gmailKimlikPostasi`, `.env` içindeki mevcut Gmail hesabıyla. Kayıt ve yeniden gönderme SMTP kabulünü bekler; hata 502/503 ya da e-posta alanı hatası olarak döner.
- **Sınırlar:** adres başına 60 sn ve saatte 5; toplamda günde 300 (bellekte tutulur, sunucu yeniden başlarsa sıfırlanır).
- **Yeniden kayıt:** doğrulanmamış hesapta son yazılan ad ve parola geçerli olur; eski kod geçersizleşir.
- **API değişikliği:** `/api/auth/verify-email` artık `{ email, code }` alır (önce `{ token }`).
- **Ekran:** "Tekrar kod gönder" geri sayımlı; girişte doğrulanmamış hesap için "E-postamı doğrula" bağlantısı.
- **Gerçek gönderim:** Gmail iletiyi kabul etti (202, 1,6 sn). Kutuya ulaştığı ve kodun siteye girildiği kullanıcı tarafından doğrulanmalı.
- 0021 gerçek veritabanına uygulanmadı.

## Parola sıfırlama e-postası (2026-12-23) · onay bekleniyor

Yedek: git etiketi `yedek-sifre-sifirlama-oncesi`.

- 43 karakterlik, 30 dakikalık kod kalktı; doğrulamayla aynı yöntem kullanılıyor: 6 hane, 5 dakika, 5 deneme, Argon2id özeti, SMTP kabulü beklenir.
- Ayrı tablo: göç `0022_sifirlama_kodu`. Doğrulama kodu parola değiştiremez. 0021 ve 0022 gerçek veritabanına uygulanmadı.
- Her iki kod için adres başına günlük sınır 10.
- Parola değişince hesap sahibine bilgi iletisi gider; gitmezse işlem bozulmaz.
- **API değişikliği:** `/api/auth/password-reset/confirm` artık `{ email, code, password }` alır (önce `{ token, password }`).
- Testler 418/418. Gmail deneme iletisini kabul etti; kutuya ulaştığı kullanıcı tarafından doğrulanmalı.

### İletişim sayfası ve KVKK metni (2026-12-23)

- Giriş açıklamaları kaldırıldı; "Bize yaz" bölümüne mailto kartı, altına KVKK Aydınlatma Metni penceresi eklendi.
- E-posta kartı ekibin isteğiyle kaldırıldı; iletişim formdan yürür. KVKK bağlantısı formdaki onay kutusunun üstünde.
- KVKK metninin 8. maddesindeki çalışmayan adres "Taleplerinizi İletişim sayfasındaki formdan iletebilirsiniz." cümlesiyle değişti.

### Kayıtta KVKK okuma ve onay (2026-12-23)

- kayit.html: kutu kapalı başlar; metin sonuna kadar kaydırılıp "Okudum, Devam Et" denince açılır (js/kvkk.js, js/kayit.js).
- POST /api/auth/register: privacyNoticeRead=true ve güncel noticeVersion zorunlu (400 alan hatası / 409 NOTICE_CHANGED). Onay, consents tablosuna privacy_notice olarak sürüm ve zamanla yazılır; yeni göç yok.
- Kaydırma denetimi yalnız arayüzdedir; sunucu onayı ve metin sürümünü denetler. Testler: server/test/kvkk-kayit.test.js (425/425).

### Footer ve yasal metinler (2026-12-23)

- Yeni sayfalar: kvkk.html, gizlilik.html, kosullar.html. Metinlerin tek kaynağı bunlardır; kayıt ve iletişimdeki kopyalar kalktı.
- Ortak footer'da "Yasal" grubu: KVKK, Gizlilik, Koşullar (pencerede açılır, js/yasal.js; eski js/kvkk.js) ve İletişim. JS yoksa bağlantı sayfaya gider. 404 ve 500 sayfalarında da dört bağlantı var; asistan sayfasında footer sohbetin altında görünür.
- KVKK metni korunarak tamamlandı (veri, amaç, hukuki sebep tablosu; hizmet sağlayıcılar; m. 11 hakları). Sürüm: kvkk-2026-12-23-3.
- Metinler taslaktır. Eksik bilgiler ve hukuki kontrol listesi: docs/v2/yasal-metin-eksikleri.md. Testler: server/test/yasal.test.js.

### İletişimde KVKK okuma kutusu ve kurumsal dil (2026-12-23)

- Okuma kutusunun mantığı kayit.js'ten js/yasal.js › BVKvkkOnay'a taşındı; kayıt ve iletişim formu aynı bileşeni kullanır. Kayıt açık rıza değil, metnin okunduğu bilgisidir.
- Bütün sayfalardan (yasal metinler, footer, ana sayfa, Hakkımızda, Güven) "ders projesi" ifadeleri kalktı; ödeme, depozito ve güvencenin aktif olmadığı açıkça yazar. KVKK sürümü: kvkk-2026-12-23-5.
- İletişim adresi bendevar.destek@gmail.com oldu; yasal sayfalardaki "Son güncelleme" satırları kaldırıldı.

## 2026-12-23 · Mesajlar: profil fotoğrafı ve sade sohbet tasarımı

- `mesajlar.html`, `js/mesajlar.js`, `css/v2-sohbet.css`: koyu yeşil başlık, ilan şeridi, balon yanında fotoğraf, yuvarlak gönder düğmesi; bildir/temizle/engelle üç nokta menüsünde.
- `GET /api/conversations/:id/avatar`: karşı tarafın fotoğrafı, yalnız konuşmanın iki tarafına.
- `server/db/demo-avatar.js`: dört demo üyeye (Deniz, Ece, Mert, Selin) fotoğraf; gerçek üyeye dokunmaz.
- Çevrimiçi (son iki dakikada kullanılan açık oturum) ve okundu işareti (`conversation_reads`).
- Teklif: göç 0023, `server/routes/teklif.js`. Kabul edilen teklif bekleyen talebi günceller ya da yeni talep açar; onay, ödeme ve %10 komisyon aynıdır. Göç 0023 asıl geliştirme veri tabanına UYGULANMADI.

## 2026-12-23 · Keşfet: 36 demo ilan, 9 kategori

- Kaynak `server/db/kesfet36/ilanlar.json`, görseller `assets/images/kesfet/`. Aktarım: `DATABASE_PATH=… node server/db/demo-kesfet36.js` (demoId ile tekrar güvenli; `db:seed` ve `db:reset` de çağırır).
- Göç 0024: `demo_catalog_items` (demoId, sıra, arama kelimeleri) ve `listing_explore_hidden`. Eski 27 demo ilan silinmedi, durumları değişmedi; yalnız Keşfet, harita ve benzer ilanlarda çıkmaz.
- Önceki kategoriler veri tabanında durur; `server/lib/kesfet-kategori.js` onları dokuz kategoriye eşler, gerçek ilanlar yeni süzgeçlerde bulunur.
- Kaynakta olmayan depozito, kondisyon ve süre örnek değerdir: depozitosuz, "İyi", 1–30 gün. Yapay puan ve yorum yoktur.
- Test: `server/test/kesfet36.test.js`. Göç 0024 asıl geliştirme veri tabanına UYGULANMADI.

# Kapsamlı fonksiyonel iyileştirme (2026-12-25) · dal `v3/fonksiyonel-iyilestirme`

Kaldığı yerden sürdürmek için: aşağıdaki aşama başlıklarında durum, dosyalar, testler ve bekleyenler yazılıdır. Durumlar: Tamamlandı / Devam ediyor / Test ediliyor / Teknik nedenle bekliyor / Tamamlanamadı.
Testler: `npm test` (Windows PowerShell'de `npm.cmd test`). Yeni göçler 0041'den başlar; 0026–0039 Güvence çalışması için ayrılmıştır.

## Aşama A · Analiz, yedek ve plan — Tamamlandı

- **Yapılan:** Klasör ve veri tabanı yedeği (`BendeVar-A-yedek-2026-12-25-fonksiyonel-oncesi`), ayrı dal, başlangıç commit'i `7854f00`, paylaşım sürümündeki tasarımın asıl projeye alınması `e16b810`. Başlangıç testi 551/551.
- **Bulgular:** "Bugün müsait" yalnız ilk 12 ilana ve ilk boş güne bakıyordu; en az gün kuralını ve kiralama sınırı için gereken onaylı değeri hesaba katmıyordu. Galeri konseptleri sabit ilan numaralarına bağlıydı. İlandaki parça listesi açıklamanın bir paragrafı; teslim listesi onu zaten okuyor. Gerçek bir görüntü tanıma bağlantısı yok.
- **Plan ve kararlar:**
  - B: tek ortak servis (`server/lib/secki.js`) kiralanabilirliği hesaplar; ana sayfa, galeri ve kampanyalar aynı sonucu kullanır.
  - C: çoklu kiralama altyapısı yok; galeri bir kiralama planı kurar, her ilanın talebi kendi sayfasından gider. Her ilan tek eşyadır; adet artınca farklı bir ilan eklenir.
  - D: beş kampanya, tarihleri veri tabanında; indirim yok, sezon seçkisi.
  - E: bulanıklık, tekrar ve düzenleme izi sunucuda `sharp` ile yerel hesaplanır; ekipmanı "Doğrulandı" yapan tek yol ekip incelemesidir. Fotoğraf dışarı gönderilmez.
  - F: öneriler yalnız yayındaki ilanlardan ve onaylı değerlerden hesaplanır; ilan ücreti ile gerçekleşen kiralama ayrı gösterilir.
- **Bekleyen:** yok. **Sonraki:** B.

## Aşama B · Bugün müsait, Misyon ve Vizyon, temalar — Tamamlandı

- **Yapılan:** "Bugün müsait" yeniden tasarlandı: bir büyük fotoğraf, yanında dört satır; günlük ücret, semt, sahip adı, varsa puan ya da doğrulanmış e-posta, yedi günlük doluluk çubuğu ve "… kadar boş" cümlesi. Telefonda da görünür (önce yalnız masaüstündeydi). Hakkımızda'daki Misyon ve Vizyon koyu bantta iki cümle oldu; değerler tek satırlık beş ilkeye indi (ekonomik erişilebilirlik eklendi). Tema seçicinin açık görünümdeki yazı karşıtlığı 4,22'den 4,5 üstüne çıktı.
- **Dosyalar:** yeni `server/lib/secki.js`, `server/routes/vitrin.js`, `server/test/vitrin.test.js`; değişen `server/app.js`, `index.html`, `js/ana-vitrin.js`, `css/v2-masaustu.css`, `hakkimizda.html`, `css/v2-sayfa.css`, `css/v2-kapi.css`, `css/v2-tema.css`.
- **Karar:** "Bugün müsait" = yayında + sahibi etkin + bugünden başlayarak en kısa süre kadar boş + kiralama sınırı açıksa değeri onaylı + kişinin kendi ilanı değil. Uygun ilan yoksa bölüm gizlenir.
- **Veri kaynağı:** `listings`, `rentals`, `availability_blocks`, `listing_values`, `reviews`, `users.email_verified_at`.
- **Test:** 557/557. Tarayıcıda 1440 ve 390 pikselde taşma ve konsol hatası yok. 24 sayfa ve açılır pencereler iki temada otomatik karşıtlık ölçümünden geçti (fotoğraf üstündeki yazılar bu ölçümün dışında). Sistem teması OS değişince yenilemeden değişti; seçim yenilemede ve çıkışta kaldı.
- **Sorun ve çözüm:** yok. **Bekleyen:** yok. **Sonraki:** C.

## Aşama C · Galeriden kiralama planı — Tamamlandı

- **Yapılan:** Galerinin fotoğraf yığınından sonra "Fotoğraftakini sen kur" bölümü: altı plan (bahçe sineması, deniz kenarında kamp, ev tadilatı, doğum günü, bahçe düzenleme, fotoğraf çekimi). Her ihtiyaç için uygun ilan sayısı ve ücret aralığı, karşılaştırıp değiştirme, adet, gün seçimi, boş/dolu bilgisi, sahibin güven bilgisi. Günlük ücret, süre, kiralama bedeli, varsa hizmet bedeli, ödenecek toplam ve depozito ayrı satırlarda; her değişiklikte yeniden hesaplanır. Fotoğraflardaki "… planla" düğmeleri bu bölümü açar. Eski fotoğraflar, sahneler ve yığın hareketi değişmedi; ana sayfadaki plan yerinde.
- **Dosyalar:** yeni `server/lib/konsept.js`, `js/galeri-plan.js`, `server/test/konsept.test.js`; değişen `server/routes/vitrin.js`, `server/lib/secki.js`, `galeri.html`, `css/v2-galeri.css`, `js/gallery.js`.
- **Uçlar:** `GET /api/konseptler`, `/api/konseptler/:slug`, `/api/plan/hesap` (hiçbiri kayıt yazmaz).
- **Kararlar:** Toplam, ilan sayfasındaki fiyat hesabıyla aynı işlevden gelir. Her ilan tek eşya olduğu için adet = aynı ihtiyaca uyan farklı ilan sayısı. Tek ilanda ücret aralığı verilmez. Toplu rezervasyon altyapısı olmadığından plan gün tutmaz; talep her ilanın sayfasından günleri dolu olarak gönderilir.
- **Test:** 6 yeni test; tarayıcıda plan seçme, gün değiştirme, adet, seçenek değiştirme, sayfaya dönünce hatırlama, hatalı gün ve ilan sayfasına geçiş denendi. 1440 ve 390 pikselde taşma yok, iki temada karşıtlık temiz.
- **Sorun ve çözüm:** "sup" araması "süpürge" ile eşleşiyordu; üç harfli sözler artık aynen aranıyor. Var olan bir test sayfada "konsept" sözünü yasakladığı için test değil, sayfadaki adlar değiştirildi.
- **Sınır:** Yayında çim biçme, budama, merdiven, perde ve süsleme ilanı yok; sayfa bunu açıkça yazar.
- **Sonraki:** D.

## Aşama D · Beş mevsim kampanyası — Tamamlandı

- **Yapılan:** `kampanyalar.html`: Yeni Yıla Hazır Ol, Bayramda Evler Hazır, Bahçene Bahar Gelsin, Mezuniyet Anı Senin, Doğaya Kaçış. Her birinin dönemi, durumu (sürüyor / yaklaşan / dönemi geçti) ve eşya grupları var; ilanlar gerçek ilan sayfasına gider. Süren kampanya ana sayfada "Bugün müsait"in altında ve Keşfet girişinde tek satırla görünür. Dönem ve açık/kapalı, CRM › Pazarlama › Mevsim ekranından değişir (pazarlama yazar, yönetici okur).
- **Dosyalar:** yeni `server/lib/sezon.js`, `server/routes/sezon.js`, `server/db/migrations/0041_mevsim_kampanyalari.*`, `server/test/sezon.test.js`, `kampanyalar.html`, `js/mevsim.js`, `css/v2-mevsim.css`; değişen `server/app.js`, `server/lib/yayin.js`, `js/crm-analitik.js`, `js/crm-sistem.js`, `js/yonetim-kayitlar.js`, `js/etkilesim.js`, `index.html`, `urunler.html`, `css/v2-masaustu.css`, `css/v2-arama.css` ve göç/sayfa sayan testler.
- **Kararlar:** Kampanya indirim yapmaz; fiyat alanı hiç yoktur. Tabloda yalnız beş ad kabul edilir (CHECK). Süren kampanyada bugünün, yaklaşanda ilk günün takvimi okunur. CRM'deki ileti kampanyalarına dokunulmadı.
- **Göç:** 0041 yalnız yeni tablo ekler; uygulanmamışsa site çalışır, uçlar açılmaz. Gerçek veri tabanına G aşamasında, yedekten sonra uygulanacak.
- **Tarih kaynağı:** Ramazan Bayramı 9–11 Mart 2027 (Diyanet takvimini aktaran haberler, 2026-12-25'te bakıldı). Öteki dönemler ekipçe değiştirilebilir başlangıç önerisidir.
- **Test:** 5 yeni test. CRM'de dönem değiştirme tarayıcıda denendi. 1440 ve 390 pikselde taşma yok, iki temada karşıtlık temiz.
- **Sorun ve çözüm:** Keşfet girişindeki bağlantı açık temada zeminle aynı renkteydi; düzeltildi.
- **Sınır:** Aydınlatma, misafir ağırlama, çim biçme ve bahçe bakımı için yayında ilan yok; sayfa bunu yazar.
- **Sonraki:** E.

## Aşama E · Fotoğraf ve ekipman doğrulaması — Tamamlandı (görsel tanıma: Teknik nedenle bekliyor)

- **Yapılan:**
  - İlan verme 2. adım: her parça, göründüğü fotoğrafla eşleştirilir. Kategoriye göre zorunlu parçalar (`server/lib/ekipman.js` › ZORUNLU) listede yoksa sorulur: "Listeye ekle" ya da "Pakette yok".
  - Dört durum: Doğrulandı, Henüz doğrulanamadı, Ek fotoğraf gerekli, Beyan ile görsel arasında uyumsuzluk bulunuyor. "Doğrulandı" yalnız ekip kararıyla olur; fotoğraf, adet, başlık, marka, model ya da kategori değişince düşer.
  - Zorunlu parçaların hepsi doğrulanmadan ilan doğrulanmış sayılmaz.
  - Sunucuda ölçülen uyarılar: bulanıklık, aynı kare, dosyadaki düzenleme programı izi, başlık ile kategori uyumu; ekibe ayrıca başka ilandaki benzer kare. Hiçbiri ilanı engellemez, sahtelik kararı değildir.
  - CRM › Eşya ve ilanlar: bekleyenler listesi ve ilan panelinde parça kararı. Kimse kendi ilanına karar veremez.
  - Kiralama sayfası: "Beyan ve kanıt" tablosu ve bildirilen eksik parça için kayıtta ne olduğu. Güvenlik Merkezi'ne açıklama eklendi.
- **Dosyalar:** yeni `server/lib/ekipman.js`, `server/lib/foto-denetim.js`, `server/routes/ekipman.js`, `server/db/migrations/0042_ekipman_ve_oneri.*`, `server/test/ekipman.test.js`, `js/ilan-ekipman.js`, `css/v2-ekipman.css`; değişen `server/routes/{owner,ilan,rentals,yonetim}.js`, `server/app.js`, `kirala.html`, `ilan.html`, `kiralama.html`, `guven.html`, `js/{ilan-icerik,ilan-sihirbaz,ilan,kiralama,hesap,crm-kira,crm-sistem,yonetim-kayitlar}.js`.
- **Kararlar:** Kiracı uyumsuzluğu değil yalnız "henüz doğrulanamadı" görür; ekip notu ilan sahibine gider. Asıl fotoğrafa dokunulmaz. Bulanıklık eşiği sitedeki 108 fotoğrafla ayarlandı (asılların en düşüğü 33, belirgin bulanıkların ortancası 14, eşik 20).
- **Eksik entegrasyon:** Fotoğraftaki eşyayı tanıyan bir servis bağlı değildir. Ücretli servis ya da fotoğrafın dışarı gönderilmesi gerekeceği için yapılmadı; fotoğrafa insan bakar. Marka/modelin fotoğraftan okunması da yoktur.
- **Göç:** 0042 yalnız yeni tablo ve tetikleyici ekler; uygulanmamışsa site bu özellik olmadan çalışır.
- **Test:** 9 yeni test; bütün testler 577/577. İlan verme, CRM kararı, ilan sayfası ve kiralama tablosu tarayıcıda denendi; 390 pikselde taşma yok, iki temada karşıtlık temiz.
- **Sorun ve çözüm:** Fotoğraf seçince klavye odağı kayboluyordu; aynı satıra döndürüldü.
- **Sınır:** Bu özellikten önce yüklenen fotoğraflarda ölçüm yoktur; uyarı çıkmaz.
- **Sonraki:** F.

## Aşama F · Ücret ve depozito önerisi — Tamamlandı

- **Yapılan:** İlan verme 3. adımda Hızlı Kiralama / Dengeli Fiyat / Premium Fiyat ve Düşük Depozito / Dengeli Depozito / Yüksek Güvence. Benzer ilan aralığı, ilan sayısı, veri yeterliliği, güven düzeyi, gerekçe, kullanılan ilanların bağlantısı ve ayda 5/10/15 gün için brüt, hizmet bedeli, net tablosu. İlk adıma isteğe bağlı "Eşya kaç yaşında?" eklendi.
- **Dosyalar:** yeni `server/lib/oneri.js`, `js/ilan-oneri.js`, `server/test/oneri.test.js`, `yerel-demo/ornek-fiyat.mjs`; değişen `server/routes/owner.js` (POST `/api/owner/listings/:id/suggestions`, `ageBand`), `js/ilan-sihirbaz.js`, `kirala.html`, `css/v2-ekipman.css`, `css/v2-tema.css`, `css/v2-hesap.css`, `yerel-demo/demo.mjs`, `yerel-demo/YONERGE.md`. Yaş aralığı 0042 içindeki `listing_details` tablosunda.
- **Ücret kuralı:** Aynı Keşfet kategorisi ve (aynı marka+model ya da başlıkta ortak ayırt edici söz). Yeterli ilan kalıyorsa durum, yaş ve ilçeyle daraltılır. Çeyrekler, 5 TL yuvarlama. En az 3 ilan; yoksa değeri onaylı en az 4 ilanın ücret/değer oranı; o da yoksa öneri yok, yalnız kategorinin aralığı bilgi olarak görünür. Güven: 3–5 Sınırlı, 6–14 Orta, 15+ Yüksek; en pahalı ilan en ucuzun dört katını geçerse bir düşer.
- **Depozito kuralı:** Eşya değerinin %10/%20/%35'i; hassas elektronikte (fotoğraf-video, oyun-sinema) %15/%25/%40; 14 günden uzun kiralanabilen ilanda 5 puan fazlası. Tavan: değerin yarısı ve 1.000.000 TL. Bu oranlar ekip kuralıdır, istatistik değildir; ekranda böyle yazar. **Ekibin onayı gerekir.**
- **Veri kaynağı:** Yalnız bu veri tabanı. Dış piyasa verisi yok. Tamamlanan kiralamalar ilan ücretine karıştırılmaz ve 5'ten azsa, talep 10'dan azsa, hasar kaydı 10 kiralamadan azsa gösterilmez.
- **Test:** 7 yeni test. Masaüstü ve telefonda denendi: öneri var, öneri yok, değer yazınca depozito, "Kullan", değeri aşan depozito uyarısı. İki temada karşıtlık temiz.
- **Sorun ve çözüm:** Seçili durum kartındaki küçük yazı açık temada 4,26:1 karşıtlıktaydı; düzeltildi (önceden vardı).
- **Sınır:** Katalogdaki 36 ilanın hepsi farklı eşya olduğu için ücret önerisi çoğunda çıkmaz. Sunum için isteğe bağlı örnek: `node yerel-demo/demo.mjs 8767 fiyat`. Sezonluk talep için geçmiş yetmediğinden mevsim hesaba katılmaz.
- **Sonraki:** G.

## Aşama G · Genel test ve yayın hazırlığı — Tamamlandı

- **Otomatik test:** 584 testin 584'ü geçti (son kod üzerinde).
- **Sayfa taraması:** 56 sayfa/ekran açılışı (site 1440 ve 390 piksel, üye sayfaları, CRM 1440). Konsol hatası, başarısız istek ve yatay taşma yok. CRM telefon genişliğinde taranmadı. Harita parçaları denemede bilerek kapalıydı.
- **Tema:** 12 site sayfası, 10 CRM ekranı ve ilan verme adımları açık ve koyu temada karşıtlık için tarandı; temiz. "Sistem" seçeneği B aşamasında denendi. CRM mevsim ekranının yalnız açık teması ölçüldü.
- **Hız (bu bilgisayar, yerel):** Beş sayfada en büyük içerik 0,8 saniyenin altında; yeni uçların ortancası 5–19 ms. Bu sayılar internet bağlantısını temsil etmez.
- **Düzeltilen:** Veri gelirken sayfanın kayması (kampanyalar 0,68 → 0,01'in altı; Keşfet telefon 0,32 → 0; ana sayfa 0,14–0,28 → 0,05). Dosyalar: `css/v2-mevsim.css`, `css/v2-arama.css`, `css/v2-masaustu.css`, `js/ana-vitrin.js`. Tasarım ve punto değişmedi.
- **Güvenlik taraması:** Yeni kodda innerHTML, eval, satır içi betik ya da stil, dış istek, gizli anahtar ve birleştirilmiş SQL bulunmadı. Yeni paket yok.
- **Veritabanı:** 0041 ve 0042 önce yedeğin kopyasında denendi: eski 83 tablodan yalnız `schema_migrations` değişti, bütünlük tamam, geri alma çalıştı. Sonra yedek alınıp yerel geliştirme veritabanına uygulandı. Geri almak için: `npm run db:rollback -- 2` (yeni dört tablonun kaydı silinir).
- **Bekleyen:** Fotoğraftan otomatik eşya tanıma (dış hizmet ve izin gerekir). Depozito oranlarına ekip onayı. Gerçek telefonda ve ekran okuyucuyla deneme yapılmadı. Uzak depoya gönderilmedi.

## Hizmet bağlantıları ve ElevenLabs sesli okuma (2026-12-26) — Kod tamamlandı, ElevenLabs anahtarı bekleniyor

- **Yapılan:** Asistanın yanıtını ElevenLabs sesiyle okuma. Anahtar yalnız sunucuda; tarayıcı metin değil, asistanın verdiği yanıtın numarasını gönderir. Kişisel bilgi ayıklanır, günlük karakter sınırı vardır, hata ya da kota bitince cihazın kendi Türkçe sesine dönülür. Sesli okuma varsayılan kapalıdır. Gizlilik ve KVKK metinlerine ElevenLabs eklendi.
- **Örnek siteyi gerçek hizmetlere bağlama:** `node yerel-demo/demo.mjs 8767 bagli` (Gmail, Gemini, ElevenLabs, Google ile giriş). Google Cloud'da dönüş adresi kayıtlı değilse Google "redirect_uri_mismatch" verir; 2026-12-26'da hiçbir adresin kayıtlı olmadığı görüldü.
- **Dosyalar:** yeni `ai-app/src/seslendirme.js`, `server/test/seslendirme.test.js`, `yerel-demo/baglanti.mjs`, `yerel-demo/ses-anahtari.mjs`; değişen `server/config.js`, `server/app.js`, `server/routes/asistan.js`, `js/asistan.js`, `yerel-demo/demo.mjs`, `yerel-demo/YONERGE.md`, `.env.example`, `gizlilik.html`, `kvkk.html`, `server/test/helpers.js`.
- **Test:** 591/591. Gmail girişi (ileti göndermeden) ve Gemini tek kısa istekle denendi. Ses, sahte seslendiriciyle gerçek tarayıcıda 1440 ve 390 pikselde denendi. **Gerçek ElevenLabs sesi denenmedi:** anahtar yok.
- **Not:** ElevenLabs'in hazır "Default" sesleri 31 Aralık 2026'da kaldırılıyor; bu yüzden ses numarası koda yazılmadı.
- **Gemini gecikmesi:** Asıl model yoğun saatte 11–34 sn sürüyor ya da 503 dönüyordu; 12 sn içinde yanıt gelmezse ya da yoğunsa 3 dakika yedek modelle sürülür (önce yalnız kota bitince).

## CRM panosu siteye bağlandı (2026-12-26) — Tamamlandı

- **Yapılan:** `prototypes/crm-pano/BendeVar-Pano.html` taslağının tasarımı, grafikleri, filtreleri ve etkileşimleri `/crm/` ana ekranı oldu. Taslak dosyası değiştirilmedi. Veri gömülü değil, `/api/crm/desk` ucundan gelir. Eski ekran bütün işlevleriyle `/crm/yonetim` adresinde; pazarlama rolü doğrudan oraya gider.
- **Kaynaklar:** Web kayıtları ve ders verisi üstteki düğmeyle ayrı ayrı açılır, hiçbir yerde toplanmaz. Ders verisi sunucuda salt okunur: talep denemeleri ile kiralama ve talep notları yalnız tarayıcıda durur.
- **Kalıcı kaydedilen:** müşteri ekleme, müşteri notu (iki kaynakta); kiralama ve talep notu, talep sorumlusu/durumu/önceliği, iletişim mesajı (web); ortak iş listesi (0043, `crm_work_items`); kampanya kaydı (yalnız pazarlama rolü yazar, gönderim yok). Kayıtlı grafikler tarayıcıda kalır.
- **Dosyalar:** yeni `crm/pano.html`, `css/crm-pano.css`, `js/crm-pano.js`, `server/routes/crm-pano.js`, `server/test/crm-pano.test.js`, 0043 göçü.
- **Test:** Ders verisi taslaktaki veriyle alan alan karşılaştırıldı; ad ve başlık ekleri ile "hedef yaklaşıyor" ayrımı dışında aynı. Tarayıcıda 9 ekranda 554 düğme/grafik tıklaması, 1440 ve 390 piksel, iki kaynak, üç rol: hata ve taşma yok. Otomatik testler 597/597. Gerçek telefonda denenmedi.
- **Not:** Yerel geliştirme veritabanına 0043 uygulanmadı; `npm start` öncesi `npm run db:migrate` gerekir.

## CRM'de web ve ders verisi birleşti (2026-12-26) — Tamamlandı

- **Yapılan:** Pano (`/crm/`) ve ayrıntılı yönetim (`/crm/yonetim`) bütün kayıtları tek listede ve tek toplamda gösterir; kaynak düğmesi, süzgeci ve etiketi kalktı. Ekip isteğiyle, önceki "hiçbir yerde toplanmaz" kuralının yerine geçer.
- **Nasıl:** Kayıtlar veritabanında taşınmadı. Uçlar `source=all` değerini kabul eder; ders verisinin kiralama, talep ve ilan numarasına çakışmasın diye 1.000.000.000 eklenir (`DERS_NO`). `source` verilmezse eskisi gibi web kayıtları gelir. Göç yok.
- **Sınır:** Ders verisi sunucuda salt okunur; onun taleplerinde ve kiralama notlarında yapılan değişiklik yalnız tarayıcıda durur. Ödeme, depozito ve mutabakat yalnız site kiralamalarındadır. Kaynak ayrımı Sistem yönetimi ekranında ve veri kümesi bilgisinde durur.
- **Test:** 599/599. Tarayıcıda iki ekran, 1440 ve 390 piksel (yönetici), operasyon ve pazarlama rolleri 1440: hata ve taşma yok; iki ekranın son 30 günlük kiralama ve net tutarı aynı. Gerçek telefonda denenmedi.

## Fonksiyonel hata düzeltmeleri ve veri tutarlılığı (2026-12-26) — Tamamlandı

- **Sadakat ve kişiler:** Kart, ilan, galeri planı ve profilde sahibin sadakat puanı aynı hesaptan (`server/lib/sadakat.js`) okunur. Yorumcunun adı ve resmi, herkese açık profiline gider; e-posta, telefon ve adres dönmez.
- **Tarihler:** Bütün örnek kayıtlar aynı sabit günle (1 Aralık 2026) üretiliyordu. `server/db/demo-tarih.js` yalnız örnek hesap ve ilanları yayar, `server/db/demo-avatar.js` resmi olmayan örnek hesaplara resim ekler. Gerçek kayıtlara dokunmaz.
- **Konum, mikrofon, favori:** Konum tek kayıttan (`window.BVKonum`) okunur. Mikrofonlar tek dinleyiciyi (`BVE.sesDinle`) kullanır. Favori isteği gövdesiz gittiği için paylaşım linkinde 415 dönüyordu; JSON gövdeyle gider.
- **Galeri:** Kiralanabilir eşyaların adı, fotoğrafı, ücreti ve linki yayındaki ilandan gelir (`GET /api/galeri/esyalar`, `/api/konseptler`); uygun ilan yoksa sayfa bunu söyler. Büyük sahne fotoğrafları konsept görseli olarak kaldı.
- **Panel:** Bütün uçlar aynı ilanın aynı fotoğraf sırasını kullanıyordu. Fark, panelde görünen eski örnek ilanların Keşfet'ten gizlenmiş olmasındandı; panel artık "Keşfet'te listelenmiyor" yazar (`inExplore`).
- **İlan verme:** Kapak fotoğrafı yeterlidir, ek fotoğraf isteğe bağlıdır. Fotoğrafı olmayan parça "Henüz doğrulanamadı" görünür. Kapalı aralık metinleri değişti.
- **Test:** 606/606. Tarayıcıda 1440 ve 390 piksel. **Denenmedi:** gerçek konuşmayla ses tanıma, gerçek telefon, Safari.
- **Sınır:** Hizmet bölgesi Bandırma'dır; Erdek yazılabilir ama bölge listesinde yoktur. Mesajlaşmada sesli mesaj özelliği yoktur.

## Site ve CRM kiralama bağlantısı (2026-12-26) — Tamamlandı

- **Yapılan:** Kiralama formu kiralayanın ad soyadını, e-postasını, eşya sahibini, tarihleri ve toplamı gösterir; kayıt `POST /api/rentals` ile veritabanına yazılır. CRM'in Kiralamalar bölümü (`/crm/` ve `/crm/yonetim`) aynı satırı görsel, e-posta, toplam ve durumuyla gösterir.
- **Yedi aşama:** Yeni Talep, Onay Bekliyor, Onaylandı, Devam Ediyor, İade Bekliyor, Tamamlandı, İptal Edildi. Ayrı bir durum alanı değildir; `rentals.status` ile 0044'ün iki işaretinden hesaplanır (`server/lib/kiralama-akis.js` › `asama`). KPI ve grafikler eski durumla çalışmaya devam eder.
- **Durum değiştirme:** `POST /api/crm/rentals/:id/status`. Onay, teslim ve iadeyi taraflar adına yalnız yönetici kaydeder; ödenmemiş, günü gelmemiş ya da depozitosu bloke edilmemiş kiralama başlatılamaz. Her değişiklik geçmişe, denetim kaydına ve taraflara bildirim olarak yazılır.
- **Yenileme:** Kullanıcının kiralama, talepler, ilan ve panel sayfaları 15 saniyede bir, CRM 20 saniyede bir değişikliği sorar.
- **Örnek kayıtlar:** Pano Kiralamalar listesi "Siteden gelenler" ile açılır; örnek kayıtlar "Tüm kayıtlar" seçilince görünür ve değiştirilemez.
- **Göç:** 0044 (`renter_full_name`, `review_started_at`, `return_requested_at`). `npm start` öncesi `npm run db:migrate` gerekir; uygulanmadan da sunucu açılır.
- **Test:** 614/614. Tarayıcıda 1440 ve 390 piksel, uçtan uca bütün aşamalar. **Denenmedi:** gerçek telefon, Safari, gerçek ödeme (ödeme TEST simülasyonudur).

## Site ve CRM destek bağlantısı (2026-12-26) — Tamamlandı

- **Yapılan:** `destek.html` ve giriş yapılmış `iletisim.html` formu aynı destek kaydını açar (`POST /api/support/tickets`): ad soyad, e-posta (hesaptan), kategori, konu, açıklama, varsa kiralama numarası. Hesapsız gönderim `POST /api/contact` ile kaydedilir. İkisi de CRM › Destek'te tek listede görünür.
- **CRM:** `GET/PATCH /api/crm/support/inbox…` ve `POST …/replies`. Talep no, ad, e-posta, kategori, konu, açıklama, tarih, öncelik, durum; yanıt, öncelik, durum ve sorumlu değiştirilir. Yalnız operasyon ve yönetici.
- **Altı durum:** Yeni, İnceleniyor, Yanıt Bekliyor, Kullanıcıdan Bilgi Bekleniyor, Çözüldü, Kapatıldı. Ayrı alan değildir; `server/lib/destek-durum.js` mevcut durumdan hesaplar. Kapatılan talep yeniden açılmaz.
- **Yanıt e-postası:** `server/lib/yanit-postasi.js`. Hesaplı kullanıcıya metinsiz haber ve bağlantı, hesapsız gönderene yanıtın kendisi gider. Doğrulanmamış, bildirimi kapalı ve `.test` adreslere gönderilmez; sonuç CRM'de yazar.
- **Göç:** 0045. `npm start` öncesi `npm run db:migrate` gerekir; uygulanmadan da sunucu açılır.
- **Test:** 622/622. Tarayıcıda 1440 ve 390 piksel, iki CRM ekranı, hesaplı ve hesapsız form. **Denenmedi:** gerçek bir kutuya yanıt e-postası, gerçek telefon, Safari.

## Site ve CRM müşteri kaydı bağlantısı (2026-12-27) — Tamamlandı

Müşteri kaydı zaten hesapla aynı anda, veri tabanı tetikleyicisiyle (`users_crm_kaydi`, 0013) açılıyordu; bağ (`crm_customers.user_id`) tekil ve kalıcıdır. Eksik olan bilgiler ve ekranlar tamamlandı.

- **Göç 0046:** `users.signup_method` (email / google). Eski hesaplar `auth.register_google` denetim kaydından tanınır; müşteri kayıtlarına dokunulmaz.
- **API:** `/api/crm/customers` ve `/:id` artık e-posta, telefon (hep boş), kayıt yöntemi, Aktif / Pasif ve nedeni, toplam kiralama, son işlem, işlem dökümü verir; `account`, `signup`, `hasAccount` süzgeçleri; ayrıntıda `registration` (kayıt geçmişi).
- **Pano:** Müşteri listesi sunucudan sayfalı okunur; varsayılan görünüm siteye kaydolanlardır. Müşteri kartında hesap bilgileri, işlemler, kayıt, kiralama ve destek geçmişi, hareketler vardır. Ayrıntılı ekrana aynı alanlar eklendi.
- **Telefon toplanmaz:** Yayındaki aydınlatma metni "Telefon numarası … istenmez" der. Alan "Kayıtlı değil" görünür; toplanacaksa önce metin ve form için karar gerekir.
- **Pasif:** e-postası doğrulanmamış, askıya alınmış ya da kaydı kapalı hesap. Ekip hesapları müşteri sayılmaz.
- **Test:** `server/test/musteri-crm.test.js`. Google kaydı sahte Google yanıtıyla denendi.

## Site ve CRM: 13 maddelik güncelleme (2026-12-27)

- **İlan onayı:** yeni ilan "Onay Bekliyor" olur, karar CRM > Eşya ve ilanlar'da verilir (onay, düzeltme, ret; gerekçe, tarih ve yönetici kaydedilir). "Düzeltme Bekliyor" ayrı sütun değil: `rejected` + son olayın kodu `changes_requested`. Migration yok. Onaylı ilanın sonraki düzenlemesi yalnız metin kuralına takılırsa yeniden incelenir.
- **Giriş:** yönetici ve operasyon CRM'ye, üye siteye gider. `/crm` sayfaları da sunucuda role bakar (girişsiz: giriş ekranı, üye: 403).
- **Keşfet sırası:** konum yokken favori sayısı; konum varken seçilen mahalle, sonra uzaklık. Elle seçilen sıra geçerlidir. Yazım farkı kabul edilir.
- **Profil:** genel ortalama, mesaj bağı, konuşmadan profile geçiş (`GET /api/conversations/:id/profile`, yalnız taraflar). Kullanıcı numarası adreste açılmaz.
- **Uygunsuz içerik:** `server/lib/uygunsuz.js`, yorum yazma ve düzenlemede 422 `CONTENT_NOT_ALLOWED`. Kusursuz değildir; "Bildir" ve ekip incelemesi sürer.
- **Bildirim sayacı:** ekranda gösterilen bildirimler sunucuda okundu olur; listede olmayanlar okunmamış kalır.
- **Asistan sesi:** her yanıtta "Dinle / Durdur". ElevenLabs anahtarı yok; bağlantı yalnız sahte servisle denendi.
- **Misyon ve vizyon:** eş ağırlıkta iki sütun. **Koyu tema:** kendi mesaj balonu okunur oldu.
- **Yapılamayan:** ek fotoğrafı olmayan gerçek üye ilanlarına (linkte 64, 65, 69, 71) fotoğraf eklenmedi.
- Testler: 649/649. Tarayıcı: geçici veriyle masaüstü ve 390 piksel.
