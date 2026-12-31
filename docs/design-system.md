# BendeVar Tasarım Sistemi

> **Sürüm:** 1.8.1 (I10 — Kalite ve erişilebilirlik denetimi; rapor: `docs/quality-audit.md`) · 1.8.0 (I09 — Footer ve koyu zeminde logo) · 1.7.0 (I08 — İlan bilgileri formu, yalnızca ön yüz) · 1.6.0 (I07 — Galeri ve büyük görünüm) · 1.5.0 (I06 — Ürün kartları ve detay penceresi) · 1.4.0 (I05 — Hikâye bölümü ve ikincil CTA) · 1.3.1 (I04 revizyonu — tam opak video, döngü yumuşatma, 2 satır başlık) · 1.3.0 (I04 — Ana Sayfa Hero ve CTA'lar) · önceki: 1.2.0 (I03), 1.1.0 (I02), 1.0.0 (I01) · **Tarih:** 2026-12-06
> **Tek doğruluk kaynağı:** Bu dosya + [`design-dna.json`](design-dna.json). Kod tarafındaki karşılığı [`../website/css/tokens.css`](../website/css/tokens.css).
> **Öncelik sırası:** İstem kısıtları > bu dosya ve `design-dna.json` > Frontend Design / Scrollcraft önerileri. UI UX Pro Max yalnızca danışmandır.

---

## 1. Tasarım gerekçesi (neden bu yön?)

BendeVar, satın almak yerine **komşudan ödünç almayı** kolaylaştıran bir mahalle platformu. Ziyaretçinin aklındaki iki soru şu: *"Bu güvenli mi?"* ve *"Bu bana gerçekten lazım olan şeyi kolayca bulduracak mı?"* Tasarımın görevi bu iki soruya görsel olarak "evet" demek.

Bu yüzden yönümüz **Modern Sustainable Marketplace**:

- **Organik editoryal** — Sayfalar bir alışveriş vitrininden çok, iyi düzenlenmiş bir mahalle dergisi gibi okunur. Büyük, sola hizalı başlıklar ve bol boşluk "acele etmiyoruz, sana güveniyoruz" der.
- **Sinematik ürün fotoğrafları** — Projede hazır bulunan fotoğraflar (matkap, çadır, projeksiyon…) gerçek, el değmiş eşyaları gösteriyor. Dokuyu CSS ile taklit etmiyoruz; doku fotoğraftan gelir.
- **Rafine minimalizm** — Sürdürülebilirlik vaadi, sayfanın kendisinin de hafif olmasıyla tutarlı: kütüphane yok, ağır efekt yok, hızlı yükleme.
- **Tek cesur hamle: yaprak köşe** — Logodaki "B"nin düz sırtı ve iki yuvarlak karnı, bir köşesi küçük, üç köşesi büyük yuvarlatılmış bir şekil dili verir (`--radius-leaf`). Bu şekli yalnızca öne çıkan medya ve yüzeylerde kullanırız; markanın akılda kalan imzası budur, geri kalan her şey sessizdir.

### Şablon görünümünü nasıl önledik? (Frontend Design incelemesi)

İlk taslakta tüm yüzeylere tek tip 16px radius ve aynı gri gölge vardı — bu, yapay zekâ ile üretilmiş sayfaların en yaygın işareti olan **"SaaS kart kiti"**ydi. Bunu, logodan türetilen **hiyerarşik radius** (6 / 12 / 28 / yaprak / pill) ve **renk katmanıyla derinlik** (gölge ikinci planda) ile değiştirdik. Ayrıca açık zemin krem değil, markanın serin yeşil-grisi (#F5F7F5) — "krem zemin + serif + kiremit vurgu" klişesinden bilinçli olarak uzak.

---

## 2. Renk

### 2.1 Ana marka paleti (değiştirilemez)

| Token | Hex | Rol | Kontrast (WCAG) |
|---|---|---|---|
| `--color-primary` | `#08783B` | Ana vurgu: birincil buton, bağlantı, odak halkası, aktif sayfa | #F5F7F5 üzerinde **5.19:1** ✅ · #FFFFFF üzerinde 5.59:1 ✅ |
| `--color-accent` | `#09AE50` | Yumuşak vurgu: logo yeşilinin web karşılığı | #F5F7F5 üzerinde 2.72:1 ❌ → **açık zeminde metin değil** |
| `--color-bg` | `#F5F7F5` | Sayfa zemini | — |
| `--color-text` | `#17251C` | Ana metin | #F5F7F5 üzerinde **14.8:1** ✅ |
| `--color-text-muted` | `#65746B` | İkincil metin | #F5F7F5 üzerinde **4.57:1** ✅ · #FFFFFF üzerinde 4.93:1 ✅ |

**Logo doğrulaması:** Design DNA'nın ölçüm betiği `assets/images/logo.jpeg` dosyasında yeşil zemini **#05AD55** (%84 kaplama), simgeyi **#FCFAF5** (%15) olarak ölçtü. Brifteki `#09AE50` bu yeşilin çok yakın karşılığıdır; yani accent rengi gerçekten logonun rengidir.

### 2.2 Türetilen yardımcı renkler (ve neden gerekli oldukları)

Yeni bir ton eklemedik; hepsi ana paletin açık/koyu karışımlarıdır.

| Token | Hex | Nereden türedi | Neden |
|---|---|---|---|
| `--color-surface` | `#FFFFFF` | Zeminin bir üst katmanı | Kart/form gibi "yükseltilmiş" yüzeyler; gölge yerine renkle derinlik |
| `--color-surface-sunken` | `#E9EFEA` | #F5F7F5 + az #65746B | Bölüm ayrımı (ör. footer üstü, ikincil bölüm). ⚠️ Üzerinde `--color-text-muted` 4.22:1 kalır → burada ikincil metin yerine ana metin kullan |
| `--color-primary-hover` | `#06612F` | #08783B koyulaştırılmış | Buton hover/active; beyaz metinle 7.61:1 |
| `--color-primary-tint` | `#E4F2E8` | #08783B'nin zemine açılmış hâli | Seçili durum, bilgi kutusu zemini; üzerinde #17251C 13.78:1, #08783B 4.83:1 |
| `--color-deep` | `#0E3B22` | #17251C ile #08783B arası | Koyu yüzeyler (mobil menü vb.); **I09'dan beri footer zemini değildir** (footer: `--color-footer-bg` = #17251C). Üzerinde #F5F7F5 11.7:1, `--color-on-deep-muted` (#B9CDBF) 7.53:1, accent #09AE50 4.31:1 (yalnızca büyük metin/UI) |
| `--color-border` | `#D5DED8` | #F5F7F5 + #65746B karışımı | **Yalnızca dekoratif** ayırıcı (1.42:1, bilgi taşımaz) |
| `--color-border-strong` | `#7E8D84` | #65746B açılmış | Form alanı ve bileşen sınırı: 3.23:1 (WCAG 1.4.11 ≥ 3:1) |
| `--color-logo-cream` | `#FCFAF5` | Logodan ölçüldü | Logo simgesiyle uyumlu sıcak beyaz; gerekirse koyu zeminde vurgu |
| `--color-on-primary` | `#F5F7F5` (= `--color-bg`) | Ana zemin rengi | Yeşil zemin üstü metin (CTA, "İçeriğe geç"): 5.19:1. I02 brifi gereği #FFFFFF yerine açık zemin rengi |

### 2.3 Anlamsal renkler

| Token | Hex | #F5F7F5 üzerinde |
|---|---|---|
| `--color-success` | `#08783B` (primary) | 5.19:1 |
| `--color-warning` | `#8A5A00` | 5.51:1 |
| `--color-error` | `#B3261E` | 6.07:1 |
| `--color-info` | `#1F5E8C` | 6.42:1 |

Durum hiçbir zaman **yalnızca renkle** anlatılmaz; metin veya ikonla desteklenir (WCAG 1.4.1).

---

## 3. Tipografi

| Rol | Aile | Yedek | Ağırlıklar |
|---|---|---|---|
| Başlık | **Plus Jakarta Sans** | Arial, sans-serif | 500, 600, 700 |
| Gövde | **Inter** | Arial, sans-serif | 400, 500, 600 |

**Türkçe karakter desteği doğrulandı:** Google Fonts CSS'i her iki aile için `latin-ext` alt kümesini sunuyor (U+0100–02BA aralığı: Ğ ğ İ Ş ş). `ı` (U+0131) ve Ç Ö Ü temel `latin` alt kümesinde. HTML'de `lang="tr"` olduğu için tarayıcı `i/İ` büyük-küçük harf dönüşümünü de doğru yapar.

**Yükleme:** Google Fonts + `preconnect` + `display=swap`. Font değişiminde metnin kaymaması için gövdeye `font-size-adjust: from-font` uygulanır (Modern Web Guidance).

### Akışkan ölçek

Bütün akışkan boyutlar `rem + vw` karışımlı `clamp()` ile yazılır; en büyük değer en küçüğün **2.5 katını aşmaz** — böylece tarayıcı yakınlaştırması metni %200'e kadar büyütebilir (WCAG 1.4.4).

| Token | Değer | Ağırlık | Satır yüksekliği | Harf aralığı |
|---|---|---|---|---|
| `--fs-display` | `clamp(2.5rem, 1.6rem + 3.6vw, 4.5rem)` | 700 | 1.05 | -0.03em |
| `--fs-h1` | `clamp(2.25rem, 1.7rem + 2.2vw, 3.5rem)` | 700 | 1.1 | -0.025em |
| `--fs-h2` | `clamp(1.75rem, 1.4rem + 1.4vw, 2.5rem)` | 700 | 1.15 | -0.02em |
| `--fs-h3` | `clamp(1.25rem, 1.1rem + 0.6vw, 1.5rem)` | 600 | 1.25 | -0.01em |
| `--fs-lead` | `clamp(1.125rem, 1.05rem + 0.35vw, 1.3125rem)` | 400 | 1.55 | 0 |
| `--fs-body` | `1.0625rem` (17px) | 400 | 1.6 | 0 |
| `--fs-small` | `0.9375rem` (15px) | 400 | 1.55 | 0 |
| `--fs-caption` | `0.8125rem` (13px) | 500 | 1.45 | 0.005em |

**Kurallar**
- Paragraflar en fazla **65ch** genişlikte (`--measure`).
- Başlıklarda `text-wrap: balance`, paragraflarda `text-wrap: pretty`.
- Vurgu için BÜYÜK HARF kullanılmaz; ağırlık kullanılır.
- `font-size` için `px` yok; `rem` kullanılır.

---

## 4. Boşluk — 8px sistemi

Temel birim **8px (0.5rem)**. Yalnızca mikro ayarlar için yarım adım (4px) vardır.

| Token | Değer | Tipik kullanım |
|---|---|---|
| `--space-half` | 0.25rem (4px) | İkon-metin arası |
| `--space-1` | 0.5rem (8px) | Sıkı gruplar |
| `--space-2` | 1rem (16px) | Paragraf arası, mobil gutter |
| `--space-3` | 1.5rem (24px) | Başlık-gövde arası, masaüstü gutter |
| `--space-4` | 2rem (32px) | Blok arası |
| `--space-5` | 2.5rem (40px) | |
| `--space-6` | 3rem (48px) | |
| `--space-8` | 4rem (64px) | Mobil bölüm arası |
| `--space-10` | 5rem (80px) | |
| `--space-12` | 6rem (96px) | Masaüstü bölüm arası |
| `--space-16` | 8rem (128px) | Büyük giriş boşluğu |
| `--space-section` | `clamp(4rem, 2.6rem + 4.5vw, 6rem)` | Bölüm ritmi (64 → 96px) |

---

## 5. Izgara ve yerleşim

- **Maksimum içerik genişliği:** `--container-max: 75rem` (1200px).
- **Kenar boşluğu (gutter):** `--gutter: clamp(1rem, 0.6rem + 1.6vw, 1.5rem)` (16 → 24px).
- **Izgara:** 12 sütun (`.grid-12`). Editoryal asimetri için 7/5 ve 8/4 bölünmeleri tercih edilir; ortalanmış simetrik düzen varsayılan değildir.
- **Hizalama:** Metin sola hizalı. İki yana yaslama (`justify`) yok.
- **`.container`** sınıfı: `width: min(100% - 2 × gutter, 1200px)` — sabit genişlik olmadığı için 320px'te taşma olmaz.

---

## 6. Radius (köşe yuvarlaklığı)

| Token | Değer | Nerede |
|---|---|---|
| `--radius-sm` | 6px | Form alanı, rozet, küçük öğeler |
| `--radius-md` | 12px | Görsel, ikincil yüzey |
| `--radius-lg` | 28px | Büyük medya |
| `--radius-leaf` | `6px 28px 28px 28px` | **İmza:** öne çıkan tek medya/yüzey (logodan) |
| `--radius-pill` | 999px | Butonlar |

Kural: Aynı sayfada her şeye aynı radius verilmez; radius hiyerarşiyi anlatır.

---

## 7. Gölge (elevation)

Derinlik önce **renk katmanından** gelir (#F5F7F5 → #FFFFFF → #E9EFEA), gölge ikinci plandadır. Gölgeler marka koyusu (#17251C) tabanlı ve çok düşük opaklıklıdır — **ağır gölge yok**.

| Token | Değer |
|---|---|
| `--shadow-low` | `0 1px 2px rgb(23 37 28 / 0.06), 0 1px 1px rgb(23 37 28 / 0.04)` |
| `--shadow-medium` | `0 2px 6px rgb(23 37 28 / 0.06), 0 8px 24px rgb(23 37 28 / 0.06)` |
| `--shadow-high` | `0 4px 12px rgb(23 37 28 / 0.08), 0 16px 40px rgb(23 37 28 / 0.08)` |

---

## 8. Hareket

| Token | Değer |
|---|---|
| `--ease-out` | `cubic-bezier(0.2, 0.7, 0.2, 1)` |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` |
| `--dur-micro` | 150ms (renk, alt çizgi) |
| `--dur-normal` | 250ms (açılma/kapanma) |
| `--dur-macro` | 450ms (sayfadaki tek orkestrasyonlu an) |

**Felsefe:** Hareket yalnızca kullanıcının eylemine yanıt verir ya da sayfada **tek bir anı** vurgular. Her bölüme fade-up eklenmez.

**Erişilebilirlik (Modern Web Guidance):**
- Uzamsal hareket (kaydırma, ölçekleme) yalnızca `@media (prefers-reduced-motion: no-preference)` içinde **isteğe bağlı açılır**; varsayılan durum statiktir.
- Renk geçişleri (hover) azaltılmış harekette de açık kalır; çünkü bunlar uzamsal hareket değildir.
- Global `animation-duration: 0.01ms` hilesi kullanılmaz.
- 5 saniyeden uzun otomatik hareketin (ör. hero videosu) görünür bir duraklat düğmesi olur (WCAG 2.2.2).

---

## 9. Responsive kurallar

**Öncelik masaüstü**, ancak temel duyarlılık korunur:

| Ad | Genişlik | Davranış |
|---|---|---|
| `sm` | ≥ 480px | |
| `md` | ≥ 768px | Footer sütunlara ayrılır |
| `nav` | ≤ 980px (`61.25em`) | Header: logo + "Menü" düğmesi; bağlantılar açılır panelde (I03) |
| `lg` | ≥ 1024px | 12 sütun ızgara tam devrede |
| `xl` | ≥ 1280px | İçerik 1200px'te sabitlenir, kenarlar nefes alır |

> CSS özel özellikleri `@media` koşulunda kullanılamadığı için kırılma noktaları `style.css` içinde sayı olarak yazılır; değerler bu tabloyla aynı tutulmalıdır.

- **320px'te yatay taşma yok** (WCAG 1.4.10 Reflow): sabit genişlik yok, uzun kelimeler `overflow-wrap: break-word` ile kırılır, 980px ve altında header bağlantıları açılır panele taşınır. `overflow-x: hidden` gibi taşmayı gizleyen hileler **kullanılmaz**.
- Dokunma hedefleri en az **44 × 44px** (`--tap-min`).
- **Mobil menü (I03):** 980px ve altında "disclosure" deseni (düğme + panel). Ayrıntı: § 11 › Mobil menü. `popover` API'si yerine bu desen seçildi: `popover` yalnızca "Newly available" Baseline ve yedek kod gerektiriyor; disclosure her tarayıcıda çalışır, JS olmadan da bağlantılar görünür kalır.

---

## 10. Erişilebilirlik tabanı

- Her sayfa `lang="tr"`, kendi `<title>`, `meta description`, tek `<h1>` ve `<main id="icerik">` içerir.
- Sayfanın ilk odaklanabilir öğesi **"İçeriğe geç"** bağlantısıdır.
- Odak her zaman görünür: `:focus-visible` için 3px `--color-primary` halka + 3px boşluk. `outline: none` yasak.
- Aktif sayfa `aria-current="page"` ile işaretlenir; görsel gösterge **renk + alt çizgi** (yalnızca renk değil).
- Görsellerde anlamlı `alt`; dekoratif görsellerde `alt=""`.
- Windows Yüksek Karşıtlık modu (`forced-colors: active`) için odak ve aktif sayfa göstergesi sistem renkleriyle korunur.

---

## 11. Ortak header ve footer sözleşmesi

Site klasik çok sayfalıdır (MPA): derleme adımı ve `include` yoktur. Bu yüzden header ve footer **her HTML dosyasında aynı işaretlemeyle kopyalanır**. Tutarlılığı korumak için kurallar:

1. **Kaynak bu bölümdür.** Header/footer'da değişiklik gerekirse önce aşağıdaki kanonik işaretleme güncellenir, sonra altı sayfaya birebir kopyalanır.
2. Sayfalar arasında **tek fark** `aria-current="page"` özniteliğinin hangi bağlantıda olduğudur. Header'da her sayfada **tam olarak bir** aktif bağlantı vardır; `kirala.html` sayfasında bu, menü bağlantısı değil **"Eşyanı Kirala" CTA'sıdır**. (`script.js` sayısı 1 değilse konsola uyarı yazar.)
3. Header sırası sabittir (I02): **logo** → Ana Sayfa, Hakkımızda, Eşyaları Keşfet, Galeri, İletişim → sağda **"Eşyanı Kirala" CTA'sı** (`.btn-primary`, `nav` dışında). Mobil panelde de aynı sıra korunur; CTA listenin sonunda tam genişliktedir (I03). Footer menüsü altı bağlantıyı header ile **aynı sırada** listeler (I09): Ana Sayfa, Hakkımızda, Eşyaları Keşfet, Galeri, İletişim, Eşyanı Kirala.
4. Bağlantılar her zaman göreli `.html` yollarıdır (`hakkimizda.html`); `href="#"` veya JS yönlendirmesi yok.
5. **Orijinal logo (`assets/images/logo.jpeg`) asla değiştirilmez**, yeniden çizilmez, renklendirilmez, gerdirilmez. Header'da kullanılan `logo-header.webp`, orijinalden üretilmiş **kopyadır**: simgenin çevresindeki yeşil boşluk kırpılmış (simgenin uzun kenarının %18'i kadar pay bırakılmış), oran 1:1 korunmuş, 168×168 kayıpsız WebP (56px'e kadar 3× ekran yoğunluğu). Favicon `favicon.png` orijinalin 512×512 küçültülmüş hâlidir. Footer orijinal `logo.jpeg` dosyasını 48×48 kare olarak kullanır (I09; `assets/images/logo.png` yoktur).

### Kanonik header (I02 + I03)

```html
<a class="skip-link" href="#icerik">İçeriğe geç</a>

<header class="site-header" data-site-header>
  <div class="container site-header__inner">
    <a class="brand" href="index.html" aria-label="BendeVar Ana Sayfa">
      <img class="brand__logo" src="assets/images/logo-header.webp" alt="BendeVar" width="52" height="52">
    </a>

    <button class="menu-toggle" type="button" aria-controls="primary-navigation" aria-expanded="false">
      <span class="menu-toggle__icon" aria-hidden="true">☰</span>
      <span class="menu-toggle__label">Menü</span>
    </button>

    <div class="site-menu" id="primary-navigation">
      <nav class="site-nav" aria-label="Ana menü">
        <ul class="site-nav__list">
          <li><a class="site-nav__link" href="index.html">Ana Sayfa</a></li>
          <li><a class="site-nav__link" href="hakkimizda.html">Hakkımızda</a></li>
          <li><a class="site-nav__link" href="urunler.html">Eşyaları Keşfet</a></li>
          <li><a class="site-nav__link" href="galeri.html">Galeri</a></li>
          <li><a class="site-nav__link" href="iletisim.html">İletişim</a></li>
        </ul>
      </nav>

      <a class="btn-primary" href="kirala.html">Eşyanı Kirala</a>
    </div>
  </div>
</header>
```

`<head>` içinde her sayfada (JS bayrağı stil dosyalarından **önce** gelir; böylece mobil panel ilk çizimden itibaren kapalı başlar):

```html
<script>document.documentElement.classList.add("js");</script>
<link rel="icon" href="assets/images/favicon.png" type="image/png" sizes="512x512">
<link rel="apple-touch-icon" href="assets/images/favicon.png">
```

**Header görsel kuralları (I02)**

| Öğe | Kural | Token |
|---|---|---|
| Yükseklik | 84px (brif 80–90px) | `--header-height` |
| Zemin / alt kenarlık | #F5F7F5 / 1px #D5DED8 | `--color-bg`, `--border-thin`, `--color-border` |
| Logo | 52px masaüstü (≥981px), 40px mobil (≤980px); `width`=`height` → gerdirme yok | `--logo-size`, `--logo-size-sm` |
| Menü bağlantısı | Inter 17px, 500 ağırlık, 16px yatay iç boşluk, 44px dokunma hedefi | `--fs-body`, `--fw-medium`, `--space-2`, `--tap-min` |
| Hover | Yeşil metin + ince gri-yeşil alt çizgi | `--color-primary`, `--color-border-strong` |
| Aktif sayfa | Yeşil metin + 2px yeşil alt çizgi (yalnızca renk değil) | `--color-primary`, `--border-thick` |
| CTA | Yeşil zemin, #F5F7F5 yazı (5.19:1), 44px, radius-small; hover #06612F | `--color-primary`, `--color-on-primary`, `--radius-sm`, `--color-primary-hover` |
| Odak | 3px yeşil halka + 3px boşluk (tüm öğeler) | `--focus-ring-width`, `--focus-ring-offset` |
| Sticky | Tüm genişliklerde (JS yoksa ≤980px'te değil); `scroll-padding-top` = header + 16px | `--header-height`, `--header-height-sm`, `--space-2` |

- Alt çizgi her zaman tanımlıdır ama rengi şeffaftır; hover'da ve aktif sayfada renk kazanır. Bu sayede çizgi belirirken metin yerinden oynamaz. Aktif sayfada font kalınlığı **değiştirilmez**, çünkü kalınlık değişirse menü sayfadan sayfaya kayar.
- ≥981px: logo | menü | CTA tek satır. `.site-menu` sarmalayıcısı burada `display: contents` olduğu için kutu üretmez; masaüstü görünümü I02 ile piksel piksel aynıdır (1024 ve 1280px'te ölçülerek doğrulandı).

### Mobil menü (I03) — ≤980px

**Desen:** disclosure (aç/kapa). `role="menu"` / `menuitem` **kullanılmaz**: bu bir site navigasyonudur, uygulama menüsü değil; bağlantılar normal Tab sırasında kalır.

| Öğe | Kural | Token |
|---|---|---|
| Header yüksekliği | 72px; logo 40px solda, "☰ Menü" düğmesi sağda | `--header-height-sm`, `--logo-size-sm` |
| Menü düğmesi | Gerçek `<button>`, 48px yükseklik, 1px `--color-border-strong` kenarlık, radius-small, Inter 17px 500. Açıkken yeşil tint zemin + yeşil kenarlık/metin | `--tap-comfort`, `--color-primary-tint` |
| Panel | Header'ın hemen altında, tam genişlik, #F5F7F5 zemin, orta gölge; sayfa içeriğini itmez (`position: absolute`). Kısa ekranda kendi içinde kaydırılır | `--color-bg`, `--shadow-medium` |
| Bağlantılar | Dikey liste, her biri ≥48px, 18–21px, aralarında 1px dekoratif ayırıcı; aktif sayfa göstergesi masaüstüyle aynı | `--tap-comfort`, `--fs-lead`, `--color-border` |
| CTA | Listenin sonunda, tam genişlik, 48px, üstte 24px boşluk | `--tap-comfort`, `--space-3` |
| Geçiş | opacity + 8px kayma, 150ms; **yalnızca** `prefers-reduced-motion: no-preference` iken. Kapanırken `visibility` 150ms gecikmeyle gizlenir | `--dur-micro`, `--ease-out`, `--ease-in` |

**Davranış (`js/script.js` › `setOpen(open)` — tek durum kaynağı):**

- `setOpen` hem `aria-expanded` değerini hem de header'daki `is-menu-open` sınıfını (panelin görünürlüğü) **aynı anda** değiştirir; başka hiçbir kod bunları elle değiştirmez.
- Düğme: ilk tıklama açar, ikinci tıklama kapatır.
- `Escape`: kapatır ve odağı düğmeye geri verir.
- Panel ve düğme dışına tıklama: kapatır.
- Klavyeyle Tab panelden çıkınca: kapatır (açık panel odaklanan içeriği örtmesin).
- Ekran masaüstü genişliğine dönünce (`matchMedia` değişimi): durum sıfırlanır. Masaüstünde `setOpen(true)` bile menüyü "açık" saymaz.
- Kapalı panel `visibility: hidden` olduğu için Tab sırasında ve ekran okuyucuda görünmez.

**JS yoksa:** `<html>`'de `js` sınıfı olmaz → düğme gizli kalır, bağlantılar logonun altında 48px'lik dikey liste olarak hep görünür; header bu durumda yapışkan değildir (liste ekranı kaplamasın).

> Logo bağlantısının erişilebilir adı `aria-label="BendeVar Ana Sayfa"`; görselin `alt="BendeVar"` metni, görsel tek başına okunduğunda da anlam taşır.

### Kanonik footer (I09)

Altı sayfada **birebir aynı** işaretleme (aynı karakter dizisi; testte altı sayfanın footer HTML'i eşit). Footer'da `aria-current` yoktur: aktif sayfayı header gösterir.

```html
<!-- ===== ORTAK FOOTER (I09) — kanonik kaynak: docs/design-system.md § 11. Altı sayfada BİREBİR aynı. =====
     Köşeli parantezli metinler YER TUTUCUDUR: doğrulanmış işletme bilgisi gelene kadar uydurma bilgi yazılmaz.
     Footer'da aria-current yok: aktif sayfa header'da gösterilir, footer her sayfada aynı kalır. -->
<footer class="site-footer">
  <div class="container site-footer__inner">
    <!-- 1. Marka -->
    <div class="site-footer__group site-footer__brand">
      <a class="brand brand--on-deep" href="index.html" aria-label="BendeVar ana sayfa">
        <!-- Orijinal logo (logo.jpeg): renk ve oran değiştirilmez; #17251C üstünde kenar karşıtlığı 5.4:1 -->
        <img class="brand__logo site-footer__logo" src="assets/images/logo.jpeg" alt="" width="48" height="48">
        <span class="brand__name">BendeVar</span>
      </a>
      <p class="site-footer__slogan">Sende yoksa, BENDEVAR</p>
      <p class="site-footer__desc">Mahalle odaklı eşya kiralama ve paylaşım platformu.</p>
    </div>

    <!-- 2. Sayfa bağlantıları: header ile aynı sıra ve hedefler -->
    <nav class="site-footer__group" aria-labelledby="footer-sayfalar">
      <h2 class="site-footer__title" id="footer-sayfalar">Sayfalar</h2>
      <ul class="site-footer__list">
        <li><a href="index.html">Ana Sayfa</a></li>
        <li><a href="hakkimizda.html">Hakkımızda</a></li>
        <li><a href="urunler.html">Eşyaları Keşfet</a></li>
        <li><a href="galeri.html">Galeri</a></li>
        <li><a href="iletisim.html">İletişim</a></li>
        <li><a href="kirala.html">Eşyanı Kirala</a></li>
      </ul>
    </nav>

    <!-- 3. İletişim (doğrulanmamış: yer tutucu) -->
    <section class="site-footer__group" aria-labelledby="footer-iletisim">
      <h2 class="site-footer__title" id="footer-iletisim">İletişim</h2>
      <address class="site-footer__contact">
        <dl class="site-footer__info">
          <div>
            <dt>Hizmet bölgesi</dt>
            <dd class="placeholder">[Adres / hizmet bölgesi eklenecek]</dd>
          </div>
          <div>
            <dt>Telefon</dt>
            <dd class="placeholder">[Telefon numarası eklenecek]</dd>
          </div>
          <div>
            <dt>E-posta</dt>
            <dd class="placeholder">[E-posta adresi eklenecek]</dd>
          </div>
        </dl>
      </address>
    </section>

    <!-- 4. Platform ve sosyal medya: yalnızca doğrulanmış bağlantı (Instagram) -->
    <section class="site-footer__group" aria-labelledby="footer-destek">
      <h2 class="site-footer__title" id="footer-destek">Destek ve sosyal medya</h2>
      <dl class="site-footer__info">
        <div>
          <dt>Destek</dt>
          <dd class="placeholder">[Destek hizmeti bilgisi eklenecek]</dd>
        </div>
        <div>
          <dt>Destek saatleri</dt>
          <dd class="placeholder">[Destek saatleri eklenecek]</dd>
        </div>
        <div>
          <dt>Instagram</dt>
          <dd><a href="https://www.instagram.com/bendevarclub/" rel="noopener">@bendevarclub</a></dd>
        </div>
      </dl>
    </section>

    <p class="site-footer__legal">© BendeVar · Ders projesi</p>
  </div>
</footer>
<!-- ===== /ORTAK FOOTER ===== -->
```

**Görsel sözleşme (I09):**

| Öğe | Değer | Karşıtlık (#17251C üstünde) |
|---|---|---|
| Zemin | `--color-footer-bg` = #17251C | — |
| Ana metin, bağlantılar, yer tutucular | `--color-on-footer` = #F5F7F5 | 14.8:1 |
| Etiketler (dt), açıklama, telif | `--color-on-footer-muted` = #B9CDBF | 9.5:1 |
| Bağlantı hover | `--color-footer-link-hover` (açık marka yeşili) + alt çizgi | 7.2:1 |
| Odak halkası | `--color-focus-on-footer` = #09AE50 (logo yeşili) | 5.5:1 (≥ 3:1) |
| Telif üst çizgisi | `--color-footer-rule` (dekoratif) | — |

- **Izgara:** mobil 1 sütun → ≥ 768px 2 sütun → ≥ 1024px 4 sütun (marka sütunu 1.4fr). Telif satırı her düzende tam genişlik.
- **Yazı boyutu:** footer'daki en küçük metin 15px (`--fs-small`); `--fs-caption` (13px) footer'da **kullanılmaz**.
- **Logo:** orijinal `logo.jpeg`, `--footer-logo-size` (48px) ile genişlik = yükseklik; filtre, yeniden renklendirme, gerdirme yok. Logonun yeşil kenarı #17251C'ye karşı **5.4:1** (≥ 3:1, grafik öğe eşiği) olduğu için **açık plaka gerekmedi**. Plaka istenirse: logo #F5F7F5 zeminli, `--radius-sm` köşeli bir kutuya alınır; logo yine değişmez.
- **Sosyal medya:** yalnızca doğrulanmış bağlantı. Instagram hesabı (@bendevarclub) tarayıcıda açılarak doğrulandı; adres izleme parametreleri (`utm_source`, `gwpx`) temizlenerek yazıldı. Doğrulanmamış hesaplar bağlantısız metin olarak bile eklenmez; `href="#"` yasak.
- **Telif satırı:** brif gereği "© BendeVar · Ders projesi". Yasak listesindeki "A · B · C" orta nokta kalıbı bu tek satır için brifle geçersiz kılınmıştır.

> Köşeli parantezli metinler **yer tutucudur**: gerçek işletme bilgisi verilene kadar uydurma iletişim bilgisi yazılmaz.

### 11b. Ana sayfa hero (I04) — yalnızca index.html

Diğer beş sayfa sade `.page-intro` ile kalır; büyük hero kopyalanmaz.

```html
<section class="home-hero" aria-labelledby="home-hero-title" data-home-hero>
  <div class="home-hero__media" aria-hidden="true">
    <picture>
      <source media="(max-width: 767px)" srcset="assets/images/hero-mobile.webp" width="1080" height="1350">
      <img src="assets/images/hero-desktop.webp"
           srcset="assets/images/hero-desktop-1600.webp 1600w, assets/images/hero-desktop.webp 2400w"
           sizes="100vw" alt="" width="2400" height="1350" fetchpriority="high">
    </picture>
    <!-- ≥768px: script.js videoyu buraya ekler -->
  </div>
  <div class="home-hero__content">
    <p class="home-hero__eyebrow">Paylaşım ekonomisinin yeni hali</p>
    <h1 class="home-hero__title" id="home-hero-title">Her şeye sahip olmak
      <span class="home-hero__title-line">zorunda değilsin.</span></h1>
    <p class="home-hero__lead">Mahallendeki eşyaları keşfet, ihtiyacın kadar kirala ve kullanmadığın eşyalardan kazanç sağla.</p>
    <div class="home-hero__actions">
      <a class="btn btn-primary" href="urunler.html">Eşyaları Keşfet</a>
      <a class="btn btn-secondary" href="kirala.html">Eşyanı Kirala</a>
    </div>
  </div>
</section>
```

| Öğe | Kural | Token |
|---|---|---|
| Yükseklik | 620–760px (78svh); mobil en az 640px | `--hero-min-height`, `--hero-min-height-sm` |
| Overlay (≥1024px) | #17251C, soldan sağa %94 → %76 (%43) → %20 | `--hero-overlay-start/mid/end` |
| Overlay (768–1023px) | %94 → %84 (%70) → %30: dar kutuda ürünler metnin arkasına kaydığı için güçlendirildi | `--hero-overlay-mid-strong`, `--hero-overlay-end-strong` |
| Overlay (≤767px) | Aşağıdan yukarı; metnin başladığı noktadan aşağısı %94 | `--hero-text-offset-sm` |
| Başlık | Plus Jakarta Sans 700, 51→96px, satır yüksekliği 0.98, genişlik `max(780px, 10.5em)` → 1920px'te kontrollü 2 satır; mobil 44→64px | `--fs-hero`, `--fs-hero-sm`, `--lh-hero`, `--hero-title-max`, `--hero-title-max-em` |
| Açıklama | Inter, 16→19px, satır yüksekliği 1.7, en fazla 540px, #B9CDBF | `--fs-hero-lead`, `--lh-relaxed`, `--hero-lead-max` |
| Eyebrow | 15px 700, %14 harf aralığı, büyük harf CSS'le; #50C482 (logo yeşili %70 + açık zemin) | `--color-eyebrow-on-media`, `--tracking-eyebrow` |
| CTA | `.btn`: 48px, radius-small. Birincil #08783B → hover #06612F. İkincil: #F5F7F5 çerçeve ve yazı → hover %14 açık zemin | `--tap-comfort`, `--color-cta-hover`, `--color-on-media-hover` |
| Odak | 3px logo yeşili, 4px boşluk | `--color-focus-on-media`, `--focus-ring-offset-lg` |
| Video | Yalnızca ≥768px ve "hareketi azalt" kapalıyken; tam opaklık. Önce fotoğraf koyu zemine söner, sonra video belirir (ikisi hiçbir an birlikte görünmez). Döngü: bitişe 0.5 sn kala koyu zemine söner, başa sarar, yeniden belirir. Gerçek `<button>` ile duraklat/oynat; hata olursa fotoğraf geri gelir | `--hero-video-opacity`, `--dur-normal` |
| Kaydırma | Hero ekrandan çıkarken görsel %6 yaklaşır (CSS scroll-driven, `@supports` + reduced-motion korumalı) | — |

**Kontrast (metin satırlarının altındaki EN AÇIK piksel; 768, 900, 1024, 1280, 1920, 390, 320px):**
- Yalnızca fotoğraf: başlık ≥ 5.06:1, açıklama ≥ 6.65:1, eyebrow ≥ 5.68:1, ikincil CTA ≥ 6.43:1.
- Tam opak video (fotoğraf gizli, 20 kare): başlık ≥ 4.09:1 (büyük metin, eşik 3:1), açıklama ≥ 4.68:1 (en dar pay 1024px'te), eyebrow ≥ 4.86:1, ikincil CTA ≥ 8.41:1. Overlay değiştirilmedi.

**Görsel notlar:** Video dosyası değiştirilmediği için döngüde ~0.7 sn'lik bir koyu geçiş görülür (yaklaşık 230 ms tam koyu). Poster ve videoda üretici logosu görünür; dosyalar değiştirilemediği için olduğu gibi bırakıldı.

### 11c. Ana sayfa hikâye bölümü (I05) — yalnızca index.html

Ana sayfa bölümlü bir editoryal anlatı gibi kurgulanır: **hero → hikâye → öne çıkan eşyalar**. Hikâye bölümü hero'nun koyu, sinematik açılışından sonra açık zeminde sakin bir okuma molasıdır.

```html
<section class="story" aria-labelledby="hikaye-baslik">
  <div class="container story__inner">
    <figure class="story__media">
      <div class="story__frame">
        <img src="assets/images/hikaye.webp" alt="…" width="1080" height="1350" loading="lazy" decoding="async">
      </div>
      <svg class="story__motif" viewBox="0 0 48 48" aria-hidden="true" focusable="false">…</svg>
      <figcaption class="story__caption">Temsilî görsel</figcaption>
    </figure>
    <div class="story__content">
      <p class="story__eyebrow">Bizim hikâyemiz</p>
      <h2 class="story__title" id="hikaye-baslik">Paylaştıkça daha fazlası mümkün.</h2>
      <p class="story__text">…</p>
      <p class="story__text">…</p>
      <p class="story__action"><a class="btn btn-outline" href="hakkimizda.html">Hikâyemizi Keşfet</a></p>
    </div>
  </div>
</section>
```

| Öğe | Kural | Token |
|---|---|---|
| Dikey boşluk | 64px üst ve alt (brif) | `--space-8` |
| Düzen (≥768px) | 12 sütun: fotoğraf 1–5, **6. sütun bilinçli boşluk**, metin 7–12; metin fotoğrafın alt hizasına oturur (asimetri) | `--grid-columns`, `--gutter` |
| Düzen (≤767px) | Tek sütun, fotoğraf üstte, CTA tam genişlik | `--space-6` |
| Fotoğraf | 4:5 (`aspect-ratio`), imza yaprak köşe, `loading="lazy"` (LCP hero'dadır) | `--radius-leaf`, `--color-surface-sunken` |
| Altyazı | "Temsilî görsel": konsept fotoğrafı gerçek kullanıcı fotoğrafı gibi sunulmaz | `--fs-caption`, `--color-text-muted` (4.57:1) |
| Dekoratif detay | Logodaki "B"nin yay + çapraz kesik geometrisinden türetilmiş ince kontur; **bir kez**, fotoğrafın sağ-alt köşesinin dışında, görselin üstüne binmez. Logo yeniden çizilmedi | `--story-motif-size`, `--story-motif-stroke` |
| Eyebrow | 15px 700, %14 harf aralığı, büyük harf CSS'le, #08783B (5.19:1) | `--color-story-eyebrow` |
| Başlık (h2) | Plus Jakarta Sans 700, `--fs-h1` boyutunda (36→56px); hero başlığı (96px) yine en büyük | `--fs-h1`, `--lh-tight` |
| Paragraf | En fazla 60 karakter | `--measure-narrow` |
| CTA | `.btn-outline`: yeşil çerçeve ve yazı, dolgu yok, 48px; hover tint zemin. `→` yok (yasak listesi) | `--color-primary`, `--color-outline-hover` |
| Kaydırma girişi | Fotoğraf alttan yukarı açılır, metin satırları sırayla gelir. Her öğe kendi `view()` zaman çizgisine bağlı: tamamen görünen satır her zaman tam opak | `--story-reveal-clip`, `--story-reveal-shift`, `--story-reveal-scale` |

**Hareket erişilebilirliği (hikâye):** Giriş yalnızca `prefers-reduced-motion: no-preference` ve `@supports ((animation-timeline: view()) and (animation-range: entry))` varken çalışır. Aksi hâlde içerik animasyonsuz ve tam görünür. Efekt dekoratif olduğu için JS yedeği yazılmadı (Modern Web Guidance: ilerletici geliştirme).

### 11d. Ürün kartları ve detay penceresi (I06) — yalnızca urunler.html

**Veri:** `js/urun-data.js` → `window.BENDEVAR_URUNLER` (tek dizi, 9 ürün). Alanlar: `id, kategori, ad, kisaAciklama, uzunAciklama, icerik[], guvenlikNotu, gorsel, alt, gunlukBedel`. **Konsept katalog:** marka/model/kapasite yazılmaz; `icerik` yalnızca fotoğrafta görünen parçaları sayar; görünmeyen aksesuar için "kiralamadan önce sor" notu düşülür; `gunlukBedel` her üründe `"— ₺ / gün"` yer tutucusudur. Sayfada görünür bir "konsept katalog" notu bulunur.

**Davranış:** `js/urunler.js` kartları çizer, filtreyi ve pencereyi yönetir.

| Öğe | Kural | Token |
|---|---|---|
| Filtre | Gerçek `<button>` + `aria-pressed`; seçili düğme dolgulu (yalnızca renk değil). `role="status"` kaç eşya gösterildiğini duyurur | `--radius-pill`, `--tap-min` |
| Kategori başlığı | İnce ayırıcı + h2 + kısa açıklama + adet; bölümler arası 80px. Tekdüzeliği kartları değiştirmeden kırar | `--color-border`, `--space-10` |
| Izgara | Mobil 1, tablet (≥768px) 2, masaüstü (≥1024px) 3 sütun | `--space-3` |
| Kart | Beyaz yüzey, 12px radius, 1px kenar; 4:3 görsel (`loading="lazy"`, 1600×1200) → h3 → tek satır açıklama (≥480px; daha darda kayar) → "Detayı gör" | `--color-surface`, `--radius-md`, `--color-border` |
| Tıklama alanı | Düğmenin `::after` katmanı kartı kaplar; tetikleyici her zaman gerçek `<button>`. Ekran okuyucu "Detayı gör, Matkap" duyar | — |
| Hover | Kenar koyulaşır; görsel ≤ %4 büyür — yalnızca `(hover: hover) and (pointer: fine)` ve reduced-motion kapalıyken | `--urun-hover-scale` |
| Pencere | Yerel `<dialog>`, `showModal()`, `closedby="any"`, `aria-labelledby` → ürün h2'si. #F5F7F5 zemin, en fazla 880px | `--urun-dialog-max`, `--radius-lg`, `--shadow-high` |
| Pencere düzeni | ≥768px: görsel solda (sticky), metin sağda; mobilde üst üste. × düğmesi sağ üstte, sticky, `aria-label="Kapat"` | `--tap-min` |
| Backdrop | #17251C %70 | `--color-backdrop` |
| Açılış | 200ms fade + scale 0.96 → 1 (`@starting-style`, `allow-discrete`, `overlay`); reduced-motion'da animasyon yok | `--dur-dialog`, `--dialog-enter-scale` |
| Arka plan kayması | `overscroll-behavior: contain` (pencere ve backdrop). `body`'ye `overflow: hidden` verilmez | — |
| Fiyat | Beyaz kutuda "— ₺ / gün" + her zaman görünen "Yer tutucu: fiyat henüz belirlenmedi" | `--color-surface` |

**Kapanma:** × düğmesi, Escape, dış tıklama (`closedby="any"`; desteklemeyen tarayıcıda basma + bırakma dışarıdaysa kapatan yedek). Odak tarayıcı tarafından açan düğmeye döner; dönmezse `close` olayında elle döndürülür. Pencere açıkken sayfa `inert` olduğu için Tab dışarı çıkmaz (elle odak tuzağı yok).

**Görsel tutarlılık notu:** G02–G09 aynı sahnede (yuvarlak taş platform, sol üstte sarmaşık, yeşil duvar, soldan sıcak ışık). G01 (matkap) dikdörtgen taş levha üzerinde ve bitkisizdir; görseller değiştirilemediği için olduğu gibi kullanıldı.

### 11e. Galeri ve büyük görünüm (I07) — yalnızca galeri.html

**İçerik:** `assets/images/galeri/gal01–gal06` (6 adet, 1600×1200 WebP; değiştirilmez). Görünür not: "Görseller konsept amaçlıdır. Gerçek kullanıcıları veya tamamlanmış kiralamaları göstermez." Alt metin sahneyi anlatır; kişiler kullanıcı, sahneler tamamlanmış kiralama olarak sunulmaz. Görsel listesi HTML'dedir; `js/gallery.js` listeyi DOM'dan okur (veri kopyası yok).

| Öğe | Kural | Token |
|---|---|---|
| Izgara | `ul` → `li > figure > button + figcaption`; 1 / 2 (≥768px) / 3 (≥1024px) sütun; satır aralığı 48px, sütun aralığı 32px | `--space-6`, `--space-4` |
| Görsel | 4:3, `object-fit: cover`, `loading="lazy"`, `decoding="async"`, gerçek `width/height` (1600×1200) | `--radius-md` |
| Tetikleyici | Gerçek `<button>`; ad = alt metin + ", büyük görüntüle" | — |
| Hover / odak | %35 koyulaşma + koyu hap içinde "Büyüt" (simge yok); `(hover: hover)` ve `:focus-visible`'da aynı ipucu. JS yoksa ipucu gizli | `--color-galeri-overlay`, `--color-lightbox-bg` |
| Kaydırma girişi | Her öğe kendi `view()` zaman çizelgesi, `entry 0%–100%`; aynı satır birlikte gelir. `@supports` + reduced-motion koruması | `--galeri-reveal-shift` |
| Büyük görünüm | Yerel `<dialog>`, `showModal()`, `closedby="any"`, `aria-labelledby` → açıklama. Zemin #17251C, en fazla 1200px; görsel `max-height: 100dvh − 12rem` | `--color-lightbox-bg`, `--lightbox-max`, `--lightbox-chrome` |
| Düzen | ≥768px: ‹ görsel › yan yana; mobilde oklar görselin altında. Üst şeritte sayaç (solda) ve × (sağda) | `--lightbox-nav-size`, `--tap-min` |
| Sayaç | `role="status"`, "Görsel 3 / 6" duyurur; toplam dizinin uzunluğundan hesaplanır | — |
| Klavye | ← / → geçiş (sondan başa döner), Escape kapatır (yerel). Otomatik geçiş yok | — |
| Backdrop | #17251C %88 | `--color-lightbox-backdrop` |
| Açılış | 200ms fade + scale; görsel değişiminde 200ms solma. Reduced-motion'da ikisi de yok | `--dur-dialog` |

**Kapanma ve odak:** I06 penceresiyle aynı sözleşme (×, Escape, dış tıklama + Safari yedeği; odak açan düğmeye döner).

### 11f. İlan bilgileri formu (I08) — yalnızca kirala.html

**Kapsam:** Yalnızca ön yüz gösterimi. Sunucu, veri tabanı, üyelik ve ödeme yok; `form`'da `action` yok, gönderim her durumda `preventDefault()` ile durdurulur. `js/validation.js` hiçbir veriyi kaydetmez (localStorage/cookie yok) ve göndermez (fetch/XHR yok). Sayfada görünür not: gerçek ilan oluşturulmaz, bilgiler kaydedilmez ve gönderilmez. JS yoksa kontrol düğmesi `disabled` kalır (veri hiçbir yere gidemez) ve `noscript` notu görünür.

| Öğe | Kural | Token |
|---|---|---|
| Düzen | ≥1024px: solda açıklama + dürüstlük notu (4/12, sticky), sağda form (8/12). Alanlar ≥768px iki sütun, altında tek sütun; açıklama alanı tam genişlik | `--ilan-form-max` |
| Gruplar | `fieldset` + `legend`: "Seninle ilgili" (ad, iletişim), "Eşyayla ilgili" (eşya, kategori, tarih, bedel, açıklama) | `--color-border` |
| Alan | Görünür `label`; en az 48px; 1px kenar (3.48:1); zorunlularda `required`. İsteğe bağlı tek alan etikette "(isteğe bağlı)" yazar | `--field-height`, `--color-field-border`, `--radius-sm` |
| Odak | Genel `:focus-visible` halkası, ana yeşil #08783B; alan kenarı da yeşile döner | `--color-focus` |
| Hata | 2px kırmızı kenar + hafif kırmızı zemin + alanın HEMEN altında ikon (Lucide circle-alert) + metin. Görsel durum `aria-invalid="true"`'a bağlıdır | `--color-field-error`, `--color-error-tint`, `--icon-size` |
| Bağlantı | Hata kimliği yalnızca hata varken `aria-describedby`'a eklenir (ipucundan önce) | — |
| Zamanlama | Boş zorunlu alan yalnızca gönderimde; dolu alan `blur`'da; hatalı alan düzeltilirken her tuşta yeniden kontrol (hata düzelince kalkar) | — |
| Duyuru | `blur` hataları tek `aria-live="polite"` bölgeden; başarısız gönderimde odak hata özetine (başlık + alanlara bağlantılar) | — |
| Başarı | `role="status"`, yeşil sol şerit + ikon: "Bilgileriniz biçimsel olarak geçerli. Bu bir ders projesidir; gerçek bir kiralama ilanı oluşturulmadı." Alan değişince kaldırılır | `--color-success-tint` |

**Kurallar:** iletişim = e-posta (`@` varsa) ya da 10 haneli Türkiye numarası (0 / +90 / 0090 önekli, boşluk-tire-parantez serbest). Tarih: `min` = bugün (yerel saat), geçmiş tarih `rangeUnderflow`. Bedel: `type="text"` + `inputmode="decimal"`, "150" / "150,50"; sıfır ve eksi reddedilir. **Yasak mesajlar:** "İlanınız yayınlandı/onaylandı", "Kiralama tamamlandı".

---

## 12. Yasak listesi (şablon klişeleri)

Frontend Design incelemesi ve marka brifi doğrultusunda bu sitede **kullanılmayacaklar**:

- Mor/indigo gradient, rastgele gradient yıkamaları
- Aynı radius + aynı gri gölgeli **özdeş kart ızgaraları** (SaaS kart kiti)
- Bilgi taşımayan **gereksiz/dekoratif ikonlar**, emoji ikonlar
- Her başlığın üstünde BÜYÜK HARFLİ, aralıklı "eyebrow" etiketi. **İstisnalar (istem brifleri):** ana sayfa hero'sundaki "Paylaşım ekonomisinin yeni hali" (I04) ve hikâye bölümündeki "Bizim hikâyemiz" (I05). İstem kısıtı tasarım sisteminden önce geldiği için uygulandı; başka bölümlere kopyalanmaz (aynı sayfada en fazla bu iki eyebrow).
- Başlıkta tek kelimeyi farklı renk/italik yapmak
- Buton ve bağlantı metnine `→` eklemek
- `A · B · C` biçimli meta dizileri, `KELİME — parça` etiketleri
- Sıra olmayan içerikte 01 / 02 / 03 numaralandırma (kiralama adımları gibi **gerçek** sıralar hariç)
- Her bölüme fade-up giriş animasyonu, kartlarda hover'da zıplama/büyüme
- Glassmorphism, neon parıltı, ağır/koyu gölge
- "Büyük sayı + küçük etiket + gradient vurgu" istatistik şeridi
- Doğrulanmamış sayılar ("10.000+ mutlu kullanıcı"), sahte yorumlar, uydurma adres/telefon
- Klişe pazarlama dili ("devrim niteliğinde", "eşsiz deneyim", "hayatını kolaylaştır")

---

## 13. Ses ve dil

- Komşuyla konuşur gibi: **sıcak, açık, abartısız**; "sen" dili.
- Buton metni eylemin ne yaptığını söyler: "Eşyaları keşfet", "Eşyanı listele". "Gönder", "Tıkla" gibi belirsiz ifadeler yok.
- Bir eylem akış boyunca aynı adı taşır (buton "Listele" diyorsa onay mesajı "Listelendi" der).
- Hata mesajı: ne oldu + nasıl düzelir. Özür dilemez, belirsiz değildir.
- Slogan yazımı: **"Sende yoksa, BENDEVAR"**. Brifte virgülden önce boşluk vardı ("Sende yoksa , BENDEVAR"); Türkçe yazım kuralına göre boşluk kaldırıldı.

---

## 14. UI UX Pro Max karşılaştırması (yalnızca danışman notu)

UI UX Pro Max'e **P2P marketplace / paylaşım ekonomisi** için soruldu. Önerileri **marka DNA'sının yerine geçmez**; yalnızca karşılaştırma ve erişilebilirlik kontrolü için kaydedildi.

| Konu | UI UX Pro Max önerisi | BendeVar kararı | Gerekçe |
|---|---|---|---|
| Ürün türü stili | "Vibrant & Block-based + Flat Design", ikincil "Bento Box Grid" | Organik editoryal, rafine minimal | Bento ve blok ızgaralar yasak listesindeki özdeş kart kalıbına yakın; marka "sakin ve güvenilir" |
| Palet (Marketplace P2P) | Güven moru #7C3AED + işlem yeşili #16A34A, zemin #FAF5FF | Marka yeşilleri korunur | Mor, yasak listesinde; marka paleti değiştirilemez. **Ortak nokta:** "işlem/başarı yeşili" önerisi BendeVar'ın yeşil kimliğiyle örtüşüyor |
| Palet (sürdürülebilir) | #059669 / #10B981, zemin #ECFDF5 | Marka yeşilleri korunur | Önerilen tonlar BendeVar paletine yakın; bu, yeşil seçiminin kategoriyle uyumlu olduğunu doğrular |
| Font eşleşmesi | "Friendly SaaS": Plus Jakarta Sans (tek aile); alternatif Outfit + Work Sans | Plus Jakarta Sans + Inter | Brifle uyumlu; Pro Max de Jakarta'yı "samimi, modern" olarak öneriyor. Inter gövdede daha yüksek okunurluk sağlar |
| İlk tasarım sistemi sorgusu | "Newsletter / Swiss Modernism 2.0", lacivert + altın, Crimson Pro | Kullanılmadı | Sonuç ürün türüyle eşleşmedi (akademik/bülten); skill kuralına göre daha dar sorguyla tekrarlandı |

**Pro Max'ten alınan erişilebilirlik notları (uygulandı):**
- Metin kontrastı en az 4.5:1 → tüm metin çiftleri yukarıdaki tablolarda doğrulandı.
- Odak halkası her etkileşimli öğede görünür; kalıcı (sticky) öğeler odağı örtmemeli → sticky header'a `scroll-padding-top` eklendi.
- `prefers-reduced-motion` gözetilir.
- Dokunma hedefi en az 44 × 44px.
- İkonlar emoji değil SVG (Lucide).

---

## 15. Dosya yapısı

```
BendeVars/
├── index.html          Ana Sayfa
├── hakkimizda.html     Hakkımızda
├── urunler.html        Eşyaları Keşfet
├── galeri.html         Galeri
├── kirala.html         Eşyanı Kirala
├── iletisim.html       İletişim
├── css/
│   ├── tokens.css      Tasarım tokenları (TEK değer kaynağı)
│   └── style.css       Temel stiller + ortak header/footer + yardımcılar
├── js/
│   ├── script.js       Ortak, küçük ilerletici geliştirmeler
│   ├── urun-data.js    Ürün verisi (I06, yalnızca urunler.html)
│   ├── urunler.js      Kart çizimi, filtre ve detay penceresi (I06)
│   ├── gallery.js      Galeri büyük görünümü (I07, yalnızca galeri.html)
│   └── validation.js   İlan formu doğrulaması, yalnızca ön yüz (I08, yalnızca kirala.html)
├── docs/
│   ├── design-system.md
│   └── design-dna.json
└── assets/             (mevcut görseller ve video — değiştirilmez)
```

**Kural:** `style.css` ve sonraki bileşen CSS'leri renk, font, boşluk ve radius değerlerini **yalnızca** `tokens.css` değişkenlerinden alır. Ham hex veya px değeri bileşen kurallarına yazılmaz.

---

## 16. Bu sürümü hangi skill nasıl etkiledi?

- **Design DNA:** Logo renkleri ölçüldü (#05AD55 / #FCFAF5); üç boyutlu DNA `design-dna.json` olarak yazıldı; efekt bütçesi "subtle-accent / lightweight" olarak sabitlendi.
- **Frontend Design:** Yön gerekçesi, plan → inceleme → revizyon döngüsü (SaaS kart kiti yerine yaprak köşe), yasak listesi ve yazım ilkeleri.
- **UI UX Pro Max:** P2P marketplace karşılaştırması ve erişilebilirlik kontrol listesi (danışman).
- **Modern Web Guidance (I10):** `legacy-scan` 2 bulgu (× düğmelerinde `commandfor` önerisi) — Invoker Commands polyfill gerektirdiği için değiştirilmedi. `view()` animasyonlu kaplarda `overflow: hidden` yerine `overflow: clip` (kaydırma kabı oluşturmaz); kural: **`view()` kullanan bir öğenin atası `overflow: hidden/auto/scroll` olmamalı**.
- **Design DNA (I10):** Token dışı renk/font taraması — ihlal yok.
- **Scrollcraft (I10):** Kaydırma efektleri konum konum ölçüldü; hero ve hikâye fotoğrafı efektlerinin hiç çalışmadığı bulundu ve düzeltildi.
- **UI UX Pro Max (I10, danışman):** WCAG 2.2 AA kontrol listesi (odak örtülmemesi, hedef boyutu, hareket azaltma, hata özeti) — karşılanıyor.
- **Taste Skill (I10):** Güvenlik uyarısı nedeniyle kullanılmadı.
- **Frontend Design (I09):** Footer sakin bir kapanış: dekorasyon yok, grupları başlık ve boşluk ayırır; tek vurgu sloganın başlık fontunda verilmesi. Etiket–değer listeleri (dt/dd), büyük harf etiket yok.
- **Design DNA (I09):** Koyu zemin #17251C (DNA'daki metin rengi), açık metin #F5F7F5 (DNA arka planı), logo yeşili yalnızca odakta; logo kenar karşıtlığı ölçülerek plaka gereksiz bulundu.
- **Frontend Design (I08):** Form tek vurgulu (yeşil düğme), beyaz yüzey; solda sakin açıklama ve dürüstlük notu. Hata ikon + metinle; mesajlar kısa, "sen" dilinde, ne yapılacağını söyler.
- **UI UX Pro Max (I08, danışman):** Görünür etiket, hatanın alanın altında ve `aria-describedby` ile bağlı olması, gönderimde odaklanan hata özeti, erken doğrulama yapmama, başarısız gönderimde girilenleri koruma — kontrol listesi olarak uygulandı.
- **Modern Web Guidance (I08):** `novalidate` + Constraint Validation API (`setCustomValidity`, `validity`); `aria-invalid="false"` ile başlangıç, hata kimliğinin yalnızca hata varken `aria-describedby`'a eklenmesi, tek nazik canlı bölge.
- **Frontend Design (I07):** Galeri "sergi duvarı": eşit 4:3 kareler, bol satır aralığı, sessiz altyazılar; büyük görünüm koyu "karanlık oda". Simge yerine tek kelime ("Büyüt"), numaralı etiket yok.
- **Scrollcraft (I07):** Satır satır sakin `view()` girişi; otomatik karusel yok; reduced-motion'da efekt yok.
- **Modern Web Guidance (I07):** `dialog` + `showModal()` + `closedby="any"` (I06 sözleşmesi); görsellerde `loading="lazy"` + gerçek boyutlar, lightbox görseline `fetchpriority` verilmedi (aynı dosya önbellekten gelir).
- **Frontend Design (I06):** Kartlar aynı oran ve bilgi sırasıyla sabit; ritim kategori başlıklarından (ayırıcı + h2 + açıklama + adet). Pencerede sticky görsel sütunu, sakin metin düğmesi, fiyatın görünür yer tutucu notuyla sunulması.
- **Modern Web Guidance (I06):** `dialog` + `showModal()`, `closedby="any"` ve Safari yedeği, `@starting-style` + `allow-discrete` + `overlay` ile açılış, `overscroll-behavior` ile kaydırma kilidi; `role="dialog"`/`aria-modal`/elle odak tuzağı yok.
- **Frontend Design (I05):** Hikâye bölümü şablon iki sütun yerine editoryal düzen: boş bırakılan 6. sütun, metnin fotoğrafın alt hizasına oturması, tek dekoratif detay, dolgusuz ikincil CTA.
- **Scrollcraft (I05):** Ana sayfa "bölümlü editoryal" anlatı olarak ele alındı; hikâye bölümüne tek bir "reveal" cihazı (fotoğraf, sonra metin satırları), sayaç/kaydırma işareti yok.
- **Modern Web Guidance (I05):** `animation-timeline: view()` + `animation-range: entry` için `@supports` ve reduced-motion koruması; dekoratif efekt olduğu için yedek kod yok; yalnızca `clip-path`, `opacity`, `translate`, `scale`.
- **Frontend Design (I04):** Hero kompozisyonu (sağda ürün odağı, solda negatif alan, başlık > açıklama > CTA), mobilde fotoğraf üstte / metin altta düzeni.
- **Scrollcraft (I04):** Tek ve sakin kaydırma efekti: hero çıkarken görselin %6 yaklaşması; sayaç, kaydırma işareti ve gradient yazı yok.
- **Modern Web Guidance (I04):** `fetchpriority="high"` yalnızca LCP görselinde, `picture` ile sanat yönetimi, scroll-driven animation için `@supports` ile ilerletici geliştirme (yedek kod yok), yukarıdaki videoda `loading="lazy"` yok ve video JS ile yalnızca masaüstünde ekleniyor.
- **Frontend Design (I03):** Açık mobil menü ayrı bir ekran gibi tasarlandı: dergi içindekiler sayfası ritmi (geniş tip, ince ayırıcılar, tek dolgu renkli öğe olarak CTA), kutu/kart yok.
- **Modern Web Guidance (I03):** `popover` (Newly available) yerine disclosure deseni; `aria-controls`/`aria-expanded`, `visibility` ile Tab dışı bırakma, `dvh` ile panel yüksekliği, reduced-motion'a isteğe bağlı geçiş.
- **Modern Web Guidance:** `clamp()` oranı ≤ 2.5, `text-wrap`, `font-size-adjust: from-font`, `aria-current`, reduced-motion'a isteğe bağlı geçiş, 320px reflow kuralları.
