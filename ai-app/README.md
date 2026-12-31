# BendeVar Asistan

Kiralık eşya öneren, süreci anlatan ve kullanıcının onayıyla kiralama talebi hazırlayan yapay zekâ asistanı. Aynı sunucuyu üç yer kullanır: web sitesi, Windows uygulaması ve CRM'deki yönetici kipi.

Mimari, güvenlik ve test sonuçları: [docs/v2/p17-ai-entegrasyonu.md](../docs/v2/p17-ai-entegrasyonu.md)

```
ai-app/
├── src/            asistan.js (döngü), araclar.js, plan.js (bütçe ve boş gün hesabı), koruma.js, bilgi.js, saglayici.js (Gemini),
│                   simulasyon.js (yapay zekâsız deneme), masaustu.py (Windows uygulaması)
├── knowledge/      bendevar-bilgi.md
├── prompts/        musteri.md, yonetici.md
├── assets/         bendevar.ico, bendevar.png (özgün logodan)
├── kisayol-olustur.ps1
└── requirements.txt
```

Web arayüzü sitenin içindedir: `website/asistan.html`, `website/js/asistan.js`, `website/css/v2-asistan.css`, `crm/js/crm-asistan.js`. Uçlar: `backend/routes/asistan.js`.

## 1. Sunucuyu başlat

Proje kökünde:

```powershell
npm run db:migrate
```

```powershell
npm start
```

Ayar yapılmamışsa asistan **simülasyonla** açılır. Simülasyon yapay zekâ değildir: yanıtı `src/simulasyon.js` içindeki kurallar üretir, dışarıya istek gitmez ve ekranda “Simülasyon modu” yazar.

Teslim sürümü iki biçimde de denendi: anahtarsız simülasyonla ve 31 Aralık 2026’da ekibin kendi anahtarıyla gerçek Gemini ile (web ve CRM asistanı). Windows uygulaması bu son denemede yalnız simülasyonla açıldı. İki biçimin karşılaştırması ana [README](../README.md#simülasyon-ve-gerçek-gemini) dosyasındadır.

## 2. Gerçek yapay zekâyı bağla

1. Google AI Studio'dan bir Gemini API anahtarı al.
2. Proje kökündeki `.env` dosyasına şu iki satırı kendin yaz:

   ```
   LLM_PROVIDER=gemini
   GEMINI_API_KEY=buraya-anahtar
   ```

3. Sunucuyu yeniden başlat. Asistanın üstünde “Simülasyon modu” yerine “Kiralama yardımcın” yazıyorsa gerçek Gemini seçilidir.

Anahtarı koda, sohbete ya da Git'e yazma. Ücretsiz katmanda gönderilen içerik Google tarafından ürün geliştirmede kullanılabilir; gerçek kişisel bilgiyle deneme yapma.

Ana modelin ücretsiz kotası dolarsa asistan kendiliğinden `gemini-3.5-flash-lite` modeline geçer.

İsteğe bağlı: `GEMINI_MODEL` (varsayılan `gemini-3.6-flash`), `ASSISTANT_DAILY_MAX` (günlük istek sınırı, varsayılan 300).

## 3. Windows uygulaması

Python 3.11 ve PySide6 gerekir. Ders 08'in `Desktop\BendeVar_ai\.venv` ortamı duruyorsa yeni kurulum gerekmez. Yoksa, proje kökünde:

```powershell
py -3.11 -m venv ai-app\.venv
```

```powershell
ai-app\.venv\Scripts\python -m pip install -r ai-app\requirements.txt
```

Masaüstüne BendeVar simgeli kısayol koy:

```powershell
powershell -ExecutionPolicy Bypass -File ai-app\kisayol-olustur.ps1
```

Önce sunucuyu başlat, sonra "BendeVar Asistan" kısayoluna çift tıkla. Sunucu kapalıysa uygulama bunu söyler ve yeniden denemeyi önerir.

- Uygulamada API anahtarı ve iş kuralı yoktur.
- Oturum, uygulama kapanınca biter.
- Sunucu başka adresteyse `BENDEVAR_URL` ortam değişkenini ayarla. Bu bilgisayar dışındaki adresler `https` olmalıdır.
- Tek dosyalık `.exe` kurulum paketi yoktur.

## 4. Testler

```powershell
node --test backend/test/asistan.test.js
```

Otomatik testler sahte model kullanır; gerçek model çağrılmaz.
