# BendeVar tasarım yükseltmesi

Başlangıç: 23 Aralık 2026. Geri dönüş noktası: `git tag yedek-tasarim-oncesi`.
Yöntem: önce 39 ekran 1440×900'de gerçek tarayıcıda tam boy görüntülendi, sonra değişikliğe geçildi.

## Fikir: kapı ve pencere

BendeVar iki kapı arasındaki kısa yoldur. Yeni görsel dil yalnız buradan türer:

1. **Pencereler** (ana sayfa): apartman cephesindeki her pencere, bugün müsait gerçek bir ilandır.
2. **İki kapı** (kiralama ve Nasıl çalışır): eşyanın o anda kimin kapısında olduğunu gösterir.
3. **Çizimler** (boş, hata ve bulunamadı ekranları): aynı çizgiyle kapı, kepenk, raf, anahtar, posta kutusu.

Yeni renk, yazı tipi, kütüphane eklenmez. Dosyalar: `css/v2-kapi.css`, `js/kapi.js`.

## P1 — Denetim bulguları

| Önem | Ekran | Bulgu | Karar |
| --- | --- | --- | --- |
| Yüksek | Keşfet, favoriler, benzer ilanlar | Genel `p + p` boşluğu kart satırlarını kopardı; kart 540 px'e uzadı | Satırlar gruplanır, boşluk bileşenden gelir |
| Yüksek | Ana sayfa | Hiç gerçek ilan yok; yalnız kategori ve anlatı var | Pencereler bölümü |
| Yüksek | Kiralama ayrıntısı | Eşyanın kimde olduğu ancak yazılar okununca anlaşılıyor | İki kapı göstergesi |
| Yüksek | Kiralamalarım | 17 benzer kart tek yığın; süren iş geçmişin içinde kayboluyor | Süren / Geçmiş ayrımı |
| Orta | Giriş, kayıt, parola | Boş, kimliksiz; iki büyük başlık yarışıyor | Fotoğraflı iki sütun, tek başlık |
| Orta | 404, 500, ilan bulunamadı, boş durumlar | Yalnız yazı | Çizimler ve anlamlı sonraki adım |
| Orta | Bütün site | Sol kenarı yeşil şeritli kutular ve üstü yeşil şeritli kartlar şablon hissi veriyor | Şerit kalkar, logodaki yaprak köşe gelir |
| Orta | Ana sayfa kategorileri | Cam efektli etiketler ve hap düğmeler fotoğrafı boğuyor | Düz metin, tek köşe ölçüsü |
| Orta | İlan künyesi | Beşinci bilgi ikinci satırda tek kalıyor | Tek satırda akan künye |
| Orta | Kiralama yan sütunu | Düğme altı metinler yapışık, uzun kurallar ana içeriği boş bırakıyor | Aralık düzeltilir, kurallar açılır bölüm olur |
| Orta | Nasıl çalışır | Yalnız metin; süreç gözle izlenmiyor | İki kapı sahnesi |
| Orta | Hakkımızda | Başlık fotoğrafa değecek kadar yakın | Satır genişliği düzeltilir |
| Orta | CRM tabloları | Tarih ve adlar ikiye bölünüyor; boş kutular yer tutuyor | Bölünmeyen hücreler, içerik boyunda kutular |
| Düşük | Yönetim, destek | Başlık, açıklama ve düğmeler yapışık | Aralık düzeltilir |

## Yapılanlar

- **P2 Tasarım sistemi:** Kart ve kutu içi satır aralıkları tek kuraldan gelir. Kenar şeritli kutular yaprak köşeye geçti. Sayı kutuları tek yüzeyde ince ayraçlarla durur, sıfırlar geri plana çekilir.
- **P3 Ana sayfa:** "Hangi kapıda ne var?" bölümü. Sekiz pencere, o gün müsait sekiz gerçek ilandır. Zile gelince ya da klavyeyle odaklanınca penceresi aydınlanır. Türkiye saatiyle 19.00–06.00 arası cephe geceye döner. Kategori kartlarından cam etiketler ve hap düğmeler kalktı.
- **P4 Keşfet:** Kart bilgileri toplandı, her kartta tekrar eden "Yeni" yazısı kalktı (puan varsa görünür), "Hızlı bak" geri plana alındı. Boş sonuç çizimli.
- **P5 İlan ve kiralama:** Künye tek satır. Kiralama ayrıntısında eşya, durum ve onaylara göre iki kapı arasında yer değiştirir. Kurallar açılır bölüm oldu.
- **P6 Hesap, mesajlar:** Kiralamalar Süren / Geçmiş olarak ayrıldı; satırın tamamı ayrıntıya gider.
- **P7 Formlar ve durumlar:** Giriş, hesap açma, parola sayfaları fotoğraflı. 404, 500, ilan yok, profil yok ve boş listeler çizimli. Talep gönderme ve ilan yayınlama için küçük kutlama.
- **P8 CRM ve yönetim:** Tarihler ve adlar bölünmez. İşi olmayan başlıklar tek satırda toplanır. İş kuralı ve hesap değişmedi.
- **P9 Hareket:** Kepenk ve kapı yalnız bir kez ya da kişinin hareketiyle oynar. Hareketi azalt tercihinde yer değiştirme yok.
- **P10 Ölçüm:** aşağıda.

## Yolda bulunup düzeltilenler

- İlan bulunamadı sayfasında boş "Kategori" bağlantısı görünüyordu.
- Pencere bölümü ilk görünüşte kaydırmayı yaklaşık 300 ms durduruyordu. Gölge ve degradeler tek bir kepenk görseline indirildi, fotoğraflar sırayla çözülüyor; yaklaşık 130 ms'ye indi (bölüm olmadan 63–76 ms).
- Güven rehberindeki adım numaraları görünmüyordu.

## Ölçüm sonuçları

- Sunucu testleri: 450 geçti, 0 kaldı (5'i yeni: `backend/test/kapi.test.js`).
- Tarama (taşma, kırık görsel, konsol, adsız düğme, kesik metin): genel 19 sayfa 1280×720, 1366×768, 1440×900, 1536×864, 1920×1080, 390×844; üye 11 sayfa 1280×720, 1366×768, 1536×864, 1920×1080, 390×844; CRM ve yönetim 9 sayfa 1366×768, 1920×1080. Sorun yok.
- Yeni etkileşimler: 13 denetim geçti. Ana sayfa CLS 0,005.
- Uçtan uca (bellekteki ayrı test sunucusu): talep, onay, TEST ödeme, tek taraflı teslim, kirada, iade ve ilan yayınlama; iki kapı her adımda doğru yeri gösterdi.
- Lighthouse, ana sayfa masaüstü: Erişilebilirlik 100, En iyi uygulamalar 100. SEO 66; tek neden test ortamının arama motorlarına bilerek kapalı olması.

## Kalanlar

- Pencere bölümünün ilk çiziminde yaklaşık 130 ms'lik tek seferlik bekleme sürüyor.
- Gerçek telefon, Safari ve Firefox denenmedi; ölçümler Chrome iledir.
