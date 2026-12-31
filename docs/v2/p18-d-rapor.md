# P18-D teslim raporu: kiralama takvimi ve müşteri hizmetleri

**Tarih:** 2026-12-21. **Dal:** `v2/p17-ai-asistan`. **Durum:** **Onaylandı (2026-12-21).** Kullanıcı, D aşamasını test ortamındaki geliştirme ve testler açısından nihai olarak onayladı. E aşamasına geçilmedi.

**Onayla birlikte geçerli kararlar:**
1. 0018 göçü henüz gerçek geliştirme veri tabanına uygulanmayacak.
2. Gerçek veri tabanı için ayrıca yedek ve göç etki analizi hazırlanacak.
3. Gerçek veri tabanında herhangi bir değişiklikten önce kullanıcının açık onayı alınacak.
4. Bu rapor ve `docs/v2/ekran/p18-d/` ekran görüntüleri korunacak.
5. Tablet testinin yapılmadığı raporda belirtilmeye devam edecek (7. bölüm, test 21; 11. bölüm). **Güncelleme (2026-12-21):** tablet testi sonradan yapıldı; sonuçlar 14. bölümde. D onayı aynen korunuyor.
6. Kullanıcı ayrıca onay vermeden E aşamasına başlanmayacak.

Bütün geliştirme ve denemeler ayrı test ortamında yapıldı (`server/data/d-test/`). **Gerçek veri tabanına hiç dokunulmadı:** her adımdan önce ve sonra SHA-256 özeti aynı çıktı. Gerçek sunucu (8765) hep kapalı kaldı.

## 1. Yapılan geliştirmeler

### D1–D3: Teslim ve iade takvimi (yeni "Takvim" modülü)
- **Görünümler:** gün, hafta, ay ve tarih aralığı (liste). "Bugün" düğmesi, önceki ve sonraki.
- **Olaylar:** her kiralama iki olay verir: teslim (alış günü) ve iade (dönüş günü). Veriler ortak kiralama kayıtlarından gelir; ikinci bir kiralama kaydı yoktur.
- **Saat:** web kiralamasında planlanan teslim ve iade saati, Türkiye saatiyle gösterilir. Saati olmayan kiralama (bütün sentetik kayıtlar) **"Gün boyu"** görünür; saat uydurulmaz.
- **Durumlar:**
  - Varsayılan görünümde yalnız aktif kiralamalar var: onay bekleyen, onaylanan, kesinleşen, kirada, tamamlanan.
  - İptal edilen, reddedilen ve süresi dolan kayıtlar yalnız durum süzgeciyle ayrı ayrı seçilince görünür. Kesikli çerçeve ve "aktif değil" yazısıyla işaretlenir.
- **Özet sayıları:** yaklaşan teslim ve iade (bugünden 7 gün), geciken iade, onay bekleyen ve kesinleşmiş kiralama.
  - Yaklaşan ve geciken kuralları Bugünün İşleri ile aynıdır; testle doğrulanır.
- **Çakışma denetimi:** kesinleşmiş kiralamalarda aynı eşya için tarih çakışması aranır. Sonuç ekranda yazar.
  - Web veri tabanı çakışmayı zaten engelliyor.
  - Sentetik veride çakışma yok (0).
- **Olaya tıklama:** kiralamanın ayrıntı paneli açılır.

### D2: Süzgeçler
- **Mevcut süzgeçler:** kiralama durumu, eşya kategorisi, eşya sahibi ve kiralayan müşteri (ad ya da BV-M kodu), tarih aralığı, teslim türü ve iade türü.
- **Yetki:** Takvim yalnız yönetici ve operasyon çalışanına açık. Pazarlama çalışanı modülü görmez; sunucu da 403 döner.

### Teslim ve iade türü (B seçeneği, kullanıcı kuralları)
- Ekip, taraflarla kararlaştırdığı türü CRM'de kiralama ayrıntısındaki **"Teslim ve iade planı"** bölümünden kaydeder.
- **Seçenekler:**
  - Teslim: kiracı gelip alır, sahibi getirir, kararlaştırılmadı.
  - İade: kiracı geri getirir, sahibi gelip alır, kararlaştırılmadı.
- **Teslim ve iade birbirinden bağımsızdır.** İsteğe bağlı ekip notu eklenebilir.
- **Kayıt yoksa "Belirtilmemiş" yazar.** Geçmiş kayıtlar için tahmin yürütülmez.
- **İlanın sunmadığı seçenek kaydedilmez:** "sahibi getirir" yalnız bu seçeneği sunan ilanda kaydedilebilir.
- **Kapanmış kiralamada değiştirilemez.** Kapanmış kiralama: iptal, ret, süresi dolmuş, tamamlanmış.
- **Her değişiklik geçmişte kalır.** Kayıt değiştirilemez ve silinemez; denetim kaydı da düşer.
- **Web sitesine dokunulmadı:** kiralama formu ve çalışma düzeni değişmedi. Kiralama satırı da değişmez; testle doğrulandı.

### D4: Bugünün İşleri (korundu ve genişletildi)
- **Mevcut kartlar ve sayılar aynen duruyor.**
- **Yeni kartlar:** bugünkü teslimler, bugünkü iadeler, açık uyuşmazlıklar, "Takvimi aç" bağlantısı.
- **Sentetik veri:** uyuşmazlık kaydı yok. Ekranda "Bu veri setinde uyuşmazlık kaydı yok; uydurulmaz" yazar.

