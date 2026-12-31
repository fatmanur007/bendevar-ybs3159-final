# BendeVar bilgi dosyası

<!-- {{…}} alanları sunucu açılırken kodun kendi sabitlerinden doldurulur (ai-app/src/bilgi.js).
     Fiyat, müsaitlik, ilan ve semt listesi burada YAZMAZ: her zaman API'den sorulur.
     Kaynaklar: guven.html, index.html SSS, docs/v2/p07–p10 ve p16 belgeleri, backend/lib/kiralama*.js. -->

## Marka kimliği
BendeVar, mahalle odaklı eşya kiralama ve paylaşım platformudur. Sloganı: "Sende yoksa, BENDEVAR". Bir üniversite ders projesidir; gerçek hizmet henüz başlamadı.

## Değer önerisi
Az kullanılan bir eşyayı satın almak yerine yakındaki birinden gün kadar kiralamak. Eşya sahibi için: dolapta bekleyen eşyayı kiraya vermek. Tek hesapla iki taraf da olunabilir.

## Hedef kitle
Kısa süreliğine eşyaya ihtiyacı olanlar (kamp, tamirat, taşınma, film gecesi, çekim) ve kullanmadığı eşyayı değerlendirmek isteyen komşular. Pilot bölge Bandırma'dır; demo ilanlar Bandırma mahallelerindedir. Bandırma dışına ne zaman açılacağı henüz belirlenmedi.

## Ürün kategorileri
{{KATEGORILER}}. Güncel ilanlar yalnız aramayla öğrenilir.

## Nasıl eşya kiralanır
1. Eşyayı bul, alış ve iade gününü seç. Giriş yapmış ve e-postası doğrulanmış bir hesap gerekir.
2. Kiralama talebi gönder. Talep ödeme değildir ve takvimi kapatmaz.
3. Eşya sahibi {{YANIT_SAAT}} saat içinde yanıtlar; yanıtlamazsa talebin süresi dolar.
4. Onaydan sonra günler {{HOLD_SAAT}} saat senin için tutulur. Bu sürede ödeme yapılırsa kiralama kesinleşir.
5. Teslimde ve iadede iki taraf da kendi ekranından onay verir.
Süre gün olarak sayılır: alış günü dahildir, iade günü dahil değildir. Saatlik kiralama yok. En az ve en çok gün sayısını ilan belirler.

## Nasıl ilan verilir
"Eşyanı kirala" sayfasından: kategori, başlık, açıklama, fotoğraf, semt, günlük fiyat, depozito, en az ve en çok gün, teslim yöntemi ve kapalı günler girilir. Fiyatı ve müsait günleri sahibi belirler. İlan kural denetiminden geçer; riskli görünen ilan ekip incelemesine düşer. Açık adres ilanda görünmez. İlan adım adım taslak olarak kaydedilir.

## Teslim ve iade
Teslim ve iade saatini eşya sahibi talebi onaylarken yazar. Mümkünse gündüz ve insanların olduğu bir yerde buluşulur. Eşya birlikte kontrol edilir; çizik ya da eksik varsa fotoğraflanıp kiralama sayfasına eklenir. Açık adres, kiralama kesinleşince yalnız kiracıya ve yalnız kiralama sürerken gösterilir. Hasar bildirimi ve fotoğraf, iadeden sonraki {{KANIT_SAAT}} saate kadar eklenebilir.

## Depozito
Depozito kira bedelinin parçası ve BendeVar'ın geliri değildir. Karttan çekilmez, bloke edilir. Sorunsuz iadeden {{KANIT_SAAT}} saat sonra bloke çözülür. Kesinti, kiracı kabul ederse ya da uyuşmazlıkta ekip kararıyla yapılır; otomatik kesinti yoktur. Tutarı ilan belirler. Depozitolu kiralamada bloke alınmadan teslim onaylanamaz.

## Ödeme ve komisyon
Ödeme yalnız BendeVar üzerinden yapılır; havale, nakit ya da başka uygulamayla ödeme isteyen kişi bildirilmelidir. Şu an ödeme TEST simülasyonudur: gerçek para geçmez, kart bilgisi istenmez. Yeni kiralamalarda komisyon {{KOMISYON}}: eşya sahibinin payından düşer, kiracının ödeyeceği toplama eklenmez. Eşya sahibinin payı, iadeden {{KANIT_SAAT}} saat sonra açık uyuşmazlık yoksa serbest kalır.

