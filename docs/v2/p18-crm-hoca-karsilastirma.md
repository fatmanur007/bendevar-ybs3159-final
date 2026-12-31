# BendeVar CRM ve Hafta 11 gereksinimleri: karşılaştırma ve geliştirme planı

Tarih: 2026-12-20. Durum: **inceleme, onay bekliyor**. Bu çalışmada kod, veri tabanı ve test değiştirilmedi.

Kaynak: hocanın "Hafta 11 · Müşteri İlişkileri Yönetimi (CRM)" sunumu. 39 sahnenin metni, anlatıcı notları ve 00–16 CO-STAR istemlerinin tamamı okundu.
Karşılaştırılan sistem: `v2/p17-ai-asistan` dalı, son commit `3298e19`.

## 1. Kısa sonuç

- **Hesap motoru doğru.** Hocanın doğrulama örnekleri mevcut fonksiyonlara verildi; hepsi beklenen sonucu üretti (bölüm 2).
- **Eksikler çoğunlukla görünürlükte ve kapsamda.** Hesaplanan ama yönetici panelinde gösterilmeyen göstergeler var. Bazı modüller eksik: CSV, rezervasyon karşılığı takvim, görev dağıtımı. Hocanın istediği bazı denetim ve testler de yok.
- **Sentetik veride üç sapma var:**
  - İptal oranı hedefin üstünde: %10,6, hedef %3–6.
  - Aralık ayının ortalama kiralama tutarı bandın altında: 340 TL, bant 350–450 TL.
  - Sentetik müşterilerin %38'inin hiç geçerli kiralaması yok. Müşteri listesinin "Hiç kiralamadı" ile dolmasının nedeni bu.
- **Web kayıtları neredeyse boş.** Web kaynağında yalnız 1 geçerli kiralama var, bu yüzden o kaynakta grafikler ve göstergeler boş görünüyor. Bu bir hesap hatası değil, gerçek kayıt azlığı. Ama ekranda nedeni anlatılmıyor.
- **Uyarlanması gerekenler.** MOLO bir restoran, BendeVar iki taraflı bir kiralama pazarı. Hocanın 8 göstergesi ve 10 varlığı BendeVar'a birebir değil, karşılıklarıyla uygulanmalı (bölüm 6).

