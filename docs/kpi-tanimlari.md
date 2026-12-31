# BendeVar CRM: KPI tanımları

P16, 2026-12-20; P18-A ile güncellendi (2026-12-21: iade dönemi, talep sonuçları, sentetik sürüm 2). P18-G: bölüm 8'de her gösterge Hafta 11 biçiminde (iş sorusu, formül, tablo.alan, tarih alanı, istisnalar, örnek). Hesap: `backend/lib/crm-metrik.js`. Veri: `backend/lib/crm-veri.js`. Bağımsız doğrulama: `backend/test/crm.test.js` (aynı sonuçlar ham tablolardan, ayrı SQL ile yeniden hesaplanır).

## 1. Ortak kurallar

| Kural | Açıklama |
|---|---|
| Geçerli kiralama | Tamamlanmış, ödemesi alınmış ve net tutarı sıfırdan büyük kiralama. İptal ve tam iade girmez. |
| Dönem | Fiilî iade gününün Türkiye (UTC+3) tarihi. |
| Kaynak | `web` ve `synthetic` hiçbir ölçüde toplanmaz. Sentetik kapsam 1 Ocak 2026'da başlar. Yerel geliştirmede günlük devamla bugüne uzanır, testlerde 31 Ekim 2026'da biter. Web kapsamı bugün biter. |
| Önceki dönem | Aynı uzunlukta, hemen önceki aralık. Kapsamın dışına taşıyorsa karşılaştırma yapılmaz ("Önceki dönem verisi yok"). |
| Sıfır ve boş | Gerçek sıfır `0` yazılır. Payda sıfırsa ya da kaynakta bilgi yoksa değer `null` olur, ekranda "Hesaplanamıyor" yazar. |
| Para | Bütün tutarlar tam sayı kuruştur. Göstergede tam liraya yuvarlanır, ayrıntıda kuruş gösterilir. |
| Dışarıda kalanlar | Ekip hesapları ve silinmiş hesaplar müşteri sayılmaz. Ödemesi alınmamış eski demo kiralamaları gelire girmez. |
| Sentetik sürüm | Göstergeler yalnız **referans** sürümü okur (şu an sürüm 2, `ders-20261207-v2`). Eski sürüm silinmez, arşivde saklanır ve hiçbir ölçüye girmez. |

## 2. Gelir

| Ölçü | Formül |
|---|---|
| Brüt hacim | gün × günlük ücret |
| Net kiralama hacmi | brüt − indirim − iade |
| Net komisyon geliri | Her kiralamanın **kendi** oranıyla platform payı; iade edilen kısım düşülür |
| Eşya sahibinin payı | net hacim − komisyon |
| Ort. kiralama tutarı | net hacim ÷ geçerli kiralama |
| Depozito | Gelir değildir, hiçbir gelir ölçüsünde yoktur; finans ekranında ayrı durur |

**Komisyon oranı.** Tek ayar yeri `COMMISSION_RATE_BP` (`backend/config.js`), varsayılan 1000 = %10. Oran kiralama açılırken kayda yazılır. P16'dan önce %12 ile açılan kayıtlar %12 olarak kalır. Sistem yönetimi ekranı hangi oranla kaç kayıt olduğunu gösterir.

### İade dönemi

**Kural:** İade, kiralamanın **tamamlandığı** (fiilî iade günü) dönemin net hacminden ve komisyonundan düşer. Hangi gün yapıldığı önemli değildir. Aynı iade başka bir dönemden bir daha düşülmez.

- **Kısmi iade:** Kiralama geçerli kalır. Tamamlandığı ayın neti iade kadar azalır.
- **Tam iade:** Kiralama geçerli sayılmaz. Brütü de iadesi de o ayın gelirine hiç girmez.
- **Geçmiş dönem neden değişebilir:** Ay kapandıktan sonra yapılan bir iade, o ayın netini **geriye dönük** azaltır. Örnek: 30 Ekim'de tamamlanan 300 TL'lik kiralamaya 2 Kasım'da 100 TL iade yapılırsa, Ekim'in neti 300 TL'den 200 TL'ye iner. Kasım'ın neti değişmez. Bu yüzden kapanmış bir ayın raporu sonradan birkaç lira değişebilir. Sentetik veride iadeler tamamlanmadan 2–72 saat sonra olur; değişiklik çoğunlukla ayın son üç gününde tamamlanan kiralamalarda görülür.
- **Finans ekranı** iki tarihi birlikte gösterir: netten düştüğü dönem (tamamlanma günü) ve fiilî iade tarihi ile iadenin gerçekleştiği dönem. Ay kapandıktan sonra yapılan iadeler "Geçmiş ayın netini değiştirdi" diye işaretlenir. Bu tablo yalnız bilgi verir.
- **Neden bu kural:** Ortalama kiralama tutarı, tekrar oranı ve RFM gibi ölçüler kiralama başına hesaplanır. İade başka bir aya yazılsaydı, bir kiralamanın tutarı iki aya bölünürdü.

