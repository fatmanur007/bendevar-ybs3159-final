# P18-C nihai rapor: Müşteri yönetimi ve Customer 360° tamamlandı (2026-12-21)

**Durum:** C aşamasının bütün işleri tamamlandı ve geliştirme veri tabanına aktarıldı. Kullanıcı 2026-12-21'de C'yi güncel kabul raporuyla birlikte onayladı (bkz. `docs/v2/p18-c-guncel-kabul-raporu.md`). D aşamasına başlanmadı.

## 1. C aşaması belge zinciri

| Adım | Belge | Commit |
|---|---|---|
| Geliştirme ve testler | `docs/v2/p18-c-musteri-raporu.md` | `780d52d` |
| Ek doğrulama ve kabul (Excel, CSV yetkisi, görünüm, geri dönüş) | `docs/v2/p18-c-kabul-raporu.md` | `554540a` |
| Geliştirme veri tabanına 0016 ve 0017 göçleri | `docs/v2/p18-c-goc-raporu.md` | `ec3a36a` |
| Sürüm 2 sentetik veri yüklemesi (`crm-seed`) ve son doğrulama | bu belge | bu commit |

## 2. `crm-seed` (kullanıcı onayıyla, bir kez)

| Kontrol | Sonuç |
|---|---|
| Port 8765 | Boş; sunucu kapalı |
| Tohum öncesi yedek | `server/data/yedekler/yedek-2026-12-21T00-39-51-839Z`. Bütünlük `ok`, yabancı anahtar hatası 0, SHA-256 doğrulandı, 17 göç |
| Komut | `Yüklendi: Sentetik ders veri seti (YBS3159), sürüm 2, 2026-01-01 – 2026-12-21, içerik özeti 1b73efccafce…`. Çıkış kodu 0 |
| Bütünlük (sonra) | `integrity_check` ok, yabancı anahtar hatası 0, şema değişmedi |

## 3. Korunan kayıtlar (tohum öncesi yedekle karşılaştırma)

| Grup | Sonuç |
|---|---|
| Site kayıtları | **Birebir aynı** (SHA-256): 14 kullanıcı, 30 ilan, 14 kiralama, 5 ödeme, 1 iade, 5 iletişim mesajı, 2 kampanya, 78 bildirim |
| Diğer tablolar | 67 tablonun 57'si içerikçe aynı. Değişen 10 tablonun hepsi sentetik CRM tablosu; değişiklik yalnız sürüm 2 satırlarının eklenmesi |
| Sürüm 1 verisi | 910 müşteri ve 9 tablonun hepsi **satır satır aynı**. Silinen ya da değiştirilen satır yok |
| Sürüm 1 veri seti kaydı | Tek alan değişti: `is_reference` 1 → 0. Bu, A'da onaylanan "eski sürüm arşive alınır, silinmez" kuralıdır; içerik özeti (`1fddc9ff1966`) aynı |

## 4. v1 ve v2 ayrımı

| Kontrol | Sonuç |
|---|---|
| Veri setleri | 1 `ders-20261207` (arşiv, referans değil); 2 `ders-20261207-v2` (referans) |
| Satırlar veri setine göre | Kiralama 3.058 / 2.461; ilan 118 / 286; destek 166 / 262; kampanya 8 / 8 |
| Müşteriler | Sürüm 1: 910, sürüm 2: 910 (ayrı satırlar), web: 14, CRM'de eklenen: 1 |
| Sürümler arası bağ | Sürüm 2 kiralamasında sürüm 1 müşterisi **0**; sürüm 1 kiralamasında sürüm 2 müşterisi **0** |
| Web ile karışma | Sentetik kayda bağlı web hesabı **0**. Görünümler yalnız sürüm 2'yi okur; web kiralamaları (14) ayrı kaynak olarak kalır |

## 5. Tekrar çalıştırma güvenliği

`crm-seed` gerçek veri tabanında **ikinci kez çalıştırılmadı**. Güvenlik iki yoldan gösterildi:

1. **Kod kuralı** (`server/db/crm-sentetik.js`):
   - Referans veri setinin içerik özeti üretilen içerikle aynıysa yükleme yapılmaz ("Zaten yüklü").
   - Aynı kodla farklı içerik gelirse işlem hata verir; eski kayıt silinmez.
2. **Kopyada deneme:**
   - Gerçek veri tabanının tohum sonrası birebir kopyasında komut ikinci kez çalıştırıldı.
   - Çıktı "Zaten yüklü" oldu.
   - 67 tablonun 67'si ve şema değişmedi.

## 6. A, B ve C ekranlarının yeniden kontrolü

Gerçek veri tabanının birebir kopyası üzerinde yapıldı. Böylece giriş ve deneme kayıtları gerçek veri tabanına girmedi.

**49 uç:** hepsi beklenen yanıtı verdi.