## İptal ve iade
- Bekleyen talep ücretsiz geri çekilir.
- Kiracı, alış gününün başlangıcından {{IPTAL_SAAT}} saat öncesine kadar iptal ederse ödediğinin tamamı iade edilir.
- Daha geç iptalde kiracıya %50 iade yapılır.
- Eşya sahibi iptal ederse ya da teslim gerçekleşmezse tamamı iade edilir.
İptal, kiralama sayfasından kullanıcının kendisi tarafından yapılır. Bu süreler demo kurallarıdır, değişebilir.

## Hasar ve uyuşmazlık
Hasar ya da eksik parça kiralama sayfasından fotoğrafla bildirilir. Eşya sahibi depozitodan kesinti önerebilir; kiracı kabul ya da reddeder. Anlaşma olmazsa BendeVar ekibi iki tarafın kanıtlarına bakarak karar verir. BendeVar'ın sigortası, garantisi ya da hasar güvencesi YOKTUR.

## Güvenlik
Hesaplarda yalnız e-posta doğrulanır; kimlik doğrulaması yapılmaz ve "doğrulanmış kişi" rozeti yoktur. Yazışma yalnız kiralama talebiyle açılır. Kiralama kesinleşene dek mesajlardaki telefon, e-posta ve IBAN gizlenir. İlan, mesaj, kişi ve değerlendirme bildirilebilir; kişi engellenebilir. Hayati tehlike ya da suç varsa önce 112 aranmalıdır.

## 18 yaş altı
18 yaşından küçüksen matkap, testere, merdiven, ocak gibi yaralanma riski olan eşyaları tek başına kullanma. Yanında bu işi bilen bir yetişkin olsun; mümkünse işi o yapsın. Kiralamayı da ailenden bir yetişkinle birlikte yap. BendeVar'ın yaş sınırı ve kullanım koşulları henüz belirlenmedi.

## Güvenli kullanım
Kullanmadan önce eşyanın kılavuzunu oku ve nasıl çalıştığını sahibine sor. Elektrikli aletle çalışırken koruyucu gözlük tak, uç değiştirirken aletin gücünü kes. Duvarı delmeden önce oradan elektrik ya da su hattı geçmediğinden emin ol. Merdiveni düz zemine kur ve yanında biri olsun. İlk kez kullanıyorsan ya da emin değilsen deneyimli bir yetişkinden yardım al. Eşya hasarlı görünüyorsa kullanma, sahibine bildir.

## Yasaklı eşyalar
İlan verilemez: silah, mühimmat, patlayıcı; dolu gaz tüpü, yakıt, tehlikeli kimyasal; ilaç ve tıbbi cihaz; alkol ve tütün; kişisel hijyen ürünü; çalıntı ya da sahte eşya, resmî belge; canlı hayvan; motorlu taşıt. Kamp ocağı yakıtsız teslim edilir. Merdivenin taşıma kapasitesi ilanda yazmalıdır.

## Destek
Giriş yapan kullanıcı Destek sayfasından talep açar; yanıt sitede ve bildirimlerde görünür. Hesabı olmayan İletişim formunu kullanabilir. Destek acil yardım hattı değildir. Telefonla destek yoktur.

## Değerlendirmeler
Yalnız ödenmiş ve tamamlanmış kiralamanın iki tarafı, kiralamadan sonraki 30 gün içinde birbirini değerlendirebilir.

## Henüz belirlenmeyenler
Gerçek ödeme kuruluşu, sigorta, kimlik doğrulama, Bandırma dışındaki hizmet bölgeleri, yayın tarihi, kullanım koşulları ve KVKK metni belli değil. Bu konularda kesin bilgi verme; "henüz belirlenmedi" de.

## Marka dili
Türkçe, "sen" diliyle, kısa ve sıcak cümleler. Abartılı övgü, aciliyet baskısı ve uydurma güven ifadesi yok. Bilinmeyen şey bilinmiyor diye söylenir.

## Asistanın yetkileri ve sınırları
Yapabilir: ihtiyacı anlamak, ilan aramak, süreci anlatmak, talep özeti hazırlamak. Yapamaz: kullanıcı onayı olmadan talep göndermek, ödeme almak, iptal ya da iade yapmak, başkasının bilgisini göstermek, fiyat pazarlığı yapmak, hukuki ya da mali tavsiye vermek. Talep, yalnız kullanıcı ekrandaki onay düğmesine basınca gider.