Durum sayıları (bölüm 3'teki 115 tablo satırı): **69 tam**, **24 kısmi**, **12 eksik**, **9 uyarlanmış ya da uyarlanmalı**, **1 hedef dışı** (iptal oranı).

## 2. Hocanın doğrulama örnekleri, mevcut koda karşı

Bu sınamalar geçici bir betikle, `server/lib/crm-metrik.js` fonksiyonlarına verilerek yapıldı. Projede otomatik test olarak **yoklar**.

| Örnek (kaynak) | Beklenen | Mevcut sistem | Sonuç |
|---|---|---|---|
| Ekim: C1 200 + 300 TL, C2 iptal 100 TL, C3 Eylül 150 TL (istem 16, "canlı test" sahnesi) | 500 TL, 2 geçerli, AOV 250 TL, 1 alıcı, tekrar %100 | 500 TL, 2, 250 TL, 1, %100 (`donemOlculeri`) | PASS |
| Aynı örnekte C2 tamamlanınca | 600 TL, 3, 200 TL, 2 alıcı, %50 | 600 TL, 3, 200 TL, 2, %50 | PASS |
| Boş dönem, sıfır payda (istem 00, 07) | Satış 0, oranlar "hesaplanamaz" | net 0, AOV `null`, tekrar `null` | PASS |
| Eylül kohortu: 200 kişiden 76'sı Ekim'de döndü (istem 14) | %38, bir kişi bir kez | 76 / 200 = %38; Ekim'de 2 kez kiralayan bir kez sayıldı | PASS |
| Henüz bitmemiş ay (istem 14) | "kısmi" | `partial: true` | PASS |
| RFM sınırları (istem 13) | Yakın tarih daha yüksek R | 14 gün → 5, 15 → 4, 120 → 2, 121 → 1 | PASS |

**Not.** Gelecekteki aylar için hücre üretilmiyor. Ekranda bu hücre boş kalıyor ve yalnız ekran okuyucuya "Henüz gözlenmedi" deniyor (`js/crm-analitik.js:91`). Hoca bunun gözle de görülmesini istiyor.

## 3. Madde madde karşılaştırma

Durum: **Tam** = hocanın istediği gibi çalışıyor. **Kısmi** = bir bölümü var. **Eksik** = yok. **Uyarla** = BendeVar'da farklı karşılığı olmalı.

### Adım 00 · Proje talimatı ve çalışma kuralları

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Yalnız sentetik veri; gerçek iletişim, ödeme, mesaj yok | Tam | Sentetik müşterinin e-postası ve hesabı yok: tetikleyici ve VK03 (`server/lib/crm-kalite.js`). Kampanya simülasyonu ileti göndermez (`kampanyaSimulasyonu`). Ödeme test simülasyonu. |
| İptal edilen satış gelirden çıkar | Tam | Geçerlilik koşulu `server/lib/crm-veri.js` → `valid`. Denetim VK05. |
| Tarih aralığı, tekilleştirme, yuvarlama, sıfır payda tanımlı | Tam | `docs/kpi-tanimlari.md` §1. Kuruş tam sayı, `oran1` bir ondalık, payda 0 → `null`. |
| Kayıt düzeyinde doğrulanabilir hesap | Tam | Gösterge kartından ilgili kiralama listesine geçiliyor (`js/crm-genel.js` → `liste()`). `server/test/crm.test.js:174` göstergeleri bağımsız SQL ile yeniden hesaplıyor. |
| Kararlar dosyada | Tam | `docs/kpi-tanimlari.md`, `docs/crm-veri-sozlugu.md`, `docs/v2/p16-crm-raporu.md`, `docs/v2/progress.md` |

### Adım 01 · Uygulama iskeleti (8 sayfa)

| MOLO sayfası | BendeVar karşılığı | Durum |
|---|---|---|
| Yönetici paneli | Genel bakış (`js/crm-genel.js`) | Tam |
| Müşteriler | Müşteriler, Customer 360 (`js/crm-musteri.js`) | Tam |
| Satış ve sipariş | Kiralamalar + Finans (`js/crm-kira.js`) | Uyarla: tam karşılık var |
| Rezervasyon | Ayrı sayfa yok. Genel bakışta "Yaklaşan teslimler / iadeler" listesi ve ilan müsaitlik ucu var (`/crm/listings/:id/availability`). | Kısmi |
| Destek | Müşteri hizmetleri: talepler, mesajlar, şikâyetler, uyuşmazlıklar (`js/crm-hizmet.js`) | Tam |
| Kampanya | Pazarlama (`js/crm-analitik.js` → `pazarlama`) | Tam |
| Analitik | Performans, RFM, kohort | Tam |
| Görev ve yetki | Sistem › Ekip ve yetkiler (`js/crm-sistem.js` → `ekip`) ve talep atama. Genel bir görev listesi yok. | Kısmi |
| Boş durum ekranları | `bos()` her modülde | Tam |
| React ile tek Artifact | BendeVar sunuculu bir uygulama; React kullanılmıyor | Uyarla. Değiştirilmemeli: site ve CRM aynı veriyi kullanıyor. |

### Adım 02 · Gereksinimler ve KPI sözlüğü

| Gereksinim | Durum | Kanıt ve eksik |
|---|---|---|
| 8 göstergenin formülü | Tam | `docs/kpi-tanimlari.md`. Hocanın tanımlarıyla aynı: aktif, yeni, tekrar, açık talep, çözüm süresi. |
| Her gösterge için iş sorusu, kaynak alan, tarih alanı, örnek | Kısmi | Formül ve kural var. Gösterge başına "iş sorusu", "kaynak tablo.alan" ve elle çözülmüş örnek yok. |
| İadenin hangi döneme yazılacağı | Kısmi | Kısmi iade, kiralamanın **tamamlandığı** dönemde netten düşüyor (`crm_v_rental_items.net_kurus`, göç 0013). İadenin gerçek tarihi (`refunded_at`) kullanılmıyor ve kural belgede yazmıyor. Bölüm 4.4'e bakın. |
| Kararlar proje hafızasında | Tam | Belgeler ve `progress.md` |

### Adım 03 · Arayüz tasarım sistemi

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Renk, yazı, tablo, kart, form, durum, hata ve boş durum kuralları | Tam | `docs/crm-tasarim-sistemi.md`, `css/crm.css` |
| Klavye odağı, kontrast, mobil menü, form etiketleri | Tam | P16 raporu: 1440/390/320 ekran görüntüleri, WCAG 2.2 AA hedefi |
| Marka kimliği | Tam | BendeVar renkleri ve logosu. MOLO kimliği kopyalanmadı. |

### Adım 04 · İlişkisel veri modeli (10 varlık)

| MOLO varlığı | BendeVar karşılığı | Durum |
|---|---|---|
| Customers | `crm_customers`. Web hesabına `user_id` ile bağlı; kaynak web, crm ya da synthetic. | Tam |
| Products | `listings` / `crm_syn_listings`. Ürün değil, kişiye ait eşya. | Uyarla: var |
| Orders | `rentals` / `crm_syn_rentals` | Tam |
| OrderItems | `crm_syn_rental_items`. Web kiralaması tek ilanlıdır; `crm_v_rental_items` görünümü onu tek kalem olarak verir. | Tam |
| Satış anındaki birim fiyat | `rentals.daily_price_kurus` (göç 0007), kalemde gün ve günlük fiyat | Tam |
| Reservations | Ayrı tablo yok. BendeVar'da talep, tarihli bir rezervasyondur. | Uyarla |
| Interactions | Sentetikte `crm_syn_interactions` (200). Webde mesajlar, iletişim formu ve notlar. | Tam |
| Tickets | `support_tickets` / `crm_syn_tickets`, durum geçmişi `service_status_events` | Tam |
| Campaigns, CampaignEvents | `campaigns`, `crm_syn_campaigns`, `crm_syn_campaign_events`. Web kampanyalarının olayı yok, çünkü gerçek gönderim yapılmıyor. | Tam (sentetik) |
| Consents | `crm_syn_consents` ve web izin tablosu; o andaki izin hesaplanıyor (`izinIndeksi`) | Tam |
| Mermaid ER diyagramı ve tutarlılık kuralları | `docs/crm-veri-sozlugu.md` §1–3 | Kısmi: 10 varlığın MOLO ↔ BendeVar eşleme tablosu yok |

### Adım 05 · Tutarlı sentetik veri

Ölçüm `server/data/bendevar-dev.sqlite` üzerinde salt okunur yapıldı.

| Hedef | Gerçekleşen | Durum |
|---|---|---|
| 800 müşteri | 800 (referans) + 110 (Kasım ve sonrası devam) = 910 | Tam |
| ~2.500 sipariş | 2.500 talep, Ocak–Ekim | Tam |
| ~1.200 rezervasyon | Ayrı kavram yok; talepler zaten tarihli | Uyarla |
| İptal %3–6 | **%10,6** (264 / 2.500); ayrıca 53 tam iade (%2,1) | **Sapma** |
| AOV 350–450 TL | Ocak–Ekim 374,42 TL, Ekim 363,84 TL, Kasım 361,27 TL, **Aralık 340,35 TL** | Kısmi: Aralık bandın altında |
| Aylık artış, mevsimsellik | Ocak 73 → Ekim 339 talep | Tam |
| Farklı müşteri davranışları | Var. Ancak 349 / 910 müşterinin (%38) hiç geçerli kiralaması yok. Hiç talep açmayan 315 kişiden yalnız 21'i eşya sahibi. | Kısmi |
| Sabit tohum, yeniden üretilebilir | `DEMO_SEED = 20261207`, içerik SHA-256 ile doğrulanıyor | Tam |
| Hedef ve gerçekleşen karşılaştırmalı veri profili | Yok | Eksik |

### Adım 06 · Veri kalitesi denetimi (16 kontrol)

Mevcut sistemde 12 denetim var (VK01–VK12; VK08 ve VK09 her kaynak için ayrı koştuğundan 14 sonuç satırı). Kaynak: `server/lib/crm-kalite.js`, ekran Sistem › Veri durumu.

| Hocanın kontrolü | Karşılık | Durum |
|---|---|---|
| 1–3 Müşteri, sipariş, rezervasyon sayısı (kabul aralığıyla) | Yok | Eksik |
| 4 PK benzersizliği, 5 zorunlu alan, 7 alan türü, 8 geçerli durum | Veri tabanı kuralları zaten zorluyor (STRICT tablo, NOT NULL, CHECK). Denetim ekranında görünmüyor. | Kısmi |
| 6 FK bütünlüğü | VK04 | Tam |
| 9 Tarih aralığı | VK12 | Tam |
| 10 Olayların zaman sırası | Yalnız talepler için (VK07). Kiralamada oluşturma → başlangıç → tamamlanma sırası denetlenmiyor. | Kısmi |
| 11 Miktar ve fiyat aralığı | CHECK kuralları var; denetim yok | Kısmi |
| 12 Toplam ve kalem aritmetiği | VK08 | Tam |
| 13 AOV, 14 iptal oranı, 15 çeşitlilik ve aylık hacim | Yok | Eksik |
| 16 Sentetik kimlik | VK03 | Tam |
| Her kontrolde PASS/FAIL/NOT RUN, görülen değer, beklenen kural, sorunlu örnek | Yalnız geçti/kaldı ve hatalı kayıt sayısı | Kısmi |

### Adım 07 · Yönetici paneli (8 KPI, 5 grafik)

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Net satış | Uyarla: tam | Panelde **net kiralama hacmi** ve **net komisyon geliri** ayrı. BendeVar'ın kendi geliri komisyondur. |
| Geçerli sipariş, aktif müşteri, yeni müşteri, açık talep | Tam | `/crm/dashboard` (`server/routes/crm.js:187`) |
| AOV, tekrar oranı, ortalama çözüm süresi | **Kısmi** | Hesaplanıyor (`donemOlculeri`) ama **panelde değil**. Analitik (`js/crm-analitik.js:26–28`) ve Hizmet sekmelerinde. |
| Önceki eş dönemle karşılaştırma | Tam | `oncekiDonem`; veri yoksa karşılaştırma uydurulmuyor |
| Açık talebin anlık mı, dönem sonu mu olduğu yazılı | Tam | Kart alt yazısı: "Dönem sonundaki durum" |
| Grafik 1: satış trendi | Tam | "Hacim ve komisyon" |
| Grafik 2: sipariş trendi | Eksik | Seri kiralama sayısını taşıyor (`zamanSerisi.rentals`) ama çizilmiyor |
| Grafik 3: yeni ve geri dönen alıcı | Tam | "Yeni ve mevcut kiralayanlar" |
| Grafik 4: destek durum dağılımı | Eksik | |
| Grafik 5: sipariş tutarı dağılımı | Eksik | |
| AOV elle doğrulanabilir | Kısmi | Kiralama listesine geçiliyor. Payın ve paydanın yazdığı "nasıl hesaplandı" açıklaması yok. |
| "Kayıtlı müşteri" kartı (panel sahnesi) | Eksik | Sahnede var, 8 KPI listesinde yok. Toplam yalnız Sistem ekranında. |

### Adım 08 · Müşteri yönetimi

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Arama, durum filtresi, ekleme, düzenleme | Tam | `/crm/customers` GET, POST, PATCH (`server/routes/crm.js:251–370`). Bayat kayıt ve mükerrer e-posta reddediliyor; test `crm.test.js:324`. |
| Değişmez müşteri kimliği | Tam | `BV-M00001` biçimli kod, `id` değişmez |
| Arşivleme geçmişi korur | Kısmi | CRM'de eklenen kişi "pasif" yapılabiliyor; kayıt silinmiyor. Web hesabının arşivi yerine askıya alma var. |
| CSV dışa aktarma (filtreli, yalnız izinli alanlar) | **Eksik** | |
| Siparişi olmayan müşterinin harcaması 0 | Tam | `netSpendKurus: 0`, segment `none` |

### Adım 09 · Customer 360°

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Geçerli sipariş sayısı, net harcama, son sipariş | Tam | Profil göstergeleri (`js/crm-musteri.js:72–76`) |
| Kiralama, ilan, destek, iletişim, kampanya, izin ve notların zaman çizelgesi | Tam | `/crm/customers/:id/timeline` (`crm.js:423`) |
| RFM puanı | Tam | Profilde segment, R/F/M |
| Rol sınırı | Tam | Yalnız yönetici ve operasyon (`PERSONEL`) |
| Memnuniyet uydurulmuyor | Tam | Memnuniyet alanı yok |
| İki müşteride yalıtım testi | Kısmi | Sayfalama ve filtre testi var (`crm.test.js:359`). "B'nin kaydı A'da görünmez" diye açık bir test yok. |

### Adım 10 · Sipariş ve ürün yönetimi

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Satış anındaki fiyat korunur | Tam | `rentals.daily_price_kurus`; ilan fiyatı değişince eski kiralama değişmiyor |
| İptal ve iade izlenir, aynı iptal iki kez düşülmez | Tam | `/crm/rentals/:id/cancel`, ödeme defteri mutabakatı; test `crm.test.js:294` |
| CRM'den sipariş oluşturma | Uyarla | BendeVar'da kiralamayı kiracı sitede açar, sahip onaylar. CRM'in kiralama açması iş modeline aykırı olur; eklenmemeli. |
| "Tamamla, sonra iptal et" | Uyarla | Tamamlanmış kiralama iptal edilmez; sorun uyuşmazlık ve iade yoluyla çözülür. Test bu akışla yazılmalı. |

### Adım 11 · Müşteri hizmetleri

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Açık, İşlemde, Çözüldü, Kapandı; sorumlu; öncelik | Tam | `support_tickets`. Ek olarak "Yanıtını bekliyor" durumu var. |
| İlk yanıt hedefi | Tam | Acil 4, yüksek 24, normal 48, düşük 72 saat (`server/routes/destek.js` → `ILK_YANIT_SAAT`). Hocanın 2 saati MOLO örneği. |
| Çözüm hedefi, ilk yanıttan ayrı | **Eksik** | Çözüm süresi ölçülüyor, hedefi yok |
| Ortalama çözüm süresi yalnız çözülmüşlerde | Tam | `donemOlculeri` → `cozum`; yeniden açılma geçmişi korunuyor (`crm.test.js:382`) |
| Hedefi aşan örnek kayıt | Kısmi | Webde SLA durumu var. Sentetik taleplerde ilk yanıt zamanı yok, bu yüzden orada ölçülemiyor. |

### Adım 12 · Kampanya analitiği

| Gereksinim | Durum | Kanıt |
|---|---|---|
| 6 sentetik kampanya | Tam | 6 referans + günlük devamda 2 (toplam 8) |
| İzinli kanal kontrolü | Tam | Gönderim anındaki izin; izinsiz gönderim ayrı sayılıyor (`kampanyaPerformansi`) |
| Ulaşılan, etkileşen, dönüşen ayrı | Tam | `reach`, `engaged`, `convertingCustomers` |
| Pencere, atıf kuralı | Tam | 14 gün, son tıklama, kiralama tek kampanyaya |
| ROI hesaplanamaz | Tam | `roi: null` ve gerekçe |
| Pay, payda, atıf kuralı ekranda | Tam | "Nasıl sayıldı" kutusu |

### Adım 13 · RFM

| Gereksinim | Durum | Kanıt |
|---|---|---|
| 10 segment, sınırlar hocanınkiyle aynı | Tam | `RFM_SEGMENTLER` (`crm-metrik.js:163`); 25 hücrenin her biri tek segmente düşüyor (test `crm.test.js:23`) |
| R ters yönlü, sabit eşik, eşitlik kuralı | Tam | `RFM_ESIK`, test `crm.test.js:36` |
| M profilde, segmenti belirlemiyor | Tam | |
| Hiç siparişi olmayanlar ayrı | Tam | `neverRented` |
| Tıklanabilir harita, müşteri listesi | Tam | Matris hücresi müşteri listesine `r` ve `f` filtresiyle gidiyor |
| Seçilebilir gözlem penceresi | Kısmi | Referans günü seçiliyor; pencere 365 güne sabit (`RFM_DONEM_GUN`) |
| Makine öğrenmesi tahmini gibi sunulmuyor | Tam | Belge ve ekran metni |

### Adım 14 · Kohort

| Gereksinim | Durum | Kanıt |
|---|---|---|
| İlk geçerli kiralama ayı, M0/M1/M2, kişi bir kez | Tam | `kohortHesapla`; bölüm 2'de doğrulandı |
| Kısmi ay işaretli, gözlenen sıfır %0 | Tam | `partial`, `rate: 0` |
| Gelecek ay "gözlenmedi" yazılı | Kısmi | Hücre boş, metin yalnız ekran okuyucuda |
| Yüzde yanında pay/payda | Kısmi | Yalnız hücreye tıklayınca |
| "200 kişiden 76" testi | Eksik | Bu çalışmada elle doğrulandı; projede test yok |

### Adım 15 · Bütünleştirme ve kalıcılık

| Gereksinim | Durum | Kanıt |
|---|---|---|
| Ortak veri kaynağı | Tam | Site ve CRM aynı SQLite veri tabanında; sentetik kaynak ayrı tablolarda |
| Kalıcılık, yedek ve geri yükleme | Tam | `npm run db:backup`, `db:restore`; denetimli yedek |
| Yeni müşteri → kiralama → profil ve panel senaryosu | Tam | `crm.test.js:268` |
| JSON dışa/içe aktarma | Uyarla | Gerekmiyor; veri tabanı yedeği daha güvenli |

### Adım 16 · Uçtan uca test

| Gereksinim | Durum | Kanıt |
|---|---|---|
| C1/C2/C3 Ekim testi | Eksik | Motor doğru sonucu veriyor (bölüm 2), ama projede test yok |
| Rol, filtre, boş dönem, geçersiz giriş, iptal, destek, yedek | Kısmi | Rol matrisi (`crm.test.js:126`), iptal, destek ve göç geri alma testleri var. Boş dönem ve yedek dönüşü CRM testinde yok. |
| Adım, beklenen, gerçekleşen, kanıt ve PASS/FAIL/NOT RUN tablosu | Kısmi | Faz raporlarında var; Hafta 11 formatında tek tablo yok |

### Sunumdaki diğer sahneler

| Sahne | Durum | Not |
|---|---|---|
| Edinim, elde tutma, geliştirme | Kısmi | Edinim (yeni kiralayan) ve elde tutma (tekrar, kohort) var. Geliştirme ölçüsü yok: teklif kabulü, sepet değerinin artması. BendeVar karşılığı çok kalemli kiralama ve tamamlayıcı eşya önerisi olabilir. |
| Operasyonel ve analitik CRM | Tam | İki taraf da var; aynı kayıt ikisini besliyor |
| "Fişte üç ürün, kaç sipariş?" | Tam | Çok kalemli kiralama bir kez sayılıyor (`crm_v_rentals`) |
| Churn, pasifleşme | Kısmi | RFM "Risk altında" ve "Uykuda" var. Pasifleşme eşiği tanımlı değil ve kategori aralığına göre ayarlanmıyor. |
| Sınıf görevi: Şampiyonlara ayrıcalık, Risk altındakilere geri kazanım; 30 günlük dönüş ve dönen başına maliyet | Eksik | Segment hedefli kampanya ve simülasyon var. Karşılaştırma grubu, 30 günlük dönüş ve dönen başına maliyet yok. |
| Çıkış görevi: bir göstergeyi kaynağına kadar izlemek | Kısmi | Kayda geçiş var, pay/payda açıklaması yok |

## 4. Hatalı hesaplamalar ve veri tutarsızlıkları

Hesap formüllerinde hata bulunmadı. Aşağıdakiler veri ve tanım sorunlarıdır.

1. **İptal oranı hedefin iki katına yakın.** Referans sette 264 / 2.500 = %10,6 iptal var (hedef %3–6). Günlük devam %7 ile üretiyor (`server/db/crm-canli.js:139`). BendeVar'da "iptal" iki ayrı olayı karıştırıyor: sahibin talebi reddetmesi ya da süresinin dolması, ve onaylanmış kiralamanın iptali. Restoranda bu ayrım yok. Uyarlama ve veri düzeltmesi birlikte yapılmalı (plan A1).
2. **Aralık ortalaması bandın altında.** Günlük devamın Aralık ortalaması 340,35 TL; Ocak–Ekim 374,42 TL. Devam üreticisi fiyat karışımını referansla aynı tutmuyor.
3. **Müşterilerin %38'i hiç kiralamamış görünüyor.** 349 / 910 sentetik müşterinin geçerli kiralaması yok; 315'i hiç talep açmamış ve yalnız 21'i eşya sahibi. Kasım'dan beri eklenen 110 kişiden 57'si hiç kiralamadı. Liste varsayılan olarak en yeni kayda göre sıralandığı için ilk sayfa bu kişilerle doluyor. "Hiç kiralamadı" etiketi de üç farklı durumu tek adla gösteriyor: yeni katılan, yalnız eşya sahibi, gerçekten pasif.
4. **İadenin dönemi belirsiz.** Kısmi ya da tam iade, iadenin yapıldığı gün değil, kiralamanın tamamlandığı dönemde netten düşüyor. Ay kapandıktan sonra yapılan bir iade, geçmiş ayın satışını değiştirir. Hoca bu kuralın açıkça yazılmasını istiyor (istem 02). İki seçenek var: kural olduğu gibi kalıp yazılır, ya da iade kendi gününe yazılır. Karar gerekiyor.
5. **Açık talep tanımı hocanınkinden geniş.** Hoca "Açık veya İşlemde" diyor. Bizim tanımımız "Yanıtını bekliyor" durumundakileri de sayıyor. Bu BendeVar'a uygun bir tanım, ama ekranda ve belgede fark olarak yazılmalı.
6. **Sentetik taleplerde ilk yanıt zamanı yok.** Bu yüzden sentetik kaynakta ilk yanıt süresi ve hedef uyumu her zaman "hesaplanamıyor".
7. **Web kaynağı boş görünüyor.** 15 web müşterisi (10'u demo), 1 geçerli kiralama (110 TL), 2 taslak kampanya var. Kullanıcının gördüğü "veri yok" ekranlarının nedeni bu. Hesap doğru, ama ekran nedenini söylemiyor ve sentetik kaynağa geçmeyi önermiyor.
8. **Belgede eski sayı kalacak.** `docs/kpi-tanimlari.md` Ekim için %35,1 ve 205 aktif kiralayan yazıyor. Veri seti yeniden üretilirse bu sayılar ve testteki beklenen değerler birlikte güncellenmeli.

## 5. MOLO'dan kopyalanmaması gerekenler

| MOLO'ya özgü | Neden kopyalanmamalı | BendeVar karşılığı |
|---|---|---|
| Rezervasyon: masa, saat, kişi sayısı | BendeVar'da masa ve misafir yok | Teslim ve iade takvimi: alış/iade günü, eşya, teslim yöntemi, sahip onayı |
| Menü ürünleri, sipariş kalemi | Eşya bir kişinin malıdır, stok değildir | İlan (eşya), sahibi, kategori, günlük fiyat, depozito |
| Net satış = işletmenin geliri | BendeVar kiralama bedelinin yalnız %10'unu alır | İki ayrı ölçü: net kiralama hacmi ve net komisyon geliri. Depozito gelir değildir. |
| Tek taraflı müşteri | Aynı kişi hem kiracı hem eşya sahibi olabilir | Kiracı ölçüleri ve eşya sahibi ölçüleri (aktif ilan, yanıt süresi, onay oranı, kazanç) |
| 60 gün gelmeme = pasifleşme | Kiralama ihtiyacı mevsimlik ve seyrek (kamp yazın, matkap yılda bir) | Kategoriye ve kişinin kendi kiralama aralığına göre pasiflik |
| Acil talebe 2 saatte ilk yanıt | MOLO'nun örneği | BendeVar hedefleri korunur: acil 4, yüksek 24, normal 48, düşük 72 saat. Çözüm hedefi eklenir. |
| Öncelikli rezervasyon ayrıcalığı (Şampiyonlar) | Restorana özgü | Yeni ilanları önce görme ya da depozito kolaylığı. Komisyon indirimi %10 modelini bozacağı için önerilmez. |
| Kasa, fiş | Fiziksel kasa yok | Ödeme defteri ve mutabakat (zaten var) |
| React Artifact | Ders atölyesi için | Mevcut sunuculu yapı korunur; site ile CRM aynı veriyi kullanıyor |

## 6. Hocanın 8 göstergesinin BendeVar karşılığı

| Hoca | BendeVar panelinde | Şu an |
|---|---|---|
| Net satış | Net kiralama hacmi + net komisyon geliri (iki kart) | Panelde |
| Geçerli sipariş | Geçerli kiralama | Panelde |
| Aktif müşteri | Aktif kiralayan | Panelde |
| Yeni müşteri | Yeni kiralayan | Panelde |
| AOV | Ortalama kiralama tutarı | Analitikte, panele taşınmalı |
| Tekrar satın alma | Tekrar kiralama oranı | Analitikte, panele taşınmalı |
| Açık destek talebi | Açık destek talebi (dönem sonu) | Panelde |
| Ortalama çözüm süresi | Ortalama çözüm süresi | Hizmet ve analitikte, panele taşınmalı |

Önerilen sonuç: **9 kart.** Hocanın 8'i, artı komisyon geliri. "Net satış" iki karta ayrıldığı için sayı 9 olur. İsteğe bağlı bir 10. kart: dönemde en az bir kiralama veren **aktif eşya sahibi**.

## 7. Mevcut sistemin hocanın beklentisini aştığı noktalar

Bunlar korunmalı:

- **Gerçek web sitesiyle bütünleşik.** Hesap açılınca müşteri kaydı tetikleyiciyle oluşuyor; ekip iptali sitede görünüyor (`crm.test.js:268`).
- **Kaynaklar karışmıyor.** Web ve sentetik hiçbir ölçüde toplanmıyor; sentetik kayıt değiştirilemiyor.
- **Bağımsız doğrulama.** Göstergeler, RFM, kohort ve kampanya testlerde ayrı SQL ile yeniden hesaplanıyor (`crm.test.js:174, 204, 230, 315`).
- **Komisyon kayda yazılıyor.** Oran değişse de eski kiralamalar kendi oranıyla kalıyor; Sistem ekranı oran geçmişini gösteriyor.
- **Finans güvencesi.** Ödeme defteriyle mutabakat var; depozito gelirden ayrı.
- **Kampanya.** İzin, gönderim anına göre denetleniyor. Kaynak verideki 35 dönüşüm iddiasının 21'i kurala uymadığı için reddediliyor. Simülasyon %95 Wilson aralığıyla veriliyor.
- **Destek.** Yeniden açılan talebin önceki çözümü korunuyor; ilk yanıt ve çözüm ayrı ölçülüyor.
- **Güvenlik.** Rol matrisi sunucuda; bayat düzenleme reddediliyor; denetim kaydı tutuluyor.
- **Veri tabanı.** Geri alınabilir göçler, denetimli yedekleme.
- **CRM asistanı.** Sayıları CRM hesaplıyor, model yalnız yorumluyor (P17).
- **Canlı veri.** Sentetik veri günlük devamla bugüne uzanıyor ve 20 saniyede bir yenileniyor.

## 8. Geliştirme planı

Her aşama ayrı onayla başlar ve testleri, belgeleri, ekran görüntüsü ve commit'iyle kapanır. Sıralama ölçütü: önce hocanın kabul ölçütleri ve veri doğruluğu, sonra görünürlük, en son ek modüller.

### Aşama A · Veri doğruluğu ve kanıt (öncelik: kritik)

| No | İş | Kabul ölçütü |
|---|---|---|
| A1 | Talep sonucu iki ayrı durum olur: "reddedildi / süresi doldu" ve "iptal" (onaydan sonra). Sentetik üreticide iptal %3–6 bandına alınır. | Veri profilinde iptal %3–6; reddedilen talepler ayrı sayılır |
| A2 | Müşteri davranışı düzeltilir: yeni katılanların çoğu ilk 30 günde kiralar; "yalnız eşya sahibi" ve "henüz kiralamadı" ayrı türlerdir. | Hiç talebi olmayan sentetik müşteri en çok %15; yalnız sahip olanlar ayrı etiketli |
| A3 | Günlük devam, referansla aynı fiyat ve kategori karışımını kullanır. | Her ayın ortalaması 350–450 TL |
| A4 | Hedef ve gerçekleşen karşılaştırmalı veri profili (Sistem ekranı ve belge) | Her hedefin yanında gerçekleşen ve sapma |
| A5 | Veri kalitesi denetimi 16 kontrole çıkar. Her biri PASS/FAIL/NOT RUN, görülen değer, beklenen kural ve sorunlu örnekle gösterilir. | 16 satır; bilerek bozulmuş bir kayıt testte FAIL verir |
| A6 | Hocanın altın testleri projeye eklenir: C1/C2/C3, C2 tamamlanınca, boş dönem, 200 → 76, RFM sınırları, iki müşteride yalıtım. | Testler geçer; beklenen değerler hocanın sayılarıdır |
| A7 | İade dönemleme kuralı kararlaştırılır, koda ve belgeye yazılır. | Ay kapandıktan sonraki iade testi kuralı doğrular |

**Dikkat.** A1–A3 referans sentetik veriyi yeniden üretir. Ekim'in %35,1'i gibi raporlanmış sayılar değişir. Önce yedek alınır. Eski veri seti sürümüyle saklanır ve yenisi `ders-20261207-v2` adıyla yüklenir. Web kayıtlarına dokunulmaz.

### Aşama B · Yönetici paneli (öncelik: yüksek)

| No | İş | Kabul ölçütü |
|---|---|---|
| B1 | Panelde 9 kart (bölüm 6), önceki dönem karşılaştırmasıyla | Analitikteki değerlerle aynı |
| B2 | Eksik 3 grafik: kiralama sayısı trendi, destek durum dağılımı, kiralama tutarı dağılımı (fiyat aralıkları) | 5 grafiğin hepsi aynı filtreyle |
| B3 | Her kartta "Nasıl hesaplandı": pay, payda, dahil ve hariç olanlar, kayıt listesine bağlantı | Ekim'de AOV kartı "112.063 TL ÷ 308 kiralama" gibi okunur |
| B4 | Web kaynağı boşsa nedenini söyleyen ve sentetik kaynağa geçmeyi öneren boş durum | Web kaynağında boş grafik yerine açıklama |

### Aşama C · Müşteri yönetimi (öncelik: yüksek)

| No | İş | Kabul ölçütü |
|---|---|---|
| C1 | CSV dışa aktarma: filtrelenmiş liste, yalnız rolün görebileceği alanlar, Excel'de Türkçe karakterler doğru | Filtre değişince satır sayısı değişir; e-posta yalnız yetkili role gider; formül enjeksiyonu engellenir |
| C2 | Arşivleme: CRM kaydı arşivlenir; web hesabı için askıya alma ayrı kalır; arşivlenenin geçmişi ve ölçüleri korunur | Arşivden sonra Ekim ölçüleri değişmez |
| C3 | Listede "Hiç kiralamadı" yerine üç etiket: yeni, yalnız eşya sahibi, pasif. Varsayılan sıralama son kiralamaya göre. | İlk sayfa dolu müşterilerle açılır |
| C4 | Profil özetine ilk kiralama tarihi ve kiralama aralığı | Profil ile liste aynı değeri gösterir |

### Aşama D · Operasyon: takvim ve destek (öncelik: orta)

| No | İş | Kabul ölçütü |
|---|---|---|
| D1 | Teslim ve iade takvimi (rezervasyon karşılığı): gün ve hafta görünümü, teslim yöntemi, onay durumu | Talep, onay ve iptal takvime doğru yansır |
| D2 | Destekte çözüm hedefi (öncelik başına), hedefi aşan kayıt listesi | Hedefi aşan örnek kayıt testte görünür |
| D3 | Sentetik taleplere ilk yanıt zamanı üretilir | Sentetik kaynakta ilk yanıt süresi hesaplanır |
| D4 | Açık talep tanımı ekranda: "Açık, İşlemde, Yanıtını bekliyor; dönem sonu" | Belge ve ekran aynı |

### Aşama E · Analitik ve kampanya (öncelik: orta)

| No | İş | Kabul ölçütü |
|---|---|---|
| E1 | Kohort hücrelerinde pay/payda ve görünür "gözlenmedi" | Gözle ve ekran okuyucuyla aynı bilgi |
| E2 | RFM gözlem penceresi seçilebilir (90 / 180 / 365 gün) | Pencere değişince F ve M değişir, R değişmez |
| E3 | Segment karşılaştırması (sınıf görevi): Şampiyonlar ve Risk altındakiler için teklif alan ve almayan gruplar; 30 günlük dönüş ve dönen başına maliyet | Maliyet girilmemişse "hesaplanamaz" |
| E4 | Pasifleşme sinyali, kategoriye ve kişinin kendi aralığına göre (RFM'nin yerine değil, yanında) | Kural belgede; tahmin gibi sunulmaz |
| E5 | Geliştirme ölçüsü: çok kalemli kiralama oranı ve tamamlayıcı eşya önerisinin kabulü (sentetik) | Ölçü sözlükte, pay/payda görünür |

### Aşama F · Görev ve yetki (öncelik: düşük)

| No | İş | Kabul ölçütü |
|---|---|---|
| F1 | Görev listesi: atanmış talepler, geciken iadeler, incelenecek ilanlar; "bana ata" ve atananı değiştir | Her görev sahibine görünür; atama denetim kaydına yazılır |
| F2 | Rol ve erişim matrisi ekranı: rol başına modül ve işlem | Ekran, sunucudaki gerçek kuraldan üretilir |

### Aşama G · Belgeler ve son sürüm (öncelik: zorunlu kapanış)

| No | İş |
|---|---|
| G1 | `kpi-tanimlari.md` hocanın biçimine getirilir: iş sorusu, formül, tablo.alan, tarih alanı, istisnalar, örnek |
| G2 | `crm-veri-sozlugu.md`: MOLO'nun 10 varlığı ↔ BendeVar eşleme tablosu |
| G3 | Hafta 11 biçiminde uçtan uca sonuç tablosu: adım, beklenen, gerçekleşen, kanıt, PASS/FAIL/NOT RUN |
| G4 | Ekran görüntüleri (1440, 390, 320), `progress.md`, yeni ZIP |

**Önerilen sıra:** A → B → C, ardından D ve E, en son F. Her aşamada G'nin ilgili parçası yapılır. A tamamlanmadan B'nin ekran görüntüleri alınmamalı, çünkü sayılar değişecek.

## 9. Onayınızı bekleyen kararlar

1. **Sentetik veri.** Referans veri seti düzeltilip yeniden üretilsin mi (A1–A3)? Raporlanmış sayılar değişir; eski set yedekte kalır.
2. **İade dönemi.** İade, kiralamanın tamamlandığı aya mı yazılsın (bugünkü davranış), yoksa iadenin yapıldığı aya mı?
3. **Panel.** Önerilen 9 kart uygun mu, "aktif eşya sahibi" de eklensin mi?
4. **Kapsam.** Hepsi mi yapılsın, yoksa önce yalnız A–C mi?

Bu belge dışında projede değişiklik yapılmadı. Geliştirme veri tabanı yalnız salt okunur bağlantıyla incelendi.