**Defterle mutabakat (web).** Finans ekranı, ödeme defterindeki her tahsilatı üç kümeye ayırır: geçerli, henüz tamamlanmamış, iptal edilmiş ama iade kuralı gereği elde kalan. Toplamlar deftere eşit değilse farkı satır satır gösterir.

## 3. Müşteri

| Ölçü | Formül |
|---|---|
| Aktif kiralayan | Dönemde en az 1 geçerli kiralaması olan benzersiz kişi |
| Aktif eşya sahibi | Dönemde eşyası en az 1 geçerli kiralamada kullanılan benzersiz kişi. Dönem, kiralamanın tamamlandığı gündür (aktif kiralayanla aynı kural). İlan açmış ama dönemde kiralanmamış sahip, iptal edilen ya da reddedilen talebin sahibi sayılmaz. Bir kişi hem kiralayan hem sahip olabilir; iki sayıda da görünür |
| Yeni kiralayan | Aktiflerden, bütün zamanlardaki ilk geçerli kiralaması bu dönemde olan |
| Tekrar kiralama oranı | Dönem içinde en az 2 geçerli kiralaması olan ÷ aktif kiralayan |

Ekim 2026'da oran **%21,5**'tir (sürüm 2, 228 aktif kiralayan). Sürüm 1'de aynı ölçü %35,1 idi (205 aktif kiralayan); fark, verinin yeniden üretilmesinden gelir, formül aynıdır. Bütün zamanlar birikimli hesaplanan oran dönem performansı olmadığı için kullanılmaz.

### Talep sonucu ve iptal (P18-A)

BendeVar'da talep **sipariş değildir**: eşya sahibi onaylayana kadar kiralama yoktur. Bu yüzden restorandaki tek "iptal" sayısı burada dörde ayrılır:

| Durum | Anlamı | Hangi orana girer |
|---|---|---|
| Reddedildi | Sahip talebi kabul etmedi | Ret oranı = reddedilen ÷ bütün talepler |
| Süresi doldu | Sahip 24 saatte yanıt vermedi, ya da alış günü geçti | Süre dolum oranı = süresi dolan ÷ bütün talepler |
| İptal edildi | Onaydan sonra kiracı ya da sahip vazgeçti (`cancelled_by`) | İptal oranı = onaydan sonra iptal ÷ onaylanan talepler |
| Tamamlandı | Eşya teslim edildi ve geri geldi | Geçerli kiralama (ödemesi alındıysa) |

Hocanın %3–6 iptal hedefi, onaydan sonraki iptal oranıyla karşılaştırılır. Ret ve süre dolumu sahip tarafının ölçüsüdür; hedefi yoktur, ayrı izlenir. Sürüm 1'de sahip kararı kaydedilmediği için bu ayrım yapılamaz; denetim ekranı o sürüm için "Çalıştırılmadı" yazar.

### RFM

Referans günü varsayılan olarak kapsamın son günüdür, ekrandan değiştirilebilir.

**Gözlem penceresi (P18-E2).** Pencere 90, 180 ya da 365 gün seçilir; varsayılan 365 gündür. Pencere yalnız F ve M'yi sınırlar: referans gününden geriye pencere kadar gündeki geçerli kiralamalar sayılır. R pencereden bağımsızdır; referans gününe kadarki bütün geçmişteki son geçerli kiralamadır. Pencerede kiralaması olmayan kişi F = 0, M = 0 TL ile kalır ve F1, M1 alır; ekranda sütun başlığı bu yüzden "0–1 kez" yazar. Müşteri listesi, CSV ve kampanya hedef kitlesi her zaman 365 günlük segmenti kullanır; ekran başka pencerede bu bağlantıları göstermez.

| Puan | R: son geçerli kiralamadan bu yana | F: kiralama sayısı | M: net harcama |
|---|---|---|---|
| 5 | 0–14 gün | 8 ve üstü | 2.700 TL ve üstü |
| 4 | 15–30 | 5–7 | 1.600–2.699,99 |
| 3 | 31–60 | 3–4 | 900–1.599,99 |
| 2 | 61–120 | 2 | 400–899,99 |
| 1 | 121 ve üstü | 1 | 400 TL altı |

- **Eşitlik:** eşikler sabittir, sıralama yapılmaz. Eşit değer her zaman eşit puan alır.
- **M puanı** hesaplanır ve gösterilir, segmenti belirlemez. Segment R ve F'den gelir.
- **Hiç kiralamayanlar** ayrı gruptur, matrise girmez.
- Bu bir özetleme kuralıdır; makine öğrenmesi ya da ayrılma (churn) tahmini değildir.

| Segment | R | F | | Segment | R | F |
|---|---|---|---|---|---|---|
| Şampiyonlar | 5 | 4–5 | | İlgi bekleyenler | 3 | 3 |
| Sadık müşteriler | 3–4 | 4–5 | | Uyumak üzere olanlar | 3 | 1–2 |
| Potansiyel sadıklar | 4–5 | 2–3 | | Uykudakiler | 1–2 | 1–2 |
| Yeni müşteriler | 5 | 1 | | Risk altındakiler | 1–2 | 3–4 |
| Umut vadedenler | 4 | 1 | | Kaybetmemeliyiz | 1–2 | 5 |

