# P11 — Yönetim alanı

Yerel geliştirme kapsamı. Yönetim alanı `yonetim.html` tek sayfasıdır; bölümler adres çubuğundaki `#` ile açılır. Her istek sunucuda rolle yeniden denetlenir; ön yüzün bir bölümü gizlemesi yalnız kolaylıktır, güvenlik değildir.

## 1. Roller ve yetki matrisi

| Bölüm (`#`) | admin | ops | marketing | Müşteri / girişsiz |
|---|---|---|---|---|
| `genel` Genel bakış (kuyruklar + son 30 gün) | ✔ | ✔ | yalnız KPI özeti | 403 / 401 |
| `musteriler` Hesaplar, askıya alma, notlar | ✔ (personel dahil) | ✔ (personel hariç) | — | — |
| `ilanlar` İlan inceleme ve kararı | ✔ | ✔ | — | — |
| `kiralamalar` Kiralama kayıtları (salt okunur) | ✔ | ✔ | — | — |
| `odemeler` Ödeme, iade, hak ediş (salt okunur) | ✔ | ✔ | — | — |
| `uyusmazliklar` Uyuşmazlık kuyruğu | ✔ karar verir | ✔ inceler, not yazar | — | — |
| `talepler`, `sikayetler` (P10) | ✔ | ✔ | — | — |
| `pazarlama` Kampanyalar | salt okunur | — | ✔ oluşturur, düzenler | — |
| `analitik` KPI ve grafikler | ✔ | — | ✔ | — |
| `denetim` Denetim kaydı, rol verme | ✔ | — | — | — |

