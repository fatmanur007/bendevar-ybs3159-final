# P18-A: Sentetik veri sürüm 2, veri kalitesi ve iade dönemi

2026-12-21. Kapsam: P18 planının yalnız A aşaması (A1–A7). B (yönetici paneli) ve C bu aşamada yapılmadı.

## 1. Koruma kuralları nasıl uygulandı

| Kural | Uygulama |
|---|---|
| Önce yedek | `cli.js backup` iki kez çalıştı: `yedek-2026-12-20T20-55-14-408Z` (başlamadan) ve `yedek-2026-12-20T21-14-33-005Z` (yüklemeden önce). İkisi de denetlendi: 14 kullanıcı, 10 fotoğraf |
| Eski veri silinmez | Sürüm 1 (`ders-20261207`) veri tabanında kalır, `is_reference = 0` olur. Görünümler, ekranlar ve ölçüler yalnız referans sürümü okur. Test: `crm-altin.test.js` › "eski referans sürüm silinmez" |
| Site kayıtlarına dokunulmaz | Yükleme yalnız `crm_*` tablolarına yazar. Kopya veri tabanında kullanıcı / kiralama / web müşterisi / ödeme sayıları yüklemeden önce ve sonra aynı: 14 / 14 / 15 / 5 |
| %10 komisyon | Değişmedi. K12 her kalemde komisyonun %10 olduğunu denetler |
| Mimari | Aynı tablolar, aynı ölçü motoru (`crm-metrik.js`), aynı ekranlar. Yalnız sütun ve görünüm eklendi (göç 0016, geri alınabilir) |
| Veri hedefe göre ayarlanmadı | Davranış kuralları aşağıda. Ayarlanan tek şey ölçektir (müşteri başına ihtiyaç sıklığı, ilan arzı). İptal, ret ve süre dolumu oranları hedefe bakılarak değiştirilmedi |

## 2. Yeni veri seti nasıl üretiliyor (A1–A3)

Üretici: `server/db/crm-uretici.js`, sürüm 2. Gün gün çalışan bir benzetim. Aynı tohum her zaman aynı veriyi verir (içerik özeti testle doğrulanır).

- **Müşteri:** 800 kişi. Yaklaşık %30'u lansman döneminde gelir. Türleri: %65 kiracı, %22 ikisi de, %13 yalnız eşya sahibi.
- **İlk talep:** Kişilerin %72'si bir ihtiyaçla gelir ve ilk 7 günde talep açar. Diğerleri göz atar, ilk talebi ortalama 75 gün sonra gelir ya da hiç gelmez.
- **Kiralama sıklığı:** Üç sınıf: seyrek (%45, ortalama 75 günde bir), düzenli (%40, 30 günde bir), sık (%15, 12 günde bir). Her sınıfın bırakma olasılığı ayrıdır.
- **Eşya seçimi:** Kategori mevsime göre seçilir (kamp yazın, ısıtıcı kışın). İstenen günlerde boş eşya yoksa ihtiyaç karşılanmaz. Bu durum 307 kez oldu ve kayda talep olarak yazılmaz.
- **Sahibin kararı:**
  - **Onay:** Yanıt süresi medyanı 2,5 saattir.
  - **Ret:** Sahiplerin %15'i seçicidir (%22 ret), diğerleri %3,5 reddeder.
  - **Süresi doldu:** 24 saatte yanıt gelmezse ya da alış günü geçerse talep düşer. Sahiplerin %10'u yavaştır (%30 yanıtsız), diğerleri %1,5 yanıtsız kalır.
  - Reddedilen ya da süresi dolan kişinin %65'i yeniden dener.
- **Onaydan sonra iptal:** Kiracı %3, sahip %0,8. İptal edeni kayıtlıdır.
- **Diğer:** Geç iade %5, tam iade %2, kısmi iade %4, indirim %15, ikinci kalem %10.
- **Kötü deneyim:** Ret, süre dolumu ya da tam iade kişinin bırakma olasılığını %20 artırır.
- **Kampanya:** Tıklama, yeni bir ihtiyaç doğurabilir. Bırakmış bir kişiyi geri getirebilir.
- **Destek talepleri:** Olaylardan doğar (geç iade, iade, iptal, rastgele soru). İlk yanıt anı kayıtlıdır.

### Ortalama kiralama tutarı: MOLO hedefi BendeVar'a uyar mı?