### D5: Destek talepleri
- **Atama:** talep, etkin yönetici ya da operasyon çalışanına atanabilir.
  - Pazarlama çalışanı ya da müşteri seçilemez.
  - Atama kaldırılabilir. Kapanmış talepte değişmez.
- **Ekip notları:** yalnız ekip görür, müşteriye gitmez. Değiştirilemez ve silinemez.
- **İşlem geçmişi:** açılış, ekip yanıtı, sorumlu değişikliği, not, öncelik değişikliği. Durum geçmişi ayrıca duruyor; yeniden açılma da görünür.
- **Müşteri adına talep:** ekip, sitede hesabı olan müşteri adına talep açabilir. Destek talepleri listesinden ya da Customer 360'taki "Destek talebi aç" düğmesinden açılır.
  - Talep müşterinin hesabına bağlanır ve müşteri sitede görür.
  - **E-posta ya da SMS gönderilmez.** Yalnız site içi bildirim düşer; bildirimin e-posta kopyası kapalıdır.
  - Hesabı olmayan müşteri ve sentetik müşteri için talep açılamaz; nedeni açıkça yazar.
- **Sentetik talepler salt okunurdur:** açılır, ayrıntı ve hedefler görünür, ama atama, yanıt ya da not eklenemez.
- **Customer 360 uyumu:** müşterinin "Destek ve iletişim" sekmesinde çözüm hedefi sütunu var. Sentetik talepler de açılabiliyor.

### D6: Hizmet hedefleri
İlk yanıt ve çözüm ayrı ayrı hesaplanır. Kurallar 10. bölümde.

### D7: Destek analitiği (Müşteri hizmetleri › Özet)
- **Gösterilenler:** dönemde açılan, çözülen ve açık talep; iki hedefe uyum oranı; yaklaşan ve aşılan talep sayısı; öncelik ve durum dağılımı.
- **B paneliyle aynı:** açık talep, ortalama ilk yanıt ve ortalama çözüm değerleri birebir aynıdır (testle doğrulanır).
- **Memnuniyet ölçülmüyor.** Ekranda "müşteriden puan toplanmıyor" yazar; uydurma oran yok.

### D9: Tasarım
- **Görünüm:** CRM'in mevcut renkleri, kutuları ve durum etiketleri kullanıldı. Durumlar renk **ve** yazıyla gösterilir.
- **Boş durum ve hata:** boş durum açıklamalı. Hata iletileri alanın yanında, ne yapılacağını söyler.
- **Mobil:** 375 px'te yatay kaydırma yok. Hafta ve ay görünümünde günler alt alta dizilir; olaysız günler gizlenir.

## 2. Değişen ve eklenen dosyalar

**Yeni dosyalar:**

| Dosya | İçerik |
|---|---|
| `server/db/migrations/0018_crm_operasyon.up.sql` / `.down.sql` | İki yeni tablo ve geri alma |
| `server/lib/crm-takvim.js` | Takvim olayları, süzgeçler, çakışma denetimi |
| `server/lib/crm-sla.js` | İlk yanıt ve çözüm hedefleri, uyum oranı |
| `server/routes/crm-operasyon.js` | Takvim, teslim türü, destek yönetimi ve analitik uçları |
| `js/crm-takvim.js` | Takvim ekranı |
| `server/test/crm-operasyon.test.js` | 17 yeni test |
| `docs/v2/p18-d-rapor.md` | Bu rapor |
| `docs/v2/ekran/p18-d/` | 15 ekran görüntüsü |

**Değişen dosyalar** (yalnız ekleme; mevcut değerler değişmedi):

| Dosya | Değişiklik |
|---|---|
| `server/app.js` | Yeni uç dosyasının kaydı (2 satır) |
| `server/routes/crm.js` | Takvim modülü oturuma eklendi. Bugünün İşleri'ne 3 yeni alan, talep listesine çözüm hedefi alanı ve süzgeci, Customer 360 destek kaydına hedef alanı eklendi |
| `js/crm.js` | Takvim modülü menüye eklendi |
| `js/crm-cekirdek.js` | Takvim simgesi, hedef durum adları ve renkleri |
| `js/crm-kira.js` | "Teslim ve iade planı" bölümü |
| `js/crm-hizmet.js` | Atama, hedefler, notlar, işlem geçmişi, sentetik talep paneli, yeni talep formu, analitik |
| `js/crm-genel.js` | Bugünün İşleri'ne 3 yeni kart |
| `js/crm-musteri.js` | Customer 360: "Destek talebi aç", çözüm hedefi sütunu |
| `css/crm.css` | Takvim stilleri ve mobil düzen |
| `docs/kpi-tanimlari.md` | Hizmet hedefleri bölümü |
| `server/test/migrations.test.js`, `crm.test.js`, `eposta.test.js`, `sahip.test.js` | Göç sayısı 17'den 18'e çıktığı için adım sayıları |

**Değişmeyenler:**
- Web sitesinin hiçbir sayfası ve dosyası.
- Kiralama, ödeme, iade ve komisyon kuralları.
- Gemini asistanı.
- Mevcut `/api/admin/*` uçları.

## 3. Veri tabanı değişiklikleri
Mevcut hiçbir tablo ve sütun değişmedi. Yalnız iki yeni tablo eklendi:

