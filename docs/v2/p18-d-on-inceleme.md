# P18-D ön inceleme (2026-12-21)

**Durum:** Ön inceleme tamamlandı. Bir konu karar gerektiriyor (bölüm 2). Bu nedenle geliştirmeye geçilmedi.

## 1. Ortam

| Kontrol | Sonuç |
|---|---|
| Test veri tabanı | `server/data/d-test/bendevar-d.sqlite`. Deneme sunucusu ayarı (`bendevar-deneme`, port 8767) bu dosyayı ve `server/data/d-test/uploads` klasörünü gösteriyor |
| Başlangıç kopyası | Yazmaya kapalı, SHA `106ad5a6…`, değişmedi |
| Gerçek veri tabanı | SHA `e5f8b010…`, WAL boş. Her işlem öncesinde ve sonrasında bir betikle denetleniyor |
| Sunucular | 8765 ve 8767 kapalı |

## 2. Karar gerektiren bulgu: teslim ve iade türü kaydedilmiyor

- **Talimat:** D2 "teslim türü" ve "iade türü" süzgeçlerini istiyor. Hafta 11 eşleştirmesindeki D1 maddesi de "teslim yöntemi" diyor.
- **Veride ne var:** Kiralama kaydında seçilen teslim ya da iade yöntemi tutulmuyor.
  - İlan, sunduğu seçenekleri tutar: `delivery_pickup` (kiracı gelip alır) ve `delivery_by_owner` (sahibi getirebilir). 21 ilan yalnız "gelip alır", 9 ilan "ikisi de" sunuyor.
  - İkisini de sunan ilanlarda hangi yolun seçildiği bilinmiyor.
  - İade yöntemi hiçbir yerde yok.
  - Sentetik veride teslim bilgisi hiç yok.
- **Sonuç:** Bu süzgeçler, ya veri uydurularak (yasak) ya da yeni bir kayıt alanıyla yapılabilir.

| Seçenek | Ne yapılır | Etkisi |
|---|---|---|
| **A** | Süzgeç, ilanın sunduğu teslim seçeneğine göre çalışır; etiketi "İlanın teslim seçeneği" olur. İade türü süzgeci yapılmaz ve eksik olarak raporlanır | Göç yok. Web sitesi değişmez. Seçilen yöntem bilinmez |
| **B (önerilen)** | A'ya ek olarak CRM'de ekip, taraflarla kararlaştırılan teslim ve iade türünü kiralamaya kaydeder: "Kiracı gelip alır", "Sahibi getirir", "Kararlaştırılmadı". Yeni tablo yalnız test veri tabanına göçle eklenir. Eski ve sentetik kiralamalar "Belirtilmemiş" görünür | Web sitesi ve kiralama akışı değişmez. Süzgeçler gerçek kayda dayanır; başta çoğu kayıt "Belirtilmemiş" olur |
| **C** | Kiracı, web sitesindeki kiralama formunda teslim ve iade türünü seçer | Web sitesinin formu ve kiralama akışı değişir. Talimattaki "web sitesinin tasarımını değiştirme" kuralına aykırı; önerilmez |

## 3. Kararsız ilerlenebilecek bulgular ve önerilen yol

| # | Bulgu | Önerilen yol |
|---|---|---|
| 1 | Sentetik kiralamada saat yok, yalnız gün var. Web kiralamalarında planlanan teslim ve iade saati var (`pickup_planned_at`, `return_planned_at`) | Web kayıtları saatle gösterilir. Sentetik kayıtlar "gün boyu" olarak gösterilir. Saat uydurulmaz |
| 2 | Sentetik veride "Onaylandı, ödeme bekleniyor" ara durumu yok; webde var | Takvim, var olan durumları gösterir. Sentetik kaynakta bu durum boş kalır |
| 3 | Destek talebi şu an yalnız "kendime al / bırak" ile atanabiliyor | Yeni CRM ucu: talebi herhangi bir yönetici ya da operasyon çalışanına atama. Mevcut `assigned_to` alanı kullanılır; şema değişmez. Pazarlama rolü atanamaz |
| 4 | Destek talebine ekip içi not alanı yok (`staff_notes` yalnız kullanıcı, ilan ve kiralama içindir) | Yeni tablo `crm_ticket_notes`, göç 0018, **yalnız test veri tabanında**. Notlar silinmez ve değiştirilmez |
| 5 | Talep yalnız web hesabına bağlanabilir (`support_tickets.user_id` zorunlu) | Ekip, CRM'den yalnız web hesabı olan müşteri adına talep açabilir. Hesabı olmayan CRM müşterisi için açılamaz ve ekranda nedeni yazar. Sentetik talepler ders verisidir, salt okunur kalır |
| 6 | Çözüm hedefi hiçbir yerde tutulmuyor. İlk yanıt hedefi sitede var: acil 4, yüksek 24, normal 48, düşük 72 saat | Çözüm hedefi önerisi: acil 24, yüksek 48, normal 72, düşük 120 saat. "Hedef yaklaşıyor": kalan süre hedefin %25'inden az. Ekranda "iç operasyon hedefi; hizmet garantisi değildir" yazar |
| 7 | Uyuşmazlık durumu yalnız web kiralamalarında var (`dispute_status`) | "Açık uyuşmazlıklar" webde gösterilir. Sentetik kaynakta "bu veri setinde yok" yazar |
| 8 | Sentetik veride kesinleşmiş kiralamalar arasında tarih çakışması 0. Web tarafında çakışmayı veri tabanı ve uygulama zaten engelliyor | Takvim çakışma denetimi gösterir ve testte kanıtlanır |
| 9 | Hafta 11 D4 maddesi açık talep tanımının ekranda yazmasını istiyor | Destek ekranına tanım eklenir: "Açık, İşlemde, Yanıtını bekliyor" |
| 10 | Mevcut "Bugünün işleri" ekranı zaten teslim, iade ve gecikme listelerini içeriyor | Korunur. Bugünkü teslim ve iade ile açık uyuşmazlık eklenerek genişletilir |
