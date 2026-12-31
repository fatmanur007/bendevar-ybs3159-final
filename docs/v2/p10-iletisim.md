# P10 — Mesajlar, bildirimler, güven, değerlendirmeler ve destek

Durum: yerel geliştirme. E-posta yalnız yerel geliştirme kutusuna yazılır; SMS yok. Kimlik belgesi toplanmaz. Yasaklı eşya politikası ve güven kuralları **taslaktır, hukuk incelemesinden geçmedi**. BendeVar sigorta, garanti ya da hasar güvencesi sunmaz.

## 1. Kullanıcı kararları

| Konu | Karar |
|---|---|
| Mesajlaşma ne zaman açılır | **Talepten sonra.** Konuşma yalnız bir kiralama talebiyle açılır; ilan sayfasından talep göndermeden yazılamaz. |
| İletişim bilgisi | **Kesinleşene dek gizle.** Kiralama `confirmed`, `in_progress` ya da `completed` değilse mesajdaki telefon, e-posta ve IBAN sunucuda `[telefon gizlendi]` gibi yer tutucuya çevrilir. Asıl metin saklanmaz. |
| Değerlendirme | **Hemen yayımla.** Gönderilen değerlendirme o an görünür; kör (iki taraf yazınca açılan) düzen yok. |
| Mesajda fotoğraf | **Evet, güvenli hatla.** İlan fotoğraflarının hattı: yeniden kodlama (webp), EXIF/konum silme, boyut sınırı. |

## 2. Mesajlaşma

- **Konuşma = kiralama.** Her kiralamanın en çok bir konuşması vardır (`conversations.rental_id` UNIQUE). Taraflar kiracı ve eşya sahibidir; başka kimse okuyamaz. Taraf olmayan herkes, personel dahil, **404** alır. Personel konuşmanın tamamını görmez; yalnız bildirilen tek mesaj şikâyet kuyruğunda görünür.
- **Yazılabilir durumlar:** `pending`, `approved`, `confirmed`, `in_progress`. Kapanan kiralamada (tamamlandı, iptal, ret, süre dolumu, geri çekme) konuşma kapanıştan sonra **14 gün** daha yazılabilir, sonra yalnız okunur.
- **Metin:** 1–2000 karakter. Sunucu NFC'ye çevirir, satır sonlarını düzeltir, denetim ve yön (bidi) karakterlerini siler, en çok bir boş satır bırakır. Ön yüz yalnız `textContent` ile yazar, HTML hiçbir zaman yorumlanmaz.
- **Gizleme kuralları** (`server/lib/iletisim.js` › `iletisimGizle`):
  - IBAN `TR` + 24 rakam (boşluk, nokta, tire arada olabilir);
  - e-posta (`(at)` yazımı dahil);
  - 10–13 rakamlık diziler (telefon).

  Gizlenen mesajda `redacted: true` olur; balonda "İletişim bilgisi gizlendi" yazar.
- **Spam ve sınırlar:**
  - dakikada 20 mesaj;
  - günde 200 mesaj (kişi başına, tüm konuşmalar);
  - aynı metin aynı konuşmaya 10 dakika içinde ikinci kez gönderilemez (409 `DUPLICATE_MESSAGE`);
  - `clientKey` tekrarında aynı mesaj döner (`replay: true`); aynı anahtar başka metinle 409 `IDEMPOTENCY_CONFLICT`.
- **Fotoğraf:**
  - konuşma başına günde 10, dakikada 10;
  - 10 MB'a kadar JPEG/PNG/WebP;
  - yeniden kodlanır ve konum bilgisi silinir;
  - yalnız iki tarafa `no-store` ile sunulur. `/api/images/` herkese açık yolundan erişilemez.
- **Okundu:** kişi başına son okunan mesaj (`conversation_reads`). Konuşma açılınca okundu sayılır; o konuşmanın `message.new` bildirimleri de okundu işaretlenir.
- **Canlılık:** sayfa görünürken 10 saniyede bir `?after=` sorgusu yapılır; WebSocket yok. Eski mesajlar `?before=` ile yüklenir.
- **Erişilebilirlik:**
  - mesaj listesi `ol`, gün ayırıcıları liste öğesi;
  - yeni mesaj sayısı `role="status"` ile duyurulur;
  - Ctrl+Enter gönderir;
  - dar ekranda liste ve akış ayrı görünümdür, "Konuşmalar" bağlantısıyla geri dönülür.