| Tablo | Amaç | Koruma |
|---|---|---|
| `crm_rental_handover_events` | Kiralama başına teslim ya da iade türü kaydı (tür, yöntem, not, yazan, an) | Yalnız yönetici ya da operasyon yazabilir. Değiştirilemez; kiralama durdukça silinemez. Yöntem listesi tabloda sınırlı |
| `crm_ticket_notes` | Destek talebine ekip notu | Yalnız yönetici ya da operasyon yazabilir. Değiştirilemez; talep durdukça silinemez. 3–1000 karakter |

## 4. Yeni göç
- **Göç:** `0018_crm_operasyon`, geri alınabilir (`.down.sql` iki tabloyu kaldırır).
- **Uygulandığı yer:** yalnız D test veri tabanı (`server/data/d-test/bendevar-d.sqlite`).
- **Test kopyasının yedeği:** önce `server/data/d-test/yedek/bendevar-d-0018-oncesi.sqlite` alındı.
- **Değişmeyen başlangıç kopyası:** `server/data/d-test/baslangic/` (özet `106ad5a6…`), dokunulmadı.
- **Testte doğrulanan:** göç bütün testlerde baştan sona uygulanıp geri alındı.

## 5. Yalıtım doğrulaması
- **Test sunucusu:** `.claude/launch.json` içindeki `bendevar-deneme` (port 8767).
  - Veri tabanı ve fotoğraf yolu yalnız `server/data/d-test/` klasörünü gösteriyor. E-posta sağlayıcısı kapalı (`EMAIL_PROVIDER=none`).
- **Bağlantı kanıtı:** gerçek veri tabanında 0018 uygulanmadığı için sunucu gerçek veri tabanıyla açılmayı reddederdi. Test sunucusu açıldı; yani test kopyasına bağlıydı.
- **Göç komutu:** veri tabanı yolu açıkça verilerek çalıştırıldı. Çıktı test dosyasının yolunu yazdı.
- **Otomatik testler:** her test dosyası kendi geçici veri tabanını kurar ve siler.

## 6. Gerçek veri tabanına dokunulmadığının kanıtı
- **Özet:** gerçek veri tabanının SHA-256 özeti her adımdan önce ve sonra `e5f8b010…a33487` çıktı. Son denetim sunucu kapatıldıktan sonra yapıldı.
- **WAL dosyası:** 0 bayt.
- **Göç durumu:** gerçek veri tabanında 0018 **uygulanmadı**; 17 göçte duruyor.
- **Sunucular:** 8765 ve 8767 kapalı.

## 7. Test sonuçları

| # | Test | Sonuç |
|---|---|---|
| 1 | `npm test` (bütün testler): 374/374 (önceki 357 + 17 yeni) | **GEÇTİ** |
| 2 | Yetki: girişsiz 401; müşteri ve pazarlama 403; yönetici ve operasyon 200; pazarlama takvim modülünü görmez | GEÇTİ |
| 3 | Takvim: tarih denetimi (ters, geçersiz, 93 günden uzun aralık), pasif durumlar ayrı, gün boyu, çakışma yok | GEÇTİ |
| 4 | Takvim, geciken ve yaklaşan sayılarında Bugünün İşleri ile aynı | GEÇTİ |
| 5 | Web kiralamasının saati Türkiye saatiyle (10:00 ve 18:30) | GEÇTİ |
| 6 | Teslim ve iade türü: varsayılan "Belirtilmemiş", bağımsız alanlar, kural dışı değer reddi, kapanan kiralamada kilit, kiralama satırı değişmez | GEÇTİ |
| 7 | Teslim türü ve ekip notu kayıtları değiştirilemez ve silinemez; müşteri yazamaz | GEÇTİ |
| 8 | Müşteri adına talep: hedef anı doğru, e-posta kuyruğa girmez, müşteri sitede görür | GEÇTİ |
| 9 | Atama: yalnız yönetici ve operasyon; pazarlama ve müşteri reddedilir | GEÇTİ |
| 10 | Not müşteriye görünmez | GEÇTİ |
| 11 | Yeniden açılma: çözüm süresi yeniden işler, ilk çözüm anı saklanır | GEÇTİ |
| 12 | Hesapsız ve sentetik müşteriye talep açılmaz; sentetik talep salt okunur | GEÇTİ |
| 13 | Hedef hesapları: sınır değerleri, eksik veri "Hesaplanamıyor", uyum oranı | GEÇTİ |
| 14 | Analitik, B panelinin açık talep ve ortalama süreleriyle aynı; memnuniyet yok | GEÇTİ |
| 15 | Göç geri alma ve yeniden uygulama (18 göç) | GEÇTİ |
| 16 | A/B/C regresyonu: 56 uç (aşağıda) | GEÇTİ |
| 17 | Tarayıcı: takvim, olaydan ayrıntı, teslim planı kaydı, atama, not, analitik, Bugünün İşleri | GEÇTİ |
| 18 | Mobil 375 px: yatay kaydırma yok (takvim hafta ve ay, talep paneli, Bugünün İşleri) | GEÇTİ |
| 19 | Asistan (Gemini) durumu: hizmet "hazır" görünüyor. Gemini'ye istek gönderilmedi | GEÇTİ |
| 20 | Konsol: güncel sayfada hata yok | GEÇTİ |
| 21 | Tablet 768, 820 ve 1024 px: 11 ekran (sonradan yapıldı, 14. bölüm) | **GEÇTİ** (3 sorun bulundu ve düzeltildi) |

## 8. Masaüstü ekran görüntüleri (1440 px)
Klasör: `docs/v2/ekran/p18-d/`.