25 R-F birleşiminin her biri tam bir segmente düşer; bu testle doğrulanır.

### Kohort

Kişi, ilk geçerli kiralamasının ayına yazılır. M0 o aydır. Mk, k ay sonra en az bir geçerli kiralaması olanların kohort büyüklüğüne oranıdır. Henüz yaşanmamış ay hücre üretmez, sıfır yazılmaz. Tamamlanmamış ay çizgili gösterilir.

**Pay ve payda (P18-E1).** Her hücrede oranın altında "kiralayan / kohort kişi" yazar (ör. 200 kişilik kohortta 76 kişi: %38, 76/200). Henüz yaşanmamış ay görünür biçimde "Gözlenmedi" yazar. Tamamlanmamış ayın oranı `*` ve çizgiyle işaretlenir. Ekran okuyucu aynı bilgiyi okur: "Oca 2026 kohortu, M1: 200 kişiden 76 kişi, %38" (tamamlanmamışsa "ay tamamlanmadı, geçici" eklenir). Boş kohortta oran hesaplanmaz.

## 4. Müşteri hizmetleri

| Ölçü | Formül |
|---|---|
| Açık talep | Dönem sonunda çözülmemiş talepler: Açık, İşlemde **ve Yanıtını bekliyor** |
| İlk yanıt süresi | Açılıştan ekibin ilk yanıtına. İlk yanıt zamanı olmayan kayıt ortalamaya girmez |
| Çözüm süresi | Açılıştan son çözüme. İlk yanıttan ayrı hesaplanır |
| İlk yanıt hedefi | Acil 4, yüksek 24, normal 48, düşük 72 saat. "Ölçülemiyor" olan talep orana girmez |
| Yeniden açılan | Çözüldükten sonra yeniden açılan talep. Önceki çözüm `service_status_events` içinde kalır |

**Hocanın tanımından fark:** Hoca açık talebi "Açık + İşlemde" olarak tanımlar. BendeVar'da ekip müşteriden bilgi istediğinde talep "Yanıtını bekliyor" durumuna geçer. Bu talep çözülmemiştir ve ekibin listesinden düşmemelidir, bu yüzden sayıya dahildir. Sentetik veride bu durum yoktur; iki tanım orada aynı sonucu verir.

Sentetik sürüm 2'de ilk yanıt anı kayıtlıdır (`crm_syn_tickets.first_response_at`). İlk yanıt hedefi sentetik talepte de ölçülür: yüksek 24, normal 48, düşük 72 saat. Sentetik veri kapsamın son gününde durduğu için, o anda yanıtsız olan talep gerçek saate göre "gecikmiş" sayılmaz. Sürüm 1'de ilk yanıt anı yoktu ve ölçü hesaplanmıyordu.

### Hizmet hedefleri: ilk yanıt ve çözüm (P18-D)

Bunlar BendeVar ekibinin **iç operasyon hedefleridir**. Müşteriye verilen bir söz ya da hizmet garantisi değildir; ekranlarda da böyle yazar. Kod: `backend/lib/crm-sla.js`.

| Hedef | Acil | Yüksek | Normal | Düşük | Başlangıç ve bitiş |
|---|---|---|---|---|---|
| İlk yanıt | 4 saat | 24 saat | 48 saat | 72 saat | Açılıştan ekibin müşteriye ilk yazdığı ana |
| Çözüm | 24 saat | 48 saat | 72 saat | 120 saat | Açılıştan son "Çözüldü" anına |

**Kurallar:**
- **İki ölçü ayrıdır.** Biri tutup diğeri aşılabilir.
- **İlk yanıt hedef anı**, talep açılırken sitede yazılır ve sonradan değişmez. Çözüm hedefi talebin güncel önceliğine göre hesaplanır.
- **Saat durmaz.** "Müşteriyi bekliyor" durumunda da süre işler; kural basit ve açıklanabilir kalsın diye.
- **Yeniden açılan talep:** çözüm süresi yeniden işler ve son çözümde tamamlanır. İlk çözüm anı ve yeniden açılma geçmişi silinmez (`service_status_events`).
- **Ekibin müşteri adına açtığı talepte** açılış iletisi yanıt sayılmaz; ilk yanıt ekibin sonraki iletisidir.

**Durumlar:**

| Durum | Anlamı |
|---|---|
| Hedef süresi içinde | Süre işliyor, kalan süre hedefin dörtte birinden fazla |
| Hedef süre yaklaşıyor | Süre işliyor, kalan süre hedefin dörtte birinden az |
| Hedef süre aşıldı | Süre işliyor ve hedef anı geçti |
| Tamamlandı | Yanıt ya da çözüm gerçekleşti; hedefin tutup tutmadığı ayrıca yazılır |
| Hesaplanamıyor | Gerekli zaman yok ya da kayıt tutarsız (ör. yanıt açılıştan önce, yanıtsız kapanan talepte ilk yanıt). Süre tahmin edilmez |

