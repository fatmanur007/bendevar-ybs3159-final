# P18-C güncel kabul raporu (2026-12-21)

Bu rapor, nihai rapordan (`docs/v2/p18-c-nihai-rapor.md`, commit `d4d5359`) sonra istenen iki konuyu kapatır:

1. C4: ilk kiralama tarihi ve kiralama aralığı
2. `launch.json` değişikliği

**Durum:** **Kullanıcı 2026-12-21'de C aşamasını nihai olarak onayladı.** Bu belge, C aşamasının nihai teslim raporudur. D aşamasına geçilmedi. Kullanıcının sunucusu başlatılmadı.

## 1. C4: ilk kiralama tarihi ve kiralama aralığı

### Gereksinimdeki yeri

- **Planda:** `docs/v2/p18-crm-hoca-karsilastirma.md`, bölüm 8 › Aşama C:

  > C4 · Profil özetine ilk kiralama tarihi ve kiralama aralığı · Kabul ölçütü: Profil ile liste aynı değeri gösterir

- **Kullanıcının C isteğinde:** 3. madde "Eksik olan bilgileri mevcut veri kaynaklarına dayanarak tamamla" diyor.

**Sonuç:** Madde C kapsamındaydı. Önceki raporda "kapsam dışı" yazmak yanlıştı. Madde bu adımda tamamlandı.

### Tanım

Tanım `docs/kpi-tanimlari.md` › 5a bölümüne yazıldı.

- **İlk kiralama:** Kiracı olarak ilk geçerli kiralamanın günü. "Son kiralama" ve RFM ile aynı gün alanı kullanılır (tamamlanma günü).
- **Ortalama kiralama aralığı:** (son − ilk) ÷ (geçerli kiralama − 1) gün. Bu, ardışık aralıkların ortalamasıdır.
  - Tek ya da hiç kiralamada **hesaplanmaz**; değer uydurulmaz.
  - Eşya sahibi olarak kiraya verme bu ölçüye girmez.

### Değişen dosyalar

| Dosya | Değişiklik |
|---|---|
| `server/lib/crm-veri.js` | Özete `firstRentalDay` eklendi. Yeni `kiralamaAraligi()` işlevi `rentalIntervalDays` alanını hesaplar |
| `server/routes/crm.js` | Liste ve profil aynı alanları döndürür. Kiracı rol özetine `firstValidDay` ve `intervalDays` eklendi. CSV'ye "İlk kiralama" ve "Ortalama kiralama aralığı (gün)" sütunları eklendi |
| `js/crm-musteri.js` | Listede "Son kiralama" hücresinin altına ilk kiralama ve aralık yazıldı. Profilde "Kiracı olarak" kutusuna "İlk geçerli kiralama" ve "Kiralama aralığı" satırları eklendi. "Son geçerli kiralama" kartında mevcut "… gün önce" yazısı korundu; ilk kiralama günü bu yazının arkasına eklendi |
| `docs/kpi-tanimlari.md` | Tanım ve örnek |
| `server/test/crm.test.js` | 3 yeni test, 1 testte ek kontrol |

### Örnek (BV-M01722)

- İlk kiralama 29 Oca 2026, son kiralama 16 Ara 2026, 5 geçerli kiralama.
- Hesap: 321 gün ÷ 4 = 80,25, ekranda **80,3 gün**.
- Liste ve profil API'si aynı değeri verdi: `2026-01-29`, `80.3`.

### Testler

**`npm test`: 357 / 357 geçti.** Önceki 354 testin hepsi ve 3 yeni test.

| Test | Ne denetler |
|---|---|
| Kiralama aralığı (birim) | 0, 1, 2, 3 ve 4 kiralama; ay ve yaz saati sınırını aşan aralık |
| Yaşam durumu sınırları (birim) | 90. gün aktif, 91. gün pasif. 30 günlük "yeni". Yalnız eşya sahipliği de aktif sayılır. Tamamlanmamış ile hiç işlem yok ayrımı |
| İlk kiralama ve aralık (uçtan uca) | Bütün sentetik müşterilerde değerler ayrı SQL ile aynı (en az 100 müşteride aralık hesaplanıyor). Profil ile liste aynı. CSV'nin her satırı listeyle aynı |
| Yeni müşteri sıfır geçmiş (ek kontrol) | İlk kiralama ve aralık boş |

### A, B ve C'ye etkisi

Kontrol, gerçek veri tabanının iki birebir kopyası üzerinde yapıldı:

- Bir kopyada önceki commit'in kodu (`d4d5359`), diğerinde yeni kod çalıştı.
- 56 uç karşılaştırıldı: panel, finans, analitik, hizmet, RFM, kohort, kampanya, veri kalitesi, kiralama listeleri, Customer 360.

| Sonuç | Sayı |
|---|---|
| Değeri değişen alan | 1: yöneticinin son giriş saati (iki ayrı oturum) |
| Kaldırılan alan | 0 |
| Yeni alan | 4: `firstRentalDay`, `rentalIntervalDays`, `roles.renter.firstValidDay`, `roles.renter.intervalDays` |