| Dosya | Gösterdiği |
|---|---|
| `01-takvim-ay-sentetik-masaustu.jpg` | Ay görünümü, sentetik veri, geciken iade kutusu |
| `02-olaydan-kiralama-ayrintisi.jpg` | Olaya tıklayınca açılan kiralama ayrıntısı |
| `03-takvim-hafta-web-saatli.jpg` | Web kiralaması, saatli teslim (10:00) ve iade (18:30) |
| `04-teslim-plani-belirtilmemis.jpg` | Kayıt yokken "Belirtilmemiş" |
| `05-teslim-plani-kaydedildi.jpg` | Ekip kaydından sonra tür, yazan ve an |
| `06-destek-listesi-cozum-hedefi.jpg` | Talep listesinde çözüm hedefi sütunu |
| `07-talep-ayrinti-atama.jpg` | Talep paneli, sorumlu seçimi |
| `08-talep-ekip-notu-islem-gecmisi.jpg` | İki hedef, işlem geçmişi, ekip notu |
| `09-destek-analitigi-sentetik.jpg` | Destek analitiği |
| `10-bugunun-isleri-web.jpg` | Bugünün İşleri, yeni kartlar |

Görüntülerde yalnız demo ve sentetik hesaplar var.

## 9. Mobil ekran görüntüleri (375 px)

| Dosya | Gösterdiği |
|---|---|
| `11-mobil-takvim-hafta.jpg` | Hafta görünümü, alt alta günler |
| `12-mobil-bos-durum.jpg` | Boş durum iletisi |
| `13-mobil-takvim-ay.jpg` | Ay görünümü, durum yazılı |
| `14-mobil-talep-hedefleri.jpg` | Talep paneli, hizmet hedefleri |
| `15-mobil-bugunun-isleri.jpg` | Bugünün İşleri |

## 10. Hizmet hedefi (SLA) kuralları
Bunlar **iç operasyon hedefidir; hizmet garantisi değildir.** Ekranda da böyle yazar.

| Hedef | Acil | Yüksek | Normal | Düşük |
|---|---|---|---|---|
| İlk yanıt | 4 saat | 24 saat | 48 saat | 72 saat |
| Çözüm | 24 saat | 48 saat | 72 saat | 120 saat |

**Hesaplama kuralları:**
- **İlk yanıt:** açılıştan ekibin ilk yanıtına. Hedef anı açılışta yazılır ve değişmez. Ekibin müşteri adına açtığı talepte açılış iletisi yanıt sayılmaz.
- **Çözüm:** açılıştan son "Çözüldü" anına. Hedef, güncel önceliğe göre.
- **Saat durmaz:** "Müşteriyi bekliyor" durumunda da süre işler.
- **Yeniden açılan talep:** süre yeniden işler. İlk çözüm anı ve yeniden açılma geçmişi korunur.
- **"Hedef süre yaklaşıyor":** kalan süre hedefin dörtte birinden az.
- **"Hesaplanamıyor":** zaman bilgisi eksik ya da kayıt tutarsız. Süre tahmin edilmez.
- **Uyum oranı:** hedefinde tamamlanan ÷ (hedefinde + geç tamamlanan + hedefi aşılmış süren). Süren ve hesaplanamayan talep orana girmez.
- **Ayrıntılı tanım:** `docs/kpi-tanimlari.md`.

## 11. Bilinen sorunlar ve eksikler
- **Gerçek veri tabanında 0018 yok.** Gerçek geliştirme sunucusu (8765), 0018 uygulanana kadar "bekleyen göç var" diyerek **açılmaz**. Bu güvenlik kuralının sonucudur.
  - Uygulama ayrı onay ve öncesinde yedek gerektirir. Onay verilirse yapılacak işlem: yedek al, 0018'i uygula, doğrula.
