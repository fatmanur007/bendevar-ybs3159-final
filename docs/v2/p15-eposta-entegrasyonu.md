# P15: Destek kutusuna e-posta bildirimi (Nodemailer + Gmail SMTP)

Tarih: 2026-12-20. Dal: `v2/p15-eposta`. Ders: YBS3159 final projesi.

İletişim formundan gelen her başvurunun bir kopyası BendeVar destek Gmail kutusuna e-postayla gönderilebilir. Kullanıcının onayıyla bir gerçek sentetik ileti gönderildi ve **Gmail iletiyi kabul etti**; kutuya ulaştığını kullanıcı destek kutusuna bakarak doğruladı. Gönderim varsayılan olarak kapalıdır.

## 1. Akış

```
Form ─▶ tek işlem: contact_messages + contact_email_jobs (bekliyor) ─▶ ziyaretçiye başvuru no
                                   │
              dakikada bir kuyruk ─┴─▶ Gmail SMTP (smtp.gmail.com:465, TLS) ─▶ destek kutusu
                                   │
                     CRM: bekliyor / gönderildi / başarısız
```

Kayıt ile gönderim ayrıdır. Gmail kapalı olsa da başvuru veri tabanında ve CRM'de durur. Ziyaretçiye e-posta gitmez.

## 2. Paket doğrulaması

| Konu | Bulgu (npm kaydı ve GitHub, 2026-12-20) |
|---|---|
| Paket | `nodemailer` 10.6.8, sürüm sabit; kurulumu kullanıcı onayladı |
| Lisans, bağımlılık | MIT-0; çalışma zamanı bağımlılığı yok; kurulum betiği yok (`--ignore-scripts` ile kuruldu) |
| Köken | Resmî `nodemailer/nodemailer` deposundan, GitHub Actions ile, köken kanıtlı (provenance) yayım |
| Bütünlük | `package-lock.json` içindeki özet npm kaydındakiyle aynı |
| Güvenlik geçmişi | Depoda 33 duyuru var, çoğu 2026'dan; son ikisi 19 Aralık 2026. Çoğu adres ayrıştırmayla ilgili. Etkilenen sürüm aralıkları tek tek **doğrulanmadı**; en güncel sürüm seçildi |

Riski azaltan kararlar: alıcı sabit, ziyaretçi metni adres ayrıştırıcıya verilmiyor, dosya ve URL erişimi kapalı, ek gönderilmiyor. **Paketin güncellemeleri düzenli izlenmeli.**

## 3. Veri tabanı (migration `0012_destek_bildirimi`)

- `contact_email_jobs` tablosu yeni iş türü (`support_notification`) ve `queued_at` sütunuyla yeniden kuruldu; bütün satırlar taşındı. Diğer tablolar değişmedi.
- P14'ün ziyaretçiye "mesajını aldık" iletisi hiç gönderilmemişti ve artık üretilmiyor.
- P15'ten önceki başvurular için bildirim oluşturulmaz; CRM bunu "Yok" diye gösterir.

## 4. Mükerrer gönderimi önleme

| Durum | Davranış |
|---|---|
| Aynı başvuru | Veri tabanı başvuru başına tek bildirime izin verir |
| Aynı anda çalışan turlar ya da iki sunucu | İş atomik olarak bir kez alınır |
| Gönderilmiş iş | Veri tabanı kuralı yeniden sıraya girmesini engeller |
| Kesin gitmedi (ağ yok, TLS yok, geçici ret) | 5 ve 10 dakika arayla en çok 3 deneme |
| Kalıcı ret (5xx) | Yinelenmez, "başarısız" |
| **Belirsiz** (aktarım sırasında kopma, sunucunun kapanması) | Kendiliğinden yinelenmez. CRM önce kutuda başvuru numarasını aramayı ister |
| 24 saatten eski bekleyen iş | Otomatik gönderilmez, elle yeniden denenebilir |

Her başvurunun ileti kimliği (`Message-ID`) sabittir. SMTP'de "tam bir kez" garantisi yoktur: çalışan belirsiz bir işi yeniden gönderirse ikinci kopya oluşabilir.

## 5. "Gönderildi" ne demek?

1. **Gmail kabul etti:** sunucu `250` yanıtı verdi ve alıcıyı reddetmedi. CRM'deki "E-posta gönderildi" yalnız budur.
2. **Kutuya ulaştı:** sistem bunu bilemez. İleti spam klasörüne düşebilir. Yalnız kutuya bakarak doğrulanır.

Nodemailer'ın döndürdüğü `messageId` paketin kendi ürettiği değerdir; tek başına kabul kanıtı sayılmadı.

## 6. Güvenlik

- Alıcı yalnız `SUPPORT_EMAIL` ayarından gelir. Formda, API'de ve kuyrukta alıcı alanı yoktur.
- Üretim dışında `SUPPORT_EMAIL`, `SMTP_USER` ile aynı olmak zorundadır; değilse sunucu açılmaz.
- `NODE_ENV=test` iken Gmail açılamaz: otomatik testler gerçek e-posta gönderemez.
- Baştan TLS (en az 1.2) ve sertifika doğrulaması. TLS kurulamazsa şifre hiç gönderilmez.
- Uygulama şifresi günlüğe, hata metnine, API yanıtına ya da yapılandırma dökümüne yazılmaz. Yanlış alana yapıştırılırsa hata metni değeri göstermez.
- E-postada ziyaretçi metni kaçışlanır; dış görsel, bağlantı ve izleme yoktur. Gönderenin adresinin doğrulanmadığı yazar.
- `.env` dosyası geliştirme sırasında açılmadı ve okunmadı. Git dışındadır.
- Parola sıfırlama ve e-posta doğrulama eski yolunda kaldı: kodlar yalnız yerel geliştirme kutusuna yazılır, Gmail'e gitmez.

