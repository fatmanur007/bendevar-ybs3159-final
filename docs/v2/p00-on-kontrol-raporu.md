# BendeVar 2.0 — P00 Ön Kontrol Raporu

**Tarih:** 2026-12-07
**Kapsam:** Master belge (`BendeVar_2.0_Claude_Prompt_Paketi.md`) § P00. Site dosyalarında değişiklik yapılmadı.
**Test ortamı:** `python -m http.server 8765 --bind 127.0.0.1`, Chrome DevTools MCP v1.15.0 (izole profil, yalnız localhost izinli, kullanım istatistiği kapalı). Chromium tek motor.

## 0. Ortam doğrulaması

| Kontrol | Sonuç |
|---|---|
| Proje klasörü | `Desktop\BendeVars`, master belge kökte. P00 sırasında git yoktu. |
| Skill'ler (21) | Kullanıcı: animate, design-dna, emil-design-eng, gsap-core, gsap-performance, gsap-plugins, gsap-scrolltrigger, gsap-timeline, review-animations (yalnız kullanıcı çağırabilir), web-design-guidelines. Eklenti: frontend-design, modern-web-guidance (2), ui-ux-pro-max (7), nateherk-design:scroll-craft. P00'da hiçbiri çağrılmadı. |
| Chrome DevTools MCP | Çalışıyor. |
| Yan etkiler | Google Fonts engellendi → görüntüler Arial yedek fontuyla. İzin listesi açıkken ağ kısıtlama emülasyonu desteklenmiyor (yalnız CPU kısıtlandı). Yapılandırma değiştirilmedi. |

## 1. Dosya envanteri

| Grup | Dosyalar | Doğrulanan biçim / boyut |
|---|---|---|
| Sayfalar | index, hakkimizda, urunler, galeri, iletisim, kirala (.html) | hakkimizda/iletisim yalnız `page-intro` |
| CSS | `tokens.css` (302 satır), `style.css` (2494 satır) | |
| JS | script, urun-data, urunler, gallery, validation | ~1220 satır |
| Belgeler | `design-system.md`, `design-dna.json`, `quality-audit.md`, `README.md` | |
| Ürün g01–g09 | `assets/images/urunler/` | WebP 1600×1200, 124–191 KB |
| Galeri gal01–gal06 | `assets/images/galeri/` | WebP 1600×1200, 196–249 KB |
| Hikâye | `hikaye.webp` | WebP 1080×1350, 241 KB |
| Hero | `hero-desktop.webp` / `-1600.webp` / `hero-mobile.webp` | 2400×1350 163 KB · 1600×900 103 KB · 1080×1350 95 KB |
| Video | `hero.webm` / `hero.mp4` / `hero-poster.jpg` | 1920×1080, 10 sn · 1,6 MB / 3,6 MB · JPEG 168 KB |
| Logo | `logo.jpeg`, `logo-header.webp`, `favicon.png` | 1254×1254 JPEG · kayıpsız WebP + alfa 14 KB · PNG 512×512 |
| Diğer | `assets/images/desktop.ini` | Windows sistem dosyası |

## 2. Master belgedeki başlangıç tespitlerinin doğrulanması

| Varsayım | Durum | Kanıt |
|---|---|---|
| index: hero + story, sonraki bölümler boş | Doğru | HTML yorumları |
| hakkimizda / iletisim yalnız giriş | Doğru | 1440px'te belge yüksekliği 1062 / 994 px |
| urunler.js: kategori filtresi + yerel dialog | Doğru | "Teknoloji" → 3 eşya, `aria-pressed`, `role=status` duyurusu |
| validation.js her durumda `preventDefault` | Doğru | Geçerli gönderimde ağ isteği yok; localStorage/sessionStorage/cookie boş |
| `view()` animasyonları ve görünmezlik | Kısmen | Aşağıda |
| Footer yer tutucuları | Doğru | 5 yer tutucu; doğrulanmış tek bilgi Instagram |
| Modal yeniden açılış kaydırması | Hata yok | Aşağıda |
| Görsel/video formatları ve yolları | Doğru | `file` çıktısı ve HTTP 200 |

