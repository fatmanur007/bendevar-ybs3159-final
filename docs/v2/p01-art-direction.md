# BendeVar 2.0 — P01 Art Direction

**Tarih:** 2026-12-07 · **Branch:** `v2/p01-art-direction`
**Prototipler:** `prototypes/p01/index.html` (seçim sayfası), `prototypes/p01/a/`, `prototypes/p01/b/`, `prototypes/p01/h/` (hibrit)
**Önizlemeler:** `docs/v2/p01/onizleme/` (26 PNG)
**Kapsam:** Canlı sitenin hiçbir dosyası, orijinal görseli veya videosu değiştirilmedi. Prototipler `css/tokens.css` dosyasını salt okunur bağlar. Görselleri kopyalamadan göreli yolla kullanır. Yeni paket ya da kütüphane yok: HTML, CSS ve ~120 satır vanilla JS.

---

## 1. Ortak zemin (iki konseptte değişmeyenler)

| Konu | Karar |
|---|---|
| Renk | Yalnızca marka paleti ve `tokens.css`'teki türetilmiş tonlar. **Yeni ton eklenmedi.** `#09AE50` açık zeminde hiçbir yerde metin olarak kullanılmadı; yalnızca güneş noktası, damga ve koyu zemindeki odak halkasında var. |
| Mesaj | "Her şeye sahip olmak zorunda değilsin." (H1) · "Satın alma, paylaş." (destek) · "Sende yoksa, BENDEVAR" (alt bilgi). |
| Izgara | 12 kolon, en fazla 1440 px, `clamp()` kenar boşluğu. Düzen asimetrik ve editoryaldir; aynı başlık ve kart kalıbı tekrar etmez. |
| Ritim | Mevcut `--space-*` (4/8 px) ölçeği. |
| Logo | Değiştirilmedi. Geometrisi yalnızca motif olarak kullanıldı: A'da `--radius-leaf` (arama paneli), B'de "yaprak" maske. |
| Arama | İlk ekranda görünür ve çalışır: eşya, konum, alış ve iade alanları. Boş eşya ve ters tarih durumunda Türkçe hata verir. Geçerli gönderimde "prototip, P05'te bağlanacak" der. **Sahte sonuç ve ağ isteği yok.** |
| Hareket | Tek animasyon sistemi: CSS (transition, keyframes, `view()`) ve bir IntersectionObserver. Kaydırma kaçırma (scrolljacking) yok. Varsayılan durum her zaman görünür. |
| Fontlar | Plus Jakarta Sans ve Inter yerel değişken TTF olarak; Fraunces yalnızca B'de. Hepsi OFL, lisanslar `prototypes/p01/fonts/` içinde. |
| Etiketleme | Sabit "Konsept A/B prototipi" etiketi ve alt bilgide "Fotoğraflar yapay zekâ ile üretilmiş konsept görsellerdir" notu. |

**Jenerik varsayılan öz denetimi (frontend-design listesi):**
- Krem/terakota, siyah/asit yeşili, gazete kılçık çizgileri ve SaaS kart seti kullanılmadı.
- BÜYÜK HARF etiket, `·` ile birleşik meta dizisi, linklere eklenmiş "→" ve başlıkta tek kelime vurgusu yok.
- Numara yalnızca gerçek bir sıra olan "Nasıl işler" bölümünde (A) var. B'de sıra cümlenin kendisiyle anlatılıyor.
- Görünür uzun tire (—) yok. İstatistik uydurulmadı; fiyat ve müsaitlik "P05'te gelecek" diye açıkça yazıyor.

---

## 2. Konsept A — "Mahalledeki keşif"

**Fikir:** Sayfa bir mahallenin bir gününü izler. Akşam ışığında sinematik bir hero, ardından bir cumartesinin dört saati gelir. Gece olduğunda bölümün kendisi akşama döner.

