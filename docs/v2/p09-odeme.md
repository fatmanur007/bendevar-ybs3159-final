# P09 — Ödeme, komisyon, depozito, iade ve hak ediş (TEST simülasyonu)

Durum: **yalnız TEST simülasyonu.** Gerçek ödeme kuruluşu hesabı, canlı anahtar, gerçek tahsilat ve gerçek aktarım yok. Bunların hepsi kullanıcının açık onayını bekler.

## 1. Entegrasyon türü

| | Bu aşamada | Gerçek kuruluşa geçişte |
|---|---|---|
| Sağlayıcı | `simulation` (yerel adaptör, `server/lib/odeme-simulasyon.js`) | Seçim kullanıcı onayına bağlı. Araştırılan tek aday: iyzico pazaryeri |
| Ödeme formu | Barındırılan sayfa: `odeme-test.html?token=…` (kart alanı yok, yalnız TEST sonucu seçilir) | Kuruluşun barındırılan ödeme formu (iyzico Checkout Form). Kart ve 3D Secure kuruluşun sayfasında |
| Sonucun kaynağı | Sunucudan sağlayıcıya sorgu (`sorgula`) | Sunucudan kuruluşa sorgu (iyzico: Checkout Form sonucu sorgulama) |
| Bildirim | İmzalı webhook: `x-bendevar-sim-signature: t=<ms>,v1=<HMAC-SHA256(gizli, "t.ham_gövde")>`, 5 dk tolerans | iyzico webhook, `X-IYZ-SIGNATURE-V3` imzası (**doğrulanmadı**) |
| Depozito | Ön provizyon (bloke), en çok 25 gün | iyzico ön provizyon + provizyon kapama (**pazaryeriyle birlikte kullanımı doğrulanmadı**) |
| Hak ediş | Alt üye anahtarı + onay (simülasyonda onay = aktarıldı) | Pazaryeri alt üye + kalem bazında onay; aktarımı kuruluş yapar |

Ön yüz ve iş kuralları sağlayıcıdan bağımsızdır. Gerçek kuruluş, `simulasyonSaglayici` ile aynı yöntemleri (`altUye`, `odemeOturumu`, `sorgula`, `oturumuKapat`, `iadeEt`, `blokeTahsil`, `blokeCoz`, `onayla`, `mutabakat`, `webhookDogrula`) sunan yeni bir adaptörle eklenir.

## 2. Araştırma özeti (salt okunur, resmî belgeler)

Yalnız iyzico'nun resmî geliştirici belgeleri ve yardım merkezi okundu. Başka kuruluş araştırılmadı; bu bir seçim değil, öneri de değil.

- Pazaryeri modeli: eşya sahibi "alt üye iş yeri" olarak kaydedilir. Ödemede her kalem için alt üyeye düşecek tutar (`subMerchantPrice`) verilir. Kuruluş, platform "onay" verene dek aktarımı bekletir. Kaynaklar:
  - https://docs.iyzico.com/urunler/pazaryeri
  - https://docs.iyzico.com/urunler/pazaryeri/pazaryeri-entegrasyonu
  - https://docs.iyzico.com/urunler/pazaryeri/pazaryeri-entegrasyonu/alt-uye-olusturma
  - https://docs.iyzico.com/urunler/pazaryeri/pazaryeri-entegrasyonu/pazaryeri-odemesi
  - https://docs.iyzico.com/urunler/pazaryeri/pazaryeri-entegrasyonu/onay
- Barındırılan ödeme formu: kart bilgisi kuruluşun sayfasında girilir. Sonucu tarayıcıdan gelen değil, token ile sunucudan yapılan sorgu belirler:
  - https://docs.iyzico.com/on-hazirliklar/api-reference-beta/odeme-metotlari/iyzico-odeme-formu-cf
- Ön provizyon ve provizyon kapama (depozito blokesi, kısmi tahsil):
  - https://docs.iyzico.com/odeme-metotlari/on-provizyon
  - https://docs.iyzico.com/odeme-metotlari/on-provizyon/on-provizyon-entegrasyonu/provizyon-kapama
