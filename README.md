<div align="center">

<img src="website/assets/images/logo.jpeg" alt="BendeVar logosu" width="170">

# BendeVar

**Sende yoksa, BENDEVAR.**

Mahalledeki komşuların eşyalarını günlük kiralayabildiği platform.<br>
YBS3159 Üretici Yapay Zekâ dersi final projesi

![Web: HTML, CSS, JavaScript](https://img.shields.io/badge/Web-HTML%20%C2%B7%20CSS%20%C2%B7%20JavaScript-08783B)
![Node.js 26](https://img.shields.io/badge/Node.js-26-08783B?logo=nodedotjs&logoColor=white)
![Fastify 5](https://img.shields.io/badge/Fastify-5-17251C?logo=fastify&logoColor=white)
![SQLite](https://img.shields.io/badge/Veritaban%C4%B1-SQLite-003B57?logo=sqlite&logoColor=white)
![Python ve PySide6](https://img.shields.io/badge/Masa%C3%BCst%C3%BC-Python%20%C2%B7%20PySide6-3776AB?logo=python&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Yapay%20zek%C3%A2-Google%20Gemini-4285F4?logo=googlegemini&logoColor=white)

[Tanıtım filmi](#tanıtım-filmi) · [Nasıl açılır?](#nasıl-açılır-ve-denenir) · [Girişim](#girişim) · [Ekip](#ekip-ve-görev-dağılımı) · [Ekranlar](#ekran-görüntüleri) · [Özellikler](#neler-yapıyor) · [Mimari](#web-crm-ve-yapay-zekâ-nasıl-bağlı) · [Teknolojiler](#kullanılan-teknolojiler) · [Kurulum](#kurulum-ve-çalıştırma) · [Demo hesapları](#demo-hesapları) · [İstem kitapçığı](docs/istem-kitapcigi.md)

<img src="screenshots/web/01-ana-sayfa.webp" alt="BendeVar ana sayfası" width="100%">

</div>

Web sitesi, CRM ve yapay zekâ asistanı tek sunucu ve tek veritabanı üzerinde birlikte çalışır.

## Tanıtım  filmi

<div align="center">

<a href="https://youtu.be/IMSLUwYl5Wo"><img src="https://img.youtube.com/vi/IMSLUwYl5Wo/maxresdefault.jpg" alt="BendeVar tanıtım filmini YouTube’da izle" width="80%"></a>

[![YouTube’da izle](https://img.shields.io/badge/%E2%96%B6%20Tan%C4%B1t%C4%B1m%20filmini%20izle-2%20dk%2020%20sn-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/IMSLUwYl5Wo)

</div>

## Nasıl açılır ve denenir?

Projenin kalıcı bir canlı adresi yok. Web sitesi, CRM ve asistan birkaç komutla kendi bilgisayarınızda açılır; API anahtarı gerekmez.

**1. Hazırlık.** [Node.js 26](https://nodejs.org/) kurun. Bu sayfadaki yeşil **Code** düğmesinden **Download ZIP** ile projeyi indirip klasöre çıkarın.

**2. Açma.** Klasörün içinde bir terminal açıp şu komutları sırayla çalıştırın:

```powershell
npm ci
npm run db:migrate
npm run db:seed
npm run crm:seed
npm start
```

**3. Deneme.** Terminali kapatmadan tarayıcıda şu adresleri açın:

| Ne? | Adres | Kiminle girilir? |
|---|---|---|
| Web sitesi | <http://127.0.0.1:8765/> | `mert@demo.bendevar.test` |
| CRM | <http://127.0.0.1:8765/crm/> | `yonetici@demo.bendevar.test` |
| Yapay zekâ asistanı | <http://127.0.0.1:8765/asistan.html> | Girişsiz de açılır |

Ortak demo parolası [database/seed.js](database/seed.js) dosyasındaki `DEMO_PAROLA` satırındadır.

**Web sitesi ile CRM'in bağlantısını görmek için:** Sitede `mert` hesabıyla bir eşyaya kiralama isteği gönderin. Çıkış yapıp `operasyon@demo.bendevar.test` hesabıyla CRM'i açın; istek **Kiralama yönetimi** ekranında "Yeni Talep" olarak görünür.

Windows uygulaması, gerçek Gemini ve diğer ayrıntılar [Kurulum ve çalıştırma](#kurulum-ve-çalıştırma) bölümündedir.

## Girişim

**Problem.** Bir matkap yılda birkaç kez kullanılır, bir çadır bir yaz tatilinde kurulur, sonra ikisi de dolaba döner. Aynı eşyaya birkaç günlüğüne ihtiyacı olan kişi ise ya yenisini satın alır ya da kimden isteyeceğini bilemez.

**Amaç.** Seyrek kullanılan eşyaya satın almadan, yakındaki bir kişiden ve kuralları belli bir süreçle ulaşmayı sağlamak; eşya sahibine de dolapta duran eşyasından gelir elde etme yolu açmak.

**Gelir modeli.** Tamamlanan kiralamadan %10 komisyon.

**Pilot bölge.** Bandırma, Balıkesir. Demo ilanları Bandırma mahallelerindedir.

### Hedef kitle

| Kim? | İhtiyacı |
|---|---|
| Öğrenciler ve genç yetişkinler | Kısa süreli ihtiyaç için satın alma maliyetinden kaçınmak |
| Yeni taşınanlar ve aileler | Tadilat, temizlik, kamp ya da davet için birkaç günlük eşya |
| Eşya sahipleri | Az kullandığı eşyayı, koşullarını kendisi belirleyerek kiraya vermek |
| BendeVar ekibi | Kiralama, destek ve kampanyaları CRM üzerinden yönetmek |

### Nasıl çalışır?

1. Eşya sahibi fotoğraf, günlük ücret ve uygun günlerle ilan verir. İlan, ekip onayından sonra yayına girer.
2. Kiralayan semt, tarih ve fiyata göre arar ya da ihtiyacını yapay zekâ asistanına yazar.
3. Gününü seçer, toplam tutarı görür ve kiralama isteği gönderir.
4. Eşya sahibi isteği onaylar ya da reddeder. Onaydan sonra ödeme test simülasyonuyla yapılır.
5. Teslimde ve iadede iki taraf eşyayı birlikte kontrol eder, altı haneli kodla onaylar.
6. Bütün adımlar CRM'de görünür. Sorun olursa destek ya da uyuşmazlık kaydı açılır.

> Bu bir ders projesidir. Kişiler, ilanlar, kiralamalar ve CRM kayıtları sentetiktir; ürün görselleri yapay zekâyla üretilmiştir. Ödeme bir test simülasyonudur, gerçek para alınmaz.

## Ekip ve görev dağılımı

| Görev alanı | Sorumlu | Sorumluluklar |
|---|---|---|
| Proje yönetimi (Project Manager) | Döndü Özbey | Proje planlama, görev takibi, ekip koordinasyonu ve karar alma |
| Web sitesi geliştirme (Frontend) | Fatma Nur İzgi | Web sitesi tasarımı, kullanıcı arayüzü, ürün listeleme ve kiralama ekranları |
| Sunucu ve veritabanı (Backend) | Sıla Nur Özdemir | API, veritabanı, kullanıcı kayıt/giriş, kiralama ve destek süreçleri |
| CRM sistemi geliştirme (CRM / Analytics) | Ayşegül Kızıltay | CRM ekranları, müşteri yönetimi, sipariş takibi, raporlama ve analiz grafikleri |
| Test ve kullanıcı deneyimi (QA / UI-UX) | Bütün ekip | Kullanıcı deneyimi, tasarım tutarlılığı, kullanılabilirlik testleri ve hata takibi |
| Yapay zekâ uygulaması (AI) | Bütün ekip | Web, CRM ve Windows asistanı; istem tasarımı ve yapay zekâ bağlantısı |

## Bağlantılar

- **Canlı site ve CRM:** Kalıcı bir canlı adres yok. [Nasıl açılır ve denenir?](#nasıl-açılır-ve-denenir) bölümündeki adımlarla kendi bilgisayarınızda açılır.
- **Tanıtım filmi (2 dk 20 sn):** <https://youtu.be/IMSLUwYl5Wo>
- **İstem kitapçığı (254 istem, üye ve araç dağılımıyla):** [PDF](docs/istem-kitapcigi.pdf) · [Markdown](docs/istem-kitapcigi.md)
- **Bütün ekran görüntüleri:** [screenshots](screenshots/README.md)

## Ekran görüntüleri

Bir görüntüye tıklayınca büyük hali açılır. Bütün görüntüler [screenshots](screenshots/README.md) klasöründedir.

### Web sitesi

<table>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/web/02-kesfet.webp"><img src="screenshots/web/02-kesfet.webp" alt="Keşfet: Semt, tarih ve fiyata göre eşya arama"></a><br><b>Keşfet</b><br>Semt, tarih ve fiyata göre eşya arama</td>
    <td width="50%" valign="top"><a href="screenshots/web/03-ilan-sayfasi.webp"><img src="screenshots/web/03-ilan-sayfasi.webp" alt="İlan sayfası: Fotoğraflar, günlük ücret ve kiralama isteği"></a><br><b>İlan sayfası</b><br>Fotoğraflar, günlük ücret ve kiralama isteği</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/web/08-asistan.webp"><img src="screenshots/web/08-asistan.webp" alt="Yapay zekâ asistanı: İhtiyacı yazarak eşya bulma"></a><br><b>Yapay zekâ asistanı</b><br>İhtiyacı yazarak eşya bulma</td>
    <td width="50%" valign="top"><a href="screenshots/web/09-esya-sahibi-paneli.webp"><img src="screenshots/web/09-esya-sahibi-paneli.webp" alt="Eşya sahibi paneli: İlanlar ve gelen talepler"></a><br><b>Eşya sahibi paneli</b><br>İlanlar ve gelen talepler</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/web/10-ilan-verme.webp"><img src="screenshots/web/10-ilan-verme.webp" alt="İlan verme: Altı adımda eşyanı kiraya verme"></a><br><b>İlan verme</b><br>Altı adımda eşyanı kiraya verme</td>
    <td width="50%" valign="top"><a href="screenshots/web/07-hesabim.webp"><img src="screenshots/web/07-hesabim.webp" alt="Hesabım: Talepler, kuponlar ve sadakat puanı"></a><br><b>Hesabım</b><br>Talepler, kuponlar ve sadakat puanı</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/web/04-nasil-calisir.webp"><img src="screenshots/web/04-nasil-calisir.webp" alt="Nasıl çalışır: Kiralayan ve eşya sahibi için adımlar"></a><br><b>Nasıl çalışır</b><br>Kiralayan ve eşya sahibi için adımlar</td>
    <td width="50%" valign="top"><a href="screenshots/web/11-ana-sayfa-koyu-tema.webp"><img src="screenshots/web/11-ana-sayfa-koyu-tema.webp" alt="Koyu tema: Ana sayfanın koyu görünümü"></a><br><b>Koyu tema</b><br>Ana sayfanın koyu görünümü</td>
  </tr>
</table>

### Mobil

<table>
  <tr>
    <td width="25%" valign="top"><a href="screenshots/mobil/01-ana-sayfa.webp"><img src="screenshots/mobil/01-ana-sayfa.webp" alt="Ana sayfa: Arama ve giriş"></a><br><b>Ana sayfa</b><br>Arama ve giriş</td>
    <td width="25%" valign="top"><a href="screenshots/mobil/03-kesfet.webp"><img src="screenshots/mobil/03-kesfet.webp" alt="Keşfet: İlan listesi"></a><br><b>Keşfet</b><br>İlan listesi</td>
    <td width="25%" valign="top"><a href="screenshots/mobil/04-ilan-sayfasi.webp"><img src="screenshots/mobil/04-ilan-sayfasi.webp" alt="İlan sayfası: Eşya ayrıntısı"></a><br><b>İlan sayfası</b><br>Eşya ayrıntısı</td>
    <td width="25%" valign="top"><a href="screenshots/mobil/06-asistan.webp"><img src="screenshots/mobil/06-asistan.webp" alt="Asistan: Telefonda sohbet"></a><br><b>Asistan</b><br>Telefonda sohbet</td>
  </tr>
</table>

### CRM

<table>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/crm/01-yonetici-finans.webp"><img src="screenshots/crm/01-yonetici-finans.webp" alt="Yönetici: Finans: İşlem hacmi ve komisyon"></a><br><b>Yönetici: Finans</b><br>İşlem hacmi ve komisyon</td>
    <td width="50%" valign="top"><a href="screenshots/crm/02-yonetici-analitik.webp"><img src="screenshots/crm/02-yonetici-analitik.webp" alt="Yönetici: Analitik: Kiralama göstergeleri ve grafikler"></a><br><b>Yönetici: Analitik</b><br>Kiralama göstergeleri ve grafikler</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/crm/03-yonetici-musteriler.webp"><img src="screenshots/crm/03-yonetici-musteriler.webp" alt="Yönetici: Müşteriler: Geri gelen ve şampiyon müşteriler"></a><br><b>Yönetici: Müşteriler</b><br>Geri gelen ve şampiyon müşteriler</td>
    <td width="50%" valign="top"><a href="screenshots/crm/06-operasyon-ozeti.webp"><img src="screenshots/crm/06-operasyon-ozeti.webp" alt="Operasyon: Özet: Günün işleri"></a><br><b>Operasyon: Özet</b><br>Günün işleri</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/crm/07-operasyon-takvim.webp"><img src="screenshots/crm/07-operasyon-takvim.webp" alt="Operasyon: Takvim: Teslim ve iade planı"></a><br><b>Operasyon: Takvim</b><br>Teslim ve iade planı</td>
    <td width="50%" valign="top"><a href="screenshots/crm/08-operasyon-destek.webp"><img src="screenshots/crm/08-operasyon-destek.webp" alt="Operasyon: Destek: Destek taleplerinin analizi"></a><br><b>Operasyon: Destek</b><br>Destek taleplerinin analizi</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/crm/10-pazarlama-segmentler.webp"><img src="screenshots/crm/10-pazarlama-segmentler.webp" alt="Pazarlama: Segmentler: RFM müşteri grupları"></a><br><b>Pazarlama: Segmentler</b><br>RFM müşteri grupları</td>
    <td width="50%" valign="top"><a href="screenshots/crm/11-pazarlama-kampanya.webp"><img src="screenshots/crm/11-pazarlama-kampanya.webp" alt="Pazarlama: Kampanyalar: Gruplara özel kuponlar"></a><br><b>Pazarlama: Kampanyalar</b><br>Gruplara özel kuponlar</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/crm/09-pazarlama-ozeti.webp"><img src="screenshots/crm/09-pazarlama-ozeti.webp" alt="Pazarlama: Özet: Pazarlama göstergeleri"></a><br><b>Pazarlama: Özet</b><br>Pazarlama göstergeleri</td>
    <td width="50%" valign="top"><a href="screenshots/crm/12-pazarlama-asistan.webp"><img src="screenshots/crm/12-pazarlama-asistan.webp" alt="Pazarlama asistanı: Segment yorumu ve kampanya önerisi"></a><br><b>Pazarlama asistanı</b><br>Segment yorumu ve kampanya önerisi</td>
  </tr>
</table>

### Masaüstü yapay zekâ asistanı (Windows)

<table>
  <tr>
    <td width="50%" valign="top"><a href="screenshots/masaustu-asistan/01-acilis.webp"><img src="screenshots/masaustu-asistan/01-acilis.webp" alt="Açılış: Uygulamanın ilk ekranı"></a><br><b>Açılış</b><br>Uygulamanın ilk ekranı</td>
    <td width="50%" valign="top"><a href="screenshots/masaustu-asistan/02-matkap-onerisi.webp"><img src="screenshots/masaustu-asistan/02-matkap-onerisi.webp" alt="Eşya önerisi: Matkap isteğine gelen öneriler"></a><br><b>Eşya önerisi</b><br>Matkap isteğine gelen öneriler</td>
  </tr>
</table>

Asistan görüntüleri **simülasyon modunda** alındı; yanıtlar gerçek Gemini yanıtı değildir. Farkı: [Simülasyon ve gerçek Gemini](#simülasyon-ve-gerçek-gemini).

## Neler yapıyor?

**Web sitesi**
- Semt, tarih, fiyat ve haritayla eşya arama; favoriler ve karşılaştırma
- Müsaitlik takvimi, tutar dökümü ve kiralama isteği
- Fotoğraflı ilan verme, eşya sahibi paneli, mesajlaşma ve değerlendirme
- Kodla teslim ve iade onayı, uyuşmazlık ve destek kaydı

**CRM**
- Yönetici, operasyon ve pazarlama için ayrı çalışma alanları; yetki sunucuda denetlenir
- Finans, analitik, müşteri kayıtları, takvim, destek ve uyuşmazlık yönetimi
- RFM segmentleri, kohort analizi, kampanya ve kupon yönetimi

**Yapay zekâ asistanı**
- İhtiyacı dinler, uygun eşyaları önerir ve kullanıcının onayıyla kiralama isteği hazırlar
- Web sitesinde, Windows uygulamasında ve CRM'de aynı sunucuyu kullanır
- CRM'de sayıları kendisi hesaplamaz; sunucunun hesapladığı göstergeleri yorumlar

## Web, CRM ve yapay zekâ nasıl bağlı?

Üç sistem aynı sunucuyu ve aynı SQLite veritabanını kullanır. Aralarında dosya aktarımı ya da elle veri girişi yoktur; kayıt bir kez yazılır, üçü de onu okur.

```mermaid
flowchart LR
  W["Web sitesi<br/>website/"] --> B["Arka uç API<br/>backend/"]
  C["CRM<br/>crm/"] --> B
  M["Windows asistanı<br/>ai-app/src/masaustu.py"] --> W
  B <--> D[("SQLite<br/>database/")]
  B --> A["Asistan<br/>ai-app/src/"]
  A -->|"anahtar varsa"| G["Google Gemini"]
  A -->|"anahtar yoksa"| S["Yerel simülasyon"]
```

| Web sitesinde ya da asistanda | CRM'de |
|---|---|
| Üye kaydı açılır | Müşteri kaydı oluşur |
| Kiralama isteği gönderilir | Kiralamalar listesine "Yeni Talep" olarak düşer |
| Destek talebi yazılır | Destek kutusunda açılır |
| Asistan kiralama isteği hazırlar, kullanıcı onaylar | Kaynağı asistan olarak işaretli kiralama görünür |

Akış ters yönde de çalışır: CRM'de onaylanan kiralamanın durumu, verilen destek yanıtı ve tanımlanan kupon üyenin kendi hesabında görünür.

### Simülasyon ve gerçek Gemini

Asistanın iki ayrı çalışma biçimi vardır:

| | Simülasyon (varsayılan) | Gerçek Gemini |
|---|---|---|
| Ne zaman çalışır? | API anahtarı girilmemişse | `.env` dosyasında `LLM_PROVIDER=gemini` ve geçerli bir anahtar varsa |
| Yanıtı kim üretir? | Koddaki hazır kurallar. **Yapay zekâ değildir.** | Google’ın Gemini modeli |
| İnternete istek gider mi? | Hayır | Evet, Google’a gider |
| İlanlar ve fiyatlar | Yerel veritabanından | Yerel veritabanından; model yalnız seçer ve anlatır |
| Ekranda ne yazar? | “Simülasyon modu” | “Kiralama yardımcın” |
| Kod | [simulasyon.js](ai-app/src/simulasyon.js) | [saglayici.js](ai-app/src/saglayici.js) |

**Hangisi denendi?**

- **Simülasyon:** Teslim sürümü anahtarsız olarak çalıştırılıp denendi. Ekran görüntüleri de simülasyondandır. Otomatik testler gerçek modeli çağırmaz.
- **Gerçek Gemini:** Teslim sürümünün kodu 31 Aralık 2026’da ekibin kendi anahtarıyla denendi. Müşteri asistanına ve CRM asistanına kurgusal sorular soruldu; hepsine yanıt Gemini’den geldi. İlk soruda ana model (`gemini-3.6-flash`) süresinde yanıt vermedi, uygulama yedek modele (`gemini-3.5-flash-lite`) geçti; bu yüzden ilk yanıt yaklaşık 15 saniye sürebilir. Geliştirme sırasındaki ilk deneme 20 Aralık 2026’dadır ([sonuçlar](docs/v2/p17-ai-entegrasyonu.md)). Depoda anahtar yoktur.

## Kullanılan teknolojiler

| Katman | Teknoloji |
|---|---|
| Web sitesi ve CRM arayüzü | HTML, CSS, JavaScript (çatı ve derleme adımı yok), Leaflet ve OpenStreetMap |
| Arka uç | Node.js 26, Fastify 5, sharp, Nodemailer |
| Veritabanı | SQLite (Node.js içindeki `node:sqlite`), 33 adımlık sürümlü şema |
| Yapay zekâ | Google Gemini API (anahtar girilince). Anahtarsız kurulumda yapay zekâ olmayan, kurallı bir simülasyon çalışır |
| Masaüstü uygulaması | Python 3.11, PySide6 |
| Test | `node:test` |

### Geliştirirken kullanılan yapay zekâ araçları

Web sitesinin, CRM'in, asistanın, testlerin ve belgelerin hazırlanmasında **Claude Code**'dan yararlanıldı. Fikir, araştırma, sunum ve ilk uygulama aşamalarında Claude, ChatGPT, Gemini ve Codex de kullanıldı. Ürün görselleri yapay zekâ görsel araçlarıyla üretildi. Kullanılan istemler tarih sırasıyla [istem kitapçığında](docs/istem-kitapcigi.md) yer alır.

## Kurulum ve çalıştırma

**Gereken:** [Node.js 26](https://nodejs.org/) veya üstü. Ayrı bir veritabanı kurulumu, `.env` dosyası ya da API anahtarı gerekmez. Komutları ana klasörde (`package.json` dosyasının olduğu yerde) çalıştırın.

### 1. Web sitesi

Paketleri kurun:

```powershell
npm ci
```

Veritabanını oluşturun:

```powershell
npm run db:migrate
```

Örnek üyeleri ve ilanları ekleyin:

```powershell
npm run db:seed
```

Sunucuyu başlatın:

```powershell
npm start
```

Site: <http://127.0.0.1:8765/> · Giriş: <http://127.0.0.1:8765/giris.html>

Komutların başında görünen `.env not found` satırı hata değildir. Durdurmak için terminalde `Ctrl + C`. Veriler `database/data/` klasöründe saklanır, bu klasör Git'e girmez.

### 2. CRM

CRM için ayrı bir kurulum ya da sunucu yoktur; web sitesiyle birlikte açılır. Grafiklerin dolu görünmesi için sentetik CRM verisini bir kez yükleyin. Sunucu açıksa önce `Ctrl + C` ile durdurun:

```powershell
npm run crm:seed
```

```powershell
npm start
```

Önce [giriş sayfasında](http://127.0.0.1:8765/giris.html) aşağıdaki ekip hesaplarından biriyle giriş yapın, sonra <http://127.0.0.1:8765/crm/> adresini açın. Her rol kendi çalışma alanına yönlendirilir.

### 3. Yapay zekâ uygulaması

**Web'de:** Sunucu açıkken <http://127.0.0.1:8765/asistan.html>. CRM'deki asistan da aynı sunucuyla gelir.

**Windows uygulaması:** Python 3.11 gerekir. Sunucu açıkken ikinci bir terminalde:

```powershell
py -3.11 -m venv ai-app\.venv
```

```powershell
ai-app\.venv\Scripts\python -m pip install -r ai-app\requirements.txt
```

```powershell
ai-app\.venv\Scripts\python ai-app\src\masaustu.py
```

**Gerçek yapay zekâyı bağlama (isteğe bağlı):** `.env.example` dosyasını `.env` adıyla kopyalayın, `LLM_PROVIDER=gemini` yazın ve kendi anahtarınızı `GEMINI_API_KEY` satırına ekleyin. Sunucuyu yeniden başlatın. Asistanın üstünde “Simülasyon modu” yerine “Kiralama yardımcın” yazıyorsa gerçek Gemini seçilidir. Ayrıntı: [ai-app/README.md](ai-app/README.md).

### Demo hesapları

Hesapların hepsi sentetiktir ve yalnız yerel kurulumda bulunur. Ortak demo parolası [database/seed.js](database/seed.js) dosyasındaki `DEMO_PAROLA` satırındadır.

| E-posta | Rol | Nereyi görür? |
|---|---|---|
| `ayse@demo.bendevar.test` | Üye | Web sitesi (eşya sahibi ve kiralayan) |
| `mert@demo.bendevar.test` | Üye | Web sitesi (kiralayan) |
| `yonetici@demo.bendevar.test` | Yönetici | CRM'in tamamı |
| `operasyon@demo.bendevar.test` | Operasyon uzmanı | Takvim, destek, uyuşmazlık |
| `pazarlama@demo.bendevar.test` | Pazarlama uzmanı | Segment, kohort, kampanya |

### Kısa yol: geçici demo

Tek komutla açılır; ek olarak örnek değerlendirmeler, kiralama geçmişi ve hazır teslim/iade örnekleri getirir. Veriler geçici klasörde durur, kapatınca silinir. CRM'in sentetik ders verisi bu yolda yüklenmez, CRM için yukarıdaki adımları kullanın.

```powershell
npm ci
```

```powershell
node yerel-demo/demo.mjs
```

Adres: <http://localhost:8767>. Sunum adımları: [yerel-demo/YONERGE.md](yerel-demo/YONERGE.md).

### Testler

```powershell
npm test
```

Testler geçici veritabanlarıyla ve sahte sağlayıcılarla çalışır; ödeme yapmaz, e-posta göndermez, yapay zekâ servisini çağırmaz. 31 Aralık 2026'daki çalıştırmada 741 testin tamamı geçti.

## Klasör yapısı

```text
bendevar-ybs3159-final/
├── website/                     Web sitesi
│   ├── *.html                   Sayfalar
│   ├── css/, js/                Stiller ve betikler
│   └── assets/                  Görseller, yazı tipleri, video
├── crm/                         CRM sayfaları, stilleri ve betikleri
├── backend/                     Arka uç
│   ├── routes/                  API uçları
│   ├── lib/                     İş kuralları
│   └── test/                    Otomatik testler
├── database/                    Veritabanı
│   ├── migrations/              Şema (sürümlü SQL dosyaları)
│   ├── seed.js, crm-*.js, …     Sentetik veri üreticileri ve veritabanı komutları
│   └── data/                    Yerel veritabanı dosyası (Git'e girmez)
├── ai-app/                      Yapay zekâ asistanı ve Windows uygulaması
│   ├── prompts/                 Asistanın sistem istemleri
│   ├── knowledge/               Asistanın bilgi dosyası
│   └── src/
├── docs/                        İstem kitapçığı ve proje belgeleri
├── screenshots/                 Web, mobil, CRM ve masaüstü görüntüleri
├── yerel-demo/                  Tek komutla açılan geçici demo
├── package.json                 Komutlar ve bağımlılıklar
└── .env.example                 Ayar adları, değerleri boş
```

Web sitesi, CRM ve arka uç tek sunucuyla çalıştığı için `package.json` ana klasördedir. Klasör adları adreslere yansımaz: `website/index.html` sitede `/index.html`, `crm/js/crm.js` ise `/js/crm.js` olarak sunulur.

## Belgeler

| Konu | Belge |
|---|---|
| Veri modeli | [docs/v2/p04-veri-modeli.md](docs/v2/p04-veri-modeli.md) |
| API | [docs/v2/p04-api.md](docs/v2/p04-api.md) |
| CRM göstergeleri ve formülleri | [docs/kpi-tanimlari.md](docs/kpi-tanimlari.md) |
| CRM veri sözlüğü | [docs/crm-veri-sozlugu.md](docs/crm-veri-sozlugu.md) |
| CRM rolleri ve yetkileri | [docs/crm-yetki-matrisi.md](docs/crm-yetki-matrisi.md) |
| Asistanın mimarisi ve güvenliği | [docs/v2/p17-ai-entegrasyonu.md](docs/v2/p17-ai-entegrasyonu.md) |
| Güvenlik incelemesi ve açık riskler | [docs/v2/p13-guvenlik-ve-riskler.md](docs/v2/p13-guvenlik-ve-riskler.md) |

## Güvenlik ve sınırlar

- Depoda API anahtarı, gerçek parola, gerçek kullanıcı verisi ya da `.env` dosyası yoktur.
- Parolalar argon2id özetiyle saklanır. Yetki, sayfada gizlemeyle değil sunucuda denetlenir.
- E-posta gönderimi varsayılan olarak kapalıdır; doğrulama kodları yerel posta kutusuna yazılır.
- Gerçek ödeme, depozito blokesi ve SMS yoktur. Kampanya kuponları yalnız site içinde görünür, e-posta ya da SMS ile gönderilmez.
- BendeVar sigorta ya da hasar güvencesi sunmaz.