**Hedefe uyum oranı** = hedefinde tamamlanan / (hedefinde tamamlanan + geç tamamlanan + hedefi aşılmış süren). Süren ve hesaplanamayan talep paydaya girmez. İlk yanıt için bu oran, yukarıdaki "İlk yanıt hedefi" tablosuyla aynı sonucu verir.

**Destek analitiği** (Müşteri hizmetleri › Özet): açık talep, ortalama ilk yanıt ve ortalama çözüm süresi B panelindeki tanımlarla birebir aynıdır (testle doğrulanır). Öncelik ve durum dağılımı dönemde açılan taleplerdir. **Memnuniyet ölçülmez:** müşteriden puan toplanmadığı için oran ya da puan üretilmez.

## 5. Yönetici paneli (P18-B)

Genel bakış ekranında 10 gösterge vardır. Hepsi aynı dönem ve kanal süzgecini kullanır. Her gösterge, hemen önceki eşit uzunluktaki dönemle karşılaştırılır; kartta değişim ve önceki dönemin değeri yazar.

| Gösterge | İyi yön |
|---|---|
| Net kiralama hacmi, net komisyon geliri, geçerli kiralama, aktif kiralayan, yeni kiralayan, aktif eşya sahibi | Artış |
| Tekrar kiralama oranı | Artış. Değişim yüzde **puan** olarak gösterilir (%21,5 → %22,2 = 0,7 puan) |
| Açık destek talebi, ortalama çözüm süresi | Azalış |
| Ortalama kiralama tutarı | Yön yok (yükselmesi de düşmesi de tek başına iyi ya da kötü değildir) |

Beş grafik:

1. **Hacim ve komisyon:** dilim başına net kiralama hacmi ve komisyon. İki ölçü ayrı panelde, aynı zaman ekseninde.
2. **Kiralama sayısı:** dilim başına geçerli kiralama.
3. **Yeni ve mevcut kiralayanlar:** dilimde ilk geçerli kiralamasını yapan ile daha önce kiralamış olan.
4. **Destek talebi durumu:** dönemde açılan taleplerin bugünkü durumu.
5. **Kiralama tutarı dağılımı:** geçerli kiralamaların net tutarı. Aralıklar: 150 TL altı, 150–300, 300–500, 500–1.000, 1.000 TL ve üstü. Alt sınır dahildir, üst sınır hariçtir. Aralıklar, ortalama kiralama tutarı (~380 TL) çevresindeki dağılımı gösterecek biçimde sabittir.

Dilim: 14 güne kadar günlük, 100 güne kadar haftalık, daha uzun dönemde aylık. Bitmemiş dilim açık renkle çizilir.

## 5a. Müşteri durumu, rol ve arşiv (P18-C)

Müşteri listesinde dört bilgi ayrı tutulur ve birbirinin yerine kullanılmaz.

| Bilgi | Ne söyler | Kaynak |
|---|---|---|
| **Rol** | Kiracı, eşya sahibi ya da ikisi | Kayıt bilgisi (`kind`) |
| **Yaşam durumu** | Müşterinin işlem geçmişine göre bugünkü konumu | Aşağıdaki kural |
| **Hesap / kayıt durumu** | Etkin, Askıda (siteye giremez) ya da Kayıt kapalı | `users.status` ya da CRM kaydı |
| **RFM segmenti** | Yalnız kiracı harcamasına göre değer grubu | Bölüm 3 › RFM |

**Yaşam durumu.** Referans günü web için bugün, sentetik veri için kapsamın son günüdür. Kurallar yukarıdan aşağı uygulanır, ilk tutan kural geçerlidir:

1. **Aktif:** Son 90 günde (referans günü dahil) kiracı ya da eşya sahibi olarak en az 1 geçerli kiralama. Etiketi "Aktif kiracı" ve/veya "Aktif eşya sahibi" olarak gösterilir.
2. **Yeni müşteri:** Son 30 günde kaydoldu, henüz aktif değil.
3. **Pasif müşteri:** Daha önce geçerli işlemi var, son 90 günde yok.
4. **Tamamlanmamış:** Talep açmış, ilan vermiş ya da eşyası istenmiş, ama hiç geçerli işlemi yok.
5. **Hiç işlem yok:** Ne kiralamış, ne kiraya vermiş, ne ilan açmış.

Hiç kiralamamış ama eşyasını kiraya vermiş kişi "hiç işlem yok" sayılmaz. Bu kişinin RFM segmenti "Hiç kiralamadı" görünür, çünkü RFM yalnız kiracı harcamasını ölçer. Yaşam durumu ise eşya sahipliği sayesinde aktif ya da pasiftir. Memnuniyet puanı kaynakta olmadığı için hesaplanmaz ve gösterilmez.

