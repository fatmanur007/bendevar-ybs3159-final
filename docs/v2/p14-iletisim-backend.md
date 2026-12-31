# P14: İletişim formu ve CRM back-end entegrasyonu

Tarih: 2026-12-20. Dal: `v2/p14-iletisim-backend`. Ders: YBS3159 final projesi.

İletişim sayfasındaki form artık mesajı ortak veri tabanına kaydediyor. Yönetici ve operasyon çalışanları aynı kaydı CRM'de (`yonetim.html#mesajlar`) görüp yönetiyor. Gerçek e-posta gönderilmiyor ve arayüz bunu açıkça söylüyor. Yayın, satın alma ya da dışa veri aktarımı yapılmadı; yeni paket eklenmedi.

## 1. Akış

```
iletisim.html ──GET /api/contact/form──▶ imzalı form belirteci
      │
      └──POST /api/contact──▶ doğrulama ─▶ spam denetimi ─▶ tek işlem (transaction):
                                                             contact_messages
                                                             contact_email_jobs (bekler)
                                                             audit_events
                                                                  │
yonetim.html#mesajlar ◀──GET/PATCH /api/admin/contact──────────────┘  (yalnız admin, ops)
```

## 2. Veri tabanı (migration `0011_iletisim_formu`)

Yalnız iki yeni tablo ekler; mevcut tablolara dokunmaz.

| Tablo | Amaç | İlişkiler |
|---|---|---|
| `contact_messages` | Başvuru numarası, konu, ad, e-posta, mesaj, sentetik işareti, aydınlatma sürümü, okunma, sorumlu, durum, çözüm notu | `read_by`, `assigned_to`, `resolved_by` → `users` |
| `contact_email_jobs` | Alındı e-postasının durumu | `message_id` → `contact_messages` |

Veri tabanının kendi kuralları (uygulama hatalı olsa da geçerli):
- Müşterinin yazdığı içerik ve sentetik işareti sonradan değiştirilemez.
- Sorumlu yalnız etkin bir yönetici ya da operasyon hesabı olabilir.
- Durum geçişleri: yeni → inceleniyor → çözüldü, yeni → çözüldü, çözüldü → inceleniyor.
- "Çözüldü" için çözüm notu, e-postada "gönderildi" için sağlayıcının ileti numarası zorunlu.

Geri alma (`npm run db:rollback`) bu iki tabloyu ve içindeki mesajları siler; önce `npm run db:backup` alınmalı. Üretimde otomatik geri alma kapalıdır.

## 3. API

| Uç | Kim | Ne yapar |
|---|---|---|
| `GET /api/contact/form` | Herkes | Form belirteci verir |
| `POST /api/contact` | Herkes | Kaydeder; `BV-XXXX-XXXX` başvuru numarası döner (201) |
| `GET /api/admin/contact` | admin, ops | Liste, arama, süzgeç. E-posta ve mesaj metni listede dönmez |
| `GET /api/admin/contact/:id` | admin, ops | Ayrıntı ve geçmiş |
| `PATCH /api/admin/contact/:id` | admin, ops | Okundu, sorumlu, durum |

- Silme ucu yoktur.
- İki çalışan aynı kaydı açtıysa, eski ekrandan yapılan sorumlu ya da durum değişikliği 409 ile durur.
- Her işlem denetim kaydına yazılır; kayda müşterinin adı, e-postası ya da mesajı girmez.

## 4. Spam koruması

Dış hizmet (CAPTCHA vb.) kullanılmadı.

