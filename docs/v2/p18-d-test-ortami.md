# P18-D hazırlığı: ayrı test ortamı (2026-12-21)

**Durum:** Test ortamı hazırlandı ve doğrulandı. D aşamasına başlanmadı; kullanıcının D talimatı bekleniyor.

**Kullanıcının kararı (seçenek 1):**
- Sunucu D boyunca kapalı kalır.
- D, gerçek geliştirme veri tabanının ayrı bir kopyasında geliştirilir ve test edilir.
- Yeni göçler yalnız test veri tabanına uygulanır.

## 1. Test ortamı

| Öğe | Yer | Not |
|---|---|---|
| Test veri tabanı | `server/data/d-test/bendevar-d.sqlite` | Gerçek veri tabanının `VACUUM INTO` kopyası. Gerçek dosya salt okunur açıldı |
| Değişmez başlangıç kopyası | `server/data/d-test/baslangic/bendevar-d-baslangic.sqlite` | Yazmaya kapalı. D'de A, B ve C karşılaştırmaları bu kopyaya göre yapılır |
| İlan fotoğrafları | `server/data/d-test/uploads/` | Gerçek klasörün kopyası (10 dosya, birebir aynı) |
| Deneme sunucusu | Port 8767, önizleme ayarı `bendevar-deneme` | `NODE_ENV=development`, `EMAIL_PROVIDER=none` (e-posta gitmez), `DATABASE_PATH` ve `UPLOAD_DIR` test klasörünü gösterir |

- **Konum:** `server/data/` git'in dışında. Test dosyaları ZIP'e ya da GitHub'a gitmez.
- **Kalıcılık:** Klasör geçici klasörde değil, proje içinde. Bilgisayar temizliğinde silinmez.

## 2. Doğrulama

| Kontrol | Sonuç |
|---|---|
| Gerçek veri tabanı ile kopya | 67 / 67 tablo içerikçe aynı; şema özeti aynı (`935d5dff97d7`) |
| Kopyanın sağlığı | `integrity_check` ok, yabancı anahtar hatası 0, 17 göç (son: 0017) |
| Kayıt sayıları | 14 kullanıcı, 30 ilan, 14 kiralama, 5 ödeme, 1 iade, 5 iletişim mesajı; 1.835 CRM müşterisi; 5.519 sentetik kiralama |
| Veri setleri | Sürüm 1 arşivde (`is_reference = 0`), sürüm 2 referans |
| A, B ve C, 56 uç | Kopya, C kabulündeki değerlerin aynısını verdi. Tek fark yöneticinin son giriş saati |
| Tarayıcı | Ekim paneli: 114.085 TL net hacim, %21,5 tekrar oranı. Veri kalitesi: "16 / 16 ders denetimi geçti · 10 / 10 bütünlük denetimi geçti". Customer 360: BV-M01722 "ortalama 80,3 günde bir" |

## 3. Gerçek veri tabanına dokunulmadığının kanıtı

**Dosyanın kendisi:**
- `bendevar-dev.sqlite` dosyasının SHA-256 özeti, işlem öncesinde ve deneme sunucusu kapandıktan sonra aynı: `e5f8b010…`.
- WAL dosyası boş; değiştirilme saati 03:39'da kaldı.
- İlan fotoğrafları klasörü değişmedi.

**Sunucunun hangi dosyaya yazdığı:**
- Deneme sunucusu çalışırken yönetici girişi yapıldı.
- Giriş saati test kopyasına yazıldı: `2026-12-21T01:01`.
- Gerçek veri tabanındaki son giriş dünden kaldı: `2026-12-20T19:41`.

Bu, sunucunun yalnız test kopyasını açtığını gösterir.

**Portlar:** 8765 ve 8767 boş. Senin sunucun ve deneme sunucusu kapalı.

## 4. D boyunca uyulacak kurallar

| Kural | Nasıl uygulanacak |
|---|---|
| Göç ve veri komutları | Her zaman `DATABASE_PATH=server/data/d-test/bendevar-d.sqlite` ile çalıştırılacak. `cli.js`, yol verilmezse gerçek dosyayı açar; bu yüzden komutlar bu değişken olmadan çalıştırılmayacak. Her komuttan önce ve sonra gerçek dosyanın SHA özeti kontrol edilecek |
| Otomatik testler | `npm test`, bellekte açılan geçici veri tabanını kullanır; hiçbir dosyaya dokunmaz |
| A, B ve C'nin korunması | Her D adımından sonra testler ve 56 uçluk karşılaştırma çalıştırılacak. Karşılaştırma başlangıç kopyasına göre yapılacak |
| Gerçek veri tabanına aktarım | D bitince ayrı rapor hazırlanacak. Aktarım yalnız kullanıcının açık onayıyla ve önce yedek alınarak yapılacak |
| Bozulursa | Test kopyası, başlangıç kopyasından yeniden alınabilir. Gerçek veri etkilenmez |