**İlk kiralama ve kiralama aralığı (C4).**

- **İlk kiralama:** Müşterinin kiracı olarak ilk geçerli kiralamasının günüdür. Gün, "son kiralama" ve RFM ile aynı alandan, yani tamamlanma gününden alınır.
- **Ortalama kiralama aralığı:** (son geçerli kiralama günü − ilk geçerli kiralama günü) ÷ (geçerli kiralama sayısı − 1). Bu, ardışık kiralamalar arasındaki sürelerin ortalamasıdır.
  - Örnek: 1, 4 ve 31 Mart'ta kiralayan kişinin aralıkları 3 ve 27 gün, ortalaması 15 gündür.
  - Tek ya da hiç geçerli kiralamada hesaplanmaz. Ekranda "hesaplanamaz" yazar; CSV'de hücre boş kalır.
- **Gösterim:** Liste, profil ve CSV aynı değeri gösterir.
- **Kapsam:** Eşya sahibi olarak kiraya verme bu ölçüye girmez.

**Arşiv ve askı.**

- **Arşivleme:** Bir CRM işlemidir. Müşteri varsayılan listeden kalkar. Kiralamalar, notlar, talepler ve göstergeler değişmez. Hesap açık kalır, müşteri siteye girebilir. Her arşivleme ve arşivden çıkarma, gerekçe ve işlemi yapan kişiyle `crm_customer_archive_events` tablosunda silinmez biçimde saklanır.
- **Askıya alma:** Hesap işlemidir (Hesap işlemleri). Siteye girişi kapatır ve müşteriyi listeden kaldırmaz.

İki işlem birbirini değiştirmez.

**CSV dışa aktarma.**

- Listedeki süzgeç ve sıralamayla bütün satırları verir.
- Yönetici ve operasyon indirebilir, pazarlama indiremez.
- E-posta sütunu yalnız yöneticinin dosyasında bulunur.
- Hücre `= + - @` ile başlıyorsa başına `'` eklenir; böylece dosya Excel'de formül olarak çalışmaz.
- Her indirme, satır sayısı ve süzgeç adlarıyla denetim kaydına yazılır. Süzgeç değerleri yazılmaz.

## 5b. Analitik ve kampanya (P18-E)

### Segment karşılaştırması (sınıf görevi)

Bir sentetik kampanya için Şampiyonlar ve Risk altındakiler segmentlerinde teklif alan ve almayan gruplar karşılaştırılır.

| Kavram | Tanım |
|---|---|
| Segment | Kampanya başlangıcından bir gün önceki 365 günlük RFM. Teklif sonradan segmenti değiştirmez |
| Teklif alan | Kampanyanın gönderimini, gönderim **anında** o kanalda izni varken alan segment üyesi |
| Teklif almayan | Aynı segmentte olup bu kampanyadan gönderim almamış kişi |
| Dışarıda kalan | İzni olmadan gönderim kaydı olan kişi; iki gruba da girmez, sayısı gösterilir |
| 30 günlük dönüş | Kampanya başlangıcından itibaren 30 gün içinde (başlangıç dahil) **oluşturulan** en az bir geçerli kiralama |
| Dönüş oranı | Dönen kişi ÷ gruptaki kişi, %95 Wilson aralığıyla |
| Fark | Teklif alanın oranı − almayanın oranı (puan) |
| Dönen başına maliyet | Teklif başına maliyet × teklif alan kişi ÷ teklif alan gruptan dönen kişi |

- Maliyet ekranda kişi başı TL olarak girilir, kaydedilmez. **Maliyet girilmemişse dönen başına maliyet "Hesaplanamaz" yazar.** Planlanan bütçe harcama sayılmaz. Teklif alan gruptan kimse dönmediyse de hesaplanamaz.
- Gruplar rastgele ayrılmadığı için fark kampanyanın etkisi değildir; yalnız karşılaştırmadır.
- Web müşterilerine kampanya gönderilmediği için karşılaştırma yalnız sentetik veriyle yapılır.

### Pasifleşme sinyali

RFM'nin yerine değil, yanında okunur. **Tahmin değil, kuraldır**; model ya da olasılık yoktur.

1. **Beklenen aralık.** En az 3 geçerli kiralaması olan kişide kendi ortalama aralığı: (son kiralama günü − ilk kiralama günü) ÷ (kiralama − 1). Daha az kiralaması olan kişide son kiralamasının kategorisindeki ortanca aralık. Kategori aralığı, aynı kişinin ardışık iki geçerli kiralaması arasındaki gündür; kategori ikinci kiralamanın ilk eşyasıdır. Kategoride 5'ten az aralık varsa ortanca hesaplanmaz.
2. **Alt sınır.** Beklenen aralık en az 7 gün alınır; çok sık kiralayan kişinin birkaç günlük arası sinyal üretmez.
3. **Kat** = son kiralamadan referans gününe kadar geçen gün ÷ beklenen aralık.
4. **Durum.** Kat ≤ 1,5 → beklenen aralıkta; ≤ 2 → gecikmiş; daha fazlası → pasifleşme sinyali. Beklenen aralık yoksa ölçülemiyor.