## 3. Engelleme

- Engel iki yönlüdür: engelleyen ve engellenen o kişiyle hiçbir konuşmaya yazamaz (veri tabanı tetikleyicisi `messages_not_blocked`). Engellenen kişi engelleyenin ilanlarına yeni talep gönderemez (403 `BLOCKED`).
- Süren kiralamalar kendiliğinden iptal olmaz; iptal kuralları aynen geçerlidir. Teslim için destek talebi açılabilir.
- Engellenen kişiye engellendiği söylenmez; ona "Bu kişiye mesaj yazılamıyor" görünür.
- Liste ve kaldırma: Hesabım › Ayarlar › Engellediklerim (`GET/DELETE /api/me/blocks`).

## 4. Şikâyet ve moderasyon

- **Hedefler:** kişi (kiralama bağlamında), mesaj, değerlendirme. İlan bildirimi P06'daki `listing_reports` ile sürer.
- **Nedenler:** `spam`, `harassment`, `scam`, `off_platform_payment`, `unsafe`, `fake_review`, `other`. "Diğer" seçilince en az 10 karakter açıklama gerekir; açıklama en çok 1000 karakterdir.
- **Sınırlar:** saatte 10 şikâyet. Aynı hedefe açık şikâyet varken ikincisi aynı kaydı döner ("Bunu zaten bildirmiştin").
- **Gizlilik:** bildiren kişi, bildirilen kişiye hiçbir zaman gösterilmez. Kişi bildirimi yalnız iki tarafın olduğu bir kiralama üzerinden yapılabilir.
- **Ekip kuyruğu** (`yonetim.html#sikayetler`, admin ve ops):
  - durumlar `open` → `reviewing` → `resolved` / `dismissed`;
  - içerik gizleme yalnız `resolved` ile ve karar notuyla (3–1000 karakter) yapılır;
  - gizlenen mesaj ya da değerlendirme silinmez, iki tarafa "gizlendi" olarak görünür;
  - değerlendirme yazarına `review.hidden` bildirimi ve not gider;
  - bildirene `report.closed` bildirimi gider (sonuç ayrıntısı paylaşılmaz).
- **Kapsam dışı (P11):** kullanıcı askıya alma, ilanı yayından kaldırma ve sahibine gerekçe, denetim kaydı ekranı.

## 5. Değerlendirmeler

- **Kim yazabilir:** yalnız `completed` olan ve gerçekten ödenmiş (`payment_waived = 0`, `payment_status` `paid` ya da `partially_refunded`) kiralamanın iki tarafı. Kiracı sahibi ve eşyayı (`renter_to_owner`), sahip kiracıyı (`owner_to_renter`) değerlendirir. Taraf başına bir değerlendirme (UNIQUE). Bunlar veri tabanı tetikleyicisiyle de korunur; kimse kendi ilanına değerlendirme yazamaz.
- **Süre:** gerçek iade anından (`return_actual_at`) sonra **30 gün**.
- **İçerik:**
  - puan 1–5;
  - yorum isteğe bağlı, 10–1000 karakter;
  - telefon, e-posta ve IBAN her durumda gizlenir.
- **Düzenleme ve kaldırma:**
  - yazıldıktan sonraki **48 saat** içinde düzenlenebilir (`edited_at`, "düzenlendi" işareti);
  - istendiğinde kaldırılabilir (yumuşak silme), kaldırılan değerlendirme yeniden yazılamaz;
  - ekip gizlediyse düzenlenemez.
- **Gösterim:**
  - ilan sayfasında yalnız kiracı → sahip değerlendirmeleri, yazarın adının ilk kelimesiyle;
  - gizlenen ve kaldırılan değerlendirmeler ortalamaya ve sayıya girmez.

  Demo değerlendirmeler "Sentetik" etiketini korur. Uydurma puan yok.
- **Bildirme:** ilan sayfasındaki her değerlendirmede "Bildir" vardır (giriş gerekir, nedenler: gerçek olmayan değerlendirme, hakaret, spam, diğer).

## 6. Destek merkezi

