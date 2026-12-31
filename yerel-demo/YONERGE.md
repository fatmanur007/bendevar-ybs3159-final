# BendeVar yerel demo

Yalnız örnek verilerle çalışır. Gerçek veritabanına, `.env` dosyasına ve gerçek sunucuya dokunmaz.

## Açma

1. `yerel-demo` klasöründeki **DEMO-AC.cmd** dosyasına çift tıkla.
2. "Demo hazır" yazısını bekle.
3. Tarayıcıda http://localhost:8767 adresini aç. Sunum boyunca siyah pencereyi kapatma.

Aynı iş, proje klasöründe açılan bir terminalden: `node yerel-demo/demo.mjs`

- **"8767 portu dolu" derse:** demo zaten açık olabilir, önce adresi dene. Değilse `node yerel-demo/demo.mjs 8768` yaz ve 8768'i aç.
- **Karıştırma:** `npm start` ve `npm run db:…` komutları bu demoyu değil, `database/data/` klasöründeki kalıcı yerel kurulumu kullanır (kökteki `README.md`).

### Gerçek hizmetlerle açma (isteğe bağlı)

`node yerel-demo/demo.mjs 8767 bagli` komutu `.env` içindeki e-posta, Gemini ve ElevenLabs ayarlarını kullanır: doğrulama kodları **gerçek e-postayla** gider, asistan gerçek modeldir. Veriler yine örnektir, ödeme yine benzetimdir. Google ile giriş için Google Cloud'da yetkili yönlendirme adresi olarak `http://localhost:8767/api/auth/google/callback` kayıtlı olmalıdır.

ElevenLabs anahtarını eklemek için anahtarı kopyala, sonra: `node yerel-demo/ses-anahtari.mjs`

## Kapatma

Siyah pencerede Ctrl+C. Her açılış temiz örnek veriyle başlar. Pencere çarpıyla kapatılırsa geçici klasörde küçük bir `bendevar-demo-…` klasörü kalabilir; içinde yalnız örnek veri vardır, silinebilir. Tarayıcıda kalan plan ve favorileri de sıfırlamak için gizli pencere kullan.

## Giriş

Örnek hesaplar: `mert@demo.bendevar.test` (kiracı) ve `deniz@demo.bendevar.test`. Ortak demo parolası `database/seed.js` dosyasında `DEMO_PAROLA` satırında. Bu hesaplar yalnız demoda geçerli; kendi parolanı yazma.

## Sunum sırası

1. Ana sayfada **Planını hazırla**: sahne seç, işaretlere dokun, alış ve iade gününü seç, toplamı göster.
2. **Bu günlerle Keşfet'e geç**: seçtiğin eşyalar üstte "Planın" şeridinde durur.
3. İki ya da üç kartta **Karşılaştır**, sonra **Yalnız farkları göster**.
4. Karşılaştırmadan bir ilana gir, geri dön: pencere ve seçim yerinde.
5. Kalple favoriye ekle; giriş yapıp Hesabım'da **Favoriler** ve **Taleplerim**'i göster.

## Teslim ve iade kodu (iki hazır örnek)

Demo her açılışta teslimi bugün olan bir kiralama, iadesi bugün olan bir kiralama kurar. Kiracı Mert, eşya sahibi Deniz.

1. Normal pencerede http://localhost:8767/demo-bulusma adresini aç, `mert@demo.bendevar.test` ile giriş yap.
2. Gizli pencerede aynı adresi aç, `deniz@demo.bendevar.test` ile giriş yap. İki pencereyi yan yana koy.
3. **Teslim:** iki pencerede de teslim örneğini aç. Deniz "Teslim kodunu göster" der, Mert altı rakamı yazar.
4. İkisi de listeyi kendi ekranında işaretler ve ayrı ayrı onaylar. Biri onaylayınca öteki ekran birkaç saniyede kendiliğinden güncellenir.
5. **İade:** iade örneğinde sıra değişir: Mert yeni kod gösterir, Deniz yazar.
6. Eksik parçayı göstermek için bir maddede "Sorun var" seç: sorunsuz onay kapanır, bildirim akışı açılır.

7. **Ret ve iptal:** aynı sayfadaki öteki iki örnekte Deniz talebi reddeder ya da kiralamayı iptal eder; Mert kendi ekranında nedenini ve sonraki adımı görür. İptal örneğinde ödeme kaydı yoktur.

Sitede yeri: Hesabım, Taleplerim, kiralamanın ayrıntısı, "Sıradaki adım" kutusu. `/demo-bulusma` sayfası yalnız demoda vardır. Baştan denemek için demoyu kapatıp aç.

Kod 5 dakika geçerli, yalnız sunucunun belleğinde durur; sunucu yeniden başlarsa yeni kod istenir. Onaylar mevcut teslim ve iade kaydına yazılır.

## Sınırlar

- Ödeme, e-posta ve asistan gerçek değildir; asistan hazır yanıt verir.
- Harita görüntüsünü tarayıcı internetten (OpenStreetMap) alır. İnternet yoksa yerine semtlere göre ilan listesi çıkar; kalan her şey internetsiz çalışır.
- Yalnız bu bilgisayardan açılır; telefondan ya da başka bilgisayardan girilemez.
- Gereken: Node.js 26 ve proje klasöründe bir kez çalıştırılmış `npm ci`.

## Ücret önerisini göstermek

Katalogda her eşyadan bir tane olduğu için öneri çoğu eşyada "yeterli ilan yok" der. Üç seçeneği göstermek istersen demoyu şöyle aç:
`node yerel-demo/demo.mjs 8767 fiyat`
Geçici veritabanına dört örnek matkap ilanı eklenir. Sonra "Eşyanı kirala" sayfasında başlığa "Şarjlı matkap" yaz, kategoriyi "Tamirat ve yenileme" seç ve ücret adımına geç.