Örnek: 1 Eyl, 21 Eyl, 11 Eki'de kiralayan kişinin aralığı 20 gündür. 10 Kas'ta (30 gün, 1,5 kat) beklenen aralıktadır; 11 Kas'ta gecikmiştir; 21 Kas'ta (41 gün) sinyal verir.

Kişi listesi (en çok 50 kişi, kata göre) yalnız yöneticiye gösterilir; pazarlama toplu sayıları görür. Eşikler proje varsayımıdır.

### Geliştirme ölçüleri

| Ölçü | Formül | Kaynak |
|---|---|---|
| Çok kalemli kiralama oranı | En az iki eşyalı geçerli kiralama ÷ dönemin geçerli kiralaması | Web ve sentetik. Web sitesinde her kiralama tek eşyalıdır |
| Tamamlayıcı öneri kabulü | Kabul ÷ öneri fırsatı | **Yalnız sentetik** |

Tamamlayıcı öneri kabulü sentetik bir ölçüdür; sitede öneri gösterilmez ve gösterim kaydı tutulmaz. Tanım:

- **Kural** ekipçe yazılmış bir eşleşme listesidir (ör. çadır → uyku tulumu, şişme yatak; matkap → katlanır merdiven). Liste `backend/lib/crm-metrik.js` içindeki `TAMAMLAYICI` sabitidir ve ekranda gösterilir.
- **Eşya türü** sentetik ilan başlığının " · " öncesidir ("Uyku tulumu · Elif 2" → Uyku tulumu).
- **Öneri fırsatı:** kuraldaki bir türü içeren her geçerli kiralama.
- **Kabul:** aynı kiralamada o türün önerilen tamamlayıcılarından biri de vardır.

Sentetik veri üreticisi çok kalemli kiralamalarda eşyaları bu kurala göre seçmediği için oran düşük çıkar; bu, verinin özelliğidir, ölçünün hatası değildir.

## 6. Kampanya

| Ölçü | Formül |
|---|---|
| Erişim | Gönderim **anında** o kanalda izni olan benzersiz kişi |
| Etkileşim oranı | Tıklayan ÷ erişim |
| Dönüşüm | Tıklamadan sonraki 14 gün içinde oluşturulan geçerli kiralama |
| Tek atıf | Kiralama yalnız en son tıklanan kampanyaya yazılır |
| Dönüşüm oranı | Kiralayan kişi ÷ erişim |
| ROI | Hesaplanmaz. Gerçek harcama kaydı yoktur; planlanan bütçe harcama değildir |

Sürüm 2 kaynak verisi 46 dönüşüm iddia eder; 13'ü bu kurala uymaz ve sayılmaz (örneğin kiralama tıklamadan 14 günden uzun süre sonra açılmıştır). Sürüm 1'de bu sayılar 35 ve 21 idi.

**Simülasyon.** Aynı kanaldaki geçmiş sentetik kampanyaların oranını, kampanyanın izinli kitlesine %95 Wilson aralığıyla uygular. Sonuç "sentetik tahmin" etiketiyle saklanır. Hiçbir ileti gönderilmez.

## 7. Varsayımlar

14 günlük atıf penceresi, RFM eşikleri ve SLA süreleri proje varsayımıdır; gerçek işletme verisiyle ayarlanmamıştır. Sentetik verinin davranış kuralları ve veri kalitesi kabul aralıkları `docs/v2/p18-a-veri-raporu.md` içindedir.

## 8. Gösterge kartları (Hafta 11 biçimi, P18-G1)

Her gösterge hocanın biçimiyle yazılmıştır. Tanımlar yukarıdaki bölümlerle aynıdır; burada yalnız tek biçimde toplanır.

Alanların okunuşu:
- **tablo.alan:** hesabın okuduğu sütun. `crm_v_rentals` ve `crm_v_rental_items` görünümleri web ve sentetik kiralamayı aynı sütunlarla verir (göç 0016).
- **Tarih alanı:** dönemi belirleyen sütundur, Türkiye saatine (UTC+3) çevrilir.
- **Örnek:** "(ders verisi)" yazanlar gerçek sentetik sonuçtur. Diğerleri elle izlenebilecek küçük örnek hesaplardır.

**Ortak süzgeç (G-0):** geçerli kiralama = `crm_v_rentals.status = 'completed'` ve `crm_v_rentals.is_settled = 1` ve kalemlerin `crm_v_rental_items.net_kurus` toplamı > 0. Sentetik kısım yalnız referans veri setini okur. Web ve sentetik hiçbir göstergede toplanmaz.

### 8.1 Gelir

