# P18-C: Müşteri yönetimi ve Customer 360° raporu (2026-12-21)

**Durum:** Tamamlandı, kullanıcı onayı bekleniyor. D aşaması onaysız başlatılmayacak.

## 1. Yedek ve deneme ortamı

- **Yedek:** `yedek-2026-12-20T21-37-58-767Z`, işe başlamadan önce alındı.
- **Deneme ortamı:** `bendevar-deneme`, port 8767. Bu, yedeğin kopyasıdır ve sürüm 2 yüklüdür.
- **Göç 0017:** Yalnız deneme kopyasına uygulandı.
- **Geliştirme veri tabanı:** Kullanıcının veri tabanına (`server/data/bendevar-dev.sqlite`) dokunulmadı. 0016 ve 0017 göçleri orada hâlâ bekliyor.

## 2. Yapılan değişiklikler

### Müşteri listesi

- **Korunanlar:** Arama, mevcut süzgeçler, sıralama ve sayfalama aynen kaldı.
- **Rol sütunu:** Kiracı, Eşya sahibi ya da Kiracı ve eşya sahibi gösterir. "Tür" süzgecinin adı "Rol" oldu.
- **Durum sütunu:** Yaşam durumu etiketlerini gösterir: Aktif kiracı, Aktif eşya sahibi, Yeni müşteri, Pasif müşteri, Tamamlanmamış, Hiç işlem yok.
  - Hesap askıdaysa ya da kayıt kapalıysa bu ayrı bir etiketle gösterilir.
  - Arşivdeki müşteri ayrıca "Arşivde" etiketi alır.
- **RFM sütunu:** Ayrı kaldı ve durum etiketlerine karışmaz.
- **Yeni süzgeçler:**
  - Yaşam durumu
  - Son 90 günde (aktif kiracı / aktif eşya sahibi)
  - Hesap durumu
  - Arşiv: gizli (varsayılan), yalnız arşivdekiler ya da hepsi
- **Yeni sütun ve sıralama:** "Sahip kazancı".
- **Arşiv uyarısı:** Arşivde olduğu için gizlenen müşteri varsa sayısı yazılır ve "Arşiv dahil göster" bağlantısı çıkar.
- **CSV indir:** Seçili süzgeç ve sıralamayla bütün satırları indirir. Ayrıntılar Bölüm 3'te.

### Customer 360°

- **Korunanlar:** Mevcut bütün sekmeler aynen kaldı: zaman çizelgesi, kiralamalar, ilanlar, destek ve iletişim, kampanya ve izinler, ekip notları.
- **"Kiracı olarak" ve "Eşya sahibi olarak" kutuları:** Aynı kişinin iki roldeki işlemlerini tek profilde gösterir.
  - İki kutuda da şunlar var: talep, geçerli, süren, iptal, reddedildi ve süresi doldu.
  - Kiracı kutusuna net harcama ve son geçerli kiralama eklendi.
  - Eşya sahibi kutusuna ilan, eşya sahibi kazancı, %10 platform komisyonu ve son kiraya verme eklendi.
  - Son 90 günde işlem varsa "Son 90 günde aktif" etiketi görünür.
- **RFM kartı:** "yalnız kiracı harcaması" notunu taşır.
- **Temel bilgiler:** Yaşam durumu ve referans günü eklendi. Memnuniyet puanı için "Kaynakta yok (ölçülmüyor)" yazar; değer uydurulmadı. Arşiv geçmişi de burada görünür.
- **Arşive al / Arşivden çıkar düğmesi:** Gerekçe ister (5–300 karakter). Formda, arşivlemenin hesabı askıya almadığı açıkça yazar. Askı yine yalnız "Hesap işlemleri"nde.
- **Arşivdeki müşteri:** Tarih ve gerekçe başta gösterilir. Arşiv olayları zaman çizelgesinde de yer alır.
- **Düzenleme formu:** "Pasif" yerine "Kayıt kapalı" yazar. Böylece yaşam durumundaki "Pasif müşteri" ile karışmaz.

### Sunucu