- İptal ve iade:
  - https://docs.iyzico.com/ek-servisler/iptal-ve-iade
- Webhook ve imza doğrulama:
  - https://docs.iyzico.com/ek-servisler/webhook
  - https://docs.iyzico.com/ek-servisler/imza-yanitinin-dogrulanmasi
- Test ortamı, sınırlar ve hata kodları:
  - https://docs.iyzico.com/on-hazirliklar/test-ve-dogrulama
  - https://docs.iyzico.com/on-hazirliklar/limitler
  - https://docs.iyzico.com/ek-bilgiler/hata-kodlari

Bu proje dışarıya hiçbir istek göndermedi. iyzico sandbox'ına bağlanılmadı, hesap açılmadı.

## 3. Kullanıcı kararları (2026-12-10)

| Konu | Karar |
|---|---|
| Depozito | **Ön provizyon (bloke)**, çekilmez. En çok 25 gün. Uzun ya da ileri tarihli kiralamada teslimden önce ayrı adımda alınır. |
| Geç iptal | Ücretsiz iptal süresinden (alıştan 24 sa önce) sonra kiracı iptali **%50 iade**. Sahip ve sistem iptali her zaman tam iade. |
| Hasar kesintisi | **İki taraf anlaşırsa.** Sahip önerir; kiracı kabul ederse kısmi tahsil yapılır. Ret ya da yanıtsızlıkta personel kararı beklenir (P11). Otomatik kesinti yok. |
| Hak ediş | Sahip payı (%88) iadeden **48 saat sonra**, açık uyuşmazlık yoksa serbest bırakılır; varsa tutulur. |

## 4. Para modeli

- Bütün tutarlar **tam sayı kuruş**, para birimi TRY. Fiyat anlık görüntüsü talep anında `rentals` satırına yazılır (P06). Ödeme başlatılırken istemcinin beklediği tutar (`expectedChargeKurus`, `expectedDepositKurus`) sunucudaki değerle karşılaştırılır; fark varsa 409 `PRICE_CHANGED`.
- **Komisyon** %12 (`COMMISSION_RATE_BP=1200`, demo kuralı): `komisyon = floor((tutar × bp + 5000) / 10000)`, yani yarım kuruş yukarı. Sahip payı = tahsilat − komisyon. Kiracı yalnız kira toplamını öder.
- **Komisyon KDV'si** (`COMMISSION_VAT_BP=2000`): komisyonun **içinden** ayrı defter kaydı. `kdv = k − round(k × 10000 / (10000 + bp))`. **Varsayım; muhasebeci onayı gerekir.**
- **Kuruluş ücreti** (simülasyon: %2,5 + 0,25 TL) ayrı kayıttır ve platformun komisyonundan karşılanır (varsayım). İadede ücret geri gelmez (varsayım).
- **Depozito** kira bedelinin parçası değildir: ayrı tablo (`deposits`), ayrı defter kayıtları. Yalnız bloke edilir. Kabul edilen kesinti komisyonsuz olarak sahibe gider (varsayım). "Escrow" ya da "güvence altında" gibi pazarlama dili kullanılmaz.
- **Defter** (`ledger_entries`): değiştirilemez ve silinemez (tetikleyici). Kayıt türleri:
  - tahsilat: `rent_charged`, `commission`, `commission_vat`, `owner_share`, `provider_fee`;
  - iade: `refund`, `commission_reversal`, `owner_share_reversal`;
  - depozito: `deposit_held`, `deposit_released`, `deposit_captured`, `deposit_expired`;
  - aktarım: `payout_released`, `payout_paid`.

  Her kaydın `entry_key` değeri benzersizdir; bu yüzden aynı olay iki kez yazılamaz.
- **İade, kuruluş ücreti, vergi ve hak ediş ayrı kayıtlardır**: `refunds`, `ledger_entries` (`provider_fee`, `commission_vat`), `payouts`.

## 5. Akışlar