| Gösterge | İş sorusu | Formül | tablo.alan | Tarih alanı | İstisnalar | Örnek |
|---|---|---|---|---|---|---|
| Net kiralama hacmi | Dönemde kiralamalardan ne kadar para döndü? | Σ (brüt − indirim − iade), geçerli kiralamalar | `crm_v_rental_items.gross_kurus`, `.discount_kurus`, `.refund_kurus`, `.net_kurus` | `crm_v_rentals.completed_at` | Depozito girmez. Tam iade edilen kiralama girmez. Ay kapandıktan sonraki iade, tamamlanma ayını geriye dönük azaltır (bölüm 2 › İade dönemi) | 3 gün × 100 TL = 300 TL; 20 TL indirim, 50 TL iade → net 230 TL |
| Net komisyon geliri | Platform dönemde ne kazandı? | Σ kalem komisyonu; her kalem kendi oranıyla, iade payı düşülmüş | `crm_v_rental_items.commission_kurus` (oran: `rentals.commission_rate_bp`) | `crm_v_rentals.completed_at` | %10 yalnız yeni kiralamalara; %12 ile açılmış eski kayıt %12 kalır. Depozito girmez | 230 TL net × %10 = 23 TL |
| Eşya sahibinin payı | Sahiplere ne kadar kaldı? | net hacim − net komisyon | Yukarıdaki iki gösterge | `crm_v_rentals.completed_at` | Ödemesi alınmamış eski demo kiralaması girmez | 230 − 23 = 207 TL |
| Ortalama kiralama tutarı | Bir kiralama ortalama ne kadar? | net hacim ÷ geçerli kiralama sayısı | `crm_v_rental_items.net_kurus`, `crm_v_rentals.id` | `crm_v_rentals.completed_at` | Geçerli kiralama yoksa "Hesaplanamıyor". Çok kalemli kiralama bir kez sayılır | 3 kiralama, toplam 1.140 TL → 380 TL |
| Geçerli kiralama | Dönemde kaç kiralama gerçekten tamamlandı? | G-0 süzgecinden geçen benzersiz `crm_v_rentals.id` | `crm_v_rentals.id`, `.status`, `.is_settled` | `crm_v_rentals.completed_at` | Reddedilen, süresi dolan, iptal edilen ve tam iade edilen girmez | Fişte 3 eşya = 1 kiralama |

### 8.2 Müşteri

| Gösterge | İş sorusu | Formül | tablo.alan | Tarih alanı | İstisnalar | Örnek |
|---|---|---|---|---|---|---|
| Aktif kiralayan | Dönemde kaç kişi kiraladı? | En az 1 geçerli kiralaması olan benzersiz kiracı | `crm_v_rentals.renter_customer_id` | `crm_v_rentals.completed_at` | Ekip hesapları ve silinmiş hesaplar sayılmaz | Ekim 2026: 228 kişi (ders verisi) |
| Yeni kiralayan | Dönemde kaç kişi ilk kez kiraladı? | Aktif kiralayanlardan, bütün zamanlardaki ilk geçerli kiralaması dönemde olan | `crm_v_rentals.renter_customer_id` | İlk geçerli kiralamanın `completed_at` değeri | Kayıt tarihi değil, ilk geçerli kiralama esas alınır | 5 Ekim'de ilk kez kiralayan kişi Ekim'in yenisidir |
| Aktif eşya sahibi | Kaç sahibin eşyası kiralandı? | Eşyası en az 1 geçerli kiralamada kullanılan benzersiz sahip | `crm_v_rentals.owner_customer_id` | `crm_v_rentals.completed_at` | İlan açıp kiralanmayan sahip, reddettiği talebin sahibi girmez | Bir kişi hem kiracı hem sahip olabilir; iki sayıda da görünür |
| Tekrar kiralama oranı | Müşteriler dönem içinde geri geliyor mu? | Dönemde ≥ 2 geçerli kiralaması olan ÷ aktif kiralayan | `crm_v_rentals.renter_customer_id` | `crm_v_rentals.completed_at` | Bütün zamanlar birikimli oran kullanılmaz. Değişim yüzde puanla gösterilir | Ekim 2026: 49 ÷ 228 = %21,5 (ders verisi) |
| Onay sonrası iptal oranı | Onaylanan talepler ne sıklıkla bozuluyor? | Onaydan sonra iptal ÷ onaylanan talep | `crm_v_rentals.decision`, `.cancelled_by`, `.status` | `crm_v_rentals.decided_at` | Ret ve süre dolumu ayrı oranlardır, iptal sayılmaz. Sentetik sürüm 1'de hesaplanmaz | 100 onaydan 4 iptal → %4 (hoca hedefi %3–6) |
| RFM segmenti | Hangi müşteri değerli, hangisi kayıpta? | R (son kiralamadan bu yana gün) ve F (pencerede kiralama sayısı) puanından segment; M gösterilir | `crm_v_rentals.renter_customer_id`, `.completed_at`; `crm_v_rental_items.net_kurus` | Referans günü; pencere 90/180/365 gün (varsayılan 365) | Hiç kiralamayan ayrı gruptur. Eşitlikte sıralama yapılmaz, eşik sabittir | R 5 + F 4 → Şampiyonlar |
| Kohort elde tutma (Mk) | İlk kez kiralayanların kaçı k ay sonra döndü? | k. ayda en az 1 geçerli kiralaması olan ÷ kohort büyüklüğü | `crm_v_rentals.renter_customer_id` | İlk geçerli kiralamanın ayı (M0) | Yaşanmamış ay "Gözlenmedi"; tamamlanmamış ay `*` ile geçici | 200 kişilik kohortta M1'de 76 kişi → %38 |
| Pasifleşme sinyali | Kim alışılmış aralığından uzun süredir kiralamıyor? | (referans günü − son kiralama) ÷ beklenen aralık; > 2 kat sinyal | `crm_v_rentals.renter_customer_id`, `.completed_at`; kategori `crm_v_rental_items.category` | Referans günü | Tahmin değil kuraldır. Beklenen aralık en az 7 gün. Kişi listesi yalnız yöneticiye | 20 günlük aralık, 41 gün sessizlik → sinyal |

