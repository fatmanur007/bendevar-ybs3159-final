# P18-B: Yönetici paneli (10 gösterge, 5 grafik)

2026-12-21. Kapsam: yalnız B aşaması. C aşaması kullanıcı onayı bekliyor.

## 1. Ne değişti

Ekran: CRM › Genel bakış. Mevcut mimari korundu: aynı uç (`/api/crm/dashboard`), aynı ölçü motoru (`server/lib/crm-metrik.js`), aynı grafik bileşenleri. Yeni kütüphane ya da paket eklenmedi.

| Bölüm | Önce | Şimdi |
|---|---|---|
| Göstergeler | 6 | 10. Eklenenler: aktif eşya sahibi, ortalama kiralama tutarı, tekrar kiralama oranı, ortalama çözüm süresi |
| Dönem karşılaştırması | Değişim yüzdesi | Değişim, önceki dönemin değeri ve renk. Yeşil iyi yönü, kırmızı kötü yönü gösterir. Oranlarda değişim yüzde puanla verilir |
| Açıklama | Yok | "Göstergeler nasıl hesaplanır?" bölümü. Kapalı başlar, açılınca 10 tanımı ve dönem kuralını gösterir. Kartın üstüne gelince tanım ipucu olarak çıkar |
| Grafikler | 2 | 5: hacim ve komisyon, kiralama sayısı (yeni), yeni ve mevcut kiralayanlar, kiralama tutarı dağılımı (yeni), destek talebi durumu (yeni) |
| Boş durum | "Geçerli kiralama yok" | Web kaynağı boşsa nedenini söyler, sentetik kaynağı önerir |
| Bugünün işleri | Var | Aynen duruyor: talep sayaçları, teslim ve iadeler, gecikenler, öncelikli talepler, mesajlar, son hareketler |
| Filtreler | Dönem, tarih, kanal | Aynı; 10 gösterge ve 5 grafik bu filtreyi birlikte kullanır |

**Aktif eşya sahibi:** Dönemde eşyası en az bir geçerli kiralamada kullanılan benzersiz kişi.

- Dönem kuralı aktif kiralayanla aynıdır: kiralamanın tamamlandığı gün.
- İlanı olup dönemde kiralanmamış sahip sayılmaz.
- İptal edilen ya da reddedilen talebin sahibi sayılmaz.
- Tanım `docs/kpi-tanimlari.md` § 3 ve § 5'te yazılı.

## 2. Ekran görüntüleri

Deneme ortamında çekildi: yedeğin kopyası, port 8767, sentetik veri, son 90 gün.

| Dosya | İçerik |
|---|---|
| `docs/v2/ekran/p18-b/1-panel-kpi-ve-grafikler.jpg` | 10 gösterge, grafik 1 ve 2 |
| `docs/v2/ekran/p18-b/2-grafik-3-4-5.jpg` | Grafik 3, 4, 5 ve korunan "Bugünün işleri" |
| `docs/v2/ekran/p18-b/3-kpi-aciklamalari.jpg` | Açılmış tanım bölümü |
| `docs/v2/ekran/p18-b/4-web-kaynagi.jpg` | Web kaynağı (1 gerçek kiralama; önceki dönem kapsam dışında olduğu için karşılaştırma yapılmaz) |
| `docs/v2/ekran/p18-b/5-telefon.jpg` | 375 px telefon: göstergeler iki sütun, yatay taşma yok |

## 3. Testler

- **Bütün test takımı (`npm test`):** 350 test, 350 geçti, 0 kaldı (162 sn). A'nın sonundaki 346'ya 4 yeni test eklendi.
- **Eski veri seti:** Deneme sunucusu günlük devamı çalıştırdıktan sonra da sürüm 1 yüklemeden önceki hâliyle birebir aynı (SHA-256 karşılaştırması).
- **Site tabloları:** Deneme kopyasında birebir aynı. Tek fark, deneme ortamında demo yönetici hesabıyla giriş yapıldığı için o hesabın son giriş zamanının değişmesidir (`users.last_login_at`, yalnız kopyada). Gerçek veritabanına dokunulmadı.
- **Yeni testler (`crm.test.js`):**
  - 10 gösterge doğru sırada geliyor.
  - Aktif eşya sahibi ham tablolardan ayrı SQL ile aynı.
  - Panelin ortalama tutar, tekrar oranı ve çözüm süresi analitik ekranıyla aynı.
  - Her göstergenin "önceki dönem" değeri, önceki aralık doğrudan sorulunca çıkan değere eşit.
  - Tutar dağılımı ve destek durumu ayrı SQL ile aynı.
  - İki dönem ve iki kanal denendi.
- **Yeni testler (`crm-altin.test.js`):**
  - Aktif eşya sahibi iptal edilen ve başka dönemdeki kiralamayı saymıyor.
  - Tutar aralıklarında alt sınır dahil, üst sınır hariç; boş dönemde bütün aralıklar 0.
  - Destek talepleri Türkiye saatine göre doğru aya düşüyor.
- **Düzeltme (A'dan kalan):** Kesitte karar bekleyen talebe geriye tarihli onay yazılıyordu. Ayrıntı: `docs/v2/p18-a-veri-raporu.md` › Ek.
- **Tarayıcı:** Konsolda ve sunucu kaydında hata yok. Masaüstü (1440 px) ve telefon (375 px) denendi.