### 5.1 Ödeme (kira bedeli + gerekiyorsa bloke)
1. Kiracı onaylanmış kiralamada `odeme.html?kiralama=N` sayfasını açar. Sayfa şunları gösterir: tarihler, ilan, döküm (günlük × gün, indirim, hizmet bedeli, toplam), depozito ve ne zaman alınacağı, iptal ve iade koşulları, hold geri sayımı, TEST notu.
2. "Güvenli ödeme sayfasına git (TEST)" düğmesi `POST /api/rentals/:id/payment/checkout` çağırır (`idempotencyKey`, beklenen tutarlar). Sunucu:
   - önce açık denemeleri sağlayıcıyla eşitler;
   - eskileri kapatır (`SUPERSEDED`);
   - bir ödeme niyeti açar: `conversation_id`, 30 dk ömür, komisyon ve sahip payı anlık görüntüsü;
   - sağlayıcıda oturum açar.

   Aynı anahtar aynı niyeti döner. Başka kiralamada kullanılan anahtar 409 `IDEMPOTENCY_CONFLICT` alır.
3. Kiracı sağlayıcının sayfasında sonucu seçer. Sağlayıcı dönüş adresine (`odeme.html?…&donus=1`) yönlendirir ve imzalı webhook gönderir.
4. **Dönüş tek başına başarı değildir.** Sayfa `POST …/payment/verify` çağırır, sunucu sağlayıcıya kendisi sorar. Webhook da aynı sorguyu tetikler. Hangisi önce gelirse uygular; ikincisi değişiklik yapmaz.
5. Sonucun uygulanması tek işlemde yapılır:
   - konuşma kimliği, token, tutar, bloke tutarı ve para birimi eşleşmeli; eşleşmezse `mismatch` kaydedilir ve hiçbir şey kabul edilmez;
   - defter kayıtları yazılır;
   - hold hâlâ canlıysa ve kabul edilmiş başka ödeme yoksa ödeme **kabul edilir**: kiralama `confirmed`, depozito satırı, `pending` hak ediş, çakışan bekleyen talepler reddedilir, bildirimler gönderilir;
   - aksi hâlde ödeme kaydedilir ve **tamamı iade edilir** (`late_payment` ya da `duplicate`), blokesi çözülür.
6. Veri tabanı ayrıca iki kural uygular:
   - kiralama başına tek kabul edilmiş ödeme (kısmi benzersiz dizin);
   - `approved → confirmed` geçişi yalnız `payment_status = 'paid'` iken (tetikleyici).

### 5.2 Başarısızlık, yeniden deneme, zaman aşımı
- Kart reddi, 3DS hatası ya da bloke reddi: deneme `failed`, kiralama değişmez, günler tutulmaya devam eder. Ekran Türkçe nedeni gösterir ve yeniden denemeye izin verir.
- Banka yanıtı gecikirse deneme `processing` olur. Sayfa 4 sn arayla (en çok ~2 dk) sunucuya sorar; zamanlayıcı işi de her dakika eşitler. Sayfa kapansa da sonuç işlenir.
- 30 dk içinde tamamlanmayan oturum `expired` olur. Hold biterse (12 sa) kiralama `expired` olur. Sonradan gelen başarılı ödeme kabul edilmez: tamamı iade edilir, bloke çözülür, kiracıya bildirim gider.

### 5.3 İptal ve iade
| Kim / ne zaman | İade | Kayıt |
|---|---|---|
| Kiracı, ücretsiz süre içinde | Tamamı | `renter_cancel` |
| Kiracı, ücretsiz süreden sonra | %50 | `renter_cancel_late`, kiralama `partially_refunded` |
| Eşya sahibi | Tamamı | `owner_cancel` |
| Sistem (teslim gerçekleşmedi) | Tamamı | `system_cancel` |
| Geç gelen ödeme / mükerrer ödeme | Tamamı | `late_payment` / `duplicate` |

İptal kararı ve iade kaydı tek işlemde yazılır. Kuruluşa iade çağrısı işlemin **dışında**, iade anahtarıyla tekrar güvenli olarak yapılır. Başarısız iade en çok 5 kez yeniden denenir. Geç iptalde kalan tutarın komisyonu ve sahip payı yeniden hesaplanır (geri kayıtlarla); hak ediş kalan paya göre güncellenir ve teslim olmadığı için hemen aktarılır (TEST). İptalde bloke her zaman çözülür.

