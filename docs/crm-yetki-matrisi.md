# CRM çalışma alanları ve yetki matrisi

Tek CRM, üç çalışma alanı. Kuralların tek kaynağı `backend/lib/crm-yetki.js`; CRM içindeki canlı tablo: Sistem yönetimi › Rol ve erişim. Kural değişirse bu belge de güncellenir.

| | Yönetici | Pazarlama uzmanı | Operasyon uzmanı |
| --- | --- | --- | --- |
| Adres (girişten sonra açılır) | `/crm/yonetici` | `/crm/pazarlama` | `/crm/operasyon` |
| Ana ekranın sorusu | Karar ve risk nerede? | Hangi müşteri grubu, hangi fırsat? | Şimdi hangi iş? |
| Özet, asistan | Var | Var | Var |
| CRM panosu (`/crm/`), klasik yönetim ekranı | Var | Yok | Yok |
| Finans, mutabakat, hak ediş | Var | Yok | Yok |
| Müşteri ve kiralama kayıtları, ilanlar, parça kontrolü | Var | Yok | Var |
| Görevler, takvim, destek, şikâyet, uyuşmazlık | Var | Yok | Var |
| RFM, kohort, segment, pasifleşme | Var | Var (kişi listesi yok) | Yok |
| Kampanya | Görür | Görür ve düzenler | Yok |
| Ekip yetkileri, sistem, denetim kaydı | Var | Yok | Yok |

## İşlemler

| İşlem | Yönetici | Pazarlama | Operasyon |
| --- | --- | --- | --- |
| Uyuşmazlıkta çözüm önerisi hazırlamak | Var | Yok | Var |
| Öneriyi gerekçeyle geri göndermek | Var | Yok | Yok |
| Son karar, depozito kesintisi | Var | Yok | Yok |
| Ödemesi alınmış kiralamayı iptal etmek (iade doğurur) | Var | Yok | Yok |
| Müşteri CSV'sinde e-posta | Var | Yok | Yok |
| Çalışana yetki vermek ve kaldırmak | Var | Yok | Yok |

## Yanıttan çıkarılan alanlar

Süzgeç yanıt gönderilmeden önce sunucuda çalışır (`alanSuz`, `backend/app.js`). Alan ekranda gizlenmez, yanıtta hiç yoktur.

- Operasyon ve pazarlama: komisyon, sahibin payı, hak ediş, defter, mutabakat.
- Yalnız operasyon: net hacim, net harcama, ortalama kiralama tutarı. Kiralama ücreti, depozito ve kesinti teklifi iş için görünür.
- Yalnız pazarlama: depozito, açık talep sayısı, yanıt ve çözüm süreleri, talep durumu.

## Uçlar

| Uç | Rol |
| --- | --- |
| `GET /api/crm/workspace/executive` | yönetici |
| `GET /api/crm/workspace/marketing` | yönetici, pazarlama |
| `GET /api/crm/workspace/operations` | yönetici, operasyon |
| `GET /api/crm/disputes`, `GET /api/crm/disputes/:id/review` | yönetici, operasyon |
| `GET /api/crm/disputes/:id/photos/:anahtar` (yalnız açık uyuşmazlık) | yönetici, operasyon |
| `POST /api/crm/disputes/:id/proposal` | yönetici, operasyon |
| `POST /api/crm/disputes/:id/return` | yönetici |
| `POST /api/admin/disputes/:id/decision` (değişmedi) | yönetici |

## Hasar akışı

1. Hasarlı iade bildirilir; operasyonda "Uyuşmazlık incelemesi" görevi açılır.
2. Kesinti teklifi varsa önce kiracının yanıtı beklenir. Ret gelirse operasyon beyanları inceler.
3. Operasyon tutar ve gerekçe gönderir (`dispute.proposed`). Para hareketi olmaz.
4. Yönetici finansal bilgiyle dosyayı görür; karar verir ya da geri gönderir (`dispute.returned`).
5. Karar mevcut depozito altyapısını çalıştırır ve denetim kaydına geçer (`dispute.decided`).
6. Dosya açıkken iki taraf da kampanya kitlesinden çıkar. Pazarlama yalnız sayıyı görür, kişiyi ve nedeni görmez.

Kanıt fotoğrafları operasyon ve yöneticiye yalnız uyuşmazlık açıkken görünür; `kiralama.html` bunu kullanıcıya yazar. Uyuşmazlık yokken ve karardan sonra ekip yalnız sayıyı, aşamayı ve zamanı görür. Bakan kişi denetim kaydına geçer (`dispute.photos_viewed`).

## Kuponlu kampanyalar

| İş | Yönetici | Pazarlama | Operasyon |
| --- | --- | --- | --- |
| Oluşturma, düzenleme, çoğaltma, onaya gönderme | hayır | evet | hayır |
| Onaylama, gerekçeli reddetme, bütçe ve kullanım sınırı, duraklatma | evet | hayır | hayır |
| Sonuçları görme | evet | evet (yalnız sayılar) | hayır |
| Kupon sorgulama, kiralamadaki indirimi görme | evet | hayır | evet |

Yetki `backend/lib/crm-yetki.js` ve `backend/routes/kampanya.js` içinde her istekte denetlenir. Aşamalar: Taslak, Onay bekliyor, Planlandı, Aktif, Tamamlandı; ayrıca Reddedildi, Duraklatıldı, Arşivlendi.

İndirimi BendeVar'ın pazarlama bütçesi karşılar; eşya sahibinin payı ve depozito değişmez. Bir müşteri bir kampanyadan bir kupon, bir kiralamada bir kupon kullanır. Tam iadede kupon hakkı geri döner, geç iptalde karttan ve kupondan aynı oranda geri alınır. Kampanya e-postası yalnız önizlenir, gönderilmez.

## Asistan

Her rolün araç listesi ayrıdır (`ai-app/src/araclar.js` › `ROL_ARACLARI`). Kapalı araç istenirse veri okunmaz. Araçlar aynı uçları kişinin kendi oturumuyla çağırır, bu yüzden alan süzgeci asistanda da geçerlidir.