### Token planı
| Rol | Değer |
|---|---|
| Hero zemini | `#17251C` (metin koyusu) + fotoğraf |
| Gündüz yüzeyi | `#FCFAF5` (logodan ölçülen krem, `--color-logo-cream`) |
| Gece yüzeyi | `#0E3B22` (`--color-deep`) |
| Eylem | `#08783B` (hover `#06612F`) |
| Metin | `#17251C`, ikincil `#65746B`; koyu zeminde `#FCFAF5` ve `#B9CDBF` |
| Güneş | `#09AE50`; yalnız grafik, metin değil |
| Tipografi | Jakarta 800, −0,045em, 42→116 px görüntü başlığı; saatlerde Jakarta 200 dev rakam (ağırlık karşıtlığı); gövde Inter |

### Tel çerçeve (1440)
```
┌──────────────────────────────────────────────────────────┐
│ [B] BendeVar                    Eşyalar  Nasıl işler  Paylaş │  sabit; hero bitince krem
│ Her şeye sahip            ░░░ fotoğraf: eşyalar basamakta ░░│
│ olmak zorunda             ░░░  (yavaş parallax düzlemi)  ░░│
│ değilsin.  (hızlı düzlem)                                   │
│ Satın alma, paylaş…                                         │
│┌Ne lazım?──┬Nerede?──┬Alış──┬İade──┬[Komşularda ara]┐      │ ← panel hero'nun alt
└┴───────────┴─────────┴──────┴──────┴────────────────┴──────┘   kenarından taşar
  Bir cumartesi, mahallede          | Aynı sokakta dört ihtiyaç…
  ┌──────────────┐  ┌─ 06 ──●── 12 ──── 18 ──── 24 ─┐   (sticky sahne)
  │10.20         │  │                               │
  │Raf için…     │  │   fotoğraf çapraz geçişi      │
  │13.05 …       │  │                               │
  │18.40 …       │  └───────────────────────────────┘
  │21.15 (doruk) │                          21.15  ← dev saat
  └──────────────┘
  [çerçeve 4:5 önizleme]     Sokakta neler var?  (tipografik dizin, 9 eşya)
  Kapından komşunun kapısına  1 ──── 2 ──── 3
  [hikâye 4:5, klip açılımı]  Dolabındaki matkap, komşunun cumartesisi olabilir. [Eşyanı paylaş]
```
**Mobil:** Fotoğraf 4:5 üstte, metin fotoğrafın koyu alt kısmına oturur. Arama dört satırda tam görünür (390×844'te 553–820 px). Sekansta sticky sahne yoktur; her bölüm kendi görseli ve mini gün çizgisiyle akar, gece dönüşü mobilde de çalışır.

### Bölüm akışı ve duygu eğrisi
| # | Bölüm | Duygu ← nedeni |
|---|---|---|
| 1 | Hero + arama | Tanıma ← akşam ışığında bekleyen tanıdık eşyalar |
| 2 | Bir cumartesi (10.20 → 18.40) | Merak ve sıcaklık ← saat ilerler, mahalle canlanır |
| 3 | **21.15 doruk** | **Aidiyet** ← sayfa geceye döner, bahçede ortak sinema |
| 4 | Sokakta neler var? | Keşif ← adın üstüne gelince çerçeve o eşyaya geçer |
| 5 | Kapından komşunun kapısına | Güven ← üç net adım |
| 6 | Kapanış | Davet ← "Eşyanı paylaş" |

**İmza hareket:** *Gün çizgisi.* Güneş noktası 06–24 ekseninde gerçek saate göre ilerler, dev saat rakamı değişir. 21.15'te bölüm kremden orman koyusuna döner ve fotoğraf çerçevesi tam genişliğe açılır. Ziyaretçinin anlatacağı cümle: "Kaydırdıkça sayfada gün batıyor."

### Hareket storyboard'u
1. **Açılış (0–1 sn):** Fotoğraf 1,06'dan 1'e oturur. Başlık satırları maskeden 70 ms arayla yükselir. Arama paneli hareketsizdir ve ilk kareden kullanılabilir.
2. **Hero'dan çıkış:** Fotoğraf yavaş (+%14), sayfa normal, başlık hızlı (−10vh) kayar: üç düzlem farklı hızda. Başlık krem zemine geçer.
3. **Sekans:** Ekranın ortasından geçen bölüm aktif olur. Güneş kayar, kare çapraz geçiş yapar, dev saat değişir.
4. **Doruk:** Zemin ve metin rengi akşama döner, çerçeve kırpması açılır.
5. **Envanter:** Hover ya da odakla çerçeve görseli değişir.
6. **Kapanış:** Hikâye görseli girişte tek bir klip açılımıyla genişler.

### Hareket tablosu
| Öğe | Başlangıç → bitiş | Tetik | Süre / eğri | Yedek (JS yok / eski tarayıcı) | Azaltılmış hareket |
|---|---|---|---|---|---|
| Hero fotoğrafı `picture` | scale 1,06 → 1 | Yükleme | 700 ms, `cubic-bezier(.23,1,.32,1)` | Animasyonsuz, görünür | Yok |
| Başlık satırları | translateY 105% → 0 (maske) | Yükleme, 120/190/260 ms gecikme | 700 ms, aynı eğri | Görünür | Yok |
| Hero fotoğrafı `img` | translateY 0 → 14%, scale 1 → 1,04 | `view-timeline --a-hero`, exit 0–100% | Kaydırmaya bağlı, linear | `@supports` yoksa sabit | Yok |
| Hero metni | translateY 0 → −10vh | Aynı timeline | Kaydırmaya bağlı | Sabit | Yok |
| Başlık zemini | Saydam → krem + gölge | IO: hero işaretçisi kaybolunca | 250 ms ease | JS yoksa başlık `absolute`, hero ile kayar | Aynı (renk) |
| Güneş noktası | translateX (saat−6)/18 × 100% | IO: aktif bölüm | 600 ms, `cubic-bezier(.77,0,.175,1)` | Sahne gizli; her bölümde statik mini çizgi | 200 ms |
| Sekans karesi | opacity 0 → 1, scale 1,06 → 1 | IO | 600 ms opacity / 700 ms transform | Görseller bölüm içinde akışta | Yalnız opacity, 200 ms |
| Dev saat | opacity 0 → 1, translateY .25em → 0 | IO | 280 ms | Saat bölüm metninde zaten var | Transform yok |
| Kare kırpması (doruk) | `inset(0 5% 0 0)` → `inset(0)` | IO adım 4 | 700 ms in-out | Yok | Kırpma sabit |
| Bölüm zemini/metni (doruk) | Krem/koyu → orman koyusu/krem | IO adım 4 | 600 ms ease | Hep gündüz | Aynı (renk) |
| Envanter çerçevesi | opacity .35 → 1 (görsel değişimi) | `pointerenter` ve `focus` | 200 ms | Sabit çadır görseli | Aynı |
| Kapanış görseli | `inset(9% 12% 9% 0)` → `inset(0)` | `view()`, entry 10% → cover 45% | Kaydırmaya bağlı | Tam görünür | Yok |
| Düğmeler | scale 1 → .97 | `:active` | 120 ms | — | Yok |

---

## 3. Konsept B — "Bir eşyanın ikinci hayatı"

**Fikir:** Tipografi sahnenin kendisidir. Eşya başlığın içine yerleşir; arama bir cümle olarak yazılır. İmza sekansında tek bir kamp çantasının hafta sonu, logodaki B'nin yaprak geometrisinden türeyen bir maskenin açılıp kapanmasıyla anlatılır.

### Token planı
| Rol | Değer |
|---|---|
| Zemin | `#F5F7F5` (marka zemini), yüzey `#FFFFFF` |
| Görüntü metni | `#0E3B22` (orman koyusu), Fraunces 560, opsz otomatik, SOFT 40 |
| Eylem ve girdi | `#08783B`; girdi alt çizgisi `#7E8D84` (3,23:1) |
| Kontrast bölümü | "Nasıl işler" orman koyusu zemin üzerinde |
| Damga | `#09AE50` yalnız dolu işaret (grafik) |
| Tipografi | Fraunces 48→156 px görüntü başlığı; arama cümlesi ve UI Jakarta; gövde Inter |
| Motif | Yaprak: düz sırt + yuvarlak karın (`0.75rem 50% 50% 0.75rem`) ve tersi |

### Tel çerçeve (1440)
```
┌──────────────────────────────────────────────────────────┐
│ [B] BendeVar                    Eşyalar  Nasıl işler  Paylaş │  yapışkan, açık
│ Her şeye (◗çanta◗) sahip                                    │  Fraunces, 3 satır
│ olmak zorunda                                               │
│ değilsin.                                                   │
│ Satın alma, paylaş. Bir eşyanın ilk sahibi…                 │
│ ─────────────────────────────────────────────────────────── │
│ Bana bir [kamp çadırı] lazım, [semtin] civarında,           │
│ [gg.aa.yyyy] ile [gg.aa.yyyy] arasında.                     │
│ [Komşularda ara]                                            │
└──────────────────────────────────────────────────────────┘
  Bir çantanın ikinci hayatı   (sticky sahne, 100svh)
  ┌etiket──────────┐          ╭──────────╮  ← maske: yaprak → tam ekran
  │Dolapta         │          │  çanta   │     → yatay pencere → kemer
  │bekliyordu.     │          ╰──────────╯
  └────────────────┘
  [Eşya pasaportu: 4 damga]
  Mahallede neler dolaşıyor?
  ━━ Ev ve tamirat (◗) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  ← hover/odakla pencere açılır
  ━━ Kamp ve outdoor ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ━━ Teknoloji ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  [koyu] Bul. Ayır. Al, kullan, geri ver.
  Dolabında bekleyen ne var?  [Eşyanı paylaş]
```
**Mobil:** Cümle doğal olarak satır kırar. 390×844'te arama 368–597 px aralığında tamamen görünür. Sekansta maske üst yarıda, etiketler alt yarıda akar. Pasaport mobilde gizlidir; damgalar etiketlerde metin olarak var.

### Bölüm akışı ve duygu eğrisi
| # | Bölüm | Duygu ← nedeni |
|---|---|---|
| 1 | Tipografik açılış + cümle araması | Kışkırtma, sonra kolaylık ← iddialı cümle; ihtiyacı kendi cümlenle yazmak |
| 2 | Dolapta bekliyordu | Hafif suçluluk ← küçük bir yaprak pencerede kapalı eşya |
| 3 | **Kapıda el değiştirdi (doruk, 165svh)** | **Rahatlama ve sıcaklık** ← maske tam ekrana açılır |
| 4 | Ormanda / evine döndü | Tatmin ← pasaport damgaları dolar, eşya sahibine döner |
| 5 | Kategoriler | Olasılık ← dev sözcüklerin içinde eşyanın kendisi |
| 6 | Nasıl işler (koyu) | Netlik ← tek cümle, üç fiil |
| 7 | Kapanış | Ayna ← "Dolabında bekleyen ne var?" |

**İmza hareket:** *Nefes alan yaprak maske ve eşya pasaportu.* Maske dört biçim arasında geçiş yapar (yaprak → tam ekran → yatay pencere → kemer). Pasaporttaki damgalar geçildikçe dolar. Ziyaretçinin anlatacağı cümle: "Bir çantanın hafta sonunu izledim; pencere açılıp kapandı."

### Hareket storyboard'u
1. **Açılış:** Satırlar 80 ms arayla maskeden yükselir. 380 ms sonra başlıktaki çanta penceresi kapı gibi soldan sağa açılır. Cümle araması hareketsizdir ve hemen kullanılabilir.
2. **Sekans:** Sahne sabittir; etiketler üstünden geçer. Ortadan geçen bölüm aktif olur.
3. **Doruk:** Maske tam ekrana açılır (700 ms), teslim fotoğrafı çapraz geçişle gelir.
4. **Dönüş:** Maske kemer biçimine kapanır, dördüncü damga dolar.
5. **Kategoriler:** Farede hover ya da odakla küçük yaprak pencere açılır; dokunmatikte hep açıktır.

### Hareket tablosu
| Öğe | Başlangıç → bitiş | Tetik | Süre / eğri | Yedek (JS yok / eski tarayıcı) | Azaltılmış hareket |
|---|---|---|---|---|---|
| Başlık satırları | translateY 100% → 0 (maske) | Yükleme, 80/160/240 ms | 650 ms, `cubic-bezier(.23,1,.32,1)` | Görünür | Yok |
| Başlık penceresi | `inset(0 100% 0 0)` → `inset(0)` | Yükleme, 380 ms | 700 ms, aynı eğri | Görünür | Yok |
| Sekans maskesi | 4 biçim arası `clip-path: inset(… round …)` | IO: aktif bölüm | 700 ms, `cubic-bezier(.77,0,.175,1)` | Sahne gizli; görseller bölüm içinde akışta | Biçim anında değişir |
| Sekans karesi | opacity 0 → 1 | IO | 500 ms ease-out | Akışta | 200 ms |
| Pasaport damgası | Soluk çerçeve → dolu yeşil, metin ikincil → ana | IO | 280 ms | Damga metni bölümlerde var | Aynı (renk) |
| Kategori penceresi | `inset(0 100% 0 0)` → `inset(0)` | `:hover` / `:focus-visible`, yalnız `(hover:hover) and (pointer:fine)` | 280 ms | Hep açık | Geçiş yok |
| Girdi | Alt çizgi rengi, odakta açık yeşil zemin | `:hover` / `:focus-visible` | 150 ms | — | Aynı |
| Düğmeler | scale 1 → .97 | `:active` | 120 ms | — | Yok |

---

## 4. Karşılaştırma

| Ölçüt | A — Mahalledeki keşif | B — Bir eşyanın ikinci hayatı |
|---|---|---|
| Görsel kalite | Güçlü sinematik ilk ekran; fotoğrafların sıcak ışığını en iyi taşıyan konsept. Gece dönüşü güçlü bir an. | Daha cesur ve editoryal; tipografi ile fotoğraf birlikte çalışıyor. Tam ekran doruk en çarpıcı tek kare. |
| İşlevsellik | Klasik etiketli arama paneli: tanıdık, hızlı, P05 filtre çubuğuna kolay evrilir. | Cümle araması özgün ve anlaşılır, ama ek filtreler (kategori, fiyat) eklendiğinde cümle uzar; P05'te ikinci bir düzen gerekebilir. |
| Okunabilirlik | Koyu hero'da krem metin, gündüz/gece bölümünde kontrast korunuyor. 1024 px civarında başlık fotoğrafa yaklaşıyor (perde ile çözüldü). | Açık zeminde yüksek kontrast. Fraunces büyük boyda çok iyi, küçük boyda kullanılmadı. Sekans etiketleri her zaman kâğıt zeminde. |
| Marka özgünlüğü | Mevcut v1 hero'nun evrimi; tanıdık ama daha olgun. "Gün çizgisi" BendeVar'a özgü. | v1'den belirgin kopuş. Logo yaprağından türeyen maske ve "eşya pasaportu" marka anlatısına (paylaşım ve ikinci hayat) birebir oturuyor. |
| Teknik risk | Düşük. Tek yeni şey, renk geçişli sticky sahne. | Orta. Sticky + clip-path biçim geçişleri; Safari'de `field-sizing` yok (yedek `size` var). |
| Performans | Hero LCP fotoğrafı `fetchpriority=high`; sekans 4 ek görsel (lazy). | Hero'da küçük ürün görseli; sekans 4 ek görsel (lazy). İlk ekran daha hafif. |

**Önerim:** B, ama A'nın arama panelini P05 için yedek düzen olarak saklayarak. B'nin dili marka vaadini ("eşyanın ikinci hayatı", logo geometrisi) doğrudan görselleştiriyor ve şablon izlenimi vermiyor. Karar senin; hibrit de mümkün (aşağıda).

**Hibrit seçenek:** B'nin tipografik açılışı ve maske sekansı ile A'nın etiketli arama paneli ve envanter dizini.

### Hibrit önizleme (`prototypes/p01/h/`)
Kullanıcı isteğiyle ayrı bir sayfa olarak kuruldu. `a.css` ve `b.css` aynen yüklenir; `h/h.css` (~40 satır) yalnızca ikisini barıştırır.

| Bölüm | Kaynak | Hibritteki değişiklik |
|---|---|---|
| Başlık + tipografik açılış | B | Yok |
| Arama | A (etiketli panel) | Açık zeminde beyaz yüzey, `--color-border-strong` çerçeve; hero'dan taşma yok |
| İmza sekansı (yaprak maske + pasaport) | B | Yok |
| Mahalle envanteri | A | Başlık ve eşya adları Fraunces; önizleme çerçevesi logo yaprağı biçiminde |
| Nasıl işler, kapanış, alt bilgi | B | Yok |

Artısı: B'nin özgün dili korunur, arama P05 filtrelerine kolay genişler, envanter tıklanabilir bir dizin sunar. Eksisi: tek imza B'de kalır; A'nın gün çizgisi ve gece dönüşü hibritte yoktur (aynı sayfada ikinci bir sticky sekans kuralı çiğnerdi).

---

### Seçim: Konsept A + B'nin cümle araması (`prototypes/p01/a2/`)
Kullanıcı A'yı seçti ve B'den yalnız cümle biçimli aramayı istedi. `a2/index.html` A'nın birebir kopyasıdır; tek fark arama formudur. `a.css` aynen yüklenir, `a2/a2.css` (~70 satır) yalnız aramayı biçimlendirir.

| Bölüm | Kaynak | a2'deki değişiklik |
|---|---|---|
| Hero, başlık, gün çizgisi sekansı, envanter, nasıl işler, kapanış | A | Yok |
| Arama | B'nin cümlesi, A'nın krem yaprak paneli | “Bana bir [eşya] lazım, [semt] civarında, [tarih] ile [tarih] arasında.” Jakarta, Fraunces yok. Hero'dan taşma korunur. 64em üstünde cümle iki anlamlı satıra kırılır (ne + nerede / ne zaman), düğme sağda. Mobilde tek sütun, düğme tam genişlik. |

Erişilebilirlik: her alanın gizli `<label>`'ı var; hata durumunda alt çizgi hata rengine döner, odak `--color-focus` halkası ve `--color-primary-tint` zemin alır. Doğrulama ve dürüst durum mesajı `shared/proto.js` ile aynı.

Testler (Chromium): 1440'ta form 718–876 px, 390×844'te 588–820 px, 320×640'ta ilk alan 479 px'te (ilk ekranda); hiçbir genişlikte yatay taşma yok; boş eşya, ters tarih ve geçerli arama mesajları PASS; konsol temiz.

## 5. Hero videosundaki marka izleri (BONY) — çözüm seçenekleri

Orijinal video ve görseller **değiştirilmedi**. P00'da video ve posterde fotoğraf makinesi gövdesinde "BONY" ile α logosu, matkapta "BendeVar" yazısı görüldü. Bu aşamada video kare kare yeniden incelenmedi (**NOT RUN**).

| # | Seçenek | Artı | Eksi | Bağımlılık |
|---|---|---|---|---|
| 1 | **Videoyu nihai tasarımda kullanmamak**, hero'yu fotoğrafla kurmak (iki prototip böyle) | Sıfır risk, daha hızlı LCP, veri tasarrufu | Hareketli hero yok (hareket kaydırma düzlemlerinden gelir) | Yok |
| 2 | Kırpma / `object-position` ile kamerayı kadraj dışında tutmak | Videodan vazgeçmeden | Tüm genişliklerde kare kare doğrulama gerekir; kompozisyon bozulur | Tarayıcıda kare inceleme |
| 3 | Onaylı bir araçla düzenlenmiş **türev video** (kırpma, rötuş ya da logolu kareleri atma); kaynak belgelenir | Hareket korunur | Araç ve onay gerekir; şu an ffmpeg yok | ffmpeg veya video düzenleyici (kurulum onayı) |
| 4 | Yalnızca poster/fotoğraf yedeği, video yalnız istekle oynar | Basit | Posterin kendisinde de iz var; posterin de türetilmesi gerekir | Görsel düzenleyici |
| 5 | Yeni, markasız video üretimi | En temiz sonuç | Bu aşamada yasak (yeni üretim yok) | Ayrı onay |

**Önerim:** Şimdilik 1. Hareket ihtiyacı sürerse ileride 3.

**Ek görsel riskleri (bu aşamada fark edildi):**
- Hero fotoğrafındaki sarı-siyah matkap bilinen bir ticari görünümü andırıyor (P00).
- `gal04-fotograf.webp` fotoğraf makinesinde soluk bir harf/logo izi var.
- `gal03-tamirat.webp` matkabında okunaksız bir yazı var.

Bunlar P02'de görsel değişimi ya da kırpmayla ele alınabilir; orijinaller değiştirilmedi.

---

## 6. Hibrit mimari (C) — durum

Bu aşamada teknoloji araştırması **yapılmadı**: P01 kapsamı art direction. Prototiplerin bağımlılıksız yapısı C seçeneğiyle uyumlu, çünkü P01–P03 vanilla HTML/CSS ile ilerleyebilir. Kesin yığın, artıları, eksileri ve bağımlılıkları resmî belge araştırmasıyla ayrı olarak onayına sunulacak.

---

## 7. Testler (Chrome DevTools MCP, Chromium, localhost)

| Test | Sonuç |
|---|---|
| Genişlikler: 1440×900, 1920×1080, 390×844 (DPR 2), 320×640 | Yatay taşma yok (ilk turda A'daki güneş çizgisi taşırdı, düzeltildi) |
| Arama ilk ekranda | A: 1440 (alt kenar 875 px), 1920 (1056 px), 390 (553–820 px, tamamı). B: 1440 tamamı, 390 (368–597 px, tamamı). **320×640: her ikisinde de yalnız ilk alan (eşya) ilk ekranda**; kalan alanlar kaydırınca. |
| Arama doğrulaması (B, 390) | Boş eşya → hata + odak; ters tarih → hata + odak; geçerli → prototip mesajı. Ağ isteği 0. `min` bugünün tarihi. |
| İmza sekansları | Adım 1→4 durumları doğrulandı; doruk ekran görüntüleri alındı. Başa sıçramada sekans ilk duruma dönüyor (ilk turda dönmüyordu, düzeltildi). |
| Envanter önizleme (A) | Odakla "Projeksiyon" seçildi: `src`, `alt` ve başlık değişti. |
| Klavye | İlk Tab "İçeriğe geç"; arama alanında odak halkası görünür (`A_1440_odak-arama.png`). Kategori odağı (B) görünür. |
| Azaltılmış hareket | İki sayfada çalışan animasyon 0. Sekans durumları değişiyor, transform yok, maske anında değişiyor. |
| JS hatası benzetimi (`IntersectionObserver` yok) | Sekans yedek düzende: 8/8 başlık ve görsel görünür, taşma yok, konsol hatası yok. A'nın başlığı hero ile kayıyor; açık zeminde okunaksız kalma sorunu bulundu ve düzeltildi. |
| Konsol | Hata ve uyarı yok (ilk yüklemedeki favicon 404'ü düzeltildi). |
| Hibrit | 1440: arama 695–780 px, taşma 0, kırık görsel 0. 390: arama 368–635 px (tamamı ilk ekranda). Arama doğrulaması, envanter odak önizlemesi, sekans adım 2: **PASS**. Konsol temiz. Azaltılmış harekette transform yok; yeniden yüklemede kaydırma konumu geri gelince yalnız ≤200 ms opaklık/renk geçişleri oluşuyor. |
| Kontrast | Token değerleri kullanıldı. Ölçülen bir sorun: A'daki "Nasıl işler" metni gömülü zeminde ikincil renkteydi (4,22:1), ana metne çevrildi. |

**NOT RUN:**
- Firefox ve Safari (özellikle `field-sizing`, `view-timeline`, clip-path geçişleri)
- Gerçek cihaz ve ekran okuyucu
- Ağ kısıtlama ve LCP ölçümü
- Tamamen kapalı JS (yalnız benzetim)
- Video kare incelemesi
- Lighthouse

**Bilinen sınır:** Tam sayfa ekran görüntüleri (`*_tam.png`) sticky sahneyi ve kaydırmaya bağlı durumları temsil etmez; B'de etiketler arasında boşluk görünür. Sahne davranışı viewport görüntülerinde (`*_sekans-*.png`) belgelendi.

---

## 8. Senin kararın gerekenler

1. **Konsept:** ✅ Onaylandı (2026-12-07): **A + B'nin cümle araması**, `prototypes/p01/a2/` bu hâliyle. B'den başka parça eklenmeyecek.
2. **Fraunces:** A seçildiği için gerekmiyor; yalnız Jakarta + Inter.
3. **Hero videosu:** Öneri 1 (fotoğraf hero, video yok) uygun mu?
4. **Görsel riskleri:** gal04, gal03 ve hero matkabı P02'de kırpma/değişim için ele alınsın mı?

P02'ye kullanıcının açık onayı olmadan geçilmeyecek.