### 5.4 Depozito blokesi
- Bloke en çok 25 gün sürer ve iade gününün sonu + 48 saati kapsamalıdır. Bloke ödemeyle birlikte alınamıyorsa (`depozitoAcilisMs` > şimdi) kipi `before_handover` olur: kiracı ödemeyi yapar ama bloke ayrı bir adımda alınır (`odeme.html?kiralama=N&amac=depozito`, tahsilat 0). Bu adım açılış tarihinden önce çağrılırsa 409 `TOO_EARLY` döner.
- Depozitolu kiralamada bloke alınmadan teslim onaylanamaz: eylem listesinden çıkar ve sunucu 409 `DEPOSIT_REQUIRED` döner. P08'den kalan `payment_waived` kayıtları bu kuralın dışındadır.
- Sorunsuz iade: iadeden 48 saat sonra bloke çözülür.
- Bloke süresi dolarsa kuruluş kaldırır (`expired`); iki tarafa bildirim gider.

### 5.5 Hasar kesintisi (iki taraf anlaşırsa)
1. Sahip, iade aşamasında ve kendi açık hasar bildirimi varken `POST …/deposit-claim` ile kesinti önerir: tutar 1 TL ile depozito arası, gerekçe 10–500 karakter. Teklif başına tek kayıt.
2. Kiracı 48 saat içinde yanıtlar (`POST …/deposit-claim/respond`):
   - **kabul:** kısmi tahsil yapılır, kalan bloke çözülür, uyuşmazlık `resolved` olur, tutar hak edişe eklenir;
   - **ret:** uyuşmazlık açık kalır; bloke ve hak ediş tutulur.
3. Yanıt yoksa teklif `expired` olur ve personel kararı beklenir (P11). Otomatik kesinti hiçbir durumda yoktur.
4. Teklif yanıt beklerken bağlı hasar bildirimi geri çekilemez.

### 5.6 Hak ediş
- Hak ediş durumları: `pending`, `on_hold` (açık uyuşmazlık ya da teklif), `released`, `paid` ve `cancelled`.
- İade tamamlandıktan 48 saat sonra açık uyuşmazlık yoksa hak ediş serbest bırakılır, kuruluşa onay verilir ve simülasyonda hemen `paid` olur. Uyuşmazlık açıkken `released` ya da `paid` geçişini tetikleyici engeller.
- Panelde gruplar:
  - Onay ya da ödeme bekleyen (tahmini);
  - Ödemesi alındı, kiralama sürüyor;
  - İade sonrası 48 saat;
  - Uyuşmazlık nedeniyle tutuluyor;
  - Aktarım onaylandı (TEST);
  - Aktarıldı (TEST; gerçek para yok).

### 5.7 Mutabakat
`GET /api/admin/payments/reconciliation` (admin, ops), ödenmiş her denemeyi sağlayıcı kaydıyla karşılaştırır: tahsil edilen, iade edilen ve kuruluş ücreti; sağlayıcıda olup bizde olmayan ya da bizde olup sağlayıcıda olmayan kayıt da fark sayılır. Bloke ve bloke tahsilatı karşılaştırmaya henüz girmiyor. Farkları `mismatches` olarak döner; defter toplamlarını da verir. Zamanlayıcı işi `released` hak edişleri sağlayıcıdaki aktarım kaydıyla eşleyip `paid` yapar.

## 6. Güvenlik

- Kart, CVV ve son kullanma tarihi BendeVar sayfalarında hiç yoktur; sunucuda saklanmaz. TEST sayfasında da kart alanı yoktur.
- Webhook ham gövde üzerinden HMAC-SHA256 ile doğrulanır; zaman karşılaştırması sabit sürelidir (timingSafeEqual) ve tolerans 5 dk'dır. İmzası geçersiz ya da eski olan olay 401 alır ve kaydedilmez.
  - Olay `UNIQUE(provider, event_id)` ile bir kez işlenir; tekrar gelen olay `duplicate` döner.
  - İşlenirken hata olan olay yeniden işlenebilir.
  - Olayın içeriğine güvenilmez: her olay sağlayıcıya yeniden sorgu tetikler. Bu yüzden sıra dışı ve eski olaylar zararsızdır.
  - Olay kaydında yalnız `eventType`, `token`, `status` ve `occurredAt` tutulur; fazladan gelen alanlar atılır.