**`view()` görünürlüğü:** Gerçek kaydırmada galerinin 6 öğesinin tamamı opaklık 1'e ulaşıyor (390px, ön plan sekmesi). `prefers-reduced-motion: reduce` altında animasyon yok, her şey görünür. Ancak **tam sayfa ekran görüntüsünde** ve **arka plan sekmesinde** hikâye metni (opaklık 0) ve galeri görselleri (0–0,84) görünmez/yarı saydam kalıyor (`1440_index_tam.png`, `768_galeri_tam.png`). Neden lazy loading değil, `animation-range: entry` başlangıç durumu. P02'de varsayılan görünürlük kuralı gerekli.

**Ürün dialog'u:** Kaydırma kabı `<dialog>`'un kendisi (`overflow-y: auto`). 390px'te içerik 1153 px / görünür 796 px; sona kaydırıp kapatıp başka ürün açınca `scrollTop = 0`. Açılışta odak "Kapat" (autofocus), Escape → odak tetikleyiciye döner, "Kapat" `position: sticky`. Not: açıkken arka plan kaydırma kilidi yok (`html { overflow: visible }`); mobilde etkisi test edilmedi.

**Diğer etkileşimler:** Galeri lightbox Enter ile açılıyor, → ile 4/6, Escape ile kapanıp odak dönüyor. Mobil menü Enter/Escape, `aria-expanded` senkron, odak düğmeye dönüyor. Hero videosu duraklat/oynat çalışıyor; mobilde ve reduced-motion'da video/poster isteği yok. 30 sayfa×genişlik kombinasyonunda yatay taşma yok. Kırık görsel yok (dialog `<img>`'lerinde `src` yok, bilinen H3). Konsolda JS hatası yok; tek hata engellenen font istekleri.

## 3. Belgedeki eski varsayımlarla mevcut proje arasındaki farklar

1. Kaynak olarak "zip + 7 ekran görüntüsü" anılıyor; proje klasöründe ekran görüntüsü yok. Masaüstünde `BendeVars son`, `BendeVar` klasörleri ve `BendeVars son.zip` de var. Yalnız `BendeVars` incelendi.
2. Fontlar Google Fonts CDN'den yükleniyor (yerel değil): üçüncü taraf isteği, KVKK değerlendirmesi, çevrimdışı/engelli ortamda yedek font.
3. Hero fotoğrafı ve videosu farklı sahneler. Video/posterde yapay zekâ kaynaklı marka izleri: fotoğraf makinesinde "BONY" + α logosu (Sony çağrışımı), matkapta "BendeVar" logosu. Hero fotoğrafındaki sarı-siyah matkap bilinen bir marka görünümünü andırıyor.
4. Video düz `loop` değil; özel "dip-to-dark" döngüsü, `preload="auto"`, masaüstünde ~1,6 MB WebM.
5. "Satın alma, paylaş." mesajı sitede yok.
6. İletişim sayfası "ekibimiz sana dönüş yapsın" diyor ama form/kanal yok; ürün dialog CTA'sı "Kiralama hakkında bilgi al" bu boş sayfaya gidiyor.
7. İlan formunda yalnız başlangıç tarihi var (bitiş/fotoğraf yok); "Diğer" kategorisi katalogda yok; `urunler.html` meta açıklaması olmayan "etkinlik" kategorisini anıyor.
8. Filtre durumu URL'ye yazılmıyor.
9. JS kapalıyken (kod incelemesi, tarayıcıda test edilmedi): katalog yalnız `<noscript>` uyarısı; galeri görünür ama lightbox yok; form düğmesi pasif.
10. Beş ana renk korunmuş; türetilmiş renkler `design-system.md`'de gerekçeli.

## 4. Ölçümler (laboratuvar, localhost)