Hocanın 350–450 TL bandı bir restoranın ortalama sipariş tutarıdır. BendeVar'da tutar eşyanın günlük ücretine ve gün sayısına bağlıdır. Katalogdaki kategori ortalamaları: El aletleri ~291 TL, Taşıma ~273, Ev ~384, Kamp ~415, Elektronik ~462 TL. Çok kalemli kiralamalar ortalamayı yaklaşık %10 yükseltir.

**Karar:** Kabul aralığı **250–550 TL**. Hocanın bandı ekranda referans olarak gösterilir. Sürüm 2'nin sonucu 384,11 TL'dir, aylık 343–412 TL arasında değişir. Bu sonuç hocanın bandına da düşer, ama oraya ayarlanarak ulaşılmadı.

**Hacim:** Hoca yaklaşık 2.500 sipariş bekler. Bir eşyayı kiralamak restorana gitmekten seyrek bir iştir. Sürüm 2'de 1.656 kesinleşen kiralama var. Kabul aralığı 1.500–3.000 olarak belirlendi ve gerekçesi ekranda yazılı.

## 3. Eski ve yeni sürüm karşılaştırması

Kapsam: 1 Ocak – 31 Ekim 2026 (ders dönemi). Kopya veri tabanında, aynı ölçü koduyla hesaplandı.

| Ölçü | Sürüm 1 (arşivde) | Sürüm 2 (kullanımda) | Not |
|---|---|---|---|
| Müşteri | 800 | 800 | |
| Kiralama talebi | 2.500 | 1.893 | Sürüm 1'de her talep bir kiralama sayılıyordu |
| Kesinleşen kiralama (sahibin onayladığı talep) | 2.236 | 1.656 | Ek bölüm: sayıların tanımı |
| Onaydan sonra iptal | Ölçülemez (bütün iptaller %10,6) | %3,7 (61 / 1.656) | Hoca hedefi %3–6 |
| Sahibin reddi | Kayıt yok | %6,1 (115) | Sürüm 1'de iptalle karışıktı |
| Süresi dolan | Kayıt yok | %6,2 (117) | |
| Ortalama kiralama tutarı | 374,42 TL (aylık 292–401) | 384,11 TL (aylık 343–412) | |
| Aylık geçerli kiralama | 45 → 308 | 78 → 287 | Ocak → Ekim |
| Hiç talep açmayan | 305 kişi (%38,1) | 206 kişi (%25,8) | Yalnız eşya sahibi: 74 → 107 |
| Kiralayan kişi | 480 | 539 | |
| Tek kez / tekrar kiralayan | %21 / %79 | %39,9 / %60,1 | Sürüm 1'de tek seferlik müşteri çok azdı |
| Ekim tekrar oranı | %35,1 (205 aktif) | %21,5 (228 aktif) | |
| Ekim net hacim | 112.063 TL | 114.085 TL | |
| Ekim yeni kiralayan | 27 | 85 | |
| Eylül kohortu, 1 ay sonra | %42,4 | %38,4 | |
| İlan | 100 | 270 | Sonradan gelen sahiplerin ilanları |
| Destek talebi | 120 | 217 | Sürüm 2'de ilk yanıt anı var: medyan 4,3 saat, hedefi aşan 11 |
| Kampanya dönüşümü (kaynak / kurala uyan) | 35 / 14 | 46 / 33 | Atıf kuralı aynı |

Hiç talep açmayanlar kendi içinde de ayrılır. Yalnız eşya sahibi olan bir kişinin kiralamamış olması doğaldır. Kiracı olup hiç talep açmayanlar ise göz atıp vazgeçenlerdir. Önceki sürümde "hiç kiralamadı" diye görünen kişilerin bir bölümü bu iki gruptan geliyordu.

### 16 veri kalitesi denetimi

| Denetim | Sürüm 1 | Sürüm 2 |
|---|---|---|
| K01 Müşteri sayısı, K02 Kesinleşen hacim, K03 Takvim çakışması | Geçti | Geçti |
| K04–K12: kimlik, zorunlu alan, anahtar, biçim, durum, kapsam, sıra, aralık, aritmetik | Geçti | Geçti |
| K13 Ortalama tutar (aylık 250–550) | Geçti | Geçti |
| K14 İptal oranı (%3–6) | **Çalıştırılmadı**: sahip kararı kaydı yok | Geçti (%3,7) |
| K15 Çeşitlilik | Geçti | Geçti |
| K16 Sentetik kimlik | Geçti | Geçti |

