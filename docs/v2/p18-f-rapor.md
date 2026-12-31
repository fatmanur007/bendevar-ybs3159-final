# P18-F teslim raporu: görev ve yetki

**Tarih:** 2026-12-21. **Dal:** `v2/p17-ai-asistan`. **Durum:** **Kullanıcı onayı bekleniyor.** F aşaması kabul edilmiş olarak işaretlenmedi. G aşamasına geçilmedi.

**Kapsam:** `docs/v2/p18-crm-hoca-karsilastirma.md` 8. bölüm, "Aşama F · Görev ve yetki" (F1, F2). Yalnız bu iki iş yapıldı.

**Özet**
- F1 (görev listesi) ve F2 (rol ve erişim matrisi) yapıldı. İki kabul koşulu da test ve ekranla doğrulandı (5. bölüm).
- Yeni göç: **0019** (`crm_task_assignments` tablosu). Yalnız test veri tabanına ve geçici kopyalara uygulandı. **Gerçek veri tabanına uygulanmadı.**
- `npm test` 400/400 (E sonundaki 391 + F'nin 9 yeni testi). 0019 nedeniyle dört eski göç testinde yalnız sayı güncellendi (6. bölüm).
- Aynı veriyle E kodu ile F kodu karşılaştırıldı: 56 veri noktasında yalnız `lastLoginAt` farklı. A–E hesapları değişmedi.
- Gerçek veri tabanının SHA özeti her adımın önünde ve sonunda aynı. Gerçek sunucu (8765) hiç açılmadı. Test sunucusu (8767) yalnız ekran denetimi için açıldı ve kapatıldı.

## 1. Yapılan geliştirmeler

### F1: Görev listesi (CRM › Görevler)

Yeni menü bölümü **Görevler** (`#/gorevler`), yalnız yönetici ve operasyon rollerine açık. Web sitesinin üç tür açık işini tek listede toplar:

| Tür | Görev olma koşulu | Listeden düşme |
|---|---|---|
| Destek talebi | Durumu "çözüldü" ya da "kapandı" olmayan talep | Talep çözülünce ya da kapanınca |
| Geciken iade | Kirada (`in_progress`) ve bitiş günü bugünden önce. Genel bakıştaki "geciken iade" ile aynı kural | İade alınınca |
| İlan incelemesi | Onay bekleyen ilan ya da açık/incelenen bildirimi olan ilan | İlan karara bağlanınca, bildirim kapanınca |

- **Görev kayıttan türetilir.** Ayrı bir "görev" kaydı yok; yalnız kimin üstlendiği saklanır. Böylece görev ile asıl kayıt birbirinden ayrışamaz.
- **Bana ata:** tek tık. **Sorumluyu değiştir:** pencereden etkin yönetici ya da operasyon çalışanı seçilir; "sorumlu yok" ile atama kaldırılabilir. Aynı kişiyi seçmek ekranda engellenir.
- **Herkes kendi görevini görür:** varsayılan filtre "Bana atanan". Diğer seçenekler "Atanmamış", "Başkasına atanan" ve "Hepsi"; tür filtresi de var. Üstteki beş sayaç tıklanınca ilgili listeye götürür.
- **Çakışma koruması:** atama isteği "şu anki sorumlu" bilgisiyle gider. Bu arada başkası değiştirdiyse işlem reddedilir ve liste yenilenir; böylece kimse bilmeden başkasının atamasının üzerine yazmaz.
- **Denetim kaydı:** her değişiklik ayrı kayıttır.
  - Talep atamaları D'deki alana (`support_tickets.assigned_to`) yazılır ve D'deki `support.assigned` kaydını kullanır; talep ekranı ve talep geçmişi aynı sorumluyu gösterir.
  - Geciken iade ve ilan incelemesi `task.assigned` olarak yazılır. Kayıtta önceki sorumlu, yeni sorumlu ve kendine atama bilgisi bulunur.
  - Sistem › Denetim kaydında iki işlem de Türkçe adıyla süzülebilir.
- **Gizlilik:** görev listesi müşteri adı taşımaz. Müşteriye yalnız "Müşteri" bağlantısıyla, müşteri ekranına gidilir.
- Görev başlığı tıklanınca var olan talep, kiralama ya da ilan paneli açılır; yeni bir ayrıntı ekranı yazılmadı.

### F2: Rol ve erişim matrisi (Sistem › Rol ve erişim)

Yalnız yöneticiye açık yeni sekme. Tablo **elle yazılmadı**; sunucunun gerçek kurallarından üretilir:

1. **Uçlar.** Sunucu açılırken her uç kaydolurken, ucun rol koruması (`requireRoles`) okunur ve listeye eklenir (`server/security.js` › `yetkiKaydi`). Bugün **87 rol korumalı uç** var. Bir uçtaki rol değişirse matris de kendiliğinden değişir.
2. **Modüller ve işlem kuralları.** Önceden `/crm/session` içinde satır içi yazılı olan kurallar tek dosyaya taşındı (`server/lib/crm-yetki.js`). Menü, düğmeler ve matris aynı dosyayı okur. "Ödemesi alınmış kiralamayı iptal" kontrolü de artık bu dosyadaki kuralı kullanır.

Ekranda dört tablo var: modül × rol, işlem kuralları × rol, bölüm başına uç sayısı ve uç listesi (bölüm filtresiyle). Girişsiz ya da yalnız giriş isteyen site uçları (ilan arama, kendi kiralamaların) rol değil hesap sahipliğiyle korunduğu için listede yoktur; ekranda bu açıkça yazar. Yetki vermek ve kaldırmak yine "Ekip ve yetkiler" sekmesindedir; matris yalnız gösterir.

## 2. Değişen ve eklenen dosyalar

| Dosya | Değişiklik |
|---|---|
| `server/db/migrations/0019_crm_gorev.up.sql` / `.down.sql` | **Yeni.** `crm_task_assignments` tablosu, sorumlu dizini, iki tetikleyici (yalnız etkin yönetici/operasyon atanabilir). Var olan tablolara sütun eklenmedi |
| `server/routes/crm-gorev.js` | **Yeni.** `GET /api/crm/tasks`, `POST /api/crm/tasks/:type/:id/assign`, `GET /api/crm/access` |
| `server/lib/crm-yetki.js` | **Yeni.** Rol, modül ve işlem kurallarının tek kaynağı; uç adresinden bölüm adı |
| `server/security.js` | `requireRoles` dönen denetleyiciye rol listesini ekler (davranış aynı); yeni `yetkiKaydi` kancası |
| `server/app.js` | Kancayı rotalardan önce kurar; yeni rota dosyasını kaydeder |
| `server/routes/crm.js` | `/crm/session` modül ve işlem listesini `crm-yetki.js`'ten alır; çıktı aynı, yalnız "gorevler" eklendi. İptal kontrolü aynı kuralı kullanır |
| `js/crm-gorev.js` | **Yeni.** Görevler ekranı |
| `js/crm.js`, `js/crm-cekirdek.js` | Menüye "Görevler" ve simgesi |
| `js/crm-sistem.js` | "Rol ve erişim" sekmesi; denetim kaydında `support.assigned` ve `task.assigned` adları |
| `server/test/crm-gorev-f.test.js` | **Yeni.** 9 test |
| `server/test/migrations.test.js`, `crm.test.js`, `eposta.test.js`, `sahip.test.js` | Yalnız göç sayısı ve geri alma adımı 0019 için bir artırıldı (D'de 0018 için yapılanın aynısı) |
| `docs/v2/ekran/p18-f/` | 13 ekran görüntüsü |

CSS değişmedi; dar ekran için var olan `tablo-kap--dar` düzeni kullanıldı.

## 3. Veri tabanı ve yalıtım

- **0019 neden gerekti:** "Bana ata" kalıcı olmalı. Talepler için D'de zaten bir sorumlu alanı vardı ve o kullanıldı. Kiralama ve ilan için sorumlu alanı yoktu; var olan tablolara sütun eklemek yerine ayrı, küçük bir tablo eklendi. Tablo yalnız (görev türü, kayıt numarası, sorumlu, atayan, zaman) tutar; kiralama ve ilan kayıtlarına dokunmaz.
- **Uygulandığı yerler:** önce geçici bir kopyada uygula → geri al → yeniden uygula denendi (üçü de başarılı). Sonra yalnız test veri tabanına (`server/data/d-test/bendevar-d.sqlite`) uygulandı. Test veri tabanı artık 19 göçte.
- **Yedek:** F başlamadan test veri tabanının yedeği alındı: `server/data/d-test/yedek/bendevar-d-f-oncesi.sqlite` (18 göç). Başlangıç kopyasına dokunulmadı.
- **Testler:** her test kendi geçici veri tabanını kurar. Geciken iade testi, sitenin gerçek akışıyla (talep, onay, test ödemesi, teslim) yalnız o geçici veri tabanında bir kiralama kurar.
- **Test veri tabanında ekran denetimi sırasında yapılan değişiklik:** demo ilan #2 incelemesi Yönetici (demo)'ya atandı; demo talep #1'in sorumlusu Operasyon (demo)'dan Yönetici (demo)'ya geçti. İkisi de denetim kaydında görünür. Ayrıca test sunucusu açılırken sentetik verinin günlük devamı çalıştı (E'de de görülen davranış).

## 4. Gerçek veri tabanına dokunulmadığının kanıtı

- Gerçek veri tabanı: `server/data/bendevar-dev.sqlite`, SHA-256 `e5f8b010795fcbc880b3b753d80e1822be6c6e8416d43e9838d4a76059a33487`, WAL 0 bayt.
- Özet; göç öncesinde ve sonrasında, test çalışmalarının önünde ve sonunda, sunucu açılmadan önce ve kapandıktan sonra ölçüldü. Her ölçümde aynıydı.
- Bütün veri tabanı komutları açıkça `DATABASE_PATH=server/data/d-test/bendevar-d.sqlite` (ya da geçici kopya yolu) ile çalıştırıldı.
- Test sunucusu 8767'de açıldı. Gerçek veri tabanında 0018 ve 0019 olmadığı için, o veri tabanıyla açılmaya çalışsa başlangıç denetiminde dururdu; açılması, test veri tabanını kullandığını gösterir.
- 8765 portu hiç açılmadı.

## 5. Kabul koşulları

| No | Koşul (plan) | Nasıl doğrulandı | Sonuç |
|---|---|---|---|
| F1 | Görev listesi: atanmış talepler, geciken iadeler, incelenecek ilanlar; "bana ata" ve atananı değiştir | Üç tür de listede (test: "görev listesi: üç tür"); ekranda "Bana ata" ve "Sorumluyu değiştir" denendi (görüntü 01–03) | **GEÇTİ** |
| F1 | Her görev sahibine görünür | Operasyona atanan görev operasyonun "Bana atanan" listesinde, yöneticininkinde değil; yönetici onu "Başkasına atanan"da görür (test: "bana ata") | **GEÇTİ** |
| F1 | Atama denetim kaydına yazılır | Her değişiklik ayrı `task.assigned` ya da `support.assigned` kaydı (önceki/yeni sorumlu); üç değişiklik = üç kayıt (test). Ekranda denetim kaydında görüldü (görüntü 04) | **GEÇTİ** |
| F2 | Rol ve erişim matrisi: rol başına modül ve işlem | Sistem › Rol ve erişim: 12 modül, 5 işlem kuralı, 87 uç × 3 rol (görüntü 05–07) | **GEÇTİ** |
| F2 | Ekran, sunucudaki gerçek kuraldan üretilir | Test, matristeki **her GET ucunu üç rolle gerçekten çağırır**: matris "açık" diyorsa sunucu 403 vermez, "kapalı" diyorsa 403 verir. Hiç uyuşmazlık yok. Ayrıca modülü görmeyen rolün o bölümde hiçbir uca izni olmadığı denetlendi. Uç listesi elle değil, uç kaydından toplanır | **GEÇTİ** |

Ek doğrulamalar:
- Yetkisiz kişiye (pazarlama) görev atanamaz: sunucu 400 verir; veri tabanı tetikleyicisi de reddeder.
- Bayat görünümle atama yapılamaz (409 "STALE"); aynı kişiye yeniden atama 409 "NO_CHANGE"; kapanmış talep atanamaz (409); olmayan görev 404.
- Pazarlama ve müşteri hesapları görevlere 403; girişsiz 401. Matris yalnız yöneticiye açık; operasyon ve pazarlama 403.

## 6. Test sonuçları

- `npm test` (test ortamı değişkenleriyle): **400/400 geçti**, 0 başarısız.
- **F'nin 9 yeni testi** (`server/test/crm-gorev-f.test.js`):
  - 2 saf kural testi: oturum çıktısı önceki çıktıyla aynı, yalnız "gorevler" eklendi; uç adresinden bölüm.
  - Yetki: 401, 403, 200.
  - Üç görev türü.
  - Bana ata: görünürlük ve denetim kaydı.
  - Sorumluyu değiştir: 409, 400, atamayı kaldırma.
  - İlan ve talep ataması: talep D'deki alana yazılır, talep ekranı aynı sorumluyu gösterir.
  - Kapanan görev ve tetikleyiciler.
  - Matris ile gerçek davranış: her GET ucu × 3 rol.
- **İlk tam çalışmada 7 test kırıldı.** Hepsi göç sayısını sabit yazan eski testlerdi (ör. "18 göç uygulanır", "6 adım geri al"). 0019 eklenince sayılar bir arttı. D'de 0018 için yapılan değişikliğin aynısı yapıldı: göç listesine "0019" ve geri alma adımına bir eklendi, `crm_task_assignments` beklenen tablolara yazıldı. Test mantığı değişmedi. Ardından dört dosya 104/104 ve tam çalışma 400/400 geçti.
- **Regresyon (56 veri noktası, A–E):**
  - Aynı veri (F öncesi yedeğin kopyası) üzerinde E kodu (commit `cc26ef0`) ve F kodu çalıştırıldı. Tek fark `lastLoginAt` (karşılaştırma betiğinin kendi girişi).
  - E sonundaki kayıtla karşılaştırmada ayrıca sentetik verinin `loadedAt` zamanı ve iki operasyon sayısı (bekleyen talep 3→2, yaklaşan teslim 35→34) farklı çıktı. Bunlar saatin ilerlemesinden ve sentetik verinin günlük devamından gelir; aynı veride E kodu da aynı sonucu verdi.
- **Ekran (8767, Yönetici demo hesabı):**
  - Görevler ve Rol ve erişim 1440, 768 ve 375 px'te açıldı. Sayfada yatay taşma yok, tablolar kutularına sığıyor.
  - Uç tablosu 768 px'te ilk denemede kutusundan taştı (786/703); var olan dar ekran düzeni verilerek düzeltildi (703/703).
  - Tarayıcı konsolunda bu sayfalara ait hata yok.

## 7. Ekran görüntüleri (`docs/v2/ekran/p18-f/`)

| Dosya | Ne gösterir |
|---|---|
| 01-gorevler-masaustu | Görevler, "Hepsi": ilan incelemesi (atanmamış) ve destek talebi (Operasyon demo) |
| 02-bana-ata-sonrasi | "Bana ata" sonrası: sorumlu Yönetici (demo), "Sen" etiketi, sayaçlar güncel |
| 03-sorumluyu-degistir | Sorumluyu değiştir penceresi |
| 04-denetim-task-assigned | Denetim kaydı, "Görev sorumlusu değişti" süzgeci |
| 05–07 | Rol ve erişim: modüller, işlem kuralları ve bölüm özeti, uç listesi (masaüstü) |
| 08–10 | Tablet 768 px: Görevler, Rol ve erişim, bölüm süzgeci |
| 11–13 | Mobil 375 px: Görevler kart görünümü, Rol ve erişim, uç kartları |

Görüntülerde yalnız demo hesaplar ve demo kayıtlar var. Gerçek adlı hesap görünen denetim kaydı ekranı rapora konmadı.

## 8. Kalan riskler ve sınırlar

1. **Gerçek veri tabanı iki göç geride.** 0018 (D) ve 0019 (F) gerçek veri tabanına uygulanmadı. Uygulanana kadar gerçek sunucu (8765) açılmaz. Uygulama için önce yedek ve etki analizi, sonra kullanıcının açık onayı gerekir. 0019 yalnız yeni bir tablo ekler; var olan kayıtları değiştirmez.
2. **Atama görevden uzun yaşar.** İade alınınca ya da ilan karara bağlanınca görev listeden düşer, ama `crm_task_assignments` satırı kalır. Aynı kiralama yeniden gecikmeye düşmez; ilan ise yeniden bildirilirse eski sorumluyla görünür. Bu bilinçli bırakıldı (kim üstlenmişti bilgisi korunur), ama istenirse kapanışta temizlenebilir.
3. **Sentetik veride görev yok.** Görev listesi yalnız web sitesinin kayıtlarını kullanır. Test veri tabanında yalnız 2 demo görev var, geciken iade yok. Geciken iade yalnız otomatik testte, geçici veri tabanında denendi; ekranda gösterilemedi.
4. **Matris rol korumalı uçları kapsar.** Girişsiz ve yalnız giriş isteyen uçlar (hesap sahipliğiyle korunan site uçları) matriste yok; ekranda bu yazıyor. Bazı işleyicilerdeki ek kontroller yalnız "İşlem kuralları" tablosunda görünür (iptal, uyuşmazlık kararı). Müşteri dışa aktarma ve pasifleşme kişi listesindeki "yalnız yönetici" kontrolleri hâlâ işleyici içinde yazılı; matrisin işlem tablosunda yoklar.
5. **Bölüm adları adres kalıbından gelir.** Bir ucun hangi bölüme ait olduğu adresinden çıkarılır; yetkiyi değil yalnız gruplamayı etkiler. Bilinmeyen adres "Yönetim paneli (site)" altında görünür.
6. **Rolle ekran denetimi tek hesapla yapıldı.** Tarayıcıda yalnız Yönetici (demo) ile bakıldı. Operasyon ve pazarlama görünümü otomatik testlerle (oturum modülleri, 403 yanıtları) doğrulandı, ekranla değil.
7. **Bildirim yok.** Atama yapılınca kişiye e-posta ya da uygulama bildirimi gitmez; kural gereği hiçbir bildirim başlatılmadı.

## 9. Geri dönüş

- Kod: F commit'i geri alınır.
- Test veri tabanı: `DATABASE_PATH=server/data/d-test/bendevar-d.sqlite EMAIL_PROVIDER=none NODE_ENV=development node server/db/cli.js rollback 1`. Bu komut yalnız 0019'u geri alır; kopyada denendi. Ya da F öncesi yedek (`yedek/bendevar-d-f-oncesi.sqlite`) geri konur.
- Gerçek veri tabanı: değişmediği için geri dönüş gerekmez.

## 10. Ek: kabul öncesi yetki doğrulaması (2026-12-21)

Kullanıcı, müşteri dışa aktarma ve pasifleşme listesinin yalnız yöneticiye açık olduğunun doğrulanmasını ve matristeki eksiğin giderilmesini istedi.

- **Bulgu (davranış değiştirilmedi):**
  - **Müşteri CSV'si** yönetici ve operasyona açık. **E-posta sütunu yalnız yöneticide** çıkar. Pazarlama 403 alır. Yani "dışa aktarma" değil, CSV'deki kişisel iletişim bilgisi yalnız yöneticiye açık. Bu, P16'dan beri var olan kural.
  - **Pasifleşme sinyali:** sayılar yönetici ve pazarlamaya açık. **Kişi listesi yalnız yöneticide**; pazarlamaya `customers: null` döner. Operasyon 403 alır.
- **Giderilen eksik:** iki kural `server/lib/crm-yetki.js` içine `exportEmails` ve `churnPersons` olarak taşındı. İşleyiciler artık bu kuralı okur. Rol ve erişim ekranının "İşlem kuralları" tablosu bu iki satırı gösterir (7 kural).
- **Test:** `crm-gorev-f.test.js` içine bir test eklendi:
  - Yönetici CSV'sinde e-posta sütunu var, operasyonunkinde yok; pazarlama 403 alır.
  - Pasifleşmede yönetici kişi listesini görür; pazarlama yalnız sayıları görür ve sayılar iki rolde aynıdır; operasyon 403 alır.
  - Matristeki iki kural yalnız yönetici olarak görünür.
  - Sonuç: F testleri 10/10, ilgili dosyalarla 58/58.
- 8. bölümdeki 4. risk ("bu kontroller matriste yok") böylece kapandı.
