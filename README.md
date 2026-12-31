# BendeVar

**Sende yoksa, BENDEVAR.** Mahalledeki komşuların eşyalarını günlük kiralayabildiği platform.

YBS3159 Üretici Yapay Zekâ dersi final projesi. Web sitesi, CRM ve yapay zekâ asistanı tek sunucu ve tek veritabanı üzerinde birlikte çalışır.

![BendeVar ana sayfası](screenshots/web/01-ana-sayfa.webp)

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

- **Canlı site ve CRM:** Kalıcı bir canlı adres yok. İkisi de aşağıdaki adımlarla kendi bilgisayarınızda açılır.
- **Tanıtım videosu (2 dk 20 sn):** [YouTube’da izle](https://youtu.be/IMSLUwYl5Wo)
- **İstem kitapçığı:** [PDF](docs/istem-kitapcigi.pdf) · [Markdown](docs/istem-kitapcigi.md)
- **Bütün ekran görüntüleri:** [screenshots](screenshots/README.md)

## Ekran görüntüleri

### Web sitesi

| Keşfet | İlan sayfası |
|---|---|
| ![Keşfet sayfası](screenshots/web/02-kesfet.webp) | ![İlan sayfası](screenshots/web/03-ilan-sayfasi.webp) |

| Eşya sahibi paneli | Asistan |
|---|---|
| ![Eşya sahibi paneli](screenshots/web/09-esya-sahibi-paneli.webp) | ![Web asistanı](screenshots/web/08-asistan.webp) |

### Mobil

| Ana sayfa | Keşfet | İlan sayfası | Asistan |
|---|---|---|---|
| ![Mobil ana sayfa](screenshots/mobil/01-ana-sayfa.webp) | ![Mobil Keşfet](screenshots/mobil/03-kesfet.webp) | ![Mobil ilan sayfası](screenshots/mobil/04-ilan-sayfasi.webp) | ![Mobil asistan](screenshots/mobil/06-asistan.webp) |

### CRM

| Yönetici: Finans | Yönetici: Analitik |
|---|---|
| ![CRM finans ekranı](screenshots/crm/01-yonetici-finans.webp) | ![CRM analitik ekranı](screenshots/crm/02-yonetici-analitik.webp) |

| Operasyon | Pazarlama |
|---|---|
| ![CRM operasyon özeti](screenshots/crm/06-operasyon-ozeti.webp) | ![CRM pazarlama özeti](screenshots/crm/09-pazarlama-ozeti.webp) |

### Masaüstü yapay zekâ asistanı (Windows)

| Açılış | Eşya önerisi |
|---|---|
| ![Masaüstü asistanın açılışı](screenshots/masaustu-asistan/01-acilis.webp) | ![Masaüstü asistanın matkap önerisi](screenshots/masaustu-asistan/02-matkap-onerisi.webp) |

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