| Önlem | Davranış |
|---|---|
| IP sınırı | 10 dakikada 8 istek, sonra 429 (`RATE_LIMIT_CONTACT_MAX`) |
| Tuzak alan | İnsan görmez; dolu gelirse kaydedilmez ve bu açıkça söylenir |
| Form belirteci | İmzalı, 2 saat geçerli; 3 saniyeden hızlı gönderim reddedilir |
| Çift gönderim | Aynı form ikinci kez gelirse yeni kayıt açılmaz, aynı numara döner |
| Bağlantı sınırı | Mesajda en çok 3 bağlantı |
| Köken denetimi | Başka siteden gelen istek 403 (P04'ten beri var) |

## 5. Aydınlatma ve kişisel veri

- Formda hangi verinin neden alındığını, kimin gördüğünü, süreyi ve hakları anlatan bir metin var. "Okudum" kutusu zorunlu; bu bir **açık rıza değildir**.
- Metin **taslaktır**, hukuki incelemeden geçmedi ve bunu kendisi de yazar. Veri sorumlusunun unvanı ve adresi bilinmediği için uydurulmadı, eksik bırakıldı.
- Çözülmüş mesajlar 180 gün sonra `npm run db:retention` çalıştırılınca silinir. Süre öneridir. Komut kendiliğinden çalışmaz ve çözülmemiş mesajı hiç silmez.

## 6. E-posta servisi (hazır, bağlı değil)

- `server/lib/basvuru.js` içindeki kuyruk, `{ ad, gonder() }` biçiminde bir sağlayıcı bekler. Bugün sağlayıcı verilmez ve `EMAIL_PROVIDER` yalnız `none` kabul eder.
- Kullanıcıya: "onay e-postası almayacaksın". CRM'de: "Gönderilmedi (e-posta sağlayıcısı bağlı değil)".
- Sentetik kayda hiçbir zaman ileti gitmez. Sağlayıcı sonradan bağlanırsa 24 saatten eski başvurulara toplu gönderim yapılmaz.
- Sunucu tam gönderim sırasında kapanırsa iş "sending" durumunda kalır ve kendiliğinden yinelenmez (çift ileti olmasın diye).

## 7. Sentetik kayıtlar

Sunucu, gerçek kişiye ait olamayacak ayrılmış alan adlarını (`.test`, `.example`, `.invalid`, `.localhost`, `example.com/net/org`) kendisi işaretler; form bunu değiştiremez. CRM'de mor "Sentetik test" etiketi, ayrıntıda uyarı ve ayrı süzgeç vardır. Gerçek görünümlü bir adresle (örneğin gmail) yapılan deneme otomatik ayırt edilemez; **denemelerde `.test` adresi kullanın**.

Yerel veri tabanında tarayıcı testinden iki sentetik kayıt var: `BV-5QY5-PPDH` (çözüldü) ve `BV-FNC4-HRS6` (yeni).

## 8. Kabul kriterleri

| # | Kriter | Sonuç | Kanıt |
|---|---|---|---|
| 1 | Geçerli form kaydedilir | PASS | Tarayıcı + otomatik test |
| 2 | Yetkili CRM kullanıcısı aynı kaydı görür | PASS | Operasyon hesabıyla tarayıcıda; yönetici otomatik testte |
| 3 | Yeniden başlatmada kayıt kaybolmaz | PASS | Sunucu süreci durdurulup açıldı; içerik, sorumlu ve durum yerinde |
| 4 | Geçersiz form reddedilir | PASS | 14 hatalı değer, 6 eksik alan, bozuk gövde; hiçbir kayıt yazılmadı |
| 5 | Yetkisiz erişemez | PASS | Girişsiz 401; müşteri ve pazarlama 403; CSRF belirteci yoksa 403 |
| 6 | Sentetik kayıt ayırt edilir | PASS | Etiket, süzgeç, sunucu kuralı |
| 7 | Mevcut işlevler zarar görmez | PASS | Önceki testlerin hepsi geçti; yedekle satır satır karşılaştırma (aşağıda) |
| 8 | Gönderilmeyen e-posta gönderildi gösterilmez | PASS | Arayüz metni, API yanıtı, veri tabanı kuralı |
| 9 | Dürüst raporlama | PASS | Bu belge |
| 10 | Gizli anahtar, satın alma, yayın yok | PASS | Anahtar eklenmedi, push yapılmadı |

## 9. Test sonuçları

### PASS
- `npm test`: **248 test, 248 geçti** (21'i yeni: `server/test/basvuru.test.js`).
- Tarayıcı, 1440: boş form → hata özeti; klavyeyle doldurma ve gönderme → başvuru numarası → CRM listesi → okundu, sorumlu, çözüldü. HTML etiketi düz metin olarak göründü.
- Tarayıcı, 390: sunucu kapalıyken gönderme → "ulaşılamadı", yazılanlar formda kaldı → sunucu açıldı → yeniden gönderildi. Form, sonuç ve CRM'de yatay taşma yok.
- Lighthouse erişilebilirlik: form (mobil) 100, CRM listesi 100, CRM ayrıntısı 100. Formun SEO puanı 66; nedeni sitenin bilerek dizine kapalı olması.
- Mevcut veri: migration öncesi yedekteki 48 tablonun 44'ü birebir aynı. Değişenler: göç kaydı, yeni denetim satırları, yeni oturum ve demo hesabının giriş zamanı. Silinen satır yok.
- On bir ana sayfa 200 döndü.

### FAIL (bulundu ve giderildi)
- Ara çalıştırmalarda beş eski test kaldı: migration sayısını, geri alma adımını ya da temizlik çıktısını sabit bekliyorlardı. Beklentiler 0011'e göre güncellendi; denetledikleri davranış değişmedi. Son çalıştırmada FAIL yok.

### NOT RUN
- Gerçek e-posta gönderimi (yalnız sahte sağlayıcıyla birim testi).
- Kiralama ve ödeme akışının tarayıcıda baştan sona yinelenmesi (bu turda yalnız otomatik testlerle).
- Firefox, Safari, Edge, gerçek telefon, ekran okuyucu, %200 yakınlaştırma.
- HTTPS/üretim sunucusu, yük ve sızma testi, `npm audit`.
- Pazarlama ve müşteri hesabıyla CRM sayfasının tarayıcıda açılması (API düzeyinde test edildi).

## 10. Bilinen sınırlar

1. **Aydınlatma metni hukuki onay ve veri sorumlusu bilgisi ister.** Gerçek kullanıcıdan veri toplamadan önce zorunlu.
2. CRM'den müşteriye yanıt gönderilemez; çalışan şimdilik kendi e-postasını kullanmak zorundadır.
3. Site bir ters vekilin arkasına konursa bütün ziyaretçiler tek IP görünür ve spam sınırını paylaşır (P13'teki `trustProxy` riski).
4. Sunucu yeniden başlayınca açık formların belirteci geçersizleşir; kullanıcı bir kez daha göndermek zorunda kalır, yazdıkları kaybolmaz.
5. Giriş sayfası, dönüş adresindeki bölümü (`#mesajlar`) korumuyor; girişten sonra Genel bakış açılıyor. P14'ten önce de böyleydi, değiştirilmedi.

## 11. Hoca için deneme adımları

1. `npm run db:migrate`, yeni kurulumda ayrıca `npm run db:seed`, sonra `npm start`.
2. <http://127.0.0.1:8765/iletisim.html> › Bize yaz: `.test` uzantılı bir e-postayla gönderin, başvuru numarasını not edin.
3. Operasyon demo hesabıyla girin (hesaplar `README.md`'de), `yonetim.html#mesajlar` bölümünü açın.
4. Mesajı açın, sorumlu atayın, çözüm notuyla kapatın.
5. Sunucuyu kapatıp açın; kayıt aynı durumda kalır.

## 12. Görseller ve dosyalar

`docs/v2/p14/`: `form-1440.webp`, `kayit-390.jpg`, `kesinti-390.jpg`, `crm-liste-1440.webp`, `crm-ayrinti-1440.webp`.

- Yeni: `server/db/migrations/0011_*.sql`, `server/lib/basvuru.js`, `server/routes/basvuru.js`, `server/test/basvuru.test.js`.
- Değişen: `iletisim.html`, `js/v2-iletisim.js`, `yonetim.html`, `js/yonetim-kayitlar.js`, `css/v2-sayfa.css`, `css/v2-yonetim.css`, `server/app.js`, `server/config.js`, `server/db/retention.js`, `server/routes/yonetim.js`, `.env.example`, üç test dosyası ve belgeler.

Geri alma noktası: P13 onayı `f7838c1`.