- Kimse kendine rol veremez, kendi rolünü alamaz (`SELF_ROLE_CHANGE`, veri tabanı CHECK'i de var) ve kendini askıya alamaz (`SELF_MODERATION`).
- Personel hesabını yalnız yönetici askıya alabilir (`STAFF_TARGET`; tetikleyici de var).
- Pazarlama hiçbir finansal ya da durum değiştiren uca erişemez; finans ekranı yalnız admin/ops içindir ve orada da salt okunurdur.
- Yönetici kampanyayı görür ama değiştirmez; kampanya pazarlamanın işidir.

## 2. Silme yok, iz var

| Kayıt | Yıkıcı işlem yerine | Koruma |
|---|---|---|
| Kullanıcı | `suspended` durumu + `user_moderation_events` satırı | Olay değiştirilemez ve silinemez (tetikleyici) |
| İlan | `suspended` / `rejected` | Geçmiş satırı "BendeVar ekibi" adıyla; nedeni yalnız sahibine |
| Ekip notu | Yeni not eklenir | `staff_notes` değiştirilemez ve silinemez |
| Uyuşmazlık kararı | Kiralama başına tek karar | `dispute_decisions` değiştirilemez; tutar ≤ talep; yalnız admin |
| Kampanya | `archived` | Arşivden çıkamaz, düzenlenemez; satır silinemez |
| Para hareketi | P09 defteri | Karar yalnız `odeme.uyusmazlikKarari` üzerinden yazılır |

Her işlem `audit_events`'e yazılır. Denetim kaydı ekranı metadata'daki e-posta, telefon, IBAN, token, parola, adres ve kart anahtarlarını (`hassasAyikla`) gösterilmeden önce süzer; askı nedeni, not ve karar gerekçesi zaten denetim kaydına yazılmaz, yalnız ilgili tabloda durur.

## 3. Akışlar

### Askıya alma (kullanıcı kararı: "Girişi kapat, ilanları gizle")
1. Ekip, en az 10 karakterlik gerekçeyle askıya alır.
2. Sunucu tek işlemde: durum `suspended`, tüm oturumlar silinir, bekleyen talepler kapanır (sahibinse `rejected`, kiracıysa `cancelled`), onaylanmış ama ödenmemiş talepler iptal ödemesiyle kapanır, karşı taraflara bildirim gider.
3. Askıdaki sahibin ilanları aramada ve ilan sayfasında görünmez (410). İlanlar silinmez; askı kalkınca geri gelir.
4. Kesinleşmiş ya da sürmekte olan kiralamalar kendiliğinden iptal edilmez; ekip kiralama ekranından izler. Aynı isteğin tekrarı (`replay`) ikinci kez işlem yapmaz.

### İlan kararı
`approve` (incelemede → yayında), `reject` (incelemede → reddedildi, gerekçe zorunlu), `suspend` (yayında/duraklatıldı → askıda, gerekçe zorunlu), `reinstate` (askıda → yayında). Sahibi askıdaysa yayına alma 409 `OWNER_SUSPENDED`. Sahibe `listing.*` bildirimi gider.

### Uyuşmazlık (kullanıcı kararı: "Yalnız yönetici")
- Ops inceler ve not yazar; karar düğmesi görmez, uç 403 döner.
- Yönetici 0 ile talep edilen kesinti (yoksa 0) arasında tutar ve en az 20 karakterlik gerekçe girer. Tutar > 0 ise depozitodan tahsil (TEST), kalan bloke kalkar; 0 ise bloke kalkar. Hak ediş serbest bırakılır, iki tarafa `dispute.resolved` gider.
- Kesinti teklifi hâlâ yanıt bekliyorsa 409 `CLAIM_PENDING`; ikinci karar 409 `ALREADY_DECIDED`.

### Kampanya
Taslak → etkin → bitti, her durumdan arşiv. Taslak dışında ad, kanal ve kitle kilitlidir. Kanal izin amacını belirler (e-posta → `marketing_email`, SMS → `marketing_sms`, uygulama içi → yok; veri tabanı CHECK'i). Kitle önizlemesi izin vermeyen ve askıdaki hesapları saymaz. **Gönderim sağlayıcısı yok; hiçbir mesaj gönderilmez.**

## 4. Analitik (kullanıcı kararı: "Gerçek kayıt + ayrı demo veri")

- **Kaynaklar:** `real` (uygulama veri tabanı; varsayılan son 30 gün) ve `demo` (ayrı `analitik-demo.sqlite`, Ders 11 şemasıyla 800 müşteri, 2.500 kiralama; seed 20261207). Demo, uygulama tablolarına tek satır yazmaz, üretimde kapalıdır ve ekranda "Sentetik veri" uyarısıyla etiketlenir. Yeniden üretme: `npm run analytics:demo`.
- **Tek hesaplama katmanı** (`server/lib/analitik.js`): iki kaynak önce aynı olgu biçimine çevrilir, sonra aynı kodla hesaplanır. KPI saklanmaz; her istekte hesaplanır.
- **Kurallar:**
  - Geçerli kiralama: tamamlanmış ve net kiralama tutarı > 0. Tam iade ve iptal hariç. **Kısmi iade** netten düşülür, kiralama geçerli kalır; komisyon da kalan net üzerinden hesaplanır.
  - Net platform geliri = komisyon. Depozito ve net kiralama hacmi ayrı gösterilir.
  - Aktif müşteri: dönemde geçerli kiralaması olan benzersiz kiracı. Yeni: ilk geçerli kiralaması dönemde olan. Pasiflik riski: son geçerli kiralamasının üzerinden 90 gün geçmiş.
  - Önceki dönem aynı uzunluktadır; veri kapsamının dışına taşarsa karşılaştırma gösterilmez. Payda 0 ise değer "Hesaplanamaz" olur (gerçek sıfır 0 yazılır).
- **8 KPI:** net platform geliri, geçerli kiralama, aktif müşteri, yeni müşteri, ortalama kiralama tutarı, tekrar kiralama oranı, açık destek talebi, ortalama çözüm süresi. Açık talep ve çözüm süresinde artış kötü yönde renklenir.
- **5 grafik:** aylık net gelir (çizgi), aylık geçerli kiralama (sütun), kategoriye göre gelir (yatay çubuk), aylık yeni/tekrar kiracı (gruplu sütun), en çok gelir getiren 5 ilan. Her grafiğin tablo görünümü var; ay ve kategori çubukları klavyeyle seçilip ayrıntı listesine iner.
- **Ayrıntı listesi** anonimdir: kiralama no, tarih, kategori, kanal, net, komisyon. Kişi adı, e-posta ya da kimlik yoktur.
- **Veri kalitesi:** demo için 18 denetim (yinelenen kimlik, yetim satır, tarih sırası, komisyon yuvarlama, izin/kanal tutarlılığı vb.) aynı ekranda.

## 5. Erişilebilirlik ve performans

- Gezinme `nav` + bağlantılar; her bölüm başlığı odak alır. Ayrıntılar tek `<dialog>` içinde açılır; kapanınca odak açan düğmeye döner.
- Tablolar kendi kabında yatay kayar (odaklanabilir `region`), ilk hücre satır başlığıdır. Filtreler etiketli; sayfalama düğmeleri toplamı yazar.
- Formlar alan altında hata, ilk hatalı alana odak, `role="status"` sonucu.
- Grafikler: 2 seri için lejant, seçici etiketler, her grafikte tablo görünümü, `forced-colors` ve `prefers-reduced-motion` desteği.
- Liste ve analitik istekleri sayfalıdır (20 satır); yeniden yüklemede eski çerçeve soluklaşır, yer değiştirmez (CLS 0).
