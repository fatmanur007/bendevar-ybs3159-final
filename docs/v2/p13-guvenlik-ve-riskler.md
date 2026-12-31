# P13: Güvenlik incelemesi, açık hatalar ve riskler

Bu inceleme kod okuma ve yerel testlere dayanır. **Üretim güvenliği garantisi değildir**; yayından önce bağımsız bir uzman denetimi gerekir.

## 1. İnceleme sonucu

| Alan | Bulgu | Kanıt |
|---|---|---|
| Kimlik | argon2id; oturum belirteci yalnız özetle saklanır; 24 saat hareketsizlik ve mutlak ömür; 5 hatalı girişten sonra kilit | `auth.test.js`, oturum testleri |
| Yetki ve IDOR | Başkasının adresi, ilanı, kiralaması, mesajı 404 ya da 403; rol matrisi | IDOR ve yönetim testleri |
| CSRF | Köken denetimi ve oturuma bağlı belirteç; yalnız JSON gövde | Güvenlik testleri |
| XSS | Kullanıcı metni düz metin yazılır; `innerHTML` yalnız sabit metinle. CSP betikte satır içi koda kapalı (tek özetli istisna) | Kod taraması, test, tarayıcıda HTML içeren yorum |
| SQL enjeksiyonu | Parametreli sorgular; kullanıcı verisi SQL metnine eklenmez | `yayin.test.js`, kod taraması |
| Dosya yükleme | Tür ve boyut denetimi, yeniden kodlama, EXIF/GPS silme, statik kök dışında saklama | Fotoğraf testleri |
| Sınırlama | Giriş, ödeme, mesaj, destek, bildirim uçlarında | 429 testleri; bkz. R2 |
| Gizli bilgiler | Depoda ve git geçmişinde anahtar bulunmadı; `.env` git dışında. Demo parolası bilerek kodda, yalnız yerel tohumda | Tarama |
| Başlıklar | CSP, `frame-ancestors 'none'`, `no-referrer`; üretimde HSTS ve `__Host-` Secure çerez | Üretim ayarı testleri |
| Günlükler | Sorgu dizgisi, çerez, gövde, e-posta yazılmaz | Kod ve denetim kaydı testleri |
| Ödeme | HMAC imza, 5 dk tolerans, olay başına tek işlem, sunucudan yeniden sorgu | `odeme` testleri (yalnız simülasyon) |
| Yedek | Çalışan sunucudan tutarlı kopya, özet ve bütünlük denetimi, üstüne yazmayan geri yükleme | Test ve elle deneme |
| Bağımlılıklar | 109 paket, hepsi npm kayıt defterinden ve bütünlük özetli; kurulum betikleri kapalı. **Bilinen açık taraması NOT RUN** | Kilit dosyası incelemesi |

## 2. Açık hatalar ve riskler

**P0:** gerçek kullanıcı alınmadan kapanmalı. **P1:** yayından önce çözülmeli. **P2:** planlanabilir.

Yerel demo kullanımını engelleyen bilinen açık hata yoktur. P0 maddeleri gerçek yayına aittir.

| No | Önem | Risk | Gereken |
|---|---|---|---|
| R1 | P0 | Kullanım koşulları, KVKK aydınlatma, çerez, mesafeli satış, iptal/iade metinleri yok; şirket bilgisi yok | Hukukçu ve şirket bilgisi |
| R3 | P0 | Gerçek e-posta sağlayıcısı yok. Üretimde doğrulama kodu gitmez, kimse hesabını etkinleştiremez | Sağlayıcı hesabı, onay, geliştirme |
| R4 | P0 | Gerçek ödeme kuruluşu yok; üretimde ödeme kapalı. Pazaryeri + ön provizyon birlikteliği doğrulanmadı (`p09-odeme.md` §8) | Kuruluş sözleşmesi, sandbox denemesi |
| R5 | P0 | Üretimde ilk yönetici hesabını açacak komut yok (demo tohumu üretimde çalışmaz) | Küçük, denetim kaydı bırakan bir komut |
| R2 | P1 | `trustProxy` kapalı. Ters vekil arkasında bütün ziyaretçiler tek IP görünür; IP sınırları herkesi birden kilitleyebilir | Vekil adresi belli olunca yalnız ona güvenmek. Güvenlik ayarı olduğundan izinsiz değiştirilmedi |
| R6 | P1 | Hesap silme ve kişisel veriyi dışa aktarma akışı yok | KVKK kararı ve geliştirme; mali kayıtların saklanması ayrıca belirlenmeli |
| R7 | P1 | Güncel paket açıkları taranmadı | `npm audit` izni |
| R8 | P1 | Videoda ve hero görselinde üçüncü taraf markası izlenimi veren "BONY" yazısı | Görsel değişimi ya da hukuki görüş |
| R9 | P1 | Ücretsiz OSM karoları yoğun ticari kullanımı garanti etmez | Harita sağlayıcısı kararı |
| R10 | P1 | Yedekler şifrelenmez ve kendiliğinden alınmaz; içinde kişisel veri vardır | Şifreli, ayrı konumda zamanlanmış yedek |
| R11 | P1 | İzleme ve uyarı kurulu değil; yalnız `/api/health` ve günlük var | `p13-yayin-plani.md` §5 |
| R12 | P1 | Firefox, Safari, Edge, gerçek telefon ve ekran okuyucu denenmedi | Elle test turu |
| R13 | P2 | Tek SQLite dosyası tek sunucu demektir; çok sunuculu ölçek desteklenmez. `node:sqlite` kararlılık düzeyi yayın günü Node belgelerinden doğrulanmalı | Trafik artarsa veri tabanı geçişi |
| R14 | P2 | Artık hiçbir sayfanın kullanmadığı `js/urun-data.js`, `js/urunler.js`, `js/validation.js` sunuluyor (gizli bilgi içermez) | Sözleşme koruduğu için silinmedi; karar bekliyor |
| R15 | P2 | Paylaşım görseli ve adresi (`og:image`, `og:url`) tam adres ister | Alan adı belli olunca |
| R16 | P2 | Ön yüz davranışlarının otomatik testi yok | Tarayıcı test aracı onayı (yeni paket) |

## 3. Uzman incelemesi gereken konular

- KVKK: veri sorumlusu, aydınlatma, açık rıza, saklama süreleri, varsa yurt dışına aktarım.
- Aracı hizmet sağlayıcı, elektronik ticaret ve tüketici mevzuatı; kişiler arası kiralamada tarafların sıfatı.
- Ödeme hizmetleri, depozitonun hukuki niteliği, kesinti ve uyuşmazlık kararı.
- Fatura, KDV, komisyon belgesi, eşya sahibinin gelir vergisi.
- Yaş sınırı, yasaklı eşya listesi, hasar ve sorumluluk; sigorta yoktur ve öyle yazılır.
- Çerez ve pazarlama izni: bugün yalnız zorunlu oturum çerezi vardır; pazarlama izni kaydedilir ama gönderim yapılmaz.
- Bağımsız sızma testi ve ödeme akışı denetimi.