**C kabul provası ile karşılaştırma:**
- Sentetik ve web uçlarının hepsi, C kabul provasında (sürüm 2 yüklü kopya) onaylanan değerlerle aynı.
- Tek fark, veri setinin yüklenme saati (`loadedAt`).

| Aşama | Kontrol | Sonuç |
|---|---|---|
| A | 16 ders denetimi + 10 bütünlük denetimi | **26 / 26 geçti.** K14 iptal oranı %3,7 (61 / 1.656 onay); ret %6,1; süresi dolan %6,2. K13 ortalama 384,11 TL |
| B | Ekim 2026 paneli (sentetik) | 10 gösterge: net hacim 114.085 TL, komisyon 11.408,50 TL (%10), 287 geçerli kiralama, 228 aktif kiralayan, 85 yeni, 112 aktif eşya sahibi, ortalama 397,51 TL, tekrar %21,5, açık talep 4, çözüm 62,7 saat. Grafikler ve önceki dönem karşılaştırması çalışıyor |
| C | Müşteri listesi ve yaşam durumu | 910 sentetik müşteri: aktif 555, yeni 36, pasif 166, tamamlanmamış 41, hiç işlem yok 112. Web: 12 müşteri |
| C | Customer 360 | BV-M01722: kiracı olarak 5, eşya sahibi olarak 91 geçerli kiralama |
| C | CSV | Yöneticide e-posta var, operasyonda yok, pazarlama 403 |
| C | Arşiv | Arşive alma ve çıkarma 200; listede gizlendi; panel ölçüleri değişmedi |

**Tarayıcı:**
- Deneme sunucusu (port 8767), gerçek veri tabanının kopyasıyla açıldı.
- Ekran görüntüleri:
  - `docs/v2/ekran/p18-c/12-gelistirme-panel-ekim.jpg`
  - `docs/v2/ekran/p18-c/13-gelistirme-veri-kalitesi.jpg` ("16 / 16 ders denetimi geçti · 10 / 10 bütünlük denetimi geçti")
  - `docs/v2/ekran/p18-c/14-gelistirme-musteriler.jpg`
- Tarayıcı konsolunda bu sayfalarda hata yok.

## 7. C aşaması kapsamının tamamlanma durumu

| Plan maddesi | Durum |
|---|---|
| C1 CSV (süzgeç, rol, Excel'de Türkçe, formül koruması) | Tamamlandı; Excel'de doğrulandı |
| C2 Arşivleme (askıdan ayrı, geçmiş ve ölçüler korunur) | Tamamlandı |
| C3 Durum etiketleri (yeni, yalnız eşya sahibi, pasif ve diğerleri) | Tamamlandı. Yaşam durumu ve rol, RFM'den ayrı |
| C4 Profilde ilk kiralama tarihi ve kiralama aralığı | **Sonradan tamamlandı:** bkz. `docs/v2/p18-c-guncel-kabul-raporu.md`. İlk not (aşağıda) yanlıştı: Kullanıcının C isteği "kiracı ve eşya sahibi işlemleri tek profilde" ve rol özeti olarak tanımlandı; bu madde o istekte yoktu. İstenirse ayrıca ele alınır |
| Kullanıcının C istekleri (arama, süzgeç, sıralama korunur; roller; CSV; arşiv; durumlar; 360 bilgileri; testler) | Tamamlandı |
| Testler | `npm test` 354 / 354 |
| Geliştirme veri tabanına aktarım | 0016, 0017 ve sürüm 2 yüklendi |

## 8. Değişmeyenler

- **Kod:** Bu adımda uygulama koduna dokunulmadı. Yalnız bu belge, `progress.md` ve ekran görüntüleri eklendi.
- **Korunanlar:** %10 komisyon, marka kimliği, CRM mimarisi ve yapay zekâ asistanı değişmedi.
- **Veri ayrımı:** Web ve sentetik veriler ayrı.

## 9. Geri dönüş

| Durum | Yedek |
|---|---|
| Yalnız tohumu geri almak (göçler kalır) | `yedek-2026-12-21T00-39-51-839Z` |
| Göçlerden de önceye dönmek | `yedek-2026-12-21T00-34-07-589Z` |

Yöntem: sunucuyu durdur, `bendevar-dev.sqlite` dosyasını başka bir klasöre taşı, sonra şu komutu çalıştır:

```
$env:EMAIL_PROVIDER="none"; node server/db/cli.js restore <yedek klasörü>
```

## 10. Sunucu

Kullanıcının sunucusu **kapalı** (port 8765 boş). Başlatılmadı; kullanıcıya bilgi verilmeden başlatılmayacak.

Sunucu açıldığında, geliştirme ortamındaki günlük devam (A'da onaylandı) sürüm 2'yi bugüne kadar ilerletir. Bu, yalnız sentetik veriye yeni günler ekler; web verisine dokunmaz.