- **Sayfa:** `destek.html` (giriş gerekir). Talep yalnız sahibine ve ekibe (admin, ops) görünür. Ekip yanıtları kullanıcıya "BendeVar destek" adıyla görünür; personel adı paylaşılmaz.
- **Kategoriler:** hesap, ilan, kiralama, ödeme ve iade, hasar ve kesinti, güvenlik, diğer.
- **İlgili kiralama:** isteğe bağlı; yalnız tarafı olunan kiralama seçilebilir (tetikleyici `support_tickets_rental_party`). Ekip kiralamanın durumunu görür, konuşmayı görmez.
- **Öncelik:** sunucuda belirlenir, kullanıcıdan alınmaz.
  - güvenlik → `urgent`;
  - kiralamalı ödeme ve hasar → `high`;
  - diğerleri → `normal`.

  Ekip değiştirebilir.
- **İlk yanıt hedefi (iç sıralama içindir, kullanıcıya söz olarak gösterilmez):** acil 4 sa, yüksek 24 sa, normal 48 sa, düşük 72 sa. Kuyruk önce önceliğe, sonra hedefe göre sıralanır; hedefi geçen talep "Hedef geçti" olarak işaretlenir.
- **Durumlar:** `open` → `in_progress` / `waiting_user` → `resolved` → `closed`.
  - Ekip yanıtında varsayılan durum `waiting_user`; kullanıcı yanıtı talebi yeniden `open` yapar.
  - `resolved` olan talep 7 gün içinde yanıtla ya da "Yeniden aç" ile açılır; 7 gün sonra kendiliğinden `closed` olur.
  - Kapanan talebe yazılamaz (`TICKET_CLOSED`).
  - Geçersiz geçiş 409 `INVALID_TRANSITION` döner (tetikleyici `support_tickets_status_transition`).
- **Çözüm süresi:** `first_response_at`, `resolved_at` ve `closed_at` saklanır.
- **Kanıt:** talep başına en çok 10 fotoğraf, aynı güvenli hattan geçer; yalnız talep sahibi ve ekip görür.
- **Sınırlar:**
  - saatte 5 yeni talep;
  - en çok 5 açık talep (`TOO_MANY_OPEN`);
  - konu 5–120, açıklama 20–4000, yanıt 1–4000 karakter.
- **Acil durum:** sayfanın başında "Hayati tehlike ya da suç varsa önce 112'yi ara" notu vardır. Destek bir acil yardım hattı değildir.
- **İletişim formu:** `iletisim.html` formu hâlâ gönderim yapmaz; hesabı olanlar `destek.html`'e yönlendirilir.

## 7. Bildirimler

Hepsi uygulama içidir: `notifications`, UNIQUE (`user_id`, `dedupe_key`), `INSERT OR IGNORE`. Aynı olay iki kez bildirim üretmez.

| Tür | Kime | Tekrarsızlık anahtarı |
|---|---|---|
| `message.new` | Alıcı | `conversation:<id>:unread:<ilk okunmamış mesaj>`: okunmamış seri başına bir bildirim |
| `rental.handover_soon` / `rental.return_soon` | İki taraf | `rental:<id>:handover_soon` (sahip için `…-owner`): teslim/iade günü bugün ya da yarınsa bir kez |
| `review.received` | Değerlendirilen | `review:<id>:received` |
| `review.hidden` | Değerlendirme yazarı | `review:<id>:hidden` |
| `support.replied` / `support.resolved` | Talep sahibi | `support:<id>:reply:<mesaj>` / `support:<id>:resolved:<…>` |
| `report.closed` | Bildiren | `report:<id>:closed` / `listing_report:<id>:closed` |

P08 ve P09'un talep, onay, ret, ödeme, teslim, iade, geç iade ve depozito bildirimleri aynen sürer. Hesabım › Bildirimler'de her türün Türkçe metni ve doğru sayfaya bağlantısı vardır.