- **Göstergeler:** KPI'lar, grafikler ve 16 veri kalitesi denetimi aynı.
- **Gerçek veri tabanı:** Bu adımda gerçek veri tabanına hiç yazılmadı; yalnız kopyası alındı.

### Ekran

Deneme sunucusu (port 8767), gerçek veri tabanının kopyasıyla açıldı.

| Görüntü | Ne gösterir |
|---|---|
| `docs/v2/ekran/p18-c/15-c4-liste.jpg` | Liste: "ilk 24 Oca 2026, ortalama 15,6 günde bir" |
| `docs/v2/ekran/p18-c/16-c4-profil.jpg` | Profil: "Kiracı olarak" kutusunda ilk kiralama ve aralık |
| `docs/v2/ekran/p18-c/17-c4-mobil.jpg` | 375 px; sayfa genişliği 375, taşma yok |

Tarayıcı konsolunda bu sayfalardan gelen hata yok.

## 2. `launch.json`: ne değişti, neden, etkisi

**Dosya:** `.claude/launch.json`.

- Bu dosya yalnız Claude uygulamasının önizleme aracının ("Browser" bölmesi) hangi sunucuyu nasıl başlatacağını söyler.
- Uygulamanın kendisi, `npm start` ve senin sunucun bu dosyayı **okumaz**.
- Dosya git'te izlenmiyor (`.claude/` klasörü hiçbir commit'e girmedi). Bu yüzden ZIP'e ve GitHub'a gitmez.

**İçindeki üç ayar:**

| Ad | Ne çalıştırır | Değişti mi? |
|---|---|---|
| `bendevar-yerel` | Statik dosya sunucusu, port 8765 | Hayır (önceki aşamalardan) |
| `bendevar-sunucu` | Uygulama, port 8766 | Hayır (önceki aşamalardan) |
| `bendevar-deneme` | Uygulama, port 8767. `DATABASE_PATH` ayrı bir kopya veri tabanını gösterir | P18-B'de deneme ortamı için eklendi. Bu adımda yalnız `DATABASE_PATH` değişti |

**Bu adımdaki tek değişiklik:**

```
önce:  …/scratchpad/deneme2/bendevar.sqlite   (B ve C denemelerinin eski kopyası)
sonra: …/scratchpad/deneme3/bendevar.sqlite   (göç ve sürüm 2 yüklemesinden sonra gerçek veri tabanından alınan kopya)
```

**Neden:** Ekran kontrollerinin, gerçek veri tabanının bugünkü hâlinin bir kopyasıyla yapılması gerekiyordu. Gerçek dosyaya hiç bağlanmamak için deneme sunucusu yeni kopyayı gösterecek biçimde ayarlandı.

**Mevcut geliştirme ortamına etkisi: yok.**

- **Gerçek veri tabanı:** Deneme sunucusu yalnız geçici klasördeki kopyayı açar. Senin `server/data/bendevar-dev.sqlite` dosyana bağlanmaz.
- **Senin sunucun:** Port 8765'te `npm start` ile açılır ve bu dosyadan etkilenmez.
- **Port çakışması:** Deneme sunucusu kapatıldı; port 8767 boş.
- **Silinirse:** `.claude/launch.json` silinse ya da eski hâline döndürülse uygulama aynen çalışır. Yalnız önizleme aracının deneme ayarı kaybolur.
- **Geçici klasör:** Bilgisayar temizlenirse kopya da silinebilir. Bu durumda deneme sunucusu açılmaz; gerçek veri etkilenmez.

## 3. Güncel C kabul özeti

| Konu | Durum |
|---|---|
| C1 CSV (süzgeç, rol, Excel'de Türkçe, formül koruması) | Tamamlandı, Excel'de doğrulandı |
| C2 Arşivleme (askıdan ayrı; geçmiş ve ölçüler korunur) | Tamamlandı |
| C3 Durum ve rol etiketleri (RFM'den ayrı) | Tamamlandı |
| C4 İlk kiralama ve kiralama aralığı (liste = profil) | **Tamamlandı (bu adımda)** |
| Kullanıcının C istekleri (arama, süzgeç ve sıralama korunur; roller; CSV; arşiv; durumlar; 360; testler) | Tamamlandı |
| Testler | 357 / 357 |
| Geliştirme veri tabanı | Göç 0016 ve 0017, sürüm 2 yüklü. Bu adımda veri tabanına yazılmadı |
| A ve B | Değerler değişmedi (56 uç karşılaştırması) |
| Sunucu | Kapalı, başlatılmadı. Port 8765 ve 8767 boş |

**Sunucu açıldığında:** Yeni kodla açılması gerekir. Kod değiştiği için, açık bir sunucu olsaydı yeniden başlatılması gerekirdi; şu an zaten kapalı.
