# P18-E teslim raporu: analitik ve kampanya

**Tarih:** 2026-12-21. **Dal:** `v2/p17-ai-asistan`. **Durum:** **Kullanıcı onayı bekleniyor.** E aşaması kabul edilmiş olarak işaretlenmedi. F ve G aşamalarına geçilmedi.

**Kapsam:** `docs/v2/p18-crm-hoca-karsilastirma.md` 8. bölüm, "Aşama E · Analitik ve kampanya" (E1–E5). Yalnız bu beş iş yapıldı.

**Özet**
- E1–E5'in beşi de yapıldı; her birinin kabul koşulu test ve ekranla doğrulandı (5. bölüm).
- Yeni göç **yok**; veri tabanı şeması değişmedi. Bütün yeni ölçüler var olan kayıtlardan hesaplanır.
- `npm test` 391/391 (D sonundaki 374 + E'nin 17 yeni testi).
- A/B/C/D'nin 56 veri noktası aynı; RFM yanıtına yalnız iki yeni alan eklendi, hiçbir alan kaldırılmadı.
- Gerçek veri tabanının SHA özeti her adımın önünde ve sonunda aynı. 0018 gerçek veri tabanına uygulanmadı. Gerçek sunucu (8765) hiç açılmadı; test sunucusu (8767) yalnız ekran denetimi için açıldı ve kapatıldı.

## 1. Yapılan geliştirmeler

### E1: Kohort hücrelerinde pay ve payda

- Her hücrede oranın altında **kiralayan / kohort kişi** yazar (ör. `%36,5` ve altında `27/74`). Önceden bu bilgi yalnız hücreye tıklayınca görünüyordu.
- Henüz yaşanmamış ay artık boş değil, görünür biçimde **"Gözlenmedi"** yazar. Önceden bu yazı yalnız ekran okuyucuya söyleniyordu.
- Tamamlanmamış ayın oranında `*` ve çizgili zemin var; açıklama tablonun üstünde.
- Ekran okuyucu aynı bilgiyi okur: "Oca 2026 kohortu, M1: 74 kişiden 27 kişi, %36,5". Tamamlanmamış ayda sona "ay tamamlanmadı, geçici" eklenir.
- Tıklayınca açılan açıklama satırı korundu.

### E2: RFM gözlem penceresi

- RFM ekranına **Gözlem penceresi** seçimi eklendi: 90, 180 ya da 365 gün. Varsayılan 365 gün, yani eski davranış.
- Pencere yalnız sıklık (F) ve harcamayı (M) sınırlar. Son kiralama (R), referans gününe kadarki bütün geçmişe bakar; pencereyle değişmez.
- Pencerede kiralaması olmayan kişi F1, M1 alır. Bu yüzden 365 dışındaki pencerelerde F1 sütununun başlığı "0–1 kez" yazar.
- Müşteri listesi, CSV ve kampanya hedef kitlesi 365 günlük segmenti kullanmaya devam eder. Başka bir pencere seçiliyken "Müşterileri listele" ve "Bu segmente kampanya" düğmeleri gizlenir; yerine nedenini anlatan bir not çıkar. Böylece ekrandaki sayı ile açılan liste birbirini tutmazlık etmez.
- Sunucu: `/api/crm/rfm` yeni `window` parametresini alır (yalnız `90`, `180`, `365`; başka değer 400). Yanıtta yeni `windowOptions` ve `defaultWindowDays` alanları var.

### E3: Segment karşılaştırması (sınıf görevi)

Yeni sekme: **Analitik › Segment karşılaştırması**. Yönetici ve pazarlama görür; yalnız toplu sayı içerir.

- Bir sentetik kampanya seçilir; varsayılan, 30 günlük dönüş penceresi kapsam içinde tamamlanmış en son kampanyadır ("Kışa hazırlık", 5 Kas 2026).
- Şampiyonlar ve Risk altındakiler için iki satır: teklif alan, teklif almayan.
- Sütunlar: kişi, 30 günde dönen, dönüş oranı (%95 aralığıyla), fark (puan), dönen başına maliyet.
- **Maliyet girilmemişse dönen başına maliyet "Hesaplanamaz · Maliyet girilmedi" yazar.** Teklif başına maliyet ekrandan TL olarak girilir, adres çubuğunda durur, **hiçbir yere kaydedilmez**. Planlanan bütçe harcama sayılmaz.
- Tanımlar (segment kampanyadan bir gün önceki RFM'dir, izin gönderim anında denetlenir, izinsiz gönderim iki gruba da girmez, gruplar rastgele değildir) ekranda "Nasıl okunur" kutusunda ve sözlükte yazılı.
- Sunucu: `GET /api/crm/analytics/segments?campaign=&offerCostKurus=`.

Örnek (sentetik, "Kışa hazırlık", 25 TL teklif maliyetiyle):

| Segment | Grup | Kişi | 30 günde dönen | Oran | Dönen başına maliyet |
|---|---|---:|---:|---:|---:|
| Şampiyonlar | Teklif alan | 10 | 6 | %60 | 41,67 TL (250 TL ÷ 6) |
| Şampiyonlar | Teklif almayan | 21 | 10 | %47,6 | — |
| Risk altındakiler | Teklif alan | 17 | 7 | %41,2 | 60,71 TL (425 TL ÷ 7) |
| Risk altındakiler | Teklif almayan | 39 | 21 | %53,8 | — |

Kişi sayıları küçük olduğu için %95 aralıkları geniştir (ör. %31,3–%83,2). Ekran bunu açıkça yazar ve farkı kampanyanın etkisi olarak sunmaz.

### E4: Pasifleşme sinyali

Yeni sekme: **Analitik › Pasifleşme sinyali**. RFM'nin yerine değil, yanında.

- Ekranın en üstünde: "**Bu bir tahmin değil, kuraldır.**"
- Kural: son kiralamadan bu yana geçen gün, kişinin beklenen aralığıyla karşılaştırılır. Beklenen aralık, 3 ve daha çok kiralaması olan kişide **kendi** ortalama aralığı, daha azında son kiralamasının **kategorisindeki** ortanca aralıktır (en az 7 gün). 1,5 katına kadar "beklenen aralıkta", 2 katına kadar "gecikmiş", fazlası "pasifleşme sinyali".
- Ekran: dört gösterge (pay ve paydasıyla), kategori ortancaları, RFM segmentine göre gecikmiş/sinyal sayıları, yöneticiye en güçlü sinyalli 50 kişi (Müşteri 360 bağlantısıyla), kural kutusu.
- Pazarlama kişi listesini görmez; yalnız toplu sayılar.
- Kural, sınırlar ve bir örnek `docs/kpi-tanimlari.md` "5b. Analitik ve kampanya › Pasifleşme sinyali" bölümünde.
- Sunucu: `GET /api/crm/analytics/churn?source=&asOf=`.

Sentetik veride (21 Ara 2026): 633 kiralayanın 288'i beklenen aralıkta, 75'i gecikmiş, 270'i sinyal veriyor. Şampiyonların hiçbirinde sinyal yok; Uykudakilerin 198'inin 198'inde var. Bu tutarlılık kuralın RFM ile çelişmediğini gösterir.

### E5: Geliştirme ölçüleri

Yeni sekme: **Analitik › Geliştirme**, dönem ve kanal süzgeciyle.

- **Çok kalemli kiralama oranı** = en az iki eşyalı geçerli kiralama ÷ dönemin geçerli kiralaması. Pay ve payda göstergenin altında yazar (ör. "1.969 kiralamadan 99 tanesi", %5). Web sitesinde her kiralama tek eşyalıdır; webde oran %0 çıkar.
- **Tamamlayıcı öneri kabulü (sentetik)** = kabul ÷ öneri fırsatı (ör. "1.407 fırsattan 12 kabul", %0,9).
  - Sitede öneri gösterilmez, kayıt da tutulmaz. Bu yüzden ölçü **yalnız sentetik veride** hesaplanır; web kaynağında "Hesaplanamıyor · Yalnız sentetik veride" yazar ve nedeni gösterilir.
  - Tanım: ekipçe yazılmış bir tamamlayıcı eşya kuralı vardır (ekranda tablo olarak görünür). Kuraldaki bir türü içeren her geçerli kiralama bir fırsattır. Aynı kiralamada önerilen tamamlayıcılardan biri de varsa kabul sayılır.
  - **Yeni sentetik kayıt üretilmedi, göç yazılmadı.** Ölçü var olan sentetik çok kalemli kiralamalardan türetilir.
- İki ölçü de sözlükte ("5b › Geliştirme ölçüleri").
- Sunucu: `GET /api/crm/analytics/growth` (dönem süzgeci diğer analitik ekranlarıyla aynı).

## 2. Değişen ve eklenen dosyalar

| Dosya | Değişiklik |
|---|---|
| `server/lib/crm-metrik.js` | `rfmHesapla` isteğe bağlı pencere parametresi (varsayılan 365); yeni saf fonksiyonlar `segmentKarsilastirmasi`, `pasiflesmeSinyali`, `gelistirmeOlculeri`; sabitler `RFM_PENCERELER`, `DONUS_GUN`, `PASIF_KURAL`, `TAMAMLAYICI` |
| `server/routes/crm.js` | `/crm/rfm` pencere parametresi; üç yeni uç: `/crm/analytics/segments`, `/crm/analytics/churn`, `/crm/analytics/growth` (yönetici ve pazarlama) |
| `js/crm-analitik.js` | Kohort hücreleri, RFM pencere seçimi; üç yeni sekme |
| `css/crm.css` | Kohort hücresi (oran + pay/payda, "Gözlenmedi"), açıklama listesi. Yalnız ekleme |
| `server/test/crm-analitik-e.test.js` | Yeni: 17 test |
| `docs/kpi-tanimlari.md` | RFM penceresi, kohort pay/payda, yeni 5b bölümü |
| `docs/v2/p18-e-rapor.md`, `docs/v2/progress.md` | Bu rapor ve ilerleme kaydı |
| `docs/v2/ekran/p18-e/` | 14 ekran görüntüsü |

A/B/C/D dosyalarında başka bir değişiklik yok. Var olan bir fonksiyonun davranışı değişmedi: `rfmHesapla` pencere verilmeden çağrıldığında eskisiyle aynı sonucu verir (test edildi).

## 3. Veri tabanı ve yalıtım

- **Yeni göç yok.** Şema değişmedi. E ölçüleri, var olan kiralama, kampanya olayı ve izin kayıtlarından okunarak hesaplanır; hiçbir uç kayıt yazmaz (testte simülasyon tablosunun boş kaldığı da denetlendi).
- **Yedek:** E başlamadan önce test veri tabanının tutarlı bir kopyası alındı: `server/data/d-test/yedek/bendevar-d-e-oncesi.sqlite` (git dışında). Başlangıç kopyası `server/data/d-test/baslangic/` korundu, sıfırlama yapılmadı.
- **Test sunucusu (8767):** `.claude/launch.json` içindeki `bendevar-deneme` yapılandırması yalnız `server/data/d-test/bendevar-d.sqlite` ve `server/data/d-test/uploads` kullanır. Sunucu, bekleyen göç varken açılmayı reddeder; gerçek veri tabanında 0018 olmadığı için 8767'nin açılabilmesi test veri tabanını kullandığının kanıtıdır.
- **Komut ortamı:** her test ve betik `DATABASE_PATH=server/data/d-test/bendevar-d.sqlite EMAIL_PROVIDER=none NODE_ENV=development` ile çalıştı. Otomatik testler kendi geçici veri tabanlarını kurar.
- **Karşılaştırma betiği** test veri tabanının bir kopyası üzerinde çalıştı (giriş yaptığı için `lastLoginAt` yazar; asıl test veri tabanına yazmasın diye).

## 4. Gerçek veri tabanına dokunulmadığının kanıtı

`server/data/bendevar-dev.sqlite` SHA-256: `e5f8b010795fcbc880b3b753d80e1822be6c6e8416d43e9838d4a76059a33487`, WAL 0 bayt.

| An | Durum |
|---|---|
| E başlangıcı, yedekten önce (09:13) | Aynı |
| Tam test takımı önce ve sonra (09:18, 09:19) | Aynı |
| Test sunucusu açılmadan önce (09:20) | Aynı |
| Test sunucusu kapandıktan sonra (09:23) | Aynı |
| Son test takımı önce ve sonra (09:23, 09:25) | Aynı |

8765 ve 8767 portları iş bitiminde kapalı. 0018 gerçek veri tabanına uygulanmadı; seed çalıştırılmadı; gerçek kullanıcı, ilan, kiralama, ödeme ve iade kaydına dokunulmadı. E-posta, SMS ya da ödeme başlatılmadı; kampanya gönderimi yok.

## 5. Kabul koşulları

| No | Kabul koşulu | Nasıl doğrulandı | Sonuç |
|---|---|---|---|
| E1 | Gözle ve ekran okuyucuyla aynı bilgi | Tarayıcıda 78 hücrenin hepsinde görünen oran, pay, payda ve "geçici" işareti, ekran okuyucu etiketiyle karşılaştırıldı: 0 uyuşmazlık. 66 gözlenmeyen hücrenin hepsinde görünür "Gözlenmedi". "200 kişiden 76" birim testi | GEÇTİ |
| E2 | Pencere değişince F ve M değişir, R değişmez | Birim testi (aynı kişinin 365/180/90 günde F = 4/2/1, R aynı). Uç testi: üç pencerede R satır toplamları aynı, matris farklı. Tarayıcı: R5 satırı 90 ve 365 günde 118 kişi | GEÇTİ |
| E3 | Maliyet girilmemişse "hesaplanamaz" | Birim ve uç testi (`costPerReturnerKurus = null`, neden "Maliyet girilmedi"). Ekranda iki segmentte de "Hesaplanamaz". Maliyet girilince formül elle de doğrulandı (25 TL × 10 ÷ 6 = 41,67 TL) | GEÇTİ |
| E4 | Kural belgede; tahmin gibi sunulmaz | Kural, eşikler ve örnek sözlükte. Ekranın ilk cümlesi "Bu bir tahmin değil, kuraldır". Sınır değerleri (1,5 ve 2 kat) birim testinde | GEÇTİ |
| E5 | Ölçü sözlükte, pay/payda görünür | İki ölçü sözlükte. Göstergelerin altında pay ve payda. Web kaynağında öneri ölçüsü hesaplanmıyor ve nedeni yazıyor | GEÇTİ |

Planın "Kısmi" listesindeki dört eksik de kapandı: RFM penceresi artık seçilebilir; kohortta gözlenmeyen hücre görünür yazılı; pay/payda tıklamadan görünür; "200 kişiden 76" testi var.

## 6. Yetki

| Uç | Girişsiz | Operasyon | Pazarlama | Yönetici |
|---|---|---|---|---|
| `/crm/analytics/segments` | 401 | 403 | 200 (toplu) | 200 |
| `/crm/analytics/churn` | 401 | 403 | 200, kişi listesi yok | 200, en çok 50 kişi |
| `/crm/analytics/growth` | 401 | 403 | 200 | 200 |

Yetki, var olan "analitik" kuralıyla aynıdır (yönetici ve pazarlama). Hepsi otomatik testte.

## 7. Test sonuçları

| Test | Sonuç |
|---|---|
| Yeni E testleri (`server/test/crm-analitik-e.test.js`) | 17/17 |
| Tam takım `npm test` (ilk çalışma) | 391/391, 0 başarısız |
| Tam takım `npm test` (son arayüz düzeltmelerinden sonra) | 391/391, 0 başarısız |
| A/B/C/D 56 veri noktası (D sonundaki kayıtla) | Değeri değişen tek alan `lastLoginAt` (betiğin kendi girişi). Kaldırılan alan 0. Yeni alan yalnız RFM'de: `windowOptions`, `defaultWindowDays` |
| Ekranlar, 1440 / 768 / 375 px | Altı analitik sekmesinin (eski Performans dahil) hiçbirinde sayfa taşması yok; ekranda "null" ya da "undefined" yazısı yok |
| Tarayıcı konsolu | Bu sayfa yüklemesinde hata yok |

Testte bulunup düzeltilen kusurlar:
1. Test dosyasında benim yanlış hesapladığım bir gün farkı (213 yerine 578). Kod doğruydu; test düzeltildi.
2. Varsayılan RFM penceresinde seçim kutusunun altında "null" yazısı çıkıyordu. Düzeltildi, tarayıcıda yeniden denetlendi.
3. Pencere seçim kutusundaki "Son 365 gün (varsayılan)" ve kampanya kutusundaki uzun tarih kesiliyordu. Metinler kısaltıldı.
4. 90 günlük pencerede F1 başlığı "1 kez" diyordu ama sütunda pencerede hiç kiralamamış kişiler de var. Başlık "0–1 kez" yapıldı (yalnız 365 dışındaki pencerelerde; varsayılan ekran değişmedi).
5. 768 px'te segment tablosunun maliyet sütunu kesiliyordu. D'nin dar tablo ayarı bu tabloya da uygulandı; tablo artık sığıyor (703/703).

**Otomatik olarak denetlenemeyen:** pazarlama rolünün ekranı tarayıcıda açılmadı (rol değiştirmek parola girişi gerektiriyor). Pazarlamanın göreceği veri uç testinde denetlendi: kişi listesi `null`, `customersHidden: true`. Ekranın bu durumda "Kişi listesi yalnız yöneticiye gösterilir" notunu yazması kodda var, tarayıcıda görülmedi.

## 8. Ekran görüntüleri (`docs/v2/ekran/p18-e/`)

Hepsi sentetik veriyle, yönetici (demo) hesabıyla, test sunucusunda. Gerçek kişi adı yok.

| Dosya | İçerik |
|---|---|
| 1-kohort-1440 | Kohort: oran + pay/payda, "Gözlenmedi", `*` |
| 2-kohort-768, 3-kohort-375 | Kohort tablet ve mobil; tablo kendi kutusunda kayar |
| 4-rfm-90-1440, 5-rfm-180-1440, 6-rfm-365-varsayilan-1440 | Üç pencere; R satır toplamları aynı, F sütunları farklı. 90 ve 180'de liste/kampanya düğmeleri yerine not |
| 7-segment-maliyetsiz-1440 | "Hesaplanamaz · Maliyet girilmedi" |
| 8-segment-maliyetli-1440 | 25 TL ile: 41,67 TL ve 60,71 TL, formülün açılımıyla |
| 9-segment-768, 10-segment-375 | Segment tablosu tablet ve mobilde (mobilde kart görünümü) |
| 11-pasif-1440, 12-pasif-liste-1440 | Pasifleşme: göstergeler, kategori ortancaları, RFM ile birlikte, kişi listesi |
| 13-gelistirme-sentetik-1440 | Çok kalemli oran ve öneri kabulü, kabul edilen eşleşmeler, kural tablosu |
| 14-gelistirme-web-1440 | Web kaynağı: öneri ölçüsü "Hesaplanamıyor", nedeni yazılı |

Not: 5 numaralı görüntüde seçim kutusu eski metinle ("Son 180 gün") görünüyor; metin sonradan "180 gün" olarak kısaltıldı. İçerik aynı.

## 9. Kalan riskler ve sınırlar

1. **Tamamlayıcı öneri kabulü gerçek bir öneri ölçüsü değildir.** Sitede öneri gösterilmiyor; ölçü "kuraldaki eşya, tamamlayıcısıyla aynı kiralamada mı" sorusunu sentetik veride sayar. Sentetik veri üreticisi çok kalemli kiralamalarda eşyaları bu kurala göre seçmediği için oran düşük (%0,9) çıkıyor. Gerçek ölçü için sitede öneri gösterimi ve kaydı gerekir; bu E kapsamında değil, yapılmadı.
2. **Segment karşılaştırması nedensellik göstermez.** Gruplar rastgele ayrılmadı ve kişi sayıları küçük (10–39). Ekran ve sözlük bunu yazıyor; yine de sunumda fark "kampanyanın etkisi" diye okunmamalı.
3. **Teklif maliyeti varsayımdır ve saklanmaz.** Kullanıcı girer, yalnız o görüntü için kullanılır. Gerçek harcama kaydı olmadığı için ROI hâlâ hesaplanmıyor (C ve önceki kural korunuyor).
4. **Pasifleşme eşikleri (1,5 ve 2 kat, en az 3 kiralama, en az 5 aralık, en az 7 gün) proje varsayımıdır**; gerçek veriyle ayarlanmadı. Sentetik veride sinyal oranı yüksek (633'te 270), çünkü sentetik kiralayanların çoğu yılın başında birkaç kez kiralayıp bırakıyor.
5. **Web verisi bu ölçüler için çok az.** Web kaynağında tek kiralayan var; pasifleşme "ölçülemiyor", çok kalemli oran %0. Ekranlar boş durumu doğru yazıyor ama anlamlı web sonucu yok.
6. **Pasifleşme sinyali Müşteri 360'ta gösterilmiyor**; yalnız Analitik sekmesinde. Müşteri 360 C aşamasının ekranı; değiştirmemek için eklenmedi. İstenirse ayrıca eklenebilir.
7. **RFM penceresi müşteri listesine taşınmadı.** Liste, CSV ve kampanya hedefi 365 günde kalıyor; başka pencerede ekran bu bağlantıları gizliyor. Bu bilinçli bir sınır.
8. **0018 ve gerçek veri tabanı:** D'den kalan karar geçerli. 0018 gerçek veri tabanında yok; E yeni göç eklemedi. Gerçek sunucu 0018 uygulanana kadar açılamaz.

## 10. Geri dönüş

Göç ve veri değişikliği olmadığı için geri dönüş yalnız koddur: E commit'i geri alınırsa (`git revert`) ekranlar ve uçlar D sonundaki hâline döner. Test veri tabanının şeması değişmedi; test sunucusunun sentetik veriyi bugüne ilerletmesi dışında yazma yapılmadı. Yine de E öncesi yedeği `server/data/d-test/yedek/bendevar-d-e-oncesi.sqlite` dosyasında duruyor.