**E-posta (yalnız yerel geliştirme kutusu):**
- Dakikalık iş (`bildirimEpostalari`) son 30 dakikanın bildirimlerini gönderir; daha eskiler `skipped` olur.
- Gönderilen türler: mesaj, değerlendirme, kiralama durumu, hatırlatma ve destek.
- Her tür kullanıcının ilgili tercihine bağlıdır: "Yeni mesajlar", "Kiralama talepleri ve durum değişiklikleri" ya da "Teslim ve iade hatırlatmaları".
- E-posta yalnız etkin hesabın doğrulanmış adresine gider.
- **Gövdede mesaj, değerlendirme ya da talep metni yoktur;** yalnız BendeVar'daki sayfanın bağlantısı vardır.
- `notifications.email_state`: `dev_outbox`, `skipped` ya da `no_provider` (üretimde sağlayıcı yok).
- **SMS yok.**

## 8. Güven ve güvenlik sayfası (`guven.html`)

Herkese açık rehber. Bölümler:
- güvenli teslim (beş adım);
- ödeme ve iletişim (`#iletisim`);
- yasaklı ve kısıtlı eşyalar (**politika taslağı**);
- bildirme ve engelleme;
- değerlendirme kuralları;
- hasar, kesinti ve uyuşmazlık;
- hesap doğrulama: yalnız e-posta doğrulanır; kimlik belgesi toplanmaz ve "doğrulanmış kişi" rozeti yoktur.

Sayfanın başında ve hasar bölümünde sigorta ve garanti olmadığı açıkça yazar. Alt bilgideki "Güvenli kiralama" bağlantısı "Güven ve güvenlik" oldu; Yardım grubuna "Destek" eklendi.

## 9. Güvenlik ve kişisel veri

- **Erişim:**
  - konuşma, mesaj fotoğrafı, talep ve talep eki uçlarında taraf olmayan 404 alır;
  - ekip uçları `requireRoles("admin","ops")` ile korunur (diğer roller 403);
  - pazarlama rolü destek ve şikâyet verisi görmez.
- **XSS:**
  - sunucu metni temizler ama HTML'den kaçış yapmaz, metin olduğu gibi saklanır;
  - ön yüz hiçbir yerde `innerHTML` kullanmaz;
  - test mesajı `<img src=x onerror=alert(1)>` düz metin olarak göründü;
  - CSP değişmedi.
- **Kişisel veri:**
  - konuşma listesinde ve mesajlarda karşı tarafın yalnız adının ilk kelimesi görünür;
  - e-posta, telefon ve adres dönmez;
  - destek kuyruğunda kullanıcı e-postası gösterilmez.
- **Değiştirilemezlik:** mesaj içeriği düzenlenemez (`messages_immutable`). Gizleme ayrı sütunlarla yapılır. Değerlendirmenin kimlik sütunları değiştirilemez.
- **Göç 0009:** hiç kullanılmamış 0004 iletişim tablolarını (`conversations`, `conversation_participants`, `messages`, `reviews`, `support_tickets`, `support_ticket_messages`) yeniden kurar. Ekler:
  - `conversation_reads`, `user_blocks`, `reports`;
  - `notifications.email_state` sütunu.

  Geri alma 0004 tanımlarını birebir kurar. Diskteki mesaj ve destek fotoğrafları geri almada silinmez.

## 10. Doğrulanmayanlar ve açık kararlar

- Gerçek e-posta ve SMS sağlayıcısı, gönderim izni metinleri ve abonelikten çıkma bağlantısı (sağlayıcı seçimi ve hukuki metin onayı gerekir).
- Yasaklı eşya listesi, değerlendirme kuralları ve 14/30 gün, 48 saat, 7 gün gibi süreler **iş kararı varsayımıdır**; hukuk ve işletme onayı gerekir.
- Gizleme kuralı sayı dizilerini telefon sayar. Bu, 10+ haneli sipariş/seri numaralarını da gizleyebilir (bilinçli olarak temkinli). Yazıyla yazılmış numaralar ("sıfır beş yüz…") yakalanmaz.
- Kötü niyetli içerik için otomatik filtre (küfür, bağlantı, dolandırıcılık kalıpları) yok; bildirim ve ekip kararına dayanır.
- Gerçek zamanlı ileti (WebSocket/SSE) yok; 10 sn yoklama.
- Ekip için kullanıcı askıya alma, ilan kaldırma ve uyuşmazlık kararı P11'de.
- Ekran okuyucuyla, gerçek telefonda, Firefox ve Safari'de deneme yapılmadı.