| Dosya | Değişiklik |
|---|---|
| Göç `0017_crm_musteri_arsiv` | `crm_customer_archive_events` tablosu. Yalnız yönetici ya da operasyon yazabilir. Aynı işlem art arda girilemez. Kayıt değiştirilemez ve silinemez. Geri alınabilir. |
| `server/lib/crm-veri.js` | `yasamDurumu()`: 90 günlük aktiflik ve 30 günlük yenilik kuralı. Kiracı ve sahip için son geçerli gün. Arşiv durumu. |
| `server/routes/crm.js` | Liste süzgeçleri: `lifecycle`, `activity`, `archived`, `sort=earning`. Uçlar: `GET /api/crm/customers/export.csv`, `POST /api/crm/customers/:id/archive` ve `/unarchive`. 360 yanıtına `roles` ve `archive` eklendi. |
| `js/crm-musteri.js`, `js/crm-cekirdek.js` | Yukarıdaki ekranlar. Yeni etiket adları: `yasam`, `musteriRol`. |

Tanımlar `docs/kpi-tanimlari.md` › 5a bölümünde. Tablo `docs/crm-veri-sozlugu.md` dosyasında.

### Dokunulmayanlar

- B panelinin göstergeleri ve hesapları değişmedi.
- %10 komisyon, marka renkleri, CRM mimarisi ve yapay zekâ asistanı değişmedi.
- Web ve sentetik veriler ayrı kaldı. CSV de kaynağa göre ayrılır; dosya adında kaynak yazar.

## 3. CSV yetki kuralı

| Rol | Durum |
|---|---|
| Yönetici | İndirebilir; e-posta sütunu dahil |
| Operasyon | İndirebilir; e-posta sütunu yok |
| Pazarlama | İndiremez (403) |
| Giriş yapmamış kişi | İndiremez (401) |

Diğer kurallar:

