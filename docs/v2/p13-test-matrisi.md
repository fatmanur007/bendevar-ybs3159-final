# P13: Gereksinim ve test matrisi

Tarih: 2026-12-19. Ortam: Windows 11, Node 26.14, yerel sunucu, Chrome (DevTools MCP, internet kapalı). Bütün kullanıcılar sentetiktir; gerçek ödeme, e-posta ya da dış servis çağrısı yoktur.

**PASS:** çalıştırıldı ve beklenen sonuç görüldü. **FAIL:** çalıştırıldı, beklenen olmadı. **KISMİ:** bir bölümü doğrulandı. **NOT RUN:** çalıştırılmadı; başarılı sayılmaz.

Otomatik paket: `npm test`. Tarayıcı adımları, geliştirme verisini kirletmemek için geri yüklenmiş bir veri tabanı kopyasında yapıldı.

## 1. Uçtan uca ana senaryo

Otomatik karşılığı: `node --test server/test/uctan-uca.test.js` (10 adım, iki yeni sentetik kullanıcı). Tarayıcıda sahip olarak demo hesabı `ayse`, kiracı olarak yeni açılan sentetik hesap kullanıldı.

| Adım | API testi | Tarayıcı | Tarayıcıda görülen |
|---|---|---|---|
| Kayıt, e-posta doğrulama, giriş | PASS | PASS | Boş form reddedildi; kayıt, kod, giriş, kaldığı ilana dönüş |
| Arama (semt ve tarih) | PASS | KISMİ | Hatalı tarih ve boş sonuç denendi; semt + tarih araması bu turda yalnız API'de |
| İlan ayrıntısı | PASS | PASS | 2 gün × 110 TL = 220 TL, depozito ayrı |
| Favori | PASS | NOT RUN | Bu turda tıklanmadı (P05'te denenmişti) |
| Talep | PASS | PASS | Gönder düğmesine art arda iki basış tek talep üretti |
| Sahip onayı | PASS | PASS | Panelden "Yanıtla", saatler, onay |
| TEST ödemesi | PASS | PASS | Kart reddi → açıklayan ileti, günler tutulu kaldı → ikinci deneme başarılı |
| Teslim ve iade, iki taraflı | PASS | PASS | Durum: Kirada → Tamamlandı (erken iade yolu) |
| Değerlendirme | PASS | PASS | İlan sayfasında göründü; içindeki HTML düz metin kaldı |
| Destek talebi | PASS | PASS | Talep açıldı, yönetim listesinde göründü. Personel yanıtı yalnız API testinde |
| Yönetim ve analitik | PASS | PASS | Talep, kiralama, başarısız + başarılı ödeme ve komisyon (26,40 TL) kayıtlarda |
| Çıkış | PASS | PASS (düzeltmeden sonra) | Bkz. bölüm 6 |

## 2. Alternatif senaryolar

| Senaryo | Sonuç | Kanıt |
|---|---|---|
| Konum izni reddi | PASS | Tarayıcı, ret benzetimiyle: "Konum izni verilmedi. Sorun değil: semtini listeden seçebilirsin." |
| Boş sonuç | PASS | Tarayıcı, `urunler.html?q=zzqxyok`: öneri ve "Bütün ölçütleri temizle" |
| Geçersiz tarih (eksik, geçmiş, ters) | PASS | Tarayıcı: üç ayrı Türkçe ileti; API: alan hatasıyla 400 |
| Çift rezervasyon | PASS | API: eşzamanlı iki onaydan biri 409; veri tabanı tetikleyicisi ayrıca engeller |
| Kötü dosya yükleme | PASS | API: SVG, çalıştırılabilir, sahte uzantı, bozuk, küçük, 10 MB üstü |
| Yetkisiz erişim | PASS | API: 401 / 403 / 404; tarayıcı: üye `yonetim.html`'de "Bu sayfaya erişimin yok" |
| Süresi dolan tutma | PASS | API: günler açılır, iş ikinci kez çalışınca yinelenen kayıt yok |
| Ödeme başarısızlığı | PASS | API: kart, 3DS, depozito reddi; tarayıcı: kart reddi |
| Webhook tekrarı ve sahte imza | PASS | API: tekrar zararsız; imzasız, yanlış, eski imza reddedilir |
| İptal ve iade | PASS | API: ücretsiz, geç (%50), sahip ve sistem iptali |
| Geç iade, hasar, uyuşmazlık | PASS | API: otomatik bedel yok, kararı yalnız yönetici verir |
| Ağ kesintisi | KISMİ | Ödeme sayfasında istek hatası benzetildi: "Sunucuya ulaşılamadı…", düğme yeniden kullanılabilir. Harita karosu yokken liste ve noktalar çalıştı. Tarayıcının gerçek çevrimdışı kipi kullanılamadı; diğer formlar bu durumda denenmedi |

## 3. Rotalar, bağlantılar, erişilebilirlik, hız

| Kontrol | Sonuç | Kanıt |
|---|---|---|
| Eski altı rota | PASS | `index`, `urunler`, `galeri`, `hakkimizda`, `iletisim`, `kirala`: 200; içlerindeki yerel bağlantı, stil, betik ve görsellerde kırık yok |
| Bütün sayfaların yerel bağlantıları | PASS | `static.test.js` |
| **Her** düğmenin tek tek tıklanması | KISMİ | Ana akıştaki düğmeler tıklandı; tüm düğmelerin dökümü çıkarılıp tek tek denenmedi |
| 404 ve 500 | PASS | 404: 1440 ve 390'da, iç içe yolda da görüldü, taşma yok. 500: yalnız API testi |
| Lighthouse erişilebilirlik (mobil) | PASS | Ana sayfa, Keşfet, ilan, kiralama: 100. Otomatik puandır, WCAG uygunluğu kanıtı değildir |
| Lighthouse en iyi uygulamalar (mobil) | PASS | 100 / 96 / 96 / 100. 96'ların nedeni internetsiz ortamda yüklenmeyen harita karoları |
| Lighthouse SEO (mobil) | 66, **beklenen** | Tek eksik, demo siteyi bilerek dizine kapatan `noindex` |
| LCP ve CLS (yerel, 390, işlemci 4× yavaş) | PASS | Ana sayfa 424 ms, Keşfet 464 ms, ilan 1136 ms; CLS hepsinde 0. Ağ yavaşlatılmadı, gerçek kullanıcı verisi değildir |
| INP | NOT RUN | Bu turda ölçülmedi; P12'de tek etkileşimde 56 ms |

## 4. Ana sözleşme kabul matrisi

| Gereksinim | Durum | Not |
|---|---|---|
| Altı rota ve özgün varlıklar korunur | PASS | Yeni sayfalar eklendi |
| Tek hesapla kiracı ve sahip | PASS | `staff.test.js` |
| Tarih aralığı [başlangıç, bitiş), en az 1 gün | PASS | Sunucu ve veri tabanı |
| %12 komisyon yapılandırılabilir, depozito gelir değil | PASS | `COMMISSION_RATE_BP`; oran demo varsayımıdır |
| Rezervasyon, ödeme, uyuşmazlık, depozito ayrı durumlar | PASS | P08 ve P09 testleri |
| Sahte güven işareti yok, demo açıkça etiketli | PASS | "Demo ilan", "TEST ortamı", konsept görsel notları |
| WCAG 2.2 AA hedefi | KISMİ | Otomatik denetim temiz; ekran okuyucu, %200 yakınlaştırma NOT RUN |
| 1440 / 1920 / 768 / 390 / 320 görsel kontrol | KISMİ | Tümü P12'de; P13'te altı rota 1440 ve 390 |
| Sır, kart, kimlik bilgisi depoda yok | PASS | Dosya ve git geçmişi taraması |
| Sunucu doğrulaması, yetki, sınırlama, idempotency, imza | PASS | `p13-guvenlik-ve-riskler.md` |
| Yedekten geri dönüş | PASS | `yayin.test.js` ve elle komut denemesi |
| Canlı dağıtım, gerçek ödeme ya da kayıt yok | PASS | Yapılmadı |

## 5. NOT RUN

- `npm audit`: paket listesini npm'e gönderir, ayrıca izin verilmedi. Güncel açık taraması **yapılmadı**.
- Firefox, Safari, Edge, gerçek telefon, ekran okuyucu, %200 yakınlaştırma.
- Gerçek harita karoları.
- HTTPS, ters vekil, gerçek alan adı ve üretim sunucusu. Üretim ayarları yalnız testte denendi.
- Yük testi, sızma testi.

## 6. P13'te bulunan ve düzeltilen hatalar

1. **Ana sayfa başlığı:** ş, ğ, y, p kuyrukları satır maskesinde kesiliyordu (1440'ta belirgin). Maske payı büyütüldü; 1440 ve 390'da yeniden görüldü.
2. **Çıkış yap:** güvenlik belirteci eskiyse "Yeniden dene" her seferinde başarısız oluyordu. Artık hatadan sonra belirteç yenilenir. Doğrulama: eski belirteçle 403, ikinci basışta 204 ve kapalı oturum. Ön yüz testi olmadığından otomatik korunmuyor.

## 7. Yeniden üretme

1. `npm install`, `npm run db:migrate`, `npm run db:seed`, `npm start`.
2. `kayit.html` ile hesap aç; "Yerel posta kutusu" bölümünden kodu al, giriş yap.
3. `ilan.html?id=3` için bugünden başlayan iki gün seç, talep gönder.
4. Gizli pencerede `ayse` ile `panel.html#talepler` › Yanıtla › saatler › Onayla.
5. Kiracıyla öde: önce "Kart reddedildi", sonra "Ödeme başarılı".
6. İki tarafta teslim, sonra iade ("Erken iade" bölümü); ardından değerlendirme.
7. `destek.html`'den talep aç; `yonetici` ile `yonetim.html`'de kontrol et.
