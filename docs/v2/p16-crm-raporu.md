# P16: BendeVar CRM 3.0 raporu

Tarih: 2026-12-20. Dal: `v2/p16-crm`. Ders: YBS3159 final projesi.

CRM, sitenin veri tabanını ve sunucusunu kullanan ayrı bir yönetim uygulamasıdır. Adresi `/crm/`; yalnız ekip hesapları girer. Eski `yonetim.html` çalışmaya devam eder ve yeni CRM'e bağlantı verir.

## 1. Modüller

| Modül | İçerik | Yönetici | Operasyon | Pazarlama |
|---|---|---|---|---|
| Genel bakış | 6 gösterge, 2 grafik; ekip için bugünün işleri | ✓ | ✓ | ✓ (iş listesi yok) |
| Müşteriler | Liste, ekleme, düzenleme, not, Customer 360 | ✓ | ✓ | – |
| Kiralamalar | Liste, ayrıntı, gerekçeli iptal, uyuşmazlık kararı | ✓ | ✓ (ödenmiş kiralamayı iptal edemez, karar veremez) | – |
| Eşya ve ilanlar | Liste, dolu günler, yayın kararı | ✓ | ✓ | – |
| Finans | Brütten paya, ödeme, iade, hak ediş, depozito, mutabakat | ✓ | ✓ | – |
| Müşteri hizmetleri | Talep, mesaj, şikâyet, uyuşmazlık, süre ve hedef | ✓ | ✓ | – |
| Pazarlama | Kampanya, izin denetimi, performans, simülasyon | görür | – | ✓ |
| Analitik | Performans, RFM matrisi, kohort | ✓ | – | ✓ |
| Sistem yönetimi | Veri kalitesi, ekip, denetim kaydı, tanımlar | ✓ | – | – |

Menü role göre değişir, ama yetkiyi menü değil sunucu verir: her uç isteği ayrıca denetler.

## 2. Mimari

```
Site (sayfalar) ─┐                     ┌─ users, listings, rentals, payments…  (web)
                 ├─ Fastify /api ─ SQLite ─ crm_customers, notlar, durum geçmişi
CRM (/crm/) ─────┘                     └─ crm_syn_*  (sentetik ders verisi)
```

- Sunucu: `server/routes/crm.js`, `server/lib/crm-metrik.js`, `crm-veri.js`, `crm-kalite.js`. Karar ve yazma işlerinin çoğu P10–P15 uçlarını kullanır.
- Arayüz: `crm/index.html`, `css/crm.css`, `js/crm*.js`. Yeni paket ya da dış kaynak yok.
- Migration: `0013_crm_veri_mimarisi` (geri alınabilir).
- Otomatik yenileme: 20 saniyede bir yalnız küçük bir damga sorulur; değişiklik varsa ekran yenilenir. Sekme gizliyken sorulmaz, pencere açıkken ya da alana yazarken ekran değişmez.

Belgeler: [KPI tanımları](../kpi-tanimlari.md), [veri sözlüğü ve ER](../crm-veri-sozlugu.md), [tasarım sistemi](../crm-tasarim-sistemi.md).

## 3. Kabul kriterleri

| Kriter | Sonuç | Kanıt |
|---|---|---|
| Site ve P14/P15 bozulmadı | PASS | Eski testlerin tamamı geçti (§ 4). Komisyon ve göç sayısına bağlı beklentiler yeni kurala göre güncellendi |
| Özgün, profesyonel, siteden ayrı arayüz | PASS | `docs/v2/p16/` görselleri |
| Sunucu tarafı yetki | PASS | Rol matrisi testi: girişsiz 401, müşteri 403, rol başına uçlar |
| Ortak veri; sentetik ve web ayrı | PASS | VK01–VK03, yalıtım tetikleyicileri |
| KPI'lar bağımsız sorguyla aynı | PASS | Ham tablolardan ayrı SQL |
| Dönemsel tekrar oranı | PASS | Ekim 2026: %35,1 |
| Hacim, komisyon, depozito, kazanç ayrımı | PASS | Denge ve defter mutabakatı testleri |
| Customer 360, sayfalı tam geçmiş | PASS | Test ve tarayıcı |
| Müşteri değişiklikleri kalıcı | PASS | Tarayıcıda eklendi, düzenlendi, sunucudan yeniden okundu |
| 25 RFM hücresi çakışmasız | PASS | Test |
| Kohort doğru | PASS | Ayrı SQL |
| Kampanya atfı ve izin tutarlı | PASS | Test; 35 kaynak iddiasından 21'i elendi |
| Filtre ve tarih aralıkları | PASS | Test ve tarayıcı |
| Boş ve hata durumları | PASS | Boş liste, yetkisiz bölüm ve form hatası tarayıcıda görüldü |
| 1440, 1920, 768, 390, 320 px | PASS | 32 ekran görünümü × 5 genişlik: sayfa taşması yok |

