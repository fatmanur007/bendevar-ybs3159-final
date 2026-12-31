# P18-C nihai kabul raporu (2026-12-21)

Bu rapor, C aşaması teslim edildikten (`docs/v2/p18-c-musteri-raporu.md`, commit `780d52d`) sonra istenen yedi ek doğrulamanın sonucudur.

- Bu doğrulamalar sırasında uygulama koduna dokunulmadı. Eklenen tek dosya bu rapor ile ekran görüntüleri.
- Kullanıcının geliştirme veri tabanından yalnız okuma yapıldı: durum sorgusu ve yedek.

## Özet

| # | Kontrol | Sonuç |
|---|---|---|
| 1 | CSV'nin gerçek Excel'de açılması, Türkçe karakterler | **Geçti** |
| 2 | Formül enjeksiyonu koruması | **Geçti.** Bir yan etki var, aşağıda anlatıldı |
| 3 | CSV rol sınırları | **Geçti** |
| 4 | Masaüstü, tablet ve mobil görünüm | **Geçti.** Küçük bir görsel not var |
| 5 | 354 testin kapsamı | **354/354 geçti** |
| 6 | Geliştirme veri tabanı yedeği ve geri dönüş | **Geçti.** Geri dönüş yöntemi netleştirildi |
| 7 | A ve B sonuçlarına etki | **Etki yok** (56 uçta değerler aynı) |

## 1. CSV'nin gerçek Excel ortamında açılması

**Ortam:**
- Microsoft Excel (Office 16), Windows 11.
- Bölge ayarı tr-TR, liste ayırıcı `;`.
- Dosya, Excel'in "bölge ayarını kullan" seçeneğiyle açıldı. Bu, dosyaya çift tıklandığında olanla aynıdır.

**Denenen dosyalar:**
- Yönetici, CRM kayıtları: 10 satır, 21 sütun.
- Operasyon, CRM kayıtları: 10 satır, 20 sütun.
- Operasyon, sentetik pasif müşteriler: 166 satır, 20 sütun.

**Sonuçlar:**
- **Sütunlar:** Hepsi doğru sütuna ayrıldı. `;` içeren ad tek hücrede kaldı; tırnak işaretleri doğru göründü.
- **Türkçe karakterler:** `Ş ş Ç ç Ğ ğ İ ı Ö ö Ü ü` ve başlıklar (`Kayıt yeri`, `Yaşam durumu`, `Aktif eşya sahibi`) bozulmadan göründü.
- **Dosya biçimi:** Dosya UTF-8 BOM ile başlıyor (`EF BB BF`) ve satırlar CRLF ile bitiyor.
- **Ekran görüntüsü:** `docs/v2/ekran/p18-c/6-excel-csv.png`. Excel penceresinin hesap resmi görünen üst kısmı kırpıldı.

## 2. Formül enjeksiyonu

Deneme ortamında operasyon rolüyle zararlı içerikli 9 müşteri kaydı açıldı. Bunlar yalnız deneme kopyasında duruyor.

| Girilen ad | Excel'deki hücre | Formül mü? |
|---|---|---|
| `=HYPERLINK("http://ornek.test","tikla")` | `'=HYPERLINK(...)` düz metin, bağlantı değil | Hayır |
| `=cmd\|' /C calc'!A0` (DDE) | `'=cmd\|' /C calc'!A0` düz metin | Hayır |
| `=1+1` | `'=1+1` (2 olarak hesaplanmadı) | Hayır |
| `+1+1 Deneme` | `'+1+1 Deneme` | Hayır |
| `-2+3 Deneme` | `'-2+3 Deneme` | Hayır |
| `@SUM(1+1) Deneme` | `'@SUM(1+1) Deneme` | Hayır |
| Sekmeyle başlayan `=1+1` | Sunucu baştaki boşluğu sildi, sonra korundu: `'=1+1 Sekme` | Hayır |
| Boşlukla başlayan `=1+1` | Sunucu baştaki boşluğu sildi, sonra korundu: `'=1+1 Boşluk` | Hayır |
| İlçe alanı `=2*3` | `'=2*3` | Hayır |