- Gizli anahtar yalnız sunucuda tutulur (`PAYMENT_WEBHOOK_SECRET`, en az 32 karakter; verilmezse süreç başına rastgele).
  - Üretimde `PAYMENT_PROVIDER` varsayılanı `none`'dır; üretimde `simulation` seçilirse sunucu açılmaz.
  - Sandbox uçları yalnız simülasyon etkinken kaydedilir.
- Günlüklere kart verisi, imza ya da gizli anahtar yazılmaz.
- Hız sınırları: ödeme başlatma dakikada 20, TEST senaryosu 30, webhook 300, kesinti teklifi 10.
- Dış çağrılar (sağlayıcı) veri tabanı işleminin dışında yapılır. Kararlar işlemin içinde yazılır; bekleyen dış adımları tekrar güvenli iş tamamlar.

## 7. Uçlar

Ayrıntı: `docs/v2/p04-api.md` › "Ödeme (P09)".

## 8. Doğrulanmayanlar (NOT VERIFIED)

Hepsi gerçek bir kuruluş hesabı ve sandbox erişimi gerektirir; bu aşamada yapılmadı:

- iyzico webhook imzasının (`X-IYZ-SIGNATURE-V3`) tam biçimi ve hangi alanları kapsadığı.
- iyzico'da pazaryeri ödemesi ile ön provizyonun birlikte kullanılabilirliği ve provizyon kapamada alt üye tutarının nasıl dağıtıldığı. Belgelerde açık bir örnek bulunamadı.
- Ön provizyonun kart/banka bazında gerçek ömrü. 25 gün varsayımdır; bazı bankalarda daha kısa olabilir.
- Kısmi iadenin pazaryeri kalemlerine dağıtımı, kuruluş ücretinin iadede geri gelip gelmediği, aktarım (onay) sonrası iade.
- Alt üye başvurusu: kimlik/IBAN/vergi bilgisi, KYC ve onay süreci. Simülasyonda yalnız rastgele bir anahtar üretilir; gerçek başvuru ekranı yok.
- Kuruluşun gerçek hata kodlarının Türkçe metinlere eşlenmesi.
- Gerçek gecikmeler, zaman aşımları ve yeniden deneme davranışı; webhook teslim garantisi.
- KDV ve diğer vergilerin hesaplanması ve faturalama (e-Arşiv). Hepsi varsayım; muhasebe/hukuk onayı gerekir.
- Sözleşme metinleri (mesafeli satış, ön bilgilendirme, iptal/iade politikası) yazılmadı.

## 9. Bilinen sınırlar

- Simülasyon onayı (aktarım) hemen sonuçlandırır. Gerçekte aktarım günler sürebilir ve geri dönüş olabilir.
- Depozito ve hak ediş için kuruluş çağrıları "çağır, sonra güncelle" düzenindedir. Süreç tam bu arada çökerse adım bir sonraki iş turunda yeniden denenir; adımlar tekrar güvenli anahtarlarla tasarlandı ama gerçek kuruluşla denenmedi (outbox yok).
- Uzun kiralamada bloke kiralama sürerken dolabilir. Durum `expired` olur ve sahibe bildirim gider; yeniden bloke alma akışı yok.
- Kiracı ayrı adımdaki blokeyi hiç vermezse teslim onaylanamaz; dönem bitince sistem iptali tam iade yapar. Bu bir iş kuralı kararıdır ve onaylanmalıdır.
- Uyuşmazlığın personel tarafından çözülmesi P11'dedir; o zamana kadar reddedilen teklif bloke ve hak edişi bekletir.
- TEST sayfası (`odeme-test.html`) üretimde de statik olarak sunulur, ama sağlayıcı kapalı olduğundan yalnız "oturum bulunamadı" der.