## 4. Test raporu

| Test | Sonuç |
|---|---|
| `npm test` (hepsi geçici veri tabanıyla, gerçek e-posta göndermeden) | **PASS: 292 test, 292 geçti, 0 atlandı** |
| Migration 0013 ileri ve geri | PASS |
| CRM açıkken siteden gelen talep, mesaj ve destek kaydı 20 sn içinde belirdi | PASS |
| Yeni kayıt CRM müşteri listesinde | PASS |
| CRM'den iptal, gerekçesiyle kiracının sayfasında | PASS |
| Destek talebi: atama, yanıt, çözüm | PASS |
| İletişim mesajı: inceleme, çözüm, durum geçmişi | PASS |
| Pazarlama rolü: yalnız 3 modül; yasak adres elle yazılınca veri yok | PASS |
| RFM segmentinden kampanya ve simülasyon | PASS |
| Klavye: grafikte ok tuşu, panelde odak ve Escape, menü genişliği | PASS |
| Lighthouse (Kiralamalar, masaüstü, anlık): erişilebilirlik 100, iyi uygulama 100 | PASS |
| Tarayıcı konsolu (20 ekran) | PASS, hata yok |
| Operasyon rolü: 6 modül; ödenmiş kiralamada iptal düğmesi ve uyuşmazlıkta karar formu yok | PASS |
| CRM düğmeleriyle ilan askısı, hesap askısı, yetki verme ve geri alma | PASS (geçici veri tabanı) |
| Yönetici, ödenmiş kiralamayı iptal eder: 220 TL'nin tamamı iade | PASS (geçici veri tabanı) |
| Yönetici uyuşmazlık kararı: üst sınır aşılamaz, 6 TL kesinti kaydedilir | PASS (geçici veri tabanı) |
| Kampanyayı etkinleştirme, bitirme, arşivleme ve şikâyet kararları CRM düğmeleriyle | NOT RUN (aynı uçlar otomatik testli) |
| Firefox, Safari, gerçek telefon, ekran okuyucu, %200 yakınlaştırma | NOT RUN |
| Yük testi, sızma testi, `npm audit` | NOT RUN (`npm audit` için izin verilmedi) |

**Yol boyunca bulunan ve düzeltilenler:** RFM'de seçim dışı hücrelerin okunmaz hale gelmesi; 320 px'de tarih alanlarının üst üste binmesi; mobilde seçili sekmenin ekran dışında kalması; ilk otomatik testte eski %12 beklentisi.

## 5. Varsayımlar ve sınırlar

- Yeni kiralamalar %10, eski kayıtlar açıldıkları günkü %12 ile kalır.
- Sentetik veri kurgudur; işletme sonucu değildir. Ders 11 projesinin verisiyle aynı tohum numarasını taşır ama içeriği farklıdır.
- 14 günlük atıf penceresi, RFM eşikleri ve SLA süreleri proje varsayımıdır.
- ROI hesaplanmaz; gerçek harcama kaydı yok.
- Ekip teslim ve iade onayını tarafların yerine veremez; bu yüzden o düğmeler yoktur.
- CRM müşteriye e-posta ya da SMS göndermez. Destek yanıtı sitede görünür.
- Web kayıtları yalnız yerel demo ve test işlemleridir, bu yüzden sayılar küçüktür.
- Canlı yayın yapılmadı.

## 6. Deneme kayıtları

Uçtan uca deneme yerel geliştirme veri tabanına "sentetik test" etiketli kayıtlar ekledi: iki müşteri, bir kiralama (#14, iptal), bir destek talebi, bir iletişim mesajı, bir taslak kampanya. Önceki yedek: `server/data/yedekler/`.

## 7. Görseller

`docs/v2/p16/`: genel bakış (1920, 1440, 768, 390), RFM, kohort, müşteriler, Customer 360, finans, analitik, kiralamalar (1440, 320), hizmet, pazarlama, sistem, mobil menü, boş durum.

## 8. Nasıl açılır

```powershell
npm start
```

Sonra `http://127.0.0.1:8765/crm/` adresine ekip hesabıyla girilir. Sentetik veri yoksa `npm run crm:seed` yükler.

## 9. Geri alma

`git switch v2/p15-eposta` ve `npm run db:rollback` (önce `npm run db:backup`). Site kayıtları etkilenmez.