### 8.3 Müşteri hizmetleri

| Gösterge | İş sorusu | Formül | tablo.alan | Tarih alanı | İstisnalar | Örnek |
|---|---|---|---|---|---|---|
| Açık talep | Şu an kaç talep çözüm bekliyor? | Durumu Açık, İşlemde ya da Yanıtını bekliyor olan talep | `support_tickets.status`, `crm_syn_tickets.status` | Dönem sonu; durum `service_status_events` geçmişinden | Hocanın tanımına "Yanıtını bekliyor" eklendi (bölüm 4) | 2 açık + 1 işlemde + 1 bekliyor = 4 |
| Ortalama ilk yanıt süresi | Müşteriye ne kadar hızlı dönüyoruz? | Σ (ilk yanıt − açılış) ÷ ilk yanıtı olan talep | `support_tickets.first_response_at`, `.created_at` (sentetik: `crm_syn_tickets` aynı adlar) | `created_at` | İlk yanıtı olmayan talep ortalamaya girmez. Ekibin müşteri adına açtığı talepte açılış iletisi yanıt sayılmaz | 3 ve 5 saat → 4 saat |
| Ortalama çözüm süresi | Talepler ne kadar sürede kapanıyor? | Σ (son çözüm − açılış) ÷ çözülen talep | `support_tickets.resolved_at`, `.created_at` | `resolved_at` | Yeniden açılan talepte son çözüm esas alınır | 20 ve 40 saat → 30 saat |
| İlk yanıt hedefine uyum | Hedef sürelerimizi tutuyor muyuz? | Hedefinde yanıtlanan ÷ (hedefinde + geç + hedefi aşılmış süren) | `support_tickets.first_response_due_at`, `.first_response_at`, `.priority` | `created_at` | "Ölçülemiyor" paydaya girmez. Hedef acil 4, yüksek 24, normal 48, düşük 72 saat; iç hedeftir, müşteriye söz değildir | 9 zamanında, 1 geç → %90 |

### 8.4 Kampanya

| Gösterge | İş sorusu | Formül | tablo.alan | Tarih alanı | İstisnalar | Örnek |
|---|---|---|---|---|---|---|
| Erişim | Kampanya kaç izinli kişiye ulaştı? | Gönderim anında o kanalda izni olan benzersiz kişi | `crm_syn_campaign_events.customer_id`, `.kind`; `crm_syn_consents.granted`, `.channel` | `crm_syn_campaign_events.occurred_at`; izin için gönderim anındaki son `crm_syn_consents.created_at` | İzinsiz gönderim erişime girmez, ayrı sayılır | 500 gönderim, 20'si izinsiz → erişim 480 |
| Etkileşim oranı | Ulaşılanların kaçı ilgilendi? | Tıklayan kişi ÷ erişim | `crm_syn_campaign_events.kind = 'click'` | `occurred_at` | Aynı kişinin birden çok tıklaması bir sayılır | 48 ÷ 480 = %10 |
| Dönüşüm oranı | Kampanya kiralama getirdi mi? | Tıklamadan sonra 14 gün içinde geçerli kiralama oluşturan kişi ÷ erişim | `crm_syn_campaign_events`, `crm_v_rentals.created_at` | Tıklamanın `occurred_at` değeri + 14 gün | Tek atıf: kiralama en son tıklanan kampanyaya yazılır. Kaynağın `conversion` iddiası yeniden hesaplanır. ROI hesaplanmaz (gerçek harcama yok) | Sürüm 2: kaynağın 46 iddiasından 13'ü kurala uymaz (ders verisi) |
| Segment dönüşü (sınıf görevi) | Teklif alan segment, almayandan daha çok döndü mü? | Teklif alan ve almayan grupta 30 gün içinde dönen ÷ grup; fark puan olarak | `crm_syn_campaign_events`, `crm_v_rentals.created_at` | Kampanya başlangıcı + 30 gün | Gruplar rastgele değildir; fark etki değil karşılaştırmadır. Maliyet girilmezse "Hesaplanamaz" | %12 − %8 = 4 puan |