- **Dosya biçimi:** Ayırıcı `;`, UTF-8 (Excel'de Türkçe karakterler bozulmadan açılır).
- **Formül koruması:** `= + - @` ile başlayan hücrenin başına `'` eklenir.
- **Denetim kaydı:** Her indirme denetim kaydına yazılır: satır sayısı, süzgeç adları ve e-postanın dosyada olup olmadığı. Süzgeç değerleri ve kişisel veri kayda yazılmaz.

## 4. Deneme ortamındaki sayılar (sentetik, sürüm 2, arşiv dahil 910 müşteri)

| Yaşam durumu | Müşteri |
|---|---|
| Aktif | 555 |
| Pasif müşteri | 166 |
| Hiç işlem yok | 112 |
| Tamamlanmamış | 41 |
| Yeni müşteri | 36 |

Toplam 910 müşteri:

- 800'ü ders veri setinden gelir.
- 110'u 1 Kasım'dan bugüne süren günlük devamdan gelir.

Örnek profil, BV-M01722: hem kiracı hem eşya sahibi.

- **Kiracı olarak:** 6 talep, 5 geçerli kiralama, 1.930 TL net harcama.
- **Eşya sahibi olarak:** 5 ilan, 122 talep, 91 geçerli kiraya verme, 34.265 TL eşya sahibi kazancı, 3.807 TL komisyon.

## 5. Testler

| Kontrol | Sonuç |
|---|---|
| `npm test` (bütün takım) | 354/354 geçti (B sonunda 350; 4 yeni test) |
| CRM, göç, e-posta ve sahip dosyaları (ayrı koşu) | 101/101 geçti |
| B paneli testleri (`yönetici paneli (P18-B)`, `crm-altin` panel testleri) | Geçti, değişiklik gerekmedi |

Yeni testler (`server/test/crm.test.js`):

1. **Yeni müşterinin geçmişi sıfır:**
   - Yaşam durumu "yeni", RFM yok.
   - İki rolde de bütün sayılar 0.
   - Kiralama, ilan, destek ve kampanya listeleri boş.
   - Zaman çizelgesinde yalnız kayıt olayı var.
   - 40 gün sonra, hâlâ işlem yoksa "hiç işlem yok" olur.
2. **Yaşam durumu ve filtreleme:**
   - Bütün sentetik müşteriler için "aktif kiracı" ve "aktif eşya sahibi" doğrudan SQL ile ayrıca hesaplandı ve sonuçlar eşleşti.
   - Hiç kiralamamış ama kiraya vermiş kişiler "hiç işlem yok" sayılmıyor ve RFM'leri "Hiç kiralamadı" kalıyor.
   - Dört süzgeç birleşimi, ham listeyle aynı kümeyi veriyor.
   - Geçersiz süzgeç değeri 400 döner.
3. **Arşivleme:**
   - Kısa gerekçe reddedilir. Pazarlama arşivleyemez (403).
   - Arşivlenen müşteri varsayılan listede yok, "yalnız arşivdekiler" listesinde var.
   - Aynı işlem iki kez yapılırsa 409 döner.
   - Kiralama sayısı, panel göstergeleri ve 360 rol özeti değişmedi.
   - Veri tabanı, arşiv kaydının silinmesini ve değiştirilmesini engelliyor.
   - Arşivden çıkarınca geçmiş iki kayıtla kalıyor.
   - Web hesabı arşivlenince hesabı açık kalıyor ve kişi giriş yapabiliyor.
4. **CSV:**
   - Pazarlama 403, giriş yapmamış kişi 401 alır.
   - Yönetici dosyasında e-posta var; operasyon dosyasında hiç `@` yok.
   - Satırlar listeyle aynı ve aynı sırada.
   - Süzgeçli dosyanın satır sayısı listeyle aynı.
   - Web dosyasında sentetik satır yok.
   - Formül koruması çalışıyor.
   - Denetim kaydında süzgeç değeri ve e-posta yok.
5. **Müşteri yalıtımı:** P18-A'daki iki müşteri yalıtım testi de geçti. Bu test, A müşterisinin profilinin, geçmişinin ve notlarının B'nin kaydını göstermediğini denetler.
6. **Göç sayıları:** 17 göç için güncellendi. 0017 geri alınıp yeniden uygulandığında şema aynı çıkıyor.

### Deneme ortamında elle denenenler

- Liste, süzgeçler, sahip kazancına göre sıralama ve arşiv uyarısı çalışıyor.
- CSV bağlantısı listedeki süzgeçle aynı dosyayı veriyor. Dosya adı `bendevar-musteriler-synthetic-2026-12-21.csv`.
- Arşive alma formu çalıştı. Arşivden çıkarma API üzerinden yapıldı (200); geçmiş iki kayıtla kaldı.
- 375 px mobil ekranda yatay taşma yok. Tarayıcı konsolunda hata yok.

### Eski verinin korunması

- Sürüm 1'in 9 tablosu SHA-256 ile karşılaştırıldı ve birebir aynı çıktı.
- Site tablolarında tek fark var: demo yöneticinin son giriş saati. Bu fark, deneme ortamına giriş yapmamdan geldi.

## 6. Ekran görüntüleri (`docs/v2/ekran/p18-c/`)

1. `1-musteri-listesi.jpg`: Rol, yaşam durumu etiketleri, yeni süzgeçler, CSV düğmesi, arşiv uyarısı, sahip kazancına göre sıralama.
2. `2-musteri-360-roller.jpg`: Kiracı ve eşya sahibi kutuları.
3. `3-arsiv-formu.jpg`: Arşive alma formu ve askıdan farkını anlatan metin.
4. `4-arsivde-musteri.jpg`: Arşivdeki müşteri. Etiket ve gerekçe görünür; ölçüler aynı.
5. `5-mobil-roller.jpg`: 375 px mobil görünüm.

## 7. Açık kalanlar

- Geliştirme veri tabanına 0016 ve 0017 göçleri uygulanmadı, çünkü kullanıcının sunucusu açık. Uygulama sırası şöyle: önce sunucu durdurulur, sonra `migrate` ve `crm-seed` çalıştırılır, en son sunucu yeniden başlatılır.
- CSV dosyası Excel'de elle açılıp denenmedi. Biçim testlerle doğrulandı: ayırıcı, UTF-8 ve satır sonları.
