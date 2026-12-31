# P18-G teslim raporu: belgeler ve son sürüm

**Tarih:** 2026-12-21. **Dal:** `v2/p17-ai-asistan`. **Durum:** **Kullanıcı onayı bekleniyor.** G aşaması kabul edilmiş olarak işaretlenmedi.

**Kapsam:** `docs/v2/p18-crm-hoca-karsilastirma.md` 8. bölüm, "Aşama G · Belgeler ve son sürüm" (G1–G4). Kod değişikliği yapılmadı. Bunun tek istisnası F kabulü öncesindeki yetki düzeltmesidir (commit `d818927`).

## 1. Yapılanlar ve kabul

| No | İş | Teslim | Sonuç |
|---|---|---|---|
| G1 | `kpi-tanimlari.md` hocanın biçiminde | §8: 21 gösterge (gelir 5, müşteri 8, hizmet 4, kampanya 4). Her biri için iş sorusu, formül, tablo.alan, tarih alanı, istisnalar ve örnek. Tablo ve sütun adları test şemasından doğrulandı | Tamam |
| G2 | `crm-veri-sozlugu.md`: MOLO'nun 10 varlığı ↔ BendeVar | §7: web tablosu, sentetik tablo, bağ anahtarı ve uyarlama. Ayrıca MOLO'da olmayan 5 BendeVar varlığı. Tablo adları şemadan doğrulandı | Tamam |
| G3 | Hafta 11 biçiminde uçtan uca sonuç tablosu | `docs/v2/p18-g-uctan-uca.md`. 00–16 adımları, P18 aşamaları ve paket: adım, beklenen, gerçekleşen, kanıt, PASS/FAIL/NOT RUN. **28 PASS, 0 FAIL, 7 NOT RUN** (35 satır) (nedenleri yazılı) | Tamam |
| G4 | Ekran görüntüleri (1440, 390, 320), `progress.md`, yeni ZIP | `docs/v2/ekran/p18-g/`: 9 görüntü. Site, CRM Genel bakış ve CRM Görevler, her biri üç genişlikte; taşma yok, gerçek adlı hesap yok. `progress.md` her adımda güncellendi. Yeni paket `BendeVar-2.0-P18.zip` | Tamam |

## 2. Yeni ZIP: `BendeVar-2.0-P18.zip`

- **Yer:** proje klasörü. Git'e eklenmedi; önceki ZIP'ler gibi.
- **Boyut ve içerik:** 75,7 MB, 3.814 dosya. SHA-256 `74ec7ca87a97b62a54b1c2df2149d90b7e7e5d880b53ef921a40a39ef2e95347`.
- **Yapı:** önceki son paketle (`BendeVar-2.0-Son.zip`) aynı.
  - `BASLAT.bat`, `baslat-mac.command`, `ÖNCE-BENİ-OKU.txt` ve `node/` (taşınabilir Node 26 ve başlatıcı) eski paketten değiştirilmeden alındı. Eski ZIP yalnız okundu, değiştirilmedi.
  - `site/` git'teki son koddan kuruldu; bağımlılıklar eklendi.
- **Dışarıda kalanlar:**
  - `.env`, veri tabanları, `server/data/d-test`, yüklenen fotoğraflar. Betik bunlardan birini bulursa durur.
  - Eski aşamaların ekran ve video klasörleri (`docs/v2/p01`–`p13`, `baseline`, `hero-video`). Önceki paket de bunları taşımıyordu; belgeler (`.md`) ve P14 sonrası kanıtlar pakette.
- **Doğrulama:**
  - Paketin kendi `node.exe`'siyle, kendi klasöründe başlatıcının adımları çalıştırıldı: 19 göç, demo verisi ve sentetik sürüm 2 kuruldu.
  - CRM uçlarına port açmadan istek atıldı; doğru yanıt verdiler.
  - Deneme veri tabanı paketlemeden önce silindi. ZIP bütünlük denetimi temiz.
- **İlk açılışta ne olur:** başlatıcı paketin kendi klasöründe yeni bir demo veri tabanı kurar; 0019 dahil bütün göçleri uygular. Geliştirme veri tabanıyla bağı yoktur.

## 3. Testler

- `npm test` (test ortamı): **401/401 geçti**. F sonundaki 400'e, F kabulü öncesi eklenen yetki testi eklendi. Gerçek veri tabanı özeti testten önce ve sonra aynıydı.
- Ekran: 1440, 390 ve 320 px; üç sayfada da yatay taşma 0.
- Paket: kurulum ve duman testi (2. bölüm).

## 4. Gerçek veri tabanı ve sunucu

- Gerçek veri tabanı SHA-256 `e5f8b010…a33487` her ölçümde aynı.
- 0018 ve 0019 gerçek veri tabanına uygulanmadı.
- 8765 hiç açılmadı. 8767 yalnız ekran görüntüleri için açılıp kapatıldı.
- Push yapılmadı.

## 5. Eksikler ve kalan riskler

1. **Paket çift tıklamayla denenmedi.** Başlatıcı 8765'i açtığı için bu aşamada çalıştırılmadı. Kurulum adımları ve uçlar ayrı ayrı denendi. Teslimden önce paketi başka bir klasöre açıp BASLAT ile bir kez denemek önerilir.
2. **Gerçek veri tabanı iki göç geride** (0018, 0019). Gerçek geliştirme sunucusu bunlar uygulanmadan açılmaz. Paket bundan etkilenmez, kendi veri tabanını kurar.
3. **Mac başlatıcısı denenmedi** (önceki pakette de denenmemişti).
4. **Örnekler:** KPI kartlarındaki örneklerin bir kısmı elle izlenebilecek küçük hesaplardır, gerçek veri değildir. Gerçek sonuç olanlar "(ders verisi)" diye işaretlidir.
5. **Eski kanıt görüntüleri pakette yok.** P01–P13 ekran ve video klasörleri yalnız projede duruyor; raporlardaki o görüntü bağlantıları pakette açılmaz.
6. **Rol görünümü:** ekranlar yönetici hesabıyla çekildi; operasyon ve pazarlama görünümleri otomatik testle doğrulandı.

## 6. Kayıtlar (yerel commit'ler)

- `d818927`: F kabulü ve yetki düzeltmesi.
- `de004e3`: G1 ve G2.
- `2b95c06`: G4 ekran görüntüleri.
- Bu raporun commit'i: G3, rapor ve progress.