Bozuk kayıt denemesi: bir iadenin ödeme anı tamamlanmadan önceye çekildi. Yalnız K10 kaldı, sorunlu kayıt örnek olarak gösterildi, diğer 15 denetim çalışmaya devam etti (test).

## 4. İade dönemi (A7)

Kural `docs/kpi-tanimlari.md` › İade dönemi bölümünde yazılı. İade, kiralamanın tamamlandığı dönemden bir kez düşer. Finans ekranı ayrıca şunları gösterir:

- fiilî iade tarihi ve iadenin gerçekleştiği ay,
- dönemde yapılan iadeler ve bunlardan önceki aylara ait olanlar,
- ay kapandıktan sonra yapılan iadeler ("Geçmiş ayın netini değiştirdi").

Örnek (sürüm 2): R1443, 30 Eylül'de tamamlandı. 212 TL kısmi iadesi 2 Ekim'de yapıldı. Bu iade Eylül'ün netinden düşer. Ekim tablosunda "önceki dönemlere ait" olarak görünür. Ekim'in neti bu yüzden değişmez. Bu iki dönemli davranış testle doğrulanır.

## 5. Testler

| Çalıştırma | Sonuç |
|---|---|
| `npm test` (bütün dosyalar) | 346 test, 346 geçti, 0 kaldı (158 sn) |
| `crm-altin.test.js` (yeni) | 12 test: hocanın altın örneği (C1/C2/C3, C2 tamamlanınca, boş dönem), kohort 200→76 = %38, RFM sınırları, iade tek kez, sürüm 2 belirlenimciliği, eski sürümün korunması, 16 denetim, bozuk kayıt, çalıştırılmadı durumu, veri profili |
| `crm.test.js` (eklenen) | İki müşteri yalıtımı (A'nın listesi ve geçmişi B'nin kiralamasını ve notunu göstermez); iadenin iki dönemli davranışı |
| Tarayıcı (kopya veri tabanı, 8767) | Sistem › Veri durumu: 16/16 geçti, profil ve sürüm karşılaştırması görünüyor. Finans iade kutusu çalışıyor. Ret / süresi doldu / iptal süzgeçleri: 161 / 158 / 75. Konsolda ve sunucu kaydında hata yok |

**Doğrulanamayan:** Senin 8765'teki sunucun bu sırada açıktı ve aynı veri tabanını kullanıyordu. Bu yüzden yeni sürüm senin geliştirme veri tabanına yüklenmedi. Kontrol yedeğin bir kopyası üzerinde yapıldı. Sunucu kapatılıp yükleme yapılınca aynı sonuçların çıkması beklenir, ama o ortamda henüz görülmedi.

Testlerde değişen beklentiler (veri değiştiği için, formül değişmedi):

- Ekim tekrar oranı: %35,1 → %21,5.
- Sentetik iptal sayısı artık yalnız onaydan sonraki iptalleri sayar.
- Sentetik ilk yanıt süresi artık bağımsız SQL ile karşılaştırılır.

## Ek (2026-12-21): Onay sonrası kontroller

Kullanıcının B aşamasından önce istediği dört kontrolün sonucu aşağıdadır.

### Hedef ve gerçekleşen (Ocak–Ekim, sürüm 2)

| Kayıt | Hocanın hedefi | Sürüm 2 | Değerlendirme |
|---|---|---|---|
| Müşteri | 800 | 800 | Hedefte |
| Eşya (ilan) | Hedef yok (restoranda menü) | 270 | 100 katalog ilanı ve sonradan gelen sahiplerin 170 ilanı |
| Kiralama talebi | Hedef yok | 1.893 | 1.656 onay, 115 ret, 117 süresi doldu, 5 kesitte karar bekliyor |
| Kesinleşen kiralama ("sipariş") | ~2.500 | 1.656 | %33,8 altında. Kabul aralığı 1.500–3.000; gerekçe aşağıda |
| Rezervasyon | ~1.200 | Yok | BendeVar'da ayrı rezervasyon yoktur, her talep tarihlidir |
| Destek talebi | Hedef yok | 217 | Olaylardan doğar (geç iade, iade, iptal, soru) |
| Kampanya | 6 | 6 | Hedefte |
| İptal oranı | %3–6 | %3,7 | Hedefte |