**Sonuç:** Üç dosyadaki bütün hücrelerde formül sayısı 0. Excel hiçbir hücreyi hesaplamadı, bağlantıya çevirmedi ve komut çalıştırma uyarısı göstermedi.

**Yan etki:** Excel, koruma için eklenen `'` işaretini görünür bırakıyor (`'=1+1`). Bu, OWASP'ın önerdiği yöntemin bilinen sonucudur ve yalnız `= + - @` ile başlayan hücrelerde görülür. Normal ad, tarih ve tutar hücreleri etkilenmez. Tutarlar eksi değer almadığı için koruma onlara uygulanmaz.

## 3. CSV rol sınırları

Deneme ortamında üç demo hesabıyla gerçek HTTP isteğiyle denendi.

| Rol | CRM kayıtları | Web kayıtları | Sentetik pasif | E-posta sütunu |
|---|---|---|---|---|
| Yönetici | 200, 10 satır | 200, 21 satır | 200, 166 satır | Var |
| Operasyon | 200, 10 satır | 200, 21 satır | 200, 166 satır | Yok; dosyada hiç e-posta adresi yok |
| Pazarlama | **403** | **403** | **403** | — |
| Giriş yapmamış | **401** | | | — |

- **Satır sayıları:** Her durumda aynı süzgeçle ekrandaki liste toplamına eşit.
- **Kaynak ayrımı:** Web dosyasında sentetik satır yok. Dosya adında kaynak yazıyor.
- **Otomatik testler:** Aynı kurallar `crm.test.js` › "CSV: yetkiye ve süzgece uygun…" testinde de geçti.

## 4. Masaüstü, tablet ve mobil

| Görünüm | Ekran | Sayfa genişliği taşıyor mu? | Not |
|---|---|---|---|
| Masaüstü 1440 px | Liste (`7-masaustu-liste.jpg`) | Hayır | Bütün sütunlar sığıyor |
| Tablet 768 px | Liste (`8-tablet-liste.jpg`) | Hayır | Tablo kendi kutusunda yana kayıyor (967 px içerik, 703 px kutu); sayfa kaymıyor |
| Tablet 768 px | 360 (`9-tablet-360.jpg`) | Hayır | İki rol kutusu alt alta |
| Mobil 375 px | Liste (`10-mobil-liste.jpg`) | Hayır | Satırlar karta dönüşüyor; düğmeler ekran içinde |
| Mobil 375 px | 360 (`11-mobil-360.jpg`) | Hayır | Göstergeler 2 sütun |

- **Konsol:** Tarayıcı konsolunda uygulama hatası yok. Tek 400 kaydı, adrese bilerek yazdığım tanımsız bir parametreden geldi. Sunucu bunu doğru biçimde reddetti.
- **Görsel not:** Tablette 360'taki dört gösterge 3 + 1 diziliyor ve sağda boş alan kalıyor. Bu, mevcut gösterge ızgarasından gelen küçük bir görünüm farkı; değiştirmedim.
- **Etiket notu:** Listede "Yeni" etiketi ve RFM'deki "Yeni müşteriler" segmenti bazen aynı satırda görünüyor. Bu bilerek yapıldı:
  - "Yeni" etiketi kayıt tarihine bakar (son 30 gün).
  - RFM segmenti kiracı harcamasına bakar.

## 5. 354 testin kapsamı

Toplam 23 test dosyası var. Dosyalardaki test sayıları toplamı 354 ediyor; sonuç 354 geçti, 0 kaldı, 0 atlandı (süre ~168 sn).

