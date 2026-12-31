# BendeVar 2.0 · P04 teknoloji önerisi (onay bekliyor)

Tarih: 2026-12-07 · Durum: ✅ **kullanıcı onayladı (2026-12-07): "Onaylıyorum"**. Uygulama: P04 (`docs/v2/progress.md`). Kurulan sürümler: fastify 5.12.8, @fastify/static 11.0.0, @fastify/cookie 11.1.5, @fastify/rate-limit 11.3.0, @fastify/helmet 13.2.1 (toplam 75 paket; lisanslar MIT 60, ISC 5, BSD-3-Clause 4, BlueOak-1.0.0 6; kurulum betiği yok; `npm audit`: 0 açık).

P00 §7'de üç mimari seçenek vardı: A (Vanilla + Node/PostgreSQL API), B (Next.js), C (hibrit, birincil öneri). Kullanıcı C'yi değerlendirmeye devam etmemi, kesin seçimi artıları, eksileri ve bağımlılıklarıyla onaya sunmamı istedi. Bu belge o kesin seçimdir.

## 1. Kısa karar

**Hibrit C:** Mevcut statik Vanilla HTML/CSS/JS ön yüzü olduğu gibi kalır. Yanına `server/` klasöründe bir Node.js arka ucu eklenir. Bu arka uç hem statik sayfaları hem de `/api/*` uçlarını **aynı adresten** sunar (CORS yok, çerez basit).