### 2.500 hedefinden sapmanın nedeni

1. **Sürüm 1, sayıyı hedeften alıyordu.** Önce 2.500 talep üretilip müşterilere dağıtılıyordu. Sürüm 2'de sabit bir sayı yoktur: hacim, müşterilerin davranışından çıkar.
2. **BendeVar iki taraflıdır.** 800 kişinin 107'si yalnız eşya sahibidir ve kiralamaz. Kiralayabilecek 99 kişi de göz atıp hiç talep açmadı. Restoranda böyle bir grup yoktur.
3. **Eşya kiralamak restorana gitmekten seyrektir.** En sık kiralayan sınıf bile 12 günde bir kiralar; çoğunluk 30–75 günde birdir.
4. **Arz sınırı var.** İstenen günlerde boş eşya bulunamadığı için 307 ihtiyaç talebe dönüşmedi. Restoranda masa dolu olsa da sipariş genelde verilir.
5. **Sahip kararı.** 232 talep (ret 115, süresi dolan 117) kiralamaya dönüşmedi.

2.500'e ulaşmak için sıklığı yapay biçimde artırmak gerekirdi. Bu, ortalama tutarı, tekrar oranını ve kohortu da bozardı. Bu yüzden yapılmadı.

### 1.656 ile 1.661 farkı ve iptal oranının paydası

- **1.656:** Ocak–Ekim içinde sahibin onayladığı talep sayısı (kesitte, 31 Ekim 24:00).
- **1.661:** A raporunda geliştirme veri tabanından okunan sayı. Fark, kesitte sahibin kararını **bekleyen 5 talepten** geliyordu. Günlük devam kodu bu talepleri Kasım'da kapatırken karar tarihini talebin açıldığı ana (Ekim'e) yazıyordu. Bu bir hataydı: Kasım'da verilen karar Ekim'e sayılıyordu.
- **Düzeltme:**
  - Kesitte karar bekleyen talebe karar artık Kasım'da verilir, geriye tarih atılmaz. Alış günü geçmişse ya da 24 saat dolmuşsa talep "süresi doldu" olur.
  - Denetim ve profil, yalnız 31 Ekim'den önce verilen kararları sayar.
  - Sonuç: test ve geliştirme ortamında aynı sayı (1.656).
- **İptal oranının paydası: sahibin onayladığı talepler.** Restorandaki "sipariş iptali"nin karşılığı, kabul edilmiş bir kiralamadan vazgeçilmesidir.
  - İptal oranı: 61 / 1.656 = %3,7.
  - Bütün taleplere bölünseydi: 61 / 1.893 = %3,2.
  - Ret ve süre dolumu dahil "kiralamaya dönüşmeyen" bütün talepler: (61 + 115 + 117) / 1.893 = %15,5. Bu sayı hedefle karşılaştırılmaz.
- **Kesinleşen ve geçerli kiralama farklıdır.**
  - 1.656 onaydan 61'i iptal edildi. 32'si tam iade edildi.
  - 70 kiralama kesitte sürüyordu ve Kasım'da tamamlandı.
  - Ocak–Ekim içinde tamamlanan geçerli kiralama: 1.493.
  - Panelin "geçerli kiralama" göstergesi bu 1.493'ü sayar.

### Eski veri setinin korunması

Yedeğin kopyasına sürüm 2 yüklendi. Sonra sürüm 1'in her tablosu, yüklemeden önceki hâliyle satır satır karşılaştırıldı (içerik özeti, SHA-256).

| Tablo | Önce | Sonra | Sonuç |
|---|---|---|---|
| Müşteri | 910 | 910 | Aynı |
| İlan | 118 | 118 | Aynı |
| Kiralama / kalem | 3.058 / 3.247 | 3.058 / 3.247 | Aynı |
| Destek talebi | 166 | 166 | Aynı |
| Etkileşim / kampanya / kampanya olayı / izin | 233 / 8 / 1.512 / 1.790 | Aynı | Aynı |

Sürüm 1'in kaydı ve içerik özeti (`1fddc9ff1966…`) değişmedi. Değişen tek şey: `is_reference` 1'den 0'a indi.

Site tabloları da birebir aynı kaldı: kullanıcılar, ilanlar, kiralamalar, ödemeler, iadeler, iletişim mesajları, kampanyalar, bildirimler.
