# P18-C: Geliştirme veri tabanına göç aktarımı raporu (2026-12-21)

**Kapsam:** Yalnız 0016 ve 0017 göçleri, kullanıcının açık onayıyla uygulandı.

- `crm-seed` çalıştırılmadı.
- Hiçbir veri silinmedi ya da sıfırlanmadı.
- Uygulama koduna dokunulmadı.
- D aşamasına başlanmadı.

**Veri tabanı:** `server/data/bendevar-dev.sqlite`

## 1. Ön koşullar

| Kontrol | Sonuç |
|---|---|
| Sunucu | PID 19052 (`server/index.js`, port 8765), kullanıcının izniyle yalnız o durduruldu. Başka node işlemine dokunulmadı |
| Port 8765 | Boş |
| Yedek | `server/data/yedekler/yedek-2026-12-21T00-34-07-589Z`. Bütünlük `ok`, yabancı anahtar hatası 0, SHA-256 `52149514…` |
| Canlı dosya ↔ yedek (göç öncesi) | 66 tablonun 66'sı aynı, şema aynı |

## 2. Göç

```
Uygulandı: 0016, 0017  (çıkış kodu 0)
✓ 0016 crm_sentetik_surum2  2026-12-21T00:36:28Z
✓ 0017 crm_musteri_arsiv    2026-12-21T00:36:28Z
```

Bütünlük `ok`, yabancı anahtar hatası 0.

## 3. Yedekle tablo tablo karşılaştırma

| Sonuç | Ayrıntı |
|---|---|
| **İçeriği aynı tablolar** | **65 / 66** |
| Değişen tablo | `schema_migrations` 15 → 17 satır. Göç kaydı; beklenen |
| Eklenen tablo | `crm_customer_archive_events` (0017), boş |
| Eklenen sütunlar | `crm_syn_rentals`: `decision`, `decided_at`, `cancelled_by`. `crm_syn_tickets`: `first_response_at`. Hepsi 0016'dan; mevcut satırlarda boş |
| Silinen satır, tablo ya da sütun | **Yok** |

**Site kayıtları** (satır satır, SHA-256 ile birebir aynı):

| Kayıt | Sayı |
|---|---|
| Kullanıcı | 14 |
| İlan | 30 |
| Kiralama | 14 |
| Ödeme | 5 |
| İade | 1 |
| İletişim mesajı | 5 |
| Kampanya | 2 |
| Bildirim | 78 |

**CRM kayıtları:**
- 910 sentetik müşteri ve sürüm 1'in 9 tablosu birebir aynı.
- Sürüm 1 hâlâ referans veri seti (`is_reference = 1`), çünkü `crm-seed` çalıştırılmadı.

## 4. A, B ve C özelliklerinin doğrulanması

Göç sonrası veri tabanının birebir kopyası üzerinde, yeni kodla 49 uç çağrıldı. Kopya kullanıldı, çünkü giriş ve deneme işlemleri oturum ve denetim kaydı yazar; bunların gerçek veri tabanına girmemesi istendi.

| Özellik | Sonuç |
|---|---|
| Bütün uçlar | 49 / 49 beklenen yanıtı verdi (pazarlamanın CSV denemesi 403) |
| B paneli | 10 gösterge ve 2 dağılım (tutar, destek durumu) yanıt veriyor |
| C müşteri listesi | 910 sentetik ve 12 web müşterisi |
| C yaşam durumu | Aktif 437, yeni 46, pasif 139, tamamlanmamış 25, hiç işlem yok 263 |
| C Customer 360 | Kiracı ve eşya sahibi özeti çalışıyor (örnek BV-M00033: 8 kiralama, 150 kiraya verme) |
| C CSV | Yöneticide e-posta var, operasyonda yok, pazarlama 403 |
| C arşiv | Arşive alma 200, listede 1 müşteri gizlendi, panel ölçüleri değişmedi, arşivden çıkarma 200 |
| A veri kalitesi | 25 denetim geçti, 1 denetim "çalıştırılmadı" (K14; aşağıda) |
| Web göstergeleri | 24 web ucunun 23'ü, C kabul provasındaki değerlerle birebir aynı. Fark eden 1 uç (kampanya performansı) web verisini değil sentetik kampanyaları gösterir; fark sürüm 1 ile sürüm 2'den gelir |

**Ekim 2026, sentetik sürüm 1 (şu anki referans):**
- Net hacim 112.063 TL
- Komisyon 11.206,30 TL (net hacmin %10'u)
- 308 geçerli kiralama
- 205 aktif kiralayan
- 20 aktif eşya sahibi
- Ortalama kiralama 363,84 TL
- Tekrar oranı %35,1

### Beklenen ve `crm-seed` ile giderilecek durum

Geliştirme veri tabanında hâlâ **sürüm 1** referans. Bu yüzden:

- **K14 "çalıştırılmadı":** "İptal oranı (onaydan sonra)" denetimi ölçülemiyor. Sürüm 1'de sahip kararı kaydı yok; değer uydurulmadan "çalıştırılmadı" gösteriliyor. Bu, A'da test edilmiş, beklenen davranıştır.
- **Sentetik göstergeler:** A'da onaylanan sürüm 2 değerleri değil, sürüm 1 değerleri görünüyor (örnek: tekrar oranı %35,1; sürüm 2'de %21,5).
- **Çözüm:** `crm-seed` sürüm 2'yi ayrı bir veri seti olarak ekler; sürüm 1'i silmez.
  - Kopyada 2 kez denendi. İkinci çalıştırma hiçbir tabloyu değiştirmedi ("Zaten yüklü").
  - Site tabloları ve sürüm 1 birebir aynı kaldı.
  - Kullanıcı onayı bekleniyor.

## 5. Hata ve beklenmeyen değişiklik

- Hata, veri kaybı ya da beklenmeyen değişiklik görülmedi.
- Gerçek veri tabanına göç dışında hiçbir yazma yapılmadı.

## 6. Geri dönüş

Sorun çıkarsa şu sırayla geri dönülür:
1. Sunucuyu durdur.
2. `bendevar-dev.sqlite` dosyasını başka bir klasöre taşı.
3. Yedekten geri yükle:
   ```
   $env:EMAIL_PROVIDER="none"; node server/db/cli.js restore server/data/yedekler/yedek-2026-12-21T00-34-07-589Z
   ```

Bu yöntem dosyayı yedek anına birebir döndürür (C kabul raporunda provası yapıldı).

## 7. Sunucu

Kullanıcının sunucusu kapalı. Göçler uygulandığı için sunucu artık yeni kodla açılabilir. Açılması kullanıcının kararıdır: `crm-seed` kararından önce de sonra da açılabilir.