- **Sentetik veride saat ve teslim türü yok.** Bütün sentetik olaylar "Gün boyu" ve "Belirtilmemiş" görünür; teslim ve iade türü süzgeci sentetikte gösterilmez.
- **Uyuşmazlık yalnız web kiralamasında var.** Sentetik veride uyuşmazlık kartı "kayıt yok" yazar.
- **Hesapsız müşteriye talep açılamıyor.** Destek talebi tablosu bir site hesabı istiyor. Sitede hesabı olmayan müşteri için talep açmak, tabloda değişiklik gerektirir; yapılmadı.
- **Saat hesabı mesai dışını ayırmıyor.** Hedefler duvar saatiyle ölçülür; gece ve hafta sonu da sayılır.
- **Eski talep olaylarında boşluk var.** Eski web taleplerinde (#1 gibi) durum geçmişi tutulmaya başlamadan önceki olaylar "Kayıt yok" görünür. Bu, önceki aşamalardan kalan durumdur.
- **Tablet genişliği:** ilk teslimde denenmemişti; sonradan denendi ve bulunan sorunlar düzeltildi (14. bölüm).
- **Tablo başlığındaki sıralama düğmeleri küçük.** "Öncelik" ve "Açılış" başlıklarındaki sıralama düğmeleri parmakla dokunmak için küçük (yaklaşık 16 px yükseklik). Bu düğmeler A/B/C'den gelen ortak tablo bileşenine ait; bütün CRM tablolarında aynı. D kapsamı dışında olduğu için değiştirilmedi.

## 12. A/B/C regresyonu
- **56 uç karşılaştırması:** 0018 uygulanmış test kopyasında, A, B ve C'nin 56 ucu D başlangıç kopyasındaki sonuçlarla karşılaştırıldı.
  - 56 ucun hepsi yanıt verdi.
  - **Değeri değişen tek alan:** karşılaştırma girişinden gelen "son giriş zamanı".
  - Eklenen alanlar yalnız yenileri: Bugünün İşleri'ndeki 3 alan ve Customer 360 destek kaydındaki hedef alanı.
- **B paneli:** 10 KPI ve 5 grafik aynı değerleri veriyor.
- **C:** müşteri listesi, Customer 360, CSV, arşiv ve roller aynı.
- **Testler:** `npm test` içindeki A, B ve C testleri geçti.
- **Korunanlar:** %10 komisyon, ödeme ve iade kayıtları, web sitesi ve Gemini değişmedi.

## 13. Yedek ve geri dönüş planı

| Ne | Nerede |
|---|---|
| Test veri tabanının 0018 öncesi kopyası | `server/data/d-test/yedek/bendevar-d-0018-oncesi.sqlite` |
| Değişmez başlangıç kopyası | `server/data/d-test/baslangic/bendevar-d-baslangic.sqlite` |
| Gerçek veri tabanı | Hiç değişmedi; önceki yedekler `server/data/` altında duruyor |

**Kodu geri almak:** D kodu tek bir yerel işlemde (commit). Geri almak için `git revert <işlem>` yeterli.

**Göçü geri almak** (yalnız test veri tabanı), 0018'i kaldırır:
```
DATABASE_PATH=server/data/d-test/bendevar-d.sqlite EMAIL_PROVIDER=none NODE_ENV=development node server/db/cli.js rollback 1
```

**Test ortamını baştan kurmak:** test veri tabanı yerine yedek ya da başlangıç kopyası konur.

**Gerçek veri tabanına uygulanırsa** (ayrı onayla): önce `node server/db/cli.js backup` ile yedek alınır. Sorun olursa aynı `rollback 1` komutu gerçek yol için çalıştırılır ya da yedekten dönülür.

## 14. Tablet denetimi (2026-12-21, sonradan eklendi)

İlk teslimde eksik kalan tablet denetimi yapıldı. D onayı aynen korunuyor; E aşamasına geçilmedi.

### Nasıl yapıldı
- **Ortam:** yalnız D test sunucusu (8767) ve D test veri tabanı. Gerçek sunucu (8765) açılmadı.
  - Sunucunun açılabilmesi, test veri tabanını kullandığını gösterir. Gerçek veri tabanında 0018 olmadığı için sunucu gerçek veri tabanıyla açılmaz.
- **Genişlikler:** 768 px ve 820 px (dikey tablet), 1024 px (yatay tablet).
  - 768 ve 820 px'te yan menü gizlidir; menü düğmesiyle açılır.
  - 1024 px'te yan menü sürekli açıktır; içerik alanı yaklaşık 780 px kalır.
- **Her ekranda ölçülenler:**
  - Sayfa genişliği ekranı aşıyor mu (yatay kaydırma)?
  - Ekranın dışına taşan öğe var mı?
  - Tablolar kutusuna sığıyor mu?
  - Kesilen ya da üst üste binen yazı var mı?
  - Açılan panel ekranın içinde mi?
  - Menü kullanılabiliyor mu?
  - Durum etiketlerinde renk ile birlikte yazı var mı?
- **Elle bakılanlar:** ekran görüntüleri tek tek incelendi. Takvim kayıtlarının okunurluğuna ve düğme boyutlarına bakıldı.
- **Gizlilik:** destek talepleri listesi "Mert" aramasıyla açıldı. Gerçek adlı hesap hiçbir ekran görüntüsünde yok.

### Bulunan sorunlar

| # | Ekran | Genişlik | Sorun | Durum |
|---|---|---|---|---|
| 1 | Takvim haftalık ve aylık | 1024 px | 7 günlük ızgara içerik alanına sığmadı. Sayfa yatay kaydı (1016 px > 1009 px). Hafta görünümünde kayıt adları 104 px genişliğindeki dar sütunlarda birkaç satıra bölündü ve okunması zorlaştı. | **Düzeltildi** |
| 2 | Destek talepleri listesi (ve talep paneli arkasındaki liste) | 768, 820, 1024 px | Tablo kutusuna sığmadı ve tablo içinde yatay kaydırma gerekti. Sığmayan kısım: 768 px'te 185 px, 820 px'te 133 px, 1024 px'te 161 px. "Çözüm" sütunu ilk bakışta görünmüyordu. | **Düzeltildi** |
| 3 | Takvim günlük ve tarih aralığı (liste) | 375 px (telefon) | Tablet denetimi sonrası yapılan telefon kontrolünde bulundu. Gün tablosu ekrana sığmadı. Sayfa yatay kaydı (586 px > 375 px). Bu sorun tablet düzeltmesinden önce de vardı: ilk teslimin mobil denetimi yalnız hafta, ay, talep paneli ve Bugünün İşleri ekranlarını kapsıyordu. | **Düzeltildi** |

Ekran görüntüsü: sorun 1'in düzeltme öncesi hâli denetim sırasında görüldü. Düzeltme hemen yapıldığı için kalıcı dosya olarak saklanmadı; ölçüm değerleri tabloda.

### Yapılan düzeltmeler (yalnız D arayüzü)

**Takvim (sorun 1):**
- Takvim kutusu artık kendi genişliğine göre dizilir (CSS container query). Ekran genişliği değil, kutunun gerçek genişliği kullanılır; yan menünün açık ya da kapalı olması sonucu bozmaz.
- **Kutu 860 px'ten genişse:** 7 sütunlu ızgara; masaüstünde (1440 px) görünüm değişmedi.
- **Kutu 520–860 px arasıysa (tabletler):** günler iki sütunlu kart olarak dizilir. Olaysız günler gizlenir.
- **Kutu 520 px'ten darsa (telefon):** günler tek sütunda alt alta.
- Önceki "900 px altı" kuralı bu kuralla değiştirildi; telefondaki görünüm aynı kaldı.

**Destek talepleri tablosu (sorun 2):**
- Yalnız bu tabloya `tablo-kap--dar` sınıfı eklendi.
- Kutu darsa hücre boşlukları azalır; sütun başlıkları ve durum etiketleri iki satıra inebilir.
- Kutu 760 px'ten darsa tablo yazısı bir boy küçülür (13 px).
- Bütün sütunlar ekranda kalır. Hiçbir sütun gizlenmedi; sıralama çalışmaya devam ediyor.
- Ortak tablo bileşenine yalnız isteğe bağlı bir sınıf adı seçeneği eklendi. Diğer tabloların görünümü değişmedi.

**Takvim gün ve liste tablosu (sorun 3):**
- Tabloya CRM'nin diğer tablolarında kullanılan telefon kart düzeni (`tablo--kart`) eklendi.
- Telefonda her olay bir kart olarak görünür: alan adı solda, değer sağda.
- Tablet ve masaüstünde tablo aynı kaldı.

**Değişen dosyalar:** `css/crm.css`, `js/crm-takvim.js`, `js/crm-hizmet.js` (bir satır), `js/crm-cekirdek.js` (bir satır). Sunucu kodu, veri tabanı yapısı ve A/B/C iş kuralları değişmedi.

### Sonuçlar (düzeltmeden sonra)

Ölçüt: sayfa yatay kaymıyor, ekran dışına taşan öğe yok, tablo kutusuna sığıyor, kesik ya da üst üste binen yazı yok, açılan panel ekranın içinde, menü kullanılabiliyor, durum etiketleri yazılı.

| # | Ekran | 768 px | 820 px | 1024 px |
|---|---|---|---|---|
| 1 | Yönetici paneli | GEÇTİ | GEÇTİ | GEÇTİ |
| 2 | Kiralama takvimi, günlük | GEÇTİ | GEÇTİ | GEÇTİ |
| 3 | Kiralama takvimi, haftalık | GEÇTİ | GEÇTİ | GEÇTİ (önce KALDI, düzeltildi) |
| 4 | Kiralama takvimi, aylık | GEÇTİ | GEÇTİ | GEÇTİ (önce KALDI, düzeltildi) |
| 5 | Takvim süzgeçleri | GEÇTİ | GEÇTİ | GEÇTİ |
| 6 | Kiralama ayrıntı paneli | GEÇTİ | GEÇTİ | GEÇTİ |
| 7 | Bugünün İşleri | GEÇTİ | GEÇTİ | GEÇTİ |
| 8 | Destek talepleri listesi | GEÇTİ (önce KALDI, düzeltildi) | GEÇTİ (önce KALDI, düzeltildi) | GEÇTİ (önce KALDI, düzeltildi) |
| 9 | Destek talebi ayrıntı paneli | GEÇTİ | GEÇTİ | GEÇTİ |
| 10 | Hizmet hedefleri (SLA) ve destek analitiği | GEÇTİ | GEÇTİ | GEÇTİ |
| 11 | Customer 360 (destek sekmesi) | GEÇTİ | GEÇTİ | GEÇTİ |

**Ek gözlemler:**
- **Menü:** 768 ve 820 px'te menü düğmesi çekmeceyi açıyor (290 px genişlik). Bir bölüme dokununca çekmece kapanıyor ve sayfa değişiyor. 1024 px'te yan menü sürekli görünür.
- **Süzgeçler:** 768 px'te kategori süzgeci "Elektronik" seçildi. Haftalık takvim 90 olaydan 33 olaya indi; adres de güncellendi; taşma olmadı. Tarih aralığı, durum, teslim türü ve iade türü süzgeçleri birlikte seçildi; web kiralaması #9 doğru listelendi.
- **Paneller:** kiralama ve talep panelleri açılış hareketi bitince ekranın içinde (768 px'te sol kenar 133 px, sağ kenar 753 px). Panel içinde yatay taşma yok.
- **Takvim kayıtları:** tablette iki sütunlu kartlarda eşya adı, kişi adı ve durum etiketleri tam okunuyor.
- **Renk ve yazı:** bütün durum etiketlerinde renkle birlikte yazı var; boş etiket bulunmadı.
- **Düğmeler:** sayfa düğmeleri ve form alanları en az 32 px yüksekliğinde. Tek istisna, tablo başlığındaki küçük sıralama düğmeleri (11. bölüm).

**Düzeltmeden sonraki diğer kontroller:**
- **Telefon (375 px):** sekiz D ekranında yatay kaydırma yok.
- **Masaüstü (1440 px):** haftalık takvim 7 sütun olarak aynı kaldı; sekiz ekranda taşma yok.

### Tablet ekran görüntüleri (`docs/v2/ekran/p18-d/tablet/`)

| Dosya | Gösterdiği |
|---|---|
| `768-01-yonetici-paneli.jpg` | Yönetici paneli |
| `768-02-takvim-gun.jpg` | Takvim, günlük |
| `768-03-takvim-hafta.jpg` | Takvim, haftalık (iki sütunlu kartlar) |
| `768-04-takvim-ay.jpg` | Takvim, aylık |
| `768-05-takvim-filtreleri.jpg` | Takvim süzgeçleri (tarih aralığı, durum, teslim ve iade türü) |
| `768-05b-kategori-filtresi.jpg` | Kategori süzgeci "Elektronik" |
| `768-06-kiralama-paneli.jpg` | Kiralama ayrıntı paneli, teslim ve iade planı |
| `768-07-bugunun-isleri.jpg` | Bugünün İşleri |
| `768-08-destek-talepleri.jpg` | Destek talepleri listesi |
| `768-09-talep-paneli.jpg` | Destek talebi paneli, hizmet hedefleri |
| `768-10-sla-analitik.jpg` | Destek analitiği |
| `768-11-musteri-360.jpg` | Customer 360, destek sekmesi |
| `820-01-menu-cekmece.jpg` | Menü çekmecesi açık |
| `820-03-takvim-hafta.jpg` | Takvim, haftalık |
| `820-04-takvim-ay.jpg` | Takvim, aylık |
| `820-06-kiralama-paneli.jpg` | Kiralama ayrıntı paneli |
| `820-08-destek-talepleri.jpg` | Destek talepleri listesi |
| `1024-01-yonetici-bugunun-isleri.jpg` | Yönetici paneli, Bugünün İşleri |
| `1024-02-takvim-gun.jpg` | Takvim, günlük |
| `1024-03-takvim-hafta.jpg` | Takvim, haftalık (düzeltme sonrası) |
| `1024-04-takvim-ay.jpg` | Takvim, aylık (düzeltme sonrası) |
| `1024-05-takvim-filtreleri.jpg` | Takvim süzgeçleri |
| `1024-06-kiralama-paneli.jpg` | Kiralama ayrıntı paneli |
| `1024-08-destek-talepleri.jpg` | Destek talepleri listesi (düzeltme sonrası) |
| `1024-09-talep-paneli.jpg` | Destek talebi paneli |
| `1024-10-sla-analitik.jpg` | Hizmet hedefleri ve destek analitiği |
| `1024-11-musteri-360.jpg` | Customer 360 |
| `375-takvim-gun-kart.jpg` | Telefon: gün tablosu kart düzeninde (sorun 3 düzeltmesi) |
| `1440-takvim-hafta-masaustu.jpg` | Masaüstü: haftalık takvim değişmedi |

### Yeniden çalıştırılan testler
| Test | Sonuç |
|---|---|
| `npm test` (bütün testler), bütün düzeltmelerden sonra, D test veri tabanıyla ve e-posta kapalıyken | **374/374 GEÇTİ**, 0 kalan, 0 atlanan |
| Tarayıcı: 11 ekran × 3 tablet genişliği, otomatik ölçüm ve ekran görüntüsü | **33/33 GEÇTİ** |
| Telefon (375 px) ve masaüstü (1440 px) geri kontrolü, sekiz D ekranı | GEÇTİ, taşma yok |
| Konsol | Güncel sayfada hata yok. Kayıttaki eski hatalar denetimden: sunucu kapalıyken yapılan istekler ve denetim sırasında sayfaya eklenmeye çalışılan, güvenlik kuralının (CSP) engellediği deneme stili. Uygulamanın kendi hatası değil. |
| A/B/C 56 uç karşılaştırması | **Yeniden çalıştırılmadı.** Bu düzeltmeler yalnız tarayıcı tarafındaki görünüm dosyalarını değiştirdi; sunucu kodu ve veri tabanı değişmedi. Uçların verdiği yanıtlar bu yüzden değişemez. Ortak tablo bileşenindeki değişiklik isteğe bağlı bir sınıf adıdır; A/B/C tabloları bunu kullanmaz. `npm test` içindeki A, B ve C testleri geçti. |

### Gerçek veri tabanı ve sunucular
- **Gerçek veri tabanı:** SHA-256 özeti denetimden önce (04:38) ve sonra (04:50) aynı: `e5f8b010…a33487`; WAL dosyası 0 bayt. 0018 göçü gerçek veri tabanına **uygulanmadı**. Gerçek veri tabanında hiçbir işlem yapılmadı.
- **Sunucular:** test sunucusu (8767) denetim için açıldı ve sonunda kapatıldı. Gerçek sunucu (8765) hiç açılmadı. İki kapı da şu an kapalı.
- **Tarayıcı:** ekran boyutu masaüstü ayarına döndürüldü.

## 15. Kapanış öncesi son kontroller (2026-12-21)

Kullanıcı tablet sonuçlarını yeterli buldu ve D'yi kapatmadan önce iki son kontrol istedi. Yeni özellik geliştirilmedi, kod değişmedi, E aşamasına geçilmedi.

### 15.1 A/B/C: 56 veri noktası yeniden karşılaştırıldı

Aynı karşılaştırma programı, şimdiki kodla (tablet düzeltmeleri dahil) yeniden çalıştırıldı. Her çalıştırma test veri tabanının ayrı bir kopyasında yapıldı; test veri tabanının kendisine yazılmadı.

| Karşılaştırma | Değeri değişen | Kaldırılan alan | Yeni alan | Sonuç |
|---|---|---|---|---|
| Tablet düzeltmesinden önceki sonuç ↔ şimdi (aynı veri) | 1: personelin "son giriş zamanı" | 0 | 0 | **Aynı** |
| D başlangıcı (D'den önce) ↔ şimdi (aynı veri) | 1: "son giriş zamanı" | 0 | yalnız D'nin eklediği alanlar (Bugünün İşleri'nde 3, Customer 360 destek kaydında 2) | **Aynı** |
| Tablet düzeltmesinden önceki sonuç ↔ güncel test veri tabanı | 1: "son giriş zamanı" | 0 | 0 | **Aynı** |

- 56 ucun hepsi 200 yanıtı verdi.
- "Son giriş zamanı" her çalıştırmada değişir, çünkü karşılaştırma programı giriş yaparak çalışır. Bu beklenen bir farktır.
- Sonuç: tablet düzeltmeleri A, B ve C'nin hiçbir verisini değiştirmedi.

### 15.2 A/B/C ekranları yeniden denetlendi

Test sunucusu (8767) yalnız bu denetim için açıldı ve sonra kapatıldı.

**Denetlenen 11 ekran:** genel bakış (sentetik ve web), müşteri listesi, Customer 360, kiralamalar, eşya ve ilanlar, finans, müşteri hizmetleri özeti, pazarlama, analitik, sistem yönetimi.

**Genişlikler:** 1440 px (masaüstü), 768 px (tablet), 375 px (telefon).

| Ölçüt | 1440 px | 768 px | 375 px |
|---|---|---|---|
| Sayfa yatay kayıyor mu? | Hayır (11/11) | Hayır (11/11) | Hayır (11/11) |
| Tablet düzeltmesindeki yeni kurallardan herhangi biri bu ekranlara uygulanıyor mu? | Hayır, 0 öğe | Hayır, 0 öğe | Hayır, 0 öğe |
| Hata kutusu | Yok | Yok | Yok |

- **Yeni kurallar neden etkilemiyor:** tablet düzeltmesindeki bütün yeni ve değişen CSS kuralları yalnız takvim öğelerine ve yalnız destek talepleri tablosunun kutusuna (`tablo-kap--dar`) bağlı. Bu sınıflar A/B/C ekranlarının hiçbirinde yok (her ekranda ve her genişlikte sayıldı: 0). Ortak tablo bileşenindeki değişiklik isteğe bağlı bir sınıf adıdır; A/B/C tabloları onu kullanmaz. Bu yüzden A/B/C ekranlarının görünümü tablet düzeltmesinden önceki hâliyle aynıdır.
- **B paneli değerleri:** 10 göstergenin hepsi sunucunun verdiği değerle aynı. Örnekler: net kiralama hacmi 307.990 TL, net komisyon 30.799 TL, geçerli kiralama 814, tekrar kiralama oranı %49,6, ortalama çözüm süresi 3,1 gün (75,4 saat).
- **Görsel karşılaştırma:**
  - B paneli (`abc-son/1-b-paneli-1440.jpg`), B aşamasındaki `p18-b/1-panel-kpi-ve-grafikler.jpg` ile aynı: aynı değerler, aynı grafikler, aynı düzen. Tek fark D'nin eklediği "Takvim" menü öğesi ve "son kayıt hareketi" saati.
  - Müşteri listesi ve Customer 360 (`abc-son/2-…`, `abc-son/3-…`), C aşamasındaki görüntülerle aynı düzende.
- **Önceden var olan durum (değişiklik değil):** 768 px'te müşteri listesi, kiralamalar ve finans tablolarının biri kendi kutusu içinde yana kaydırılarak okunuyor. Sayfa kaymıyor. Bu, C aşamasından beri böyledir (yeni kural eşleşmesi 0). D kapsamı dışında olduğu için değiştirilmedi.

### 15.3 0018 göçü yalnız D test veri tabanında

Kontrol, iki veri tabanının **kopyaları** üzerinde, salt okunur açılarak yapıldı. Gerçek veri tabanı açılmadı; yalnız dosyası kopyalandı.

| Veri tabanı | Göç sayısı | Son göç | 0018 kaydı | 0018 tabloları ve tetikleyicileri |
|---|---|---|---|---|
| Gerçek geliştirme (`server/data/bendevar-dev.sqlite`) | 17 | 0017 crm_musteri_arsiv | **YOK** | **yok** |
| D test (`server/data/d-test/bendevar-d.sqlite`) | 18 | 0018 crm_operasyon | VAR | 2 tablo, 6 tetikleyici |

- Gerçek veri tabanı dosyasının tarihi 21 Ara 03:39'dur: D çalışmasından önce. WAL dosyası 0 bayt.
- Gerçek sunucu (8765) hiç başlatılmadı. Başlatılsaydı da 0018 eksik olduğu için açılmayı reddederdi.

### 15.4 Gerçek veri tabanı ve sunucular
- **SHA-256:** kontrollerden önce (04:52) ve sonra (04:58) aynı: `e5f8b010795fcbc880b3b753d80e1822be6c6e8416d43e9838d4a76059a33487`. WAL 0 bayt.
- **Sunucular:** 8765 hiç açılmadı. 8767 ekran denetimi için açıldı ve kapatıldı. İki kapı da şu an kapalı.
- **Kod:** bu kontrollerde hiçbir kod dosyası değişmedi; yalnız bu rapor, `progress.md` ve üç ekran görüntüsü eklendi.