## 7. Aydınlatma metni

Mesajlar Google'ın sunduğu bir kutuya gidebileceği için taslak metne Gmail ve yurt dışında işlenme ihtimali eklendi (`taslak-2026-12-20-2`). **Hukuki onay hâlâ gerekli.** 180 günlük silme yalnız veri tabanını kapsar; Gmail'deki kopyayı ekip elle silmelidir.

## 8. `.env` alanları

| Alan | Ne yazılacak |
|---|---|
| `EMAIL_PROVIDER` | Bağlantı denetiminden itibaren `gmail`; gönderimi kapatmak için `none` |
| `SMTP_USER` | BendeVar destek Gmail adresi |
| `SMTP_APP_PASSWORD` | Google'ın verdiği 16 harfli uygulama şifresi (boşluklu yazılabilir) |
| `SUPPORT_EMAIL` | Aynı destek Gmail adresi |

`npm run email:check` bağlanıp giriş yapar, **ileti göndermez**. Google hesap parolası değiştirilirse uygulama şifreleri iptal olur; yenisi alınmalıdır.

`EMAIL_PROVIDER=gmail` iken çalışan sunucu, son 24 saatin bekleyen başvurularını ve forma yazılan her yeni mesajı gerçekten gönderir.

## 9. Test sonuçları

### PASS
- `npm test`: **274 test, 274 geçti** (29'u yeni: `server/test/eposta.test.js`; P14'ün kaldırılan alındı iletisine ait 3 test çıkarıldı).
- Yerel sahte SMTP: alıcı sabitliği, başlık ve komut enjeksiyonu, yanlış şifre, geçici ve kalıcı ret, aktarım ortasında kopma, TLS kurulamaması.
- Tarayıcı (veri tabanı kopyası + sahte SMTP): form → kuyruk → ileti; CRM'de bekliyor, gönderildi ve başarısız; belirsiz işi onayla yeniden gönderme; 390 px'te sayfa taşması yok.
- Lighthouse erişilebilirlik: CRM listesi 100, ayrıntı penceresi 100.
- Parola sıfırlama ve kimlik testleri değişmeden geçti.
- **Gerçek Gmail girişi** (`npm run email:check`) ve **tek gerçek gönderim**, 2026-12-20 02:01: form → kuyruk → Gmail. Başvuru `BV-D7UK-V38P`, sentetik, 1 denemede kabul edildi; CRM "E-posta gönderildi" gösterdi.
- **Kutuya ulaşma:** kullanıcı iletinin destek kutusuna ulaştığını bildirdi (2026-12-20). Bu, sistemin ölçtüğü değil, elle doğrulanan bir sonuçtur.

### FAIL (bulundu ve giderildi)
- TLS ve sertifika hataları "belirsiz" sayılıyordu; artık kesin "gitmedi" sayılıp yeniden deneniyor.
- Bir testte uç adresi yanlıştı; düzeltildi.
- İlk gerçek giriş denemelerini Gmail reddetti (`EAUTH`): uygulama şifresi yanlıştı. Yeni şifreyle giriş başarılı oldu. Bu denemelerde ileti gitmedi. Son durumda FAIL yok.

### NOT RUN
- İletinin Gmail, Outlook ve telefon uygulamalarındaki görünümü.
- `npm audit`, yük ve sızma testi, HTTPS'li canlı sunucu.

## 10. Bilinen sınırlar

1. Kişisel Gmail için 24 saatte yaklaşık 500 alıcı sınırı var (Nodemailer'ın Gmail rehberi). Yoğun spam bunu doldurabilir; başvurular yine CRM'de durur.
2. Gmail, gönderen adresi olarak destek hesabını gösterir. Gerçek müşteri mesajında "Yanıtla" müşterinin adresine gider; sentetik kayıtta gitmez.
3. CRM'den e-posta yanıtı yazılamaz.
4. Gönderim dakikada bir çalışır ve sunucunun açık olmasına bağlıdır.
5. Google, uygulama şifresi yerine OAuth önerir. Ders projesi için uygulama şifresi yeterli bulundu.

## 11. Geri alma

Gönderimi kapatmak için `EMAIL_PROVIDER=none` yapıp sunucuyu yeniden başlatmak yeterlidir. Kod için geri alma noktası P14 onayı `b9d13e0`. `npm run db:rollback` yalnız 0012'yi geri alır; bildirim durumları silinir, başvurular kalır.

Görseller: `docs/v2/p15/crm-liste.webp`, `crm-basarisiz.webp`, `eposta-sablonu.webp`.

## Ek: hesap içi destek talepleri (2026-12-20)

Kullanıcı, `destek.html` üzerinden açtığı talebin destek kutusuna düşmediğini bildirdi. Neden: P15 yalnız iletişim formunu bağlıyordu.

- Talep açılınca aynı işlemde `support_email_jobs` işi oluşur (göç 0015); aynı kuyruk ve aynı kurallar (3 deneme, belirsizde yineleme yok, 24 saat geçerlilik) geçerlidir.
- Talep başına tek ileti gider. Sonraki yanıt ve fotoğraflar e-postayla gitmez, CRM'de görünür.
- Göçten önce açılmış talepler için ileti gönderilmez.
- Demo hesabından açılan talep konu satırında `[TEST]` taşır. Gönderim durumu CRM talep panelinde yazar.
- Test: sahte sağlayıcıyla 331/331. Gerçek Gmail ile destek talebi gönderimi: NOT RUN (kullanıcının yeni bir talebiyle görülecek).