| Modül | Dosya | Test | Ne denetler |
|---|---|---|---|
| **CRM** | `crm.test.js` | 28 | Rol matrisi; KPI'ların ayrı SQL ile karşılaştırılması; panel; RFM ve kohort; kampanya; finans; Customer 360; C testleri; yalıtım; iade; sentetik günlük devam |
| **CRM altın veri** | `crm-altin.test.js` | 15 | Hafta 11 elle hesaplanmış değerler; RFM sınırları; panel hesapları; sürüm 2 verisi ve 16 kalite denetimi |
| Göçler | `migrations.test.js` | 19 | 17 göçün uygulanması, geri alınması, yeniden uygulanması |
| Güvenlik | `security.test.js` | 12 | CSRF, Origin, oturum süresi, güvenlik başlıkları, denetim kaydında gizli bilgi olmaması |
| Yetki | `roles.test.js` | 9 | Yönetici, operasyon ve pazarlama sınırları |
| Yalıtım (IDOR) | `idor.test.js` | 9 | Bir kullanıcının başkasının kaydını görememesi |
| Kimlik | `auth.test.js` | 19 | Kayıt, doğrulama, giriş, parola |
| Kiralama | `kiralama-akis.test.js` | 20 | Talep, onay, iptal, iade akışı |
| Ödeme | `odeme.test.js` | 15 | %10 komisyon, ödeme ve iade defteri |
| İlan ve sahip | `ilan.test.js`, `sahip.test.js` | 22 + 22 | İlan yaşam döngüsü, sahip paneli |
| Arama, favori | `search.test.js`, `favorites.test.js` | 14 + 5 | Arama, favoriler |
| E-posta | `eposta.test.js` | 32 | Bildirimler; gerçek gönderim yok |
| İletişim, başvuru | `iletisim.test.js`, `basvuru.test.js` | 15 + 18 | Destek ve iletişim formları |
| Yapay zekâ asistanı | `asistan.test.js` | 34 | Koruma katmanı, onaysız işlem yapmaması; ağ yok |
| Diğer | `seed`, `static`, `restart`, `yayin`, `yonetim`, `uctan-uca` | 9 + 9 + 3 + 7 + 8 + 10 | Örnek veri, statik dosya güvenliği, yeniden başlatma, yayın ayarları, yönetim, uçtan uca senaryo |

### Kritik testler (hepsi geçti)

| Konu | Test |
|---|---|
| **CSV yetkisi** | CSV: yetkiye ve süzgece uygun; e-posta yalnız yöneticide; pazarlama alamaz; formül enjeksiyonu etkisiz; denetim kaydı kişisel veri içermez |
| **Arşivleme** | Arşiv: kayıt silinmez, hesap askıya alınmaz, ölçüler değişmez; listeden gizlenir, geri alınır; geçmiş kalır |
| **Yaşam durumu ve filtre** | Kiralamamış ama kiraya vermiş kişi "hiç işlem yok"tan ayrı; RFM ile karışmaz; filtreler doğru |
| **Yeni müşteri sıfır geçmiş** | Yaşam durumu "yeni", RFM yok, roller boş, zaman çizelgesinde yalnız kayıt |
| **Müşteri yalıtımı** | A'nın profili, geçmişi ve notları B'nin kaydını göstermez; IDOR dosyasındaki 9 test |
| **Rol matrisi** | Girişsiz 401, müşteri 403, her rol yalnız kendi uçları; `roles.test.js` 9 test |
| **B paneli** | 10 gösterge, aktif eşya sahibi ve iki dağılım ayrı SQL ile aynı; önceki dönem aynı formülle |
| **A KPI'ları** | Ekim 2026 KPI'ları ayrı SQL ile aynı; tekrar oranı %21,5 |
| **Altın veri** | Hafta 11 elle hesaplanan değerler; iade tamamlandığı dönemden bir kez düşer |
| **Veri kalitesi** | 16 denetim geçer; eski referans sürüm silinmez, göstergelere girmez |
| **Göç geri alma** | 17 göç geri alınıp yeniden uygulanınca şema aynı |
| **Güvenlik** | CSRF, oturum, denetim kaydına parola, belirteç ve e-posta yazılmaz |

## 6. Geliştirme veri tabanı: yedek ve geri dönüş provası

**Durum:** `server/data/bendevar-dev.sqlite` üzerinde 0001–0015 uygulanmış; 0016 ve 0017 bekliyor. Sunucun açıkken yalnız okundu.

**Yeni yedek:** `server/data/yedekler/yedek-2026-12-20T23-56-13-307Z`

- Yöntem `VACUUM INTO`. Sunucu çalışırken tutarlı tek dosya üretir ve kaynağı değiştirmez.
- Bütünlük denetimi ve yabancı anahtar denetimi geçti.
- 14 kullanıcı ve 10 fotoğraf dosyası içeriyor.
- SHA-256 özeti `52149514e06b2c96…`.

