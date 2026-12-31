# P13: Yayına alma, geri dönüş ve işletme planı

**Durum: yayına alınmadı ve bugün yayına hazır değil.** Önce `p13-guvenlik-ve-riskler.md` içindeki P0 maddeleri kapanmalı. Bu belge hazırlıktır; üretim sunucusunda denenmedi.

## 1. Sizden onay ya da hesap gerektirenler

| Hizmet | Neden | Bugün | Doğrulanacaklar |
|---|---|---|---|
| Alan adı | Adres, HTTPS, e-posta | Yok | Ücret, marka uygunluğu |
| Sunucu (kalıcı diskli, Node 26 çalıştırabilen) | Uygulama, SQLite ve fotoğraflar | Seçilmedi | Ücret, veri merkezi ülkesi, yedek, sözleşme |
| E-posta gönderimi | Doğrulama ve parola kodları | Yok | Ücret, veri aktarımı, alan adı kaydı |
| Ödeme kuruluşu | Tahsilat, bloke, hak ediş | TEST simülasyonu. Yalnız iyzico belgeleri okundu; seçim değildir | Komisyon, pazaryeri başvurusu, ön provizyon |
| Harita karoları | Keşfet ve ilan haritası | OpenStreetMap ücretsiz karoları | Ticari kullanım, kota, ücret |
| İzleme ve dış yedek | Kesinti ve veri kaybı | Yok | Ücret, veri konumu |
| Hukuk ve mali danışman | Yasal metinler, vergi | Yok | Kapsam |

**Güncel fiyatlar araştırılmadı**; bu belgede rakam verilmez. Geçici dosya sistemi kullanan barındırma türleri uygun değildir: yeniden başlatmada veri tabanı ve fotoğraflar kaybolur.

## 2. Ortamlar

| | Yerel | Staging | Üretim |
|---|---|---|---|
| `NODE_ENV` | `development` | `production` | `production` |
| Veri | Demo tohum | Ayrı dosya, yalnız sentetik hesaplar | Ayrı dosya, gerçek kayıtlar |
| Adres | `127.0.0.1` | Ayrı alt alan adı, parola ya da IP ile kapalı | Asıl alan adı |
| `PAYMENT_PROVIDER` | `simulation` | `none`; kuruluş seçilince onun sandbox'ı | Kuruluşun canlı modu, ayrı onayla |
| `SITE_INDEXABLE` | boş | boş | Yasal metinler tamamlanınca `true` |

Staging ve üretim farklı sunucu, dosya, anahtar ve yedek kullanır. Üretim verisi staging'e kopyalanmaz. Kod ikisini de `production` gördüğünden ayrımı ayar dosyaları sağlar; yanlış yedeği yüklememek için klasör adlarında ortam yazılmalıdır.

Üretimde zorunlu: `DATABASE_PATH`, `UPLOAD_DIR`, `https://` ile başlayan `APP_ORIGIN`. Tam liste: `.env.example`.

## 3. İlk kurulum

1. P0 maddeleri kapanır; yayın için yazılı onay alınır.
2. Onaylı commit etiketlenir; `npm ci` ve `npm test` sıfır hatayla biter.
3. Node yalnız iç adresi dinler (`HOST=127.0.0.1`); önünde HTTPS sonlandıran ters vekil durur ve HTTP'yi HTTPS'e yönlendirir. `trustProxy` yalnız bu vekile göre ayarlanır (R2).
4. Uygulama, ayrı ve yetkisiz bir sistem kullanıcısıyla, çökünce yeniden başlatan bir hizmet olarak çalışır.
5. `npm run db:migrate`, `npm run db:status`. **Tohum çalıştırılmaz.**
6. İlk yönetici hesabı açılır (R5 kapanınca).
7. Bölüm 6'daki duman testi yapılır.

## 4. Güncelleme ve geri dönüş

**Güncelleme:** bakım duyurusu → `npm run db:backup` → hizmeti durdur → yeni sürüm ve `npm ci` → `npm run db:migrate` → başlat → duman testi.