| Katman | Seçim | Neden |
|---|---|---|
| Çalışma ortamı | **Node.js 26 LTS** (makinede v26.14.0 kurulu) | Active LTS (2026-10-28'den beri), destek 2029-04-30'a kadar. Yeni kurulum gerekmez. |
| HTTP çatısı | **Fastify v5** + 4 resmî eklenti | Olgun, şema doğrulamalı, gövde boyutu sınırlı; Node 20+ ve LTS hatlarında doğrulanıyor. |
| Veri tabanı (yerel/geliştirme/test) | **SQLite, Node'un yerleşik `node:sqlite` modülü** | Kurulum yok, dosya tabanlı, yeniden başlatmada veri kalır; FK, CHECK, benzersizlik, indeks destekler. |
| Veri tabanı (canlı, P13) | PostgreSQL (+ gerekirse PostGIS) | Şema taşınabilir yazılır; geçiş P13'te ayrıca onaya sunulur. |
| Göç (migration) | Düz SQL `up`/`down` dosyaları + ~100 satırlık kendi çalıştırıcımız | ORM yok; şema okunabilir, geri alma açık. |
| Parola özeti | **Argon2id**, Node'un yerleşik `crypto.argon2` işlevi | Harici paket yok. OWASP en düşük ayarı: 19 MiB bellek, 2 tur, paralellik 1. |
| Oturum | Sunucu tarafı oturum; rastgele belirteç HttpOnly + SameSite çerezde, veri tabanında **özeti** tutulur | Çalınan veri tabanı kaydı oturum açtırmaz; çıkışta anında iptal. |
| CSRF | Oturuma bağlı belirteç (`X-CSRF-Token` başlığı) + Origin / `Sec-Fetch-Site` denetimi + SameSite | OWASP'ın durumlu uygulamalar için önerdiği "synchronizer token" deseni. |
| E-posta doğrulama / parola sıfırlama | Tek kullanımlık, süreli, özeti saklanan belirteç; **gerçek e-posta yok**, yalnız geliştirmede görülen yerel posta kutusu | Hesap veya anahtar gerektirmez (sandbox kuralı). |
| Test | Node'un yerleşik `node:test` + `fetch` | Ek paket yok; gerçek HTTP üzerinden uçtan uca test. |
| Yapılandırma | `.env.example` (yalnız isimler), `NODE_ENV` = development / test / production | Tohum verisi ve geliştirme posta kutusu üretimde çalışmayı reddeder. |

## 2. Kurulacak bağımlılıklar

Yalnız çalışma zamanı paketleri; geliştirme aracı (lint, derleyici, test çatısı) eklenmez.

| Paket | Görev | Lisans |
|---|---|---|
| `fastify` (v5) | HTTP sunucusu, yönlendirme, JSON şema doğrulama | MIT |
| `@fastify/static` | Mevcut HTML/CSS/JS/görselleri sunma | MIT |
| `@fastify/cookie` | Oturum çerezini okuma/yazma | MIT |
| `@fastify/rate-limit` | IP başına istek sınırı (giriş, kayıt, sıfırlama) | MIT |
| `@fastify/helmet` | Güvenlik başlıkları (CSP, nosniff, frame-ancestors…) | MIT |

- Bu paketler başka paketler de getirir (ör. JSON şema doğrulayıcı `ajv`, günlükçü `pino`). Tam sayı ve lisans listesi kurulumdan sonra `npm ls --all` ile çıkarılıp P04 raporuna yazılır. Beklentim: tamamı MIT/ISC/BSD gibi serbest lisanslar; aykırı lisans çıkarsa dururum.
- Sürümler `package-lock.json` ile sabitlenir; `npm audit` sonucu rapora girer.
- **Ağ erişimi:** Yalnız `npm install` sırasında resmî npm kayıt deposundan (registry.npmjs.org) paket indirilir. Proje dosyası veya kişisel veri dışarı gönderilmez. Sunucu çalışırken dışarıya istek atmaz.
- `-y`, `--force`, kurulum betiği çalıştırma izni gibi bayraklar kullanılmaz.

## 3. Artılar

1. **UI korunur.** P02/P03'te onaylanan sayfalara dokunulmaz; JS yalnız formları API'ye bağlayacak (P05+).
2. **Kurulum neredeyse sıfır.** Node zaten var; veri tabanı, parola özeti ve test aracı Node'un içinde. Kullanıcının sistem servisi kurması gerekmez.
3. **Az bağımlılık, az saldırı yüzeyi.** Beş doğrudan paket, hepsi Fastify ekibinin resmî paketleri.
4. **Gerçek hesap gerekmez.** Demo kimlikler sentetik; e-posta yerel posta kutusuna düşer.
5. **Tek README ile çalışır:** `npm install`, `npm run db:migrate`, `npm run db:seed`, `npm start`, `npm test`.
6. **Güvenlik kararları sunucuda.** Takvim çakışması, ilan sahipliği, ödeme tutarı ve rol yetkisi sunucuda denetlenir; istemciye güvenilmez.

## 4. Eksiler ve riskler

| Risk | Etki | Önlem |
|---|---|---|
| `node:sqlite` ve `crypto.argon2` Node 26'da **"release candidate"** (kararlılık 1.2), henüz "stable" değil. | API küçük değişiklik görebilir. | Veri tabanı erişimi tek bir `db.js` ara katmanında; argon2 tek bir `parola.js` içinde, scrypt yedeği hazır. |
| SQLite tek yazıcılıdır; canlı çok kullanıcılı yük için uygun değil. | Canlıya çıkışta PostgreSQL'e geçmek gerekir. | Taşınabilir şema: tutarlar tam sayı kuruş, tarihler ISO-8601 metin, boolean 0/1 + CHECK. Geçiş P13'te ayrı iş. |
| Konum sorgusu (yakındaki ilanlar) için PostGIS yok. | Mesafe uygulama kodunda hesaplanır. | Herkese açık ilan yalnız semt/mahalle tutar; tam koordinat ayrı `private_addresses` tablosunda. |
| Hız sınırı bellekte tutulur. | Sunucu yeniden başlarsa sayaç sıfırlanır; çok sunuculu kurulumda paylaşılmaz. | Yerel/demo için yeterli; canlıda paylaşımlı depo P13'te. |
| npm paketleri dolaylı bağımlılık getirir. | Tedarik zinciri riski. | Kilit dosyası, `npm audit`, yalnız resmî eklentiler. |
| Node güvenlik güncellemesi (26.x için 2026-12-09 civarı duyuruldu). | Kurulu v26.14.0 eski kalabilir. | Güncelleme kullanıcının kararıdır; çıkınca P04 raporunda hatırlatırım. Kurulumu ben yapmam. |
| Kendi yazdığımız göç çalıştırıcısı ve oturum kodu. | Hata riski bizde. | IDOR, CSRF, oturum ve göç geri alma için gerçek testler (P04 kabul ölçütü). |

## 5. Değerlendirilip elenen seçenekler

| Seçenek | Neden elendi |
|---|---|
| **Sıfır bağımlılık** (`node:http` ile her şeyi kendimiz yazmak) | Mümkün ve en az paketli yol. Ancak dosya sunma (yol aşımı), gövde sınırları, şema doğrulama ve güvenlik başlıklarını elle yazmak hata riskini artırır. **Yedek seçenek** olarak duruyor. |
| PostgreSQL'i şimdi kullanmak | Makinede yok; Docker da yok. Kullanıcının sistem servisi kurması gerekir. |
| Supabase / Firebase gibi yönetilen servisler | Hesap ve anahtar gerektirir, veri dışarı çıkar; sandbox ve gizlilik kurallarına aykırı. |
| Next.js (seçenek B) | Onaylı UI'nin yeniden yazılması demek; "UI'yi koru" kuralına aykırı. |
| ORM (Prisma, Drizzle vb.) | Ek bağımlılık ve kod üretimi; şema düz SQL ile daha denetlenebilir. |
| bcrypt / argon2 npm paketleri | Yerel derleme (native) gerektirir; Node'un yerleşik argon2id'si aynı işi görüyor. |

## 6. Güvenlik tasarımının özeti (onay sonrası uygulanacak)

- **Parola:** Argon2id, 16 bayt rastgele tuz, 32 bayt çıktı, en az 19 MiB / 2 tur / paralellik 1. Hepsi kayıtta saklanır; ayar yükseltilirse girişte yeniden özetlenir.
- **Belirteçler:** 32 bayt rastgele; veri tabanında yalnız SHA-256 özeti; e-posta doğrulama 24 saat, parola sıfırlama 30 dakika, tek kullanımlık.
- **Hata mesajları genel:** "E-posta veya parola hatalı." Kayıt ve sıfırlamada hesabın varlığı sızdırılmaz.
- **Roller:** Bir hesap hem kiralayan hem eşya sahibi olabilir. `admin`, `ops`, `marketing` yetkileri ayrı tablo; her uçta sunucuda denetlenir.
- **IDOR:** Kayıt erişimi her zaman "sahibi mi / yetkili mi" sorgusuyla; testte A kullanıcısının B'nin özel kaydını okuyamadığı gerçek HTTP isteğiyle doğrulanır.
- **Ortam ayrımı:** Ayrı veri tabanı dosyaları (`dev`, `test`); test kendi geçici dosyasını açıp siler. `NODE_ENV=production` iken tohum ve geliştirme posta kutusu çalışmaz.
- **Gizli değerler:** Depoda yok. `.env` git dışında; `.env.example` yalnız isimleri içerir. Gerçek kart, kimlik belgesi veya özel adres demo veriye ve günlüklere girmez.

## 7. Onaydan sonra sıra

1. Veri modeli belgesi (`docs/v2/p04-veri-modeli.md`): tablolar, ilişkiler, kısıtlar, saklama süreleri.
2. API sözleşmesi (`docs/v2/p04-api.md`): uçlar, istek/yanıt şemaları, hata kodları, yetki.
3. `server/` iskeleti, göçler (up/down), deterministik tohum.
4. Kimlik: kayıt, giriş, çıkış, doğrulama, sıfırlama, oturum, CSRF, hız sınırı.
5. Testler, README, P04 raporu ve geri alma yolu.

## 8. Kaynaklar (salt okunur, resmî)

- [Node.js sürüm takvimi](https://nodejs.org/en/about/previous-releases) · [nodejs/release](https://github.com/nodejs/release)
- [Node.js Aralık 2026 güvenlik sürümleri duyurusu](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
- [Node.js `node:sqlite` belgesi](https://nodejs.org/docs/latest/api/sqlite.html) · [Node.js `crypto` (argon2)](https://nodejs.org/api/crypto.html)
- [Fastify v5 geçiş rehberi](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/) · [Fastify LTS](https://fastify.dev/docs/latest/Reference/LTS/)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) · [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

Yerel doğrulama (kurulum yapmadan, 2026-12-07): `crypto.argon2Sync('argon2id', …)` 19 MiB / 2 tur ile 32 bayt üretti; `node:sqlite` (SQLite 3.54.1) CHECK ve `PRAGMA foreign_keys` kısıtlarını uyguladı.