**Prova:** Hepsi geçici klasördeki kopyalarda yapıldı; senin dosyana dokunulmadı.

| Adım | Sonuç |
|---|---|
| Yedekten geri yükleme (kopya A) | Özet ve satır sayıları yedekle aynı |
| `migrate` (0016, 0017) ve `crm-seed` | Başarılı. **55 tablo yedekle birebir aynı.** Değişenler yalnız sentetik CRM tabloları (sürüm 2 eklendi) ve göç listesi |
| Sürüm 1 sentetik verisi | 9 tablonun hepsi satır satır aynı; site tabloları birebir aynı |
| `rollback 2` | Başarılı. **Şema yedeğin şemasıyla birebir aynı** (özet `649e213b…`). Sürüm 2 sentetik satırları tablolarda kalıyor |
| Yedekten ikinci geri yükleme (kopya B) | Dosya özeti yedeğinkiyle aynı (`52149514…`) |

**Geri dönüş yöntemi:**

1. **Tam geri dönüş: yedekten geri yükleme.** Dosyayı yedek anına birebir döndürür. Komut, hedefte dosya varsa üstüne yazmaz.
   1. Sunucuyu durdur.
   2. `server/data/bendevar-dev.sqlite` ile varsa `-wal` ve `-shm` dosyalarını başka bir klasöre taşı.
   3. Şu komutu çalıştır:
      ```
      $env:EMAIL_PROVIDER="none"; node server/db/cli.js restore server/data/yedekler/yedek-2026-12-20T23-56-13-307Z
      ```
2. **Yalnız şema geri dönüşü:** `node server/db/cli.js rollback 2`. Şemayı eski hâline getirir ama yüklenen sürüm 2 sentetik satırlarını silmez. Bu yüzden tam dönüş için 1. yöntem önerilir.

## 7. C'nin A ve B'ye etkisi

**Kod karşılaştırması:**

- B commit'i (`27883a4`) ile C commit'i arasında şu dosyalarda **hiç değişiklik yok**:
  - `crm-metrik.js` (KPI)
  - `crm-kalite.js` (veri kalitesi)
  - `crm-canli.js` ve `crm-uretici.js` (sentetik veri)
  - `js/crm-genel.js` (panel ve grafikler)
  - Analitik, sistem ve kiralama ekranları
- `server/db` altında değişen tek şey 0017 göç dosyaları.
- Ortak ekran dosyası `js/crm-cekirdek.js` içinde yalnız etiket adları değişti: yeni `yasam` ve `musteriRol` eklendi, hesap durumu "Pasif" yerine "Kayıt kapalı" oldu. Panel kodu bu etiketleri kullanmaz.

**Çalışma karşılaştırması:**

- Aynı veri tabanı kopyası, B kodu ile 0016'da, C kodu ile 0017'de çalıştırıldı.
- 56 uç aynı sorgularla çağrıldı:
  - Panel, finans, analitik ve hizmet: sentetik ve web için 5 dönemde.
  - RFM, kohort, kampanya performansı, operasyon, sistem (veri kalitesi dahil), kiralama listeleri, bir Customer 360 profili ve geçmişi.

| Sonuç | Sayı |
|---|---|
| Değeri değişen alan | 1: yöneticinin son giriş saati, iki ayrı oturum açıldığı için |
| Kaldırılan alan | 0 |
| Yeni alan | Yalnız Customer 360 yanıtında: yaşam durumu, roller, arşiv |

Bütün KPI'lar, grafik verileri, finans, RFM, kohort, kampanya ve 16 veri kalitesi denetimi B ile aynı. Mevcut kayıtlar için bkz. Bölüm 6: site tabloları ve sürüm 1 birebir aynı.

## Açık kalanlar

- Geliştirme veri tabanına 0016 ve 0017 hâlâ uygulanmadı, çünkü sunucun açık. Yedek hazır, prova geçti.
- Deneme ortamında formül denemesi için açılan 9 müşteri kaydı kalıyor. Bu yalnız deneme kopyasını etkiler.