**Geri dönüş ölçütü:** sağlık ucu 5 dakikada düzelmezse, giriş ya da ödeme bozuksa, veri bütünlüğü şüpheliyse.

- **Göç yoksa:** hizmeti durdur, önceki etikete dön, `npm ci`, başlat.
- **Göç varsa:** eski kod yeni şemayla çalıştırılmaz. Hizmeti durdur, bugünkü veri tabanını ve fotoğrafları başka yere **taşı (silme)**, önceki etikete dön, `npm run db:restore -- <yedek klasörü>`, başlat.
- Yedekten sonra oluşan kayıtlar geri yüklemede yer almaz; taşınan dosyadan elle incelenir. Gerçek ödeme varsa kuruluş kayıtlarıyla mutabakat yapılır.
- `db:rollback` üretimde bilerek kapalıdır.

Bu projede kod geri alma noktası: P12 onayı `9c26fc9`. P13 yeni göç eklemedi.

## 5. İşletme

**Yedek:** öneri, günde bir ve her güncellemeden önce; şifreli, sunucudan ayrı, erişimi sınırlı. Öneri saklama 30 gün (hukuki onay bekler). Ayda bir boş hedefe geri yükleme denenir; denenmemiş yedek yedek sayılmaz. Kabul edilebilir kayıp ve kesinti süreleri iş kararıdır.

**İzleme:** `/api/health` dakikada bir dışarıdan sorgulanır (veri tabanını da yoklar). Uyarı: art arda 3 hata, 5xx artışı, disk %80, yedek yaşı 26 saati geçerse, sertifika bitimine 14 gün kala, ödeme mutabakatında fark çıkarsa.

**Saklama:** `npm run db:retention` günlük çalıştırılır. Süreler `p04-veri-modeli.md` §6'da öneridir. Silinmesi istenen veri eski yedeklerde süre dolana dek kalır; aydınlatma metninde yazılmalıdır.

**Olay planı:**
1. *Fark et:* zamanı ve belirtiyi yaz, bir sorumlu belirle.
2. *Sınırla:* gerekirse hizmeti durdur, hesabı askıya al, sızan anahtarı değiştir.
3. *Koru:* günlüklerin ve veri tabanının kopyasını al; kanıt silme.
4. *Değerlendir:* hangi veri ve kaç kişi etkilendi? Kişisel veri varsa **hemen** hukuk danışmanına haber ver; Kurul ve kişilere bildirim yükümlülüğü ve süresi onunla belirlenir.
5. *Düzelt:* temiz sürüm ya da yedek, duman testi.
6. *Öğren:* neden, etki, önlem ve sorumluyu yaz.

## 6. Yayın günü duman testi

- [ ] HTTP, HTTPS'e yönleniyor; sertifika geçerli; HSTS ve CSP başlıkları geliyor.
- [ ] `/api/health` 200; olmayan adres Türkçe 404 sayfasını gösteriyor.
- [ ] `/api/dev/mailbox` 404; demo hesap ve demo ilan yok.
- [ ] Kayıt, doğrulama e-postası, giriş, çıkış çalışıyor.
- [ ] Deneme ilanı ve fotoğrafı eklenip arşivleniyor.
- [ ] İki farklı ağdan gelen istekler günlükte ve sınırlarda ayrı görünüyor.
- [ ] Ödeme, kuruluşun onayladığı yöntemle denendi.
- [ ] Yedek alındı ve ayrı bir yere geri yüklendi.
- [ ] `robots.txt` ve `sitemap.xml` beklenen halde; kişisel sayfalar `noindex`.

## 7. Arama motorları ve paylaşım

Site varsayılan olarak bütünüyle `noindex`'tir. `SITE_INDEXABLE=true` verilince yalnız altı tanıtım sayfası ve **gerçek**, yayındaki ilanlar açılır. Hesap, panel, ödeme, mesaj, destek, yönetim ve demo ilanlar yine kapalı kalır. Canonical adres `APP_ORIGIN`'den HTTP `Link` başlığıyla üretilir.