| Ölçüm | Sonuç | Not |
|---|---|---|
| index LCP masaüstü 1440×900 | 225 ms, CLS 0 | Ağ kısıtlaması yok |
| index LCP mobil 390×844 DPR2, CPU 4× | 328 ms, CLS 0 | Ağ kısıtlaması desteklenmedi |
| Lighthouse urunler (masaüstü) | Erişilebilirlik 100, Best Practices 96, SEO 100 | BP düşüşü: engellenen font hatası |
| Lighthouse urunler CLS | 0,215 | Kısıtlamasız tekrar ölçümde kayma yok; muhtemel neden JS ile sonradan çizilen katalog — **doğrulanmadı** |
| Görsel teslimi | 245–355 KB tasarruf potansiyeli | |
| Önbellek | Başlık yok | Python sunucusu |

## 5. Baseline görüntüler — `docs/v2/baseline/`

- 6 sayfa × 5 genişlik (1440×900, 1920×1080, 768×1024, 390×844, 320×640): `<genişlik>_<sayfa>_ilk-ekran.png` ve `_tam.png` (tam sayfa, önce kaydırılarak lazy görseller yüklendi).
- Etkileşim: `1440_urunler_modal-tripod.png`, `390_urunler_modal-kamera.png`, `1440_galeri_lightbox.png`, `1440_kirala_hata-ozeti.png`, `390_index_menu-acik.png`, `1440_index_tam_reduced-motion.png`.
- `trace_index_masaustu_kisitlamasiz.json.gz`, `trace_index_mobil_cpu4x.json.gz`, `lighthouse/`.
- **Eksik:** `320_hakkimizda_tam.png` (üç denemede zaman aşımı).
- **Sınırlar:** DPR 1 (trace hariç), Arial yedek fontu, video ve `view()` öğeleri tam sayfa yakalamada eksik görünür.

## 6. Yedek / branch

Onaylandı ve uygulandı → bkz. `progress.md`.

## 7. Mimari seçenekler (karar bekliyor)

| Seçenek | Artı | Eksi |
|---|---|---|
| A. Vanilla + ayrı küçük API (Node.js + PostgreSQL/PostGIS) | Mevcut 6 sayfa ve ders çizgisi korunur, az bağımlılık | Kimlik doğrulama, form durumu ve yönlendirme elle; P05–P11'de iş yükü artar |
| B. Next.js'e kontrollü geçiş | Kimlik doğrulama, API ve sayfalar tek yapıda; Ders 11 React ile uyumlu | Büyük yeniden yazım, bağımlılık ve öğrenme maliyeti |
| C. Hibrit (birincil öneri) | P01–P03 bağımlılıksız; P04'te tek backend; ödeme simülasyon adaptörüyle başlar | Sonradan React gerekirse iki aşamalı göç |

Master belgenin istediği güncel resmî belge araştırması (lisans, sandbox sınırları, gizlilik) harici çağrı yasağı nedeniyle **yapılmadı**; teknoloji kararı bu araştırmadan önce verilmemeli.

## 8. Aşama bağımlılıkları ve riskler

- P01 → onaylı çalışma kopyası (tamam); P02 → P01 seçimi; P03 → P02; P04 → teknoloji kararı + belge araştırması; P05 → harita/konum sağlayıcı kararı; P09 → ödeme kuruluşu araştırması ve hesap kararı.
- Riskler: görsel/videodaki marka izleri; doğrulanmış işletme/iletişim bilgisi yok; dış font (KVKK); `view()` kaynaklı QA görünmezliği; doğrulanmamış CLS; yavaş ağ, Firefox/Safari ve gerçek ekran okuyucu testleri yapılmadı; kullanıcı yolunda Türkçe karakter ve boşluk (`[kullanıcı adı]`) bazı araçlarda yol sorunu çıkarabilir.
- Skill planı: P01 design-dna, frontend-design, ui-ux-pro-max, scroll-craft, animate; P02–P03 modern-web-guidance, web-design-guidelines (GSAP yalnız CSS yetmezse); P11 dataviz; P12 review-animations (kullanıcı çağırır).
