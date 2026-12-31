/* =====================================================================
   BendeVar 2.0 — Eşya arama sayfası (js/arama.js) · P05
   ---------------------------------------------------------------------
   Yalnız urunler.html'de yüklenir.
     1. DURUM     — ölçütler adres çubuğunda (paylaşılabilir; geri/ileri)
     2. SEMT      — öneri kutusu (ARIA combobox) + "Konumumu kullan"
     3. ARAMA     — /api/listings; yükleniyor, boş, hata ve yeniden dene
     4. KARTLAR   — 4:3 görsel, yaklaşık bölge/uzaklık, fiyat, favori
     5. HARİTA    — Leaflet + OpenStreetMap; yüklenemezse liste çalışır
     6. FAVORİLER — hesapta kalıcı; girişsizken bu tarayıcıda geçici
     7. ÖNİZLEME  — native <dialog>

   Gizlilik:
   - Cihaz konumu yalnız "Konumumu kullan"a basınca istenir, 2 ondalığa
     (~1 km) yuvarlanır, adres çubuğuna yazılmaz; yalnız bu sekmede
     (sessionStorage) tutulur.
   - Harita karoları OpenStreetMap'e yalnız site kökünü Referer olarak
     gönderir; arama ölçütleri gitmez.
   ===================================================================== */

(function () {
  "use strict";

  const sayfa = document.querySelector("[data-arama-sayfa]");
  if (!sayfa) return;

  /* ---------- Yardımcılar ---------- */
  const $ = (s, kok) => (kok || document).querySelector(s);
  const $$ = (s, kok) => Array.from((kok || document).querySelectorAll(s));
  function el(tag, sinif, metin) {
    const n = document.createElement(tag);
    if (sinif) n.className = sinif;
    if (metin !== undefined && metin !== null) n.textContent = metin;
    return n;
  }
  const BVE = window.BVE;
  const GECIS = window.BVGecis;
  const BVKart = window.BVKart;
  const KIYAS = window.BVKarsilastir;
  const azalt = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" }); // 150 ya da 150,50
  const KM = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
  const tl = (kurus) => TL.format(kurus / 100) + " TL";
  // Konumlar yaklaşık (~1 km): 1 km'nin altını "0 km" diye göstermek yanıltır
  const mesafe = (km) => (km < 1 ? "1 km'den yakın" : KM.format(km) + " km");
  function sade(m) {
    return String(m || "").toLocaleLowerCase("tr")
      .replace(/[çğıöşüâîû]/g, (h) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" })[h])
      .normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function bugunTR() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  const gecerliTarih = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
  function gunYaz(s) {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(s + "T00:00:00Z"));
  }
  const KONDISYON = { new: "Yeni", like_new: "Yeni gibi", good: "İyi", fair: "Orta" };
  // Kategoriler: slug ve ad tek kaynaktan, sayfadaki çiplerden okunur
  const KATEGORI_AD = Object.fromEntries($$("[data-kategori]").filter((d) => d.dataset.kategori).map((d) => [d.dataset.kategori, d.textContent.trim()]));
  const ESKI_KATEGORI = { "ev-tamirat": "tamirat-yenileme", "kamp-outdoor": "kamp-piknik", teknoloji: "foto-video" }; // paylaşılmış eski adresler
  const SIRA_API = { uygunluk: "relevance", "fiyat-artan": "price_asc", "fiyat-azalan": "price_desc", mesafe: "distance" };
  const TESLIM_API = { elden: "pickup", getirir: "owner" };

  async function api(yol, secenek) {
    const s = Object.assign({ credentials: "same-origin", headers: {} }, secenek || {});
    s.headers = Object.assign({ accept: "application/json" }, s.headers);
    const r = await fetch(yol, s);
    let json = null;
    try { json = r.status === 204 ? null : await r.json(); } catch (e) { json = null; }
    if (!r.ok) {
      const hata = new Error((json && json.error && json.error.message) || "İstek başarısız oldu.");
      hata.durum = r.status;
      hata.alanlar = json && json.error && json.error.fields;
      throw hata;
    }
    return json;
  }

  /* ---------- Öğeler ---------- */
  const form = $("[data-arama-form]");
  const f = form.elements;
  const formDurum = $("[data-form-durum]");
  const konumGirdi = $("#a-konum");
  const bolgeGizli = $("[data-bolge]");
  const oneriListe = $("[data-oneri-liste]");
  const cihazDugme = $("[data-cihaz-konum]");
  const liste = $("[data-sonuc-liste]");
  const sayac = $("[data-sonuc-durum]");
  const sonucNot = $("[data-sonuc-not]");
  const sonucBaslik = $("[data-sonuc-baslik]");
  const bosKutu = $("[data-sonuc-bos]");
  const hataKutu = $("[data-sonuc-hata]");
  const sayfalar = $("[data-sayfalar]");
  const siralaSec = $("[data-sirala]");
  const favoriGorunumDugme = $("[data-favori-gorunum]");
  const filtreDialog = $("[data-filtre-dialog]");
  const filtreForm = $("[data-filtre-form]");
  const filtreSayi = $("[data-filtre-sayi]");
  const govde = $("[data-arama-govde]");

  const bugun = bugunTR();
  f.alis.min = bugun;
  f.iade.min = bugun;
  f.alis.addEventListener("change", () => { f.iade.min = f.alis.value || bugun; });

  /* -------------------------------------------------------------------
     1. DURUM — adres çubuğu ↔ ölçütler
     ------------------------------------------------------------------- */
  const CIHAZ_ANAHTAR = "bendevar-cihaz-konum";      // sessionStorage: {lat,lng} (2 ondalık)
  const FAVORI_ANAHTAR = "bendevar-favoriler";       // localStorage: girişsiz geçici favoriler
  const KONUM_ANAHTAR = "bendevar-konum";            // localStorage: header'daki semt (v2.js ile ortak)

  let bolgeler = [];          // /api/areas
  let cihaz = null;           // {lat,lng}
  let durum = bosDurum();
  let sonYanit = null;
  let istekNo = 0;
  let oturum = { girisli: false, csrf: null, ad: null };
  let favoriler = new Set();

  function bosDurum() {
    return { q: "", bolge: "", konumMetin: "", cihaz: false, nokta: "", yaricap: "", kategori: "", enaz: "", encok: "",
             alis: "", iade: "", kondisyon: [], teslim: [], sirala: "uygunluk", sayfa: 1, favoriler: false };
  }

  function urldenOku(arama) {
    const p = new URLSearchParams(arama);
    const d = bosDurum();
    d.q = (p.get("q") || "").trim().slice(0, 60);
    d.bolge = (p.get("bolge") || "").trim();
    const konum = (p.get("konum") || "").trim().slice(0, 120);
    if (konum === "cihaz") d.cihaz = true; else d.konumMetin = konum;
    const nk = /^(-?\d{1,2}(?:\.\d{1,2})?),(-?\d{1,3}(?:\.\d{1,2})?)$/.exec(p.get("nokta") || ""); // haritada seçilen bölgenin ortası
    if (nk && Math.abs(nk[1]) <= 90 && Math.abs(nk[2]) <= 180) { d.nokta = nk[0]; d.cihaz = false; d.bolge = ""; d.konumMetin = ""; }
    d.yaricap = ["1", "5", "10", "25"].includes(p.get("yaricap")) ? p.get("yaricap") : "";
    const kat = ESKI_KATEGORI[p.get("kategori")] || p.get("kategori");
    d.kategori = Object.prototype.hasOwnProperty.call(KATEGORI_AD, kat) ? kat : "";
    d.enaz = /^\d{1,6}$/.test(p.get("enaz") || "") ? p.get("enaz") : "";
    d.encok = /^\d{1,6}$/.test(p.get("encok") || "") ? p.get("encok") : "";
    d.alis = gecerliTarih(p.get("alis") || "") ? p.get("alis") : "";
    d.iade = gecerliTarih(p.get("iade") || "") ? p.get("iade") : "";
    d.kondisyon = (p.get("kondisyon") || "").split(",").filter((k) => KONDISYON[k]);
    d.teslim = (p.get("teslim") || "").split(",").filter((t) => TESLIM_API[t]);
    d.sirala = SIRA_API[p.get("sirala")] ? p.get("sirala") : "uygunluk";
    const s = Number(p.get("sayfa"));
    d.sayfa = Number.isInteger(s) && s > 1 && s < 1000 ? s : 1;
    d.favoriler = false; // 2026-12-22: favoriler yalnız Hesabım'da listelenir; Keşfet'te favori görünümü yok
    return d;
  }

  function urlYap(d) {
    const p = new URLSearchParams();
    if (d.favoriler) p.set("favoriler", "1");
    if (d.q) p.set("q", d.q);
    if (d.nokta) p.set("nokta", d.nokta);
    else if (d.cihaz) p.set("konum", "cihaz");
    else if (d.bolge) p.set("bolge", d.bolge);
    else if (d.konumMetin) p.set("konum", d.konumMetin);
    if (d.yaricap && (d.cihaz || d.bolge || d.nokta)) p.set("yaricap", d.yaricap);
    if (d.kategori) p.set("kategori", d.kategori);
    if (d.enaz) p.set("enaz", d.enaz);
    if (d.encok) p.set("encok", d.encok);
    if (d.alis && d.iade) { p.set("alis", d.alis); p.set("iade", d.iade); }
    if (d.kondisyon.length) p.set("kondisyon", d.kondisyon.join(","));
    if (d.teslim.length) p.set("teslim", d.teslim.join(","));
    if (d.sirala !== "uygunluk") p.set("sirala", d.sirala);
    if (d.sayfa > 1) p.set("sayfa", String(d.sayfa));
    const s = p.toString();
    return location.pathname + (s ? "?" + s : "");
  }

  const konumVar = (d) => Boolean(d.nokta ? true : d.cihaz ? cihaz : d.bolge);

  function apiSorgusu(d) {
    const p = new URLSearchParams();
    if (d.q) p.set("q", d.q);
    if (d.nokta) { const [la, ln] = d.nokta.split(","); p.set("lat", la); p.set("lng", ln); }
    else if (d.cihaz && cihaz) { p.set("lat", cihaz.lat.toFixed(2)); p.set("lng", cihaz.lng.toFixed(2)); }
    else if (d.bolge) p.set("area", d.bolge);
    if (d.yaricap && konumVar(d)) p.set("radiusKm", d.yaricap);
    if (d.kategori) p.set("category", d.kategori);
    if (d.enaz) p.set("minPrice", d.enaz);
    if (d.encok) p.set("maxPrice", d.encok);
    if (d.alis && d.iade) { p.set("start", d.alis); p.set("end", d.iade); }
    if (d.kondisyon.length) p.set("condition", d.kondisyon.join(","));
    if (d.teslim.length) p.set("delivery", d.teslim.map((t) => TESLIM_API[t]).join(","));
    p.set("sort", d.sirala === "mesafe" && !konumVar(d) ? "relevance" : SIRA_API[d.sirala]);
    if (d.sayfa > 1) p.set("page", String(d.sayfa));
    if (d.favoriler) p.set("ids", Array.from(favoriler).slice(0, 50).join(","));
    return p.toString();
  }

  /** Keşfet'teki yer, üst çubukla aynı kayıttadır (js/v2.js › BVKonum). Haritada seçilen bölgenin adı yoktur, kaydı değiştirmez. */
  function yerAdi(d) {
    const b = bolgeBul(d.bolge);
    return d.cihaz ? cihazYeri() : b ? b.name : d.konumMetin;
  }
  function konumEsle() { if (!durum.nokta && window.BVKonum) window.BVKonum.yaz(yerAdi(durum)); }

  /** Yeni ölçütleri uygula. gecmis: true → geri tuşuyla dönülebilir adım. */
  function degistir(yeni, secenek) {
    const o = Object.assign({ gecmis: true, odak: false, sayfaSifirla: true }, secenek);
    // Yeni bir semt ya da cihaz konumu seçilince haritadan seçilen bölge bırakılır
    if (!("nokta" in yeni) && (yeni.bolge || yeni.cihaz || yeni.konumMetin) && durum.nokta) { yeni = Object.assign({ yaricap: "" }, yeni, { nokta: "" }); }
    durum = Object.assign({}, durum, yeni);
    haritaElde = Boolean(o.haritadan);
    if (o.sayfaSifirla && !("sayfa" in yeni)) durum.sayfa = 1;
    if (!konumVar(durum)) { durum.yaricap = ""; if (durum.sirala === "mesafe") durum.sirala = "uygunluk"; }
    if ("alis" in yeni) { const v = planOku(); if (v) { v.alis = durum.alis; v.iade = durum.iade; planYaz(v); } } // plandaki toplam aynı günlerle hesaplansın
    const url = urlYap(durum);
    if (o.gecmis && url !== location.pathname + location.search) history.pushState({ arama: true }, "", url);
    else history.replaceState({ arama: true }, "", url);
    arayuzuDoldur();
    konumEsle();
    return ara({ odak: o.odak });
  }

  window.addEventListener("popstate", () => {
    durum = urldenOku(location.search);
    if (durum.cihaz && !cihaz) durum.cihaz = false;
    arayuzuDoldur();
    konumEsle();
    ara({ odak: false });
  });

  /* -------------------------------------------------------------------
     2. SEMT — öneri kutusu ve cihaz konumu
     ------------------------------------------------------------------- */
  function bolgeBul(slug) { return bolgeler.find((b) => b.slug === slug) || null; }
  function bolgeEslestir(metin) {
    // Sunucudaki bolgeEslestir ile aynı kural (backend/lib/bolgeler.js): ek ve boşluk farkı ile küçük yazım yanlışı sorun olmaz
    const hepsi = sade(metin).split(" ").filter(Boolean);
    const s = hepsi.filter((k) => !/^(?:mah|mh|mahalle|mahallesi|ilcesi|ilce|bandirma|balikesir|cevresi)$/.test(k)).join("") || (hepsi.includes("bandirma") ? "bandirma" : "");
    if (s.length < 2) return null;
    const ad = (b) => sade(b.name).replace(/ /g, "");
    const tam = bolgeler.find((b) => ad(b) === s) || bolgeler.find((b) => ad(b).startsWith(s));
    if (tam || bolgeler.length < 2) return tam || null;
    const adresten = adrestenBolge(hepsi);
    if (adresten || s.length < 5) return adresten;
    const sirali = bolgeler.map((b) => ({ b: b, fark: harfFarki(s, ad(b)) })).sort((x, y) => x.fark - y.fark);
    return sirali[0].fark <= (s.length >= 8 ? 2 : 1) && sirali[1].fark > sirali[0].fark ? sirali[0].b : null;
  }
  /** Tam adresin içindeki mahalle ("Levent Mah. Atatürk Cad. No: 5"). Kural backend/lib/bolgeler.js › adrestenBolge ile aynıdır. */
  const YOL_EKI = /^(?:sk|sok|sokak|sokagi|cd|cad|cadde|caddesi|blv|bulvar|bulvari|apt|apartmani|sitesi)$/;
  const BASKA_ILCE = "edremit ayvalik erdek gonen burhaniye bigadic susurluk manyas marmara karesi altieylul sindirgi dursunbey havran ivrindi kepsut savastepe balya gomec".split(" ");
  function adrestenBolge(k) {
    const baskaIl = (window.BVIller || []).map((x) => sade(x[0])).filter((x) => x !== "balikesir");
    if (k.length < 2 || k.some((x) => BASKA_ILCE.includes(x) || baskaIl.includes(x))) return null;
    let en = null;
    bolgeler.filter((b) => b.neighborhood).forEach((b) => {
      const ad = sade(b.name).replace(/ /g, "");
      for (let i = 0; i < k.length; i++) for (let n = 1; n <= 3 && i + n <= k.length; n++) {
        const parca = k.slice(i, i + n).join(""), sonra = k[i + n] || "", tam = parca === ad;
        if ((!tam && (ad.length < 7 || harfFarki(parca, ad) > 1)) || YOL_EKI.test(sonra)) continue;
        const puan = (/^(?:mah|mh|mahalle|mahallesi)$/.test(sonra) ? 4 : 2) + (tam ? 1 : 0);
        if (!en || puan > en.puan || (puan === en.puan && i < en.i)) en = { b: b, puan: puan, i: i };
      }
    });
    return en ? en.b : k.includes("bandirma") ? bolgeler.find((b) => b.type === "ilce") || null : null;
  }
  function harfFarki(a, b) {
    let onceki = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const satir = [i];
      for (let j = 1; j <= b.length; j++) satir[j] = Math.min(onceki[j] + 1, satir[j - 1] + 1, onceki[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      onceki = satir;
    }
    return onceki[b.length];
  }

  // Cihaz konumunun okunur adı: hizmet bölgesindeyse en yakın mahalle, değilse en yakın il merkezi.
  // Dış adres servisi yok; hesap tarayıcıda yapılır ve yaklaşıktır.
  const kabacaKm = (a, lat, lng) => Math.hypot((a.lat - lat) * 111.2, (a.lng - lng) * 111.2 * Math.cos(lat * Math.PI / 180));
  function enYakinBolge(n, sinir) {
    let iyi = null;
    bolgeler.forEach((b) => {
      if (typeof b.lat !== "number") return;
      const km = kabacaKm(n, b.lat, b.lng) + (b.type === "ilce" ? 0.6 : 0); // eşit yakınlıkta mahalle adı daha bilgilendirici
      if (km <= sinir && (!iyi || km < iyi.km)) iyi = { km: km, b: b };
    });
    return iyi && iyi.b;
  }
  function cihazYeri() {
    if (!cihaz) return "";
    const b = enYakinBolge(cihaz, 3) || (enYakinBolge(cihaz, 25) && bolgeler.find((x) => x.type === "ilce"));
    if (b) return b.type === "ilce" ? b.name + " çevresi" : b.name + ", " + b.district;
    const il = (window.BVIller || []).map((x) => ({ ad: x[0], km: kabacaKm(cihaz, x[1], x[2]) })).sort((x, y) => x.km - y.km)[0];
    return il && il.km < 150 ? il.ad + " çevresi" : "Bulunduğun yer";
  }

  let oneriler = [];
  let oneriSecili = -1;

  function oneriKapat() {
    oneriListe.hidden = true;
    konumGirdi.setAttribute("aria-expanded", "false");
    konumGirdi.removeAttribute("aria-activedescendant");
    oneriSecili = -1;
  }

  function oneriGoster() {
    const s = sade(konumGirdi.value).replace(/ (?:mah|mh|mahalle|mahallesi)$/, "");
    oneriler = s.length
      ? bolgeler.filter((b) => sade(b.name + " " + b.district).split(" ").some((k) => k.startsWith(s)) || sade(b.label).startsWith(s)).slice(0, 8)
      : bolgeler.filter((b) => b.type === "ilce").slice(0, 8);
    if (!oneriler.length) { const b = bolgeEslestir(konumGirdi.value); if (b) oneriler = [b]; } // tam adres yazıldıysa içindeki mahalle
    oneriListe.replaceChildren();
    if (!oneriler.length) {
      const bos = el("li", "v2-oneri__bos", "Bu adla bir semt yok. BendeVar şu an Bandırma ve mahallelerinde hizmet veriyor.");
      bos.setAttribute("role", "option");
      bos.setAttribute("aria-disabled", "true");
      bos.id = "a-oneri-bos";
      oneriListe.append(bos);
    }
    oneriler.forEach((b, i) => {
      const li = el("li", "v2-oneri__secenek");
      li.id = "a-oneri-" + i;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.dataset.slug = b.slug;
      li.append(el("span", "v2-oneri__ad", b.name), el("span", "v2-oneri__ilce", b.type === "ilce" ? "İlçe, " + b.city : b.district + ", " + b.city));
      oneriListe.append(li);
    });
    oneriListe.hidden = false;
    BVE.yerlestir(oneriListe, konumGirdi);
    konumGirdi.setAttribute("aria-expanded", "true");
    oneriIsaretle(-1);
  }

  function oneriIsaretle(i) {
    oneriSecili = i;
    $$("[role=option]", oneriListe).forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    if (i >= 0 && oneriler[i]) {
      konumGirdi.setAttribute("aria-activedescendant", "a-oneri-" + i);
      $("#a-oneri-" + i).scrollIntoView({ block: "nearest" });
    } else {
      konumGirdi.removeAttribute("aria-activedescendant");
    }
  }

  function bolgeSec(b) {
    konumGirdi.value = b ? b.name : "";
    bolgeGizli.value = b ? b.slug : "";
    cihazDugme.removeAttribute("aria-pressed");
    oneriKapat();
  }
  /** Öneriden seçilen semt hemen uygulanır; forma yazılıp henüz aranmamış eşya ve günler silinmez. */
  function bolgeUygula(b) {
    const q = f.q.value, alis = f.alis.value, iade = f.iade.value;
    bolgeSec(b);
    formYaz("");
    degistir({ bolge: b.slug, konumMetin: "", cihaz: false });
    f.q.value = q; f.alis.value = alis; f.iade.value = iade;
    f.iade.min = alis || bugun;
    ozetYaz();
  }

  konumGirdi.addEventListener("input", () => {
    bolgeGizli.value = "";
    if (durum.cihaz) cihazDugme.removeAttribute("aria-pressed");
    konumGirdi.removeAttribute("aria-invalid");
    oneriGoster();
  });
  konumGirdi.addEventListener("focus", () => { if (!konumGirdi.value) oneriGoster(); });
  konumGirdi.addEventListener("keydown", (o) => {
    const acik = !oneriListe.hidden;
    if (o.key === "ArrowDown") {
      o.preventDefault();
      if (!acik) oneriGoster();
      if (oneriler.length) oneriIsaretle(Math.min(oneriler.length - 1, oneriSecili + 1));
    } else if (o.key === "ArrowUp") {
      if (!acik) return;
      o.preventDefault();
      oneriIsaretle(Math.max(-1, oneriSecili - 1));
    } else if (o.key === "Enter" && acik && oneriSecili >= 0) {
      o.preventDefault();
      bolgeUygula(oneriler[oneriSecili]);
    } else if (o.key === "Escape" && acik) {
      o.preventDefault();
      oneriKapat();
    }
  });
  oneriListe.addEventListener("pointerdown", (o) => o.preventDefault()); // odak girdide kalsın
  oneriListe.addEventListener("click", (o) => {
    const li = o.target.closest("[data-slug]");
    if (li) bolgeUygula(bolgeBul(li.dataset.slug));
  });
  konumGirdi.addEventListener("blur", () => setTimeout(oneriKapat, 0));

  /* Dar ekran: yer ve tarihler kapalı özette durur. Özet, alanlardaki değeri olduğu gibi söyler; hata varsa kendiliğinden açılır. */
  const ozet = $("[data-ozet]");
  function ozetAc(ac) { form.toggleAttribute("data-acik", ac); ozet.setAttribute("aria-expanded", String(ac)); }
  function ozetYaz() {
    const yer = konumGirdi.value.trim(), a = f.alis.value, i = f.iade.value;
    $("[data-ozet-yer]", ozet).textContent = yer || "Tüm semtler";
    $("[data-ozet-gun]", ozet).textContent = a && i ? gunYaz(a) + " – " + gunYaz(i) : a || i ? "Tarih eksik" : "Tarih seç";
  }
  ozet.addEventListener("click", () => ozetAc(!form.hasAttribute("data-acik")));
  ["input", "change"].forEach((t) => form.addEventListener(t, ozetYaz));
  form.addEventListener("keydown", (o) => {
    if (o.key !== "Escape" || o.defaultPrevented || !form.hasAttribute("data-acik") || !o.target.closest("[data-yer-gun]") || !ozet.checkVisibility()) return;
    ozetAc(false); ozet.focus();
  });

  function formYaz(metin, tur) {
    if (tur === "hata") ozetAc(true);
    formDurum.textContent = metin || "";
    if (tur) formDurum.dataset.tur = tur; else delete formDurum.dataset.tur;
  }

  cihazDugme.addEventListener("click", () => {
    if (!("geolocation" in navigator)) {
      formYaz("Bu tarayıcı konum paylaşmayı desteklemiyor. Listeden semtini seçebilirsin.", "hata");
      konumGirdi.focus();
      return;
    }
    cihazDugme.setAttribute("aria-busy", "true");
    formYaz("Konum izni isteniyor…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        cihazDugme.removeAttribute("aria-busy");
        cihaz = { lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100 };
        try { sessionStorage.setItem(CIHAZ_ANAHTAR, JSON.stringify(cihaz)); } catch (e) { /* özel mod */ }
        konumGirdi.value = cihazYeri();
        konumGirdi.removeAttribute("aria-invalid");
        bolgeGizli.value = "";
        cihazDugme.setAttribute("aria-pressed", "true");
        const uzak = !enYakinBolge(cihaz, 25);
        formYaz(uzak ? "Konumun: " + cihazYeri() + ". İlanlar şu an Bandırma'da; en yakından uzağa sıralandı." : "Konumun: " + cihazYeri() + ". Yaklaşık kullanılır; tam konumun kaydedilmez.");
        degistir({ cihaz: true, bolge: "", konumMetin: "", sirala: durum.sirala === "uygunluk" ? "mesafe" : durum.sirala });
      },
      (hata) => {
        cihazDugme.removeAttribute("aria-busy");
        const mesaj = hata.code === 1
          ? "Konum izni verilmedi. Sorun değil: semtini listeden seçebilirsin."
          : hata.code === 3
            ? "Konum zamanında alınamadı. Yeniden dene ya da semtini listeden seç."
            : "Konum şu an alınamadı. Semtini listeden seçebilirsin.";
        formYaz(mesaj, "hata");
        konumGirdi.focus();
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 },
    );
  });

  /* ---------- Arama formu ---------- */
  form.addEventListener("input", (o) => { if (o.target.name !== "konum") o.target.removeAttribute("aria-invalid"); });
  form.addEventListener("submit", (o) => {
    o.preventDefault();
    oneriKapat();
    formYaz("");
    const q = f.q.value.trim().replace(/\s+/g, " ").slice(0, 60);
    let bolge = bolgeGizli.value;
    let cihazKullan = durum.cihaz && cihazDugme.getAttribute("aria-pressed") === "true";
    const yazilan = konumGirdi.value.trim().slice(0, 120);
    let konumMetin = "";
    if (cihazKullan && yazilan === cihazYeri()) {
      bolge = "";
    } else if (yazilan && !bolge) {
      cihazKullan = false;
      const b = bolgeEslestir(yazilan);
      // Hizmet verilmeyen yer de seçilebilir (üst çubuktaki gibi): bütün ilanlar gelir, sonuç notu bunu açıkça söyler
      if (b) { bolgeSec(b); bolge = b.slug; } else konumMetin = yazilan;
    }
    if (bolge) cihazKullan = false;
    if (!yazilan && !cihazKullan) bolge = "";
    const alis = f.alis.value;
    const iade = f.iade.value;
    if ((alis && !iade) || (!alis && iade)) {
      const eksik = alis ? f.iade : f.alis;
      eksik.setAttribute("aria-invalid", "true");
      formYaz("Müsaitliğe bakmak için alış ve iade tarihini birlikte seç.", "hata");
      eksik.focus();
      return;
    }
    if (alis && alis < bugun) {
      f.alis.setAttribute("aria-invalid", "true");
      formYaz("Alış tarihi bugünden önce olamaz.", "hata");
      f.alis.focus();
      return;
    }
    if (alis && iade <= alis) {
      f.iade.setAttribute("aria-invalid", "true");
      formYaz("İade, alıştan en az bir gün sonra olmalı.", "hata");
      f.iade.focus();
      return;
    }
    ozetAc(false);
    BVE.sonAramalar.ekle(q);
    degistir({ q: q, bolge: bolge, cihaz: cihazKullan, konumMetin: konumMetin, alis: alis, iade: iade, favoriler: false }, { odak: true });
  });

  // "Ne lazım?" önerileri: ilan, kategori, yazım düzeltmesi; boşken son aramalar
  const qListe = el("ul", "bve-oneri");
  qListe.id = "a-q-liste";
  qListe.hidden = true;
  qListe.setAttribute("aria-label", "Arama önerileri");
  f.q.parentElement.classList.add("bve-oneri-kap");
  f.q.after(qListe);
  const qKutu = BVE.aramaKutusu({
    girdi: f.q, liste: qListe, bos: BVE.sonAramaSatirlari, sonuc: BVE.oneriSatirlari,
    sec: (s) => {
      if (s.ilan) { location.href = ilanAdresi(s.ilan); return; }
      if (s.kategori) { f.q.value = ""; degistir({ q: "", kategori: s.kategori }, { odak: true }); return; }
      if (s.q) { f.q.value = s.q; form.requestSubmit(); }
    },
  });
  form.addEventListener("submit", () => qKutu.kapat());

  /* ---------- Araç çubuğu: kategori, sıralama, favoriler, filtreler ---------- */
  const digerPanel = $("[data-diger-panel]"), digerDugme = $("[data-diger-ac]");
  $("[data-kategoriler]").addEventListener("click", (o) => {
    const d = o.target.closest("[data-kategori]");
    if (!d) return;
    if (digerPanel.contains(d)) { digerPanel.hidePopover(); digerDugme.focus({ preventScroll: true }); }
    degistir({ kategori: d.dataset.kategori });
  });
  digerPanel.addEventListener("toggle", (o) => {
    if (o.newState !== "open") return;
    const r = digerDugme.getBoundingClientRect(), g = digerPanel.offsetWidth;
    digerPanel.style.left = Math.max(12, Math.min(r.left, innerWidth - g - 12)) + "px";
    digerPanel.style.top = r.bottom + 8 + "px";
  });
  addEventListener("scroll", () => { if (digerPanel.matches(":popover-open")) digerPanel.hidePopover(); }, { passive: true });
  const SIRA_TERCIH = "bendevar-siralama"; // yalnız görünüm tercihi; ölçütsüz açılan Keşfet'te uygulanır
  siralaSec.addEventListener("change", () => {
    BVCerez.sakla(SIRA_TERCIH, /^fiyat/.test(siralaSec.value) ? siralaSec.value : "");
    degistir({ sirala: siralaSec.value });
  });
  if (favoriGorunumDugme) favoriGorunumDugme.addEventListener("click", () => degistir({ favoriler: !durum.favoriler }, { odak: true }));

  function filtreSayisi(d) {
    return (d.yaricap && !d.nokta && konumVar(d) ? 1 : 0) + (d.enaz || d.encok ? 1 : 0) + d.kondisyon.length + d.teslim.length;
  }

  $("[data-filtre-ac]").addEventListener("click", (o) => {
    const fe = filtreForm.elements;
    const konum = konumVar(durum);
    $$("input[name=yaricap]", filtreForm).forEach((r) => { r.checked = r.value === (konum ? durum.yaricap : ""); r.disabled = !konum && r.value !== ""; });
    $("[data-yaricap-ipucu]").hidden = konum;
    fe.enaz.value = durum.enaz;
    fe.encok.value = durum.encok;
    $$("input[name=kondisyon]", filtreForm).forEach((c) => { c.checked = durum.kondisyon.includes(c.value); });
    $$("input[name=teslim]", filtreForm).forEach((c) => { c.checked = durum.teslim.includes(c.value); });
    $("[data-fiyat-hata]").hidden = true;
    [fe.enaz, fe.encok].forEach((x) => x.removeAttribute("aria-invalid"));
    if (document.activeElement !== o.currentTarget) o.currentTarget.focus({ preventScroll: true });
    filtreUygula.textContent = "Uygula";
    filtreDialog.showModal();
  });

  // Seçim değiştikçe kaç ilan kalacağı düğmede yazar; pencere kapanmadan sonuç bilinir
  const filtreUygula = $("[type=submit]", filtreForm);
  let filtreNo = 0, filtreZaman = 0;
  function filtreFormu() {
    const fe = filtreForm.elements;
    const enaz = fe.enaz.value.trim(), encok = fe.encok.value.trim();
    if ([enaz, encok].some((v) => v !== "" && !/^\d{1,6}$/.test(v)) || (enaz && encok && Number(enaz) > Number(encok))) return null;
    const secili = (ad) => $$("input[name=" + ad + "]:checked", filtreForm).map((c) => c.value);
    return { yaricap: (secili("yaricap")[0] || ""), enaz, encok, kondisyon: secili("kondisyon"), teslim: secili("teslim"), sayfa: 1 };
  }
  filtreForm.addEventListener("input", () => {
    clearTimeout(filtreZaman);
    const no = ++filtreNo;
    filtreZaman = setTimeout(async () => {
      const secim = filtreFormu();
      if (!secim) { filtreUygula.textContent = "Uygula"; return; }
      try {
        const y = await api("/api/listings?" + apiSorgusu(Object.assign({}, durum, secim)));
        if (no === filtreNo && filtreDialog.open) filtreUygula.textContent = y.total ? y.total + " ilanı göster" : "Uyan ilan yok";
      } catch (e) { if (no === filtreNo) filtreUygula.textContent = "Uygula"; }
    }, 220);
  });
  $("[data-filtre-kapat]").addEventListener("click", () => filtreDialog.close());
  filtreDialog.addEventListener("click", (o) => { if (o.target === filtreDialog) filtreDialog.close(); });
  $("[data-filtre-temizle]").addEventListener("click", () => {
    filtreForm.reset();
    filtreDialog.close();
    degistir({ yaricap: "", enaz: "", encok: "", kondisyon: [], teslim: [] });
  });
  filtreForm.addEventListener("submit", (o) => {
    const fe = filtreForm.elements;
    const enaz = fe.enaz.value.trim();
    const encok = fe.encok.value.trim();
    const hata = $("[data-fiyat-hata]");
    const gecersiz = (v) => v !== "" && !/^\d{1,6}$/.test(v);
    let mesaj = "";
    if (gecersiz(enaz) || gecersiz(encok)) mesaj = "Fiyatı tam sayı olarak yaz (TL).";
    else if (enaz && encok && Number(enaz) > Number(encok)) mesaj = "En çok fiyat, en azdan küçük olamaz.";
    if (mesaj) {
      o.preventDefault();
      hata.textContent = mesaj;
      hata.hidden = false;
      const hedef = gecersiz(enaz) ? fe.enaz : fe.encok;
      hedef.setAttribute("aria-invalid", "true");
      hedef.focus();
      return;
    }
    const secili = (ad) => $$("input[name=" + ad + "]:checked", filtreForm).map((c) => c.value);
    const yaricap = (filtreForm.querySelector("input[name=yaricap]:checked") || {}).value || "";
    degistir({ yaricap: yaricap, enaz: enaz, encok: encok, kondisyon: secili("kondisyon"), teslim: secili("teslim") });
  });

  /** Ölçütleri forma ve araç çubuğuna yansıtır. */
  function arayuzuDoldur() {
    f.q.value = durum.q;
    const b = bolgeBul(durum.bolge);
    konumGirdi.value = durum.cihaz ? cihazYeri() : b ? b.name : durum.konumMetin;
    bolgeGizli.value = b ? b.slug : "";
    if (durum.cihaz) cihazDugme.setAttribute("aria-pressed", "true"); else cihazDugme.removeAttribute("aria-pressed");
    f.alis.value = durum.alis;
    f.iade.value = durum.iade;
    f.iade.min = durum.alis || bugun;
    ozetYaz();
    $$("[data-kategori]").forEach((d) => d.setAttribute("aria-pressed", String(d.dataset.kategori === durum.kategori)));
    const diger = $('[data-kategori][aria-pressed="true"]', digerPanel);
    digerDugme.toggleAttribute("data-secili", Boolean(diger));
    $("[data-diger-ad]").textContent = diger ? diger.textContent : "Diğer";
    digerDugme.setAttribute("aria-label", diger ? "Diğer kategoriler, seçili: " + diger.textContent : "Diğer kategoriler");
    siralaSec.value = durum.sirala;
    siralaSec.querySelector("option[value=mesafe]").disabled = !konumVar(durum);
    siralaSec.querySelector("option[value=uygunluk]").textContent = konumVar(durum) ? "Önce yakındakiler" : "En çok favorilenen";
    if (favoriGorunumDugme) favoriGorunumDugme.setAttribute("aria-pressed", String(durum.favoriler));
    const n = filtreSayisi(durum);
    filtreSayi.hidden = n === 0;
    filtreSayi.textContent = n ? String(n) : "";
    filtreSayi.setAttribute("aria-label", n + " filtre etkin");
    etkinleriCiz();
  }

  /* Etkin ölçütler: her biri tek dokunuşla kaldırılır. Ölçüt yokken satır hiç yer tutmaz. */
  const etkinKutu = el("div", "bve-etkin");
  etkinKutu.setAttribute("role", "group");
  etkinKutu.setAttribute("aria-label", "Etkin ölçütler");
  etkinKutu.hidden = true;
  document.querySelector("[data-sonuc-not]").after(etkinKutu);
  /* Ana sayfadaki plandan gelindiyse plandaki ilanlar burada, sonuçlardan önce durur (kategori ya da arama bunları gizlemez).
     Aynı ilan numaraları, aynı günler ve aynı yanıt kullanılır (js/plan-veri.js); alttaki liste yalnız alternatiftir. */
  const PV = window.BVPlan;
  const planSerit = el("section", "v2-planda");
  planSerit.setAttribute("aria-labelledby", "planda-baslik");
  planSerit.hidden = true;
  document.querySelector(".v2-arama__sonuc-ust").before(planSerit);
  const planOku = () => { const v = PV.oku(); return v && v.kesif && Array.isArray(v.kesif.esyalar) ? v : null; };
  const planYaz = PV.yaz;
  const planEsyasi = () => { const v = planSerit.hidden ? null : planOku(); return v && durum.q ? v.kesif.esyalar.find((e) => e.q === durum.q) || null : null; };
  let planNo = 0;
  async function planCiz() {
    const v = planOku(), no = ++planNo;
    if (!v || !v.kesif.esyalar.length) { planSerit.hidden = true; return; }
    const bilgi = await Promise.all(v.kesif.esyalar.map((e) => (e.id ? PV.ilan(e.id) : { durum: "yok" })));
    if (no !== planNo) return;
    const dugmeler = () => Array.from(planSerit.querySelectorAll("a, button"));
    const odak = planSerit.contains(document.activeElement) ? dugmeler().indexOf(document.activeElement) : -1;
    const gun = PV.gunSayisi(v.alis, v.iade), p = gun > 0 ? "&alis=" + v.alis + "&iade=" + v.iade : "";
    let gunluk = 0, uygun = 0;
    const ul = el("ul");
    ul.append(...v.kesif.esyalar.map((e, i) => {
      const b = bilgi[i], x = b.ilan, li = el("li"), neden = x ? PV.engel(x, v.alis, v.iade) : { yok: "Bu eşya için ilan bulunamadı.", kapali: "Seçtiğin ilan artık yayında değil.", hata: "İlan alınamadı." }[b.durum];
      if (x && !neden) { gunluk += x.dailyPriceKurus; uygun++; }
      const govde = el("div", "v2-planda__metin");
      if (x) {
        li.dataset.ilanNo = String(x.id);
        const a = el("a", "v2-planda__bag");
        a.href = "ilan.html?id=" + x.id + p;
        const g = el("span", "v2-planda__gorsel");
        if (x.image) { const img = el("img"); img.src = x.image.src; img.alt = ""; img.width = 400; img.height = 300; img.decoding = "async"; g.append(img); }
        a.append(g, el("span", "v2-planda__ad", x.title));
        const f = el("p", "v2-planda__fiyat");
        f.append(el("strong", "", PV.tl(x.dailyPriceKurus)), " / gün");
        li.append(a);
        govde.append(f);
      } else govde.append(el("p", "v2-planda__ad", e.ad));
      if (neden) govde.append(el("p", "v2-planda__engel", neden));
      const secili = durum.q === e.q, n = el("button", "v2-planda__alt", secili ? "Aşağıda alternatifleri" : "Alternatifleri gör");
      n.type = "button";
      n.setAttribute("aria-pressed", String(secili));
      n.setAttribute("aria-label", e.ad + " için alternatifleri göster");
      n.addEventListener("click", () => degistir(secili ? { q: "", kategori: v.kesif.kategori } : { q: e.q, kategori: e.kategori || "", enaz: "", encok: "", kondisyon: [], teslim: [] }));
      govde.append(n);
      li.append(govde);
      return li;
    }));
    const baslik = el("h2", "v2-planda__baslik", "Planındaki ilanlar");
    baslik.id = "planda-baslik";
    const eksik = v.kesif.esyalar.length - uygun;
    const toplam = el("p", "v2-planda__toplam", !uygun ? "Toplam yok" : (gun > 0 ? gun + " gün için yaklaşık " + PV.tl(gunluk * gun) : PV.tl(gunluk) + " / gün") + (eksik ? ", " + eksik + " eşya hariç" : ""));
    toplam.setAttribute("role", "status");
    const don = el("a", "v2-bag", "Plana dön");
    don.href = "index.html#plan";
    const kapat = el("button", "v2-planda__kapat");
    kapat.type = "button";
    kapat.setAttribute("aria-label", "Plandaki ilanları bu sayfada gizle");
    kapat.append(BVE.svg(BVE.IKON.kapat, { "stroke-width": "2" }));
    kapat.addEventListener("click", () => { const y = planOku(); if (y) { delete y.kesif; planYaz(y); } planNo++; planSerit.hidden = true; planIsaretle(); sonucBaslik.focus({ preventScroll: true }); });
    const ust = el("div", "v2-planda__ust");
    ust.append(baslik, toplam, don, kapat);
    planSerit.replaceChildren(ust, ul);
    planSerit.hidden = false;
    planIsaretle();
    if (odak >= 0) (dugmeler()[odak] || kapat).focus({ preventScroll: true });
  }
  /** Sonuç başlığı alternatifi söyler; plandaki ilan sonuçlarda da çıkarsa kartında yazar. */
  function planIsaretle() {
    const e = planEsyasi(), v = planSerit.hidden ? null : planOku(), idler = v ? v.kesif.esyalar.map((x) => String(x.id)) : [];
    if (e && !durum.favoriler) sonucBaslik.textContent = e.ad + " için alternatifler";
    $$(".v2-kart[data-ilan]", liste).forEach((k) => {
      const eski = $(".v2-kart__planda", k), var_ = idler.includes(k.dataset.ilan);
      if (eski && !var_) eski.remove();
      if (!eski && var_) k.append(el("span", "v2-kart__planda", "Planında"));
    });
  }

  let etkinOnce = new Set();
  function etkinOlcutler() {
    const d = durum, x = [];
    if (d.q) x.push(["“" + d.q + "”", { q: "" }]);
    const b = bolgeBul(d.bolge);
    if (d.nokta) x.push(["Haritadaki bölge", { nokta: "", yaricap: "" }]);
    else if (d.cihaz) x.push([cihazYeri(), { cihaz: false, yaricap: "" }]);
    else if (b) x.push([b.name, { bolge: "", yaricap: "" }]);
    else if (d.konumMetin) x.push([d.konumMetin, { konumMetin: "" }]);
    if (d.yaricap && !d.nokta) x.push([d.yaricap + " km içinde", { yaricap: "" }]);
    if (d.alis && d.iade) x.push([gunYaz(d.alis) + " – " + gunYaz(d.iade), { alis: "", iade: "" }]);
    if (d.enaz || d.encok) x.push([d.enaz && d.encok ? d.enaz + "–" + d.encok + " TL" : d.enaz ? "En az " + d.enaz + " TL" : "En çok " + d.encok + " TL", { enaz: "", encok: "" }]);
    d.kondisyon.forEach((k) => x.push([KONDISYON[k], { kondisyon: d.kondisyon.filter((y) => y !== k) }]));
    d.teslim.forEach((t) => x.push([t === "elden" ? "Elden teslim" : "Sahibi getirir", { teslim: d.teslim.filter((y) => y !== t) }]));
    return x;
  }
  function etkinleriCiz() {
    const x = etkinOlcutler();
    planCiz();
    etkinKutu.hidden = !x.length;
    const simdi = new Set(x.map((y) => y[0]));
    etkinKutu.replaceChildren(...x.map(([ad, yeni]) => {
      const n = el("button", "bve-etkin__cip");
      n.type = "button";
      n.append(el("span", "", ad), BVE.svg(BVE.IKON.kapat, { "stroke-width": "2" }));
      n.setAttribute("aria-label", ad + " ölçütünü kaldır");
      n.addEventListener("click", async () => {
        const sira = Array.from(etkinKutu.children).indexOf(n);
        if (!azalt() && n.animate) await n.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.92)" }], { duration: 110, easing: "ease-out" }).finished.catch(() => {});
        await degistir(yeni);
        (etkinKutu.children[Math.min(sira, etkinKutu.children.length - 1)] || sonucBaslik).focus({ preventScroll: true });
      });
      if (!etkinOnce.has(ad) && etkinOnce.size && !azalt() && n.animate) n.animate([{ opacity: 0, transform: "scale(0.92)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(0.23,1,0.32,1)" });
      return n;
    }));
    if (x.length > 1) {
      const t = el("button", "bve-etkin__hepsi", "Hepsini temizle");
      t.type = "button";
      t.addEventListener("click", () => degistir(Object.assign(bosDurum(), { kategori: durum.kategori, sirala: durum.sirala }), { odak: true }));
      etkinKutu.append(t);
    }
    etkinOnce = simdi;
  }

  /* -------------------------------------------------------------------
     3. ARAMA
     ------------------------------------------------------------------- */
  function iskeletGoster() {
    if (liste.children.length) return;
    for (let i = 0; i < 6; i++) {
      const li = el("li", "v2-kart v2-kart--iskelet");
      li.setAttribute("aria-hidden", "true");
      li.append(el("div", "v2-kart__gorsel"), el("div", "v2-kart__cizgi"), el("div", "v2-kart__cizgi v2-kart__cizgi--kisa"));
      liste.append(li);
    }
  }

  async function ara(secenek) {
    const no = ++istekNo;
    liste.setAttribute("aria-busy", "true");
    sayfa.dataset.yukleniyor = "";
    hataKutu.hidden = true;
    iskeletGoster();
    sayac.textContent = durum.favoriler ? "Favorilerin yükleniyor…" : "İlanlar aranıyor…";

    if (durum.favoriler && favoriler.size === 0) {
      sonucuCiz({ items: [], total: 0, page: 1, pageCount: 1, pageSize: 12, origin: null, dates: null, distanceNote: null }, secenek);
      return;
    }
    try {
      const yanit = await api("/api/listings?" + apiSorgusu(durum));
      if (no !== istekNo) return; // daha yeni bir arama başladı
      sonucuCiz(yanit, secenek);
    } catch (hata) {
      if (no !== istekNo) return;
      hatayiGoster(hata);
    }
  }

  function hatayiGoster(hata) {
    liste.removeAttribute("aria-busy");
    delete sayfa.dataset.yukleniyor;
    liste.replaceChildren();
    bosKutu.hidden = true;
    sayfalar.hidden = true;
    haritaGuncelle([], null, null);
    const metin = $("[data-hata-metin]");
    if (hata.durum === 400) {
      metin.textContent = "Arama ölçütlerinden biri geçersiz: " + Object.values(hata.alanlar || {}).join(" ") + " Ölçütleri temizleyip yeniden dene.";
    } else if (hata.durum === 429) {
      metin.textContent = "Kısa sürede çok fazla arama yapıldı. Birkaç saniye bekleyip yeniden dene.";
    } else {
      metin.textContent = "Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.";
    }
    hataKutu.hidden = false;
    sayac.textContent = "İlanlar yüklenemedi.";
  }
  $("[data-yeniden-dene]").addEventListener("click", () => ara({ odak: true }));

  function sonucuCiz(y, secenek) {
    sonYanit = y;
    liste.removeAttribute("aria-busy");
    delete sayfa.dataset.yukleniyor;

    // Başlık ve sayaç
    const b = bolgeBul(durum.bolge);
    let baslik;
    if (durum.favoriler) baslik = "Favorilerin";
    else if (durum.q) baslik = "“" + durum.q + "”";
    else baslik = durum.kategori ? KATEGORI_AD[durum.kategori] : "İlanlar";
    const yer = durum.nokta ? "haritadaki bölgede" : durum.cihaz && cihaz ? "konumunun çevresinde" : b ? b.name + " çevresinde" : "";
    sonucBaslik.textContent = baslik + (yer && !durum.favoriler ? ", " + yer : "");
    sayac.textContent = y.total === 0
      ? "Sonuç yok."
      : y.total + " ilan" + (y.pageCount > 1 ? " · sayfa " + y.page + "/" + y.pageCount : "") +
        (durum.yaricap && y.origin && !durum.nokta ? " · " + durum.yaricap + " km içinde" : "") +
        (y.dates ? " · " + gunYaz(y.dates.start) + "–" + gunYaz(y.dates.end) + " müsait" : "");

    const notlar = [];
    if (y.correction) notlar.push("“" + durum.q + "” için ilan yok; “" + y.correction + "” arandı.");
    if (y.neighborhood && !y.neighborhood.count && y.total && !durum.nokta && !durum.favoriler) {
      notlar.push(y.neighborhood.name + " mahallesinde " + (durum.q || durum.kategori || y.dates ? "buna uyan" : "yayında") + " ilan yok; " + (durum.sirala === "uygunluk" || durum.sirala === "mesafe" ? "en yakın ilanlar önce gösteriliyor." : "çevredeki ilanlar gösteriliyor."));
    }
    if (y.distanceNote && !durum.nokta) notlar.push(y.distanceNote);
    if (durum.konumMetin && !durum.bolge && !durum.cihaz) notlar.push("“" + durum.konumMetin + "” semt listemizde yok; bütün bölgelerde arandı.");
    if (y.dates && y.dates.unavailable && !durum.favoriler) notlar.push(y.dates.unavailable + " ilan bu günlerde dolu ya da süre kuralına uymuyor.");
    if (!y.dates && !durum.favoriler) notlar.push("Tarih seçersen yalnız o günlerde müsait ilanları görürsün.");
    if (durum.favoriler && !oturum.girisli) notlar.push("Giriş yapmadığın için favorilerin yalnız bu tarayıcıda, geçici olarak duruyor. Giriş yaparsan hesabına taşınır.");
    sonucNot.textContent = notlar.join(" ");
    sonucNot.hidden = !notlar.length;
    sonucNot.toggleAttribute("data-ipucu", notlar.length === 1 && !y.dates && !durum.favoriler && notlar[0].startsWith("Tarih seçersen"));

    // Kartlar
    kartlariYerlestir(y.items, secenek);
    bosuGoster(y);
    sayfalariCiz(y);
    haritaGuncelle(y.items, durum.nokta ? null : y.origin, durum.nokta ? null : y.radiusKm);
    kapilariYenile(y.items);
    konumuSakla();
    if (secenek && secenek.odak) {
      sonucBaslik.focus({ preventScroll: true });
      const ust = $(".v2-arama__arac");
      if (ust && ust.getBoundingClientRect().top < 0) ust.scrollIntoView({ behavior: azalt() ? "auto" : "smooth", block: "start" });
    }
  }

  /* Girişteki üç kapı aranan şeyi gösterir: yeni fotoğraf kapının içinde alttan açılır. Görsel hazır olmadan değişmez. */
  const kapilar = $$("[data-kapilar] .v2-kapi");
  let kapiNo = 0;
  function kapilariYenile(ilanlar) {
    const no = ++kapiNo;
    if (!(durum.q || durum.kategori || kapilar.some((k) => k.dataset.degisti)) || !kapilar.length || !kapilar[0].getClientRects().length) return;
    const g = ilanlar.filter((x) => x.image).slice(0, kapilar.length);
    g.forEach((x, i) => {
      const k = kapilar[i], eski = k.lastElementChild;
      if (eski.getAttribute("src") === x.image.src) return;
      const yeni = new Image();
      yeni.width = 400; yeni.height = 300; yeni.alt = ""; yeni.src = x.image.src;
      yeni.decode().then(() => {
        if (no !== kapiNo) return;
        k.dataset.degisti = "";
        k.append(yeni);
        const bitti = () => { while (k.children.length > 1 && k.firstElementChild !== yeni) k.firstElementChild.remove(); };
        if (azalt() || !yeni.animate) { bitti(); return; }
        yeni.animate([{ clipPath: "inset(100% 0 0 0)", transform: "scale(1.12)" }, { clipPath: "inset(0)", transform: "none" }], { duration: 520, delay: i * 70, easing: "cubic-bezier(0.77,0,0.175,1)", fill: "backwards" }).finished.then(bitti, bitti);
      }).catch(() => {});
    });
  }

  /** Kalan kartlar yerine kayar, yeniler sırayla belirir; yüklenmiş görsel yeniden yüklenmez. */
  function kartlariYerlestir(ilanlar, secenek) {
    const eski = new Map();
    const canli = !azalt() && !(secenek && secenek.hareketsiz) && liste.animate;
    $$(".v2-kart[data-ilan]", liste).forEach((k) => eski.set(k.dataset.ilan, { img: $(".v2-kart__gorsel img", k), r: canli ? k.getBoundingClientRect() : null }));
    const kartlar = ilanlar.map((ilan, i) => {
      const k = kartOlustur(ilan, i), e = eski.get(k.dataset.ilan), yeniImg = $(".v2-kart__gorsel img", k);
      if (e && e.img && yeniImg && e.img.getAttribute("src") === yeniImg.getAttribute("src")) yeniImg.replaceWith(e.img);
      return k;
    });
    liste.replaceChildren(...kartlar);
    if (KIYAS) KIYAS.isaretle();
    planIsaretle();
    if (!canli) return;
    const yerler = kartlar.map((k) => k.getBoundingClientRect());
    let yeniSira = 0;
    kartlar.forEach((k, i) => {
      if (yerler[i].top > window.innerHeight * 1.2) return;
      const e = eski.get(k.dataset.ilan);
      if (e) {
        const x = e.r.left - yerler[i].left, y = e.r.top - yerler[i].top;
        if (Math.abs(x) + Math.abs(y) > 2) k.animate([{ transform: "translate(" + x + "px," + y + "px)" }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(0.77,0,0.175,1)" });
      } else {
        k.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: Math.min(yeniSira++, 7) * 35, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "backwards" });
      }
    });
  }

  let oneriNo = 0;
  const alternatif = el("div", "bve-alternatif");
  alternatif.hidden = true;
  bosKutu.after(alternatif);
  /** Sonuç yoksa: ölçütler gevşetilerek gerçekten yayında olan ilanlar önerilir. */
  async function alternatifGoster() {
    const no = ++oneriNo;
    try {
      let y = durum.kategori ? await api("/api/listings?category=" + durum.kategori) : null;
      const kategoride = Boolean(y && y.total);
      if (!kategoride) y = await api("/api/listings");
      if (no !== oneriNo || !sonYanit || sonYanit.total !== 0 || !y.items.length) return;
      const ul = el("ul", "v2-sonuc-liste");
      onizEk = y.items.slice(0, 3);
      ul.append(...onizEk.map((ilan, i) => kartOlustur(ilan, i + 2)));
      ul.addEventListener("click", kartTiklama);
      const ad = kategoride ? KATEGORI_AD[durum.kategori] + " kategorisinden" : "Yayındaki diğer ilanlardan";
      alternatif.replaceChildren(el("h3", "bve-alternatif__baslik", ad), ul);
      alternatif.hidden = false;
      if (KIYAS) KIYAS.isaretle();
      if (!azalt() && alternatif.animate) alternatif.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(0.23,1,0.32,1)" });
    } catch (e) { /* öneri isteğe bağlı: hata sayfayı etkilemez */ }
  }

  /** Tek bir ölçüt kalkınca gerçekten ilan geliyorsa düğmesi, ilan sayısıyla birlikte gösterilir. */
  async function tekTikOner(dugme, no) {
    const x = etkinOlcutler().filter(([, yeni]) => !(durum.yaricap && "bolge" in yeni));
    if (durum.kategori) x.push([KATEGORI_AD[durum.kategori], { kategori: "" }]);
    if (x.length < 2) return; // tek ölçüt varsa "Bütün filtreleri temizle" aynı işi yapar
    const sonuc = await Promise.all(x.slice(0, 8).map(([ad, yeni]) =>
      api("/api/listings?" + apiSorgusu(Object.assign({}, durum, yeni, { sayfa: 1 }))).then((r) => ({ ad: ad, yeni: yeni, n: r.correction ? 0 : r.total })).catch(() => ({ n: 0 }))));
    if (no !== oneriNo || bosKutu.hidden) return;
    const kap = $("[data-bos-dugmeler]"), son = kap.lastElementChild;
    sonuc.filter((s) => s.n > 0).sort((a, b) => b.n - a.n).slice(0, 3).forEach((s) => {
      dugme(("alis" in s.yeni ? "Tarihleri kaldır" : s.ad + " filtresini kaldır") + " (" + s.n + " ilan)", () => degistir(s.yeni, { odak: true }));
      kap.insertBefore(kap.lastElementChild, son);
    });
  }

  function bosuGoster(y) {
    oneriNo++;
    alternatif.hidden = true;
    onizEk = [];
    bosKutu.hidden = y.total !== 0;
    if (y.total === 0) alternatifGoster();
    if (y.total !== 0) return;
    const baslik = $("[data-bos-baslik]");
    const metin = $("[data-bos-metin]");
    const dugmeler = $("[data-bos-dugmeler]");
    dugmeler.replaceChildren();
    const dugme = (yazi, fn, ikincil) => {
      const d = el("button", "v2-dugme v2-dugme--kucuk" + (ikincil ? " v2-dugme--ikincil" : ""), yazi);
      d.type = "button";
      d.addEventListener("click", fn);
      dugmeler.append(d);
    };
    if (durum.favoriler) {
      baslik.textContent = "Henüz favorin yok";
      metin.textContent = "Bir ilanın kalp düğmesine basınca burada görünür.";
      dugme("İlanlara dön", () => degistir({ favoriler: false }, { odak: true }));
      return;
    }
    baslik.textContent = "Bu ölçütlere uyan ilan yok";
    metin.textContent = y.dates && y.dates.unavailable ? "Aradığın eşya var ama seçtiğin günlere uymuyor." : durum.q ? "Daha genel bir kelime yazabilir ya da bir filtreyi kaldırabilirsin." : "Bir filtreyi kaldırınca ilanlar geri gelebilir.";
    tekTikOner(dugme, oneriNo);
    dugme("Bütün filtreleri temizle", () => { degistir(Object.assign(bosDurum(), { favoriler: false }), { odak: true }); }, true);
  }

  function sayfalariCiz(y) {
    sayfalar.replaceChildren();
    sayfalar.hidden = y.pageCount <= 1;
    if (y.pageCount <= 1) return;
    const ul = el("ul", "v2-sayfalar__liste");
    const git = (n) => (o) => {
      o.preventDefault();
      degistir({ sayfa: n }, { odak: true, sayfaSifirla: false });
    };
    const ekle = (yazi, n, ozellik) => {
      const li = el("li");
      if (n === null) {
        const s = el("span", "v2-sayfalar__ogesi v2-sayfalar__ogesi--pasif", yazi);
        s.setAttribute("aria-disabled", "true");
        li.append(s);
      } else {
        const a = el("a", "v2-sayfalar__ogesi", yazi);
        a.href = urlYap(Object.assign({}, durum, { sayfa: n }));
        if (ozellik) Object.entries(ozellik).forEach(([k, v]) => a.setAttribute(k, v));
        a.addEventListener("click", git(n));
        li.append(a);
      }
      ul.append(li);
    };
    ekle("Önceki", y.page > 1 ? y.page - 1 : null, { "aria-label": "Önceki sayfa" });
    for (let n = 1; n <= y.pageCount; n++) {
      ekle(String(n), n, n === y.page ? { "aria-current": "page", "aria-label": "Sayfa " + n } : { "aria-label": "Sayfa " + n });
    }
    ekle("Sonraki", y.page < y.pageCount ? y.page + 1 : null, { "aria-label": "Sonraki sayfa" });
    sayfalar.append(ul);
  }

  /* -------------------------------------------------------------------
     4. KARTLAR
     ------------------------------------------------------------------- */
  function kartOlustur(ilan, sira) {
    const li = BVKart.olustur(ilan, {
      sira: sira, href: ilanAdresi(ilan.id), favori: favoriler.has(ilan.id), hizli: true, kiyas: Boolean(KIYAS),
      mesafe: ilan.distanceKm !== null && !durum.nokta ? mesafe(ilan.distanceKm) : "",
    });
    li.addEventListener("pointerenter", () => pinVurgula(ilan.id, true));
    li.addEventListener("pointerleave", () => pinVurgula(ilan.id, false));
    li.addEventListener("focusin", () => pinVurgula(ilan.id, true));
    li.addEventListener("focusout", () => pinVurgula(ilan.id, false));
    return li;
  }

  /** İlan sayfası adresi; aramada tarih seçildiyse ilan sayfasına taşınır. */
  function ilanAdresi(id) {
    const p = new URLSearchParams({ id: String(id) });
    if (durum.alis && durum.iade) { p.set("alis", durum.alis); p.set("iade", durum.iade); }
    return "ilan.html?" + p.toString();
  }

  function teslimYaz(t) {
    if (t.pickup && t.byOwner) return "Elden ya da sahibi getirir";
    return t.byOwner ? "Sahibi getirir" : "Elden teslim";
  }

  let onizEk = []; // sonuç listesinde olmayan ama sayfada kartı duran ilanlar (öneriler, son bakılanlar)
  function kartTiklama(o) {
    const ac = o.target.closest("[data-onizle]");
    if (ac) { onizle(Number(ac.dataset.onizle), ac); return; }
    const kalp = o.target.closest("[data-favori]");
    if (kalp) { favoriTikla(kalp); return; }
    const bag = o.target.closest(".v2-kart__ac, [data-ilan-bag]");
    if (bag) kartiTasi(Number((bag.closest("[data-ilan]") || bag).dataset.ilan || bag.dataset.ilanBag));
  }
  liste.addEventListener("click", kartTiklama);
  const ilanBul = (id) => (sonYanit && sonYanit.items.find((x) => x.id === id)) || onizEk.find((x) => x.id === id) || null;

  /** İlan sayfası ilk karede başlığı ve görseli bilsin; dönünce liste kaldığı yerden açılsın. */
  function kartiTasi(id) {
    const x = ilanBul(id);
    if (x && x.image) GECIS.yaz(GECIS.KART, { id: x.id, baslik: x.title, yer: x.area.label + ", " + x.area.city, kategori: x.category.name, src: x.image.src, alt: x.image.alt });
    konumuSakla(id);
  }
  function konumuSakla(id) {
    if (!sonYanit) return;
    GECIS.yaz(GECIS.KESFET, { url: location.pathname + location.search, y: Math.round(window.scrollY), yanit: sonYanit, ilan: id || null, t: Date.now() });
  }
  window.addEventListener("pagehide", () => { const k = GECIS.oku(GECIS.KESFET); konumuSakla(k && k.ilan); });

  /* -------------------------------------------------------------------
     5. HARİTA — Leaflet + OpenStreetMap
     ------------------------------------------------------------------- */
  const haritaKutu = $("[data-harita]");
  const haritaHata = $("[data-harita-hata]");
  const haritaGecis = $("[data-harita-gecis]");
  let harita = null;
  let pinKatmani = null;
  let kumeKatmani = null;
  let merkezKatmani = null;
  const pinler = new Map();
  let karoHatasi = 0, karoKatmani = null;

  /* Harita zemini gelmezse gri kutu yerine aynı ilanlar semtlere göre listelenir; "Yeniden dene" haritayı yeniden ister. */
  const haritaYedek = $("[data-harita-yedek]"), haritaListe = $("[data-harita-semtler]"), haritaDene = $("[data-harita-dene]");
  let haritaBekci = 0, haritaSoz = "";
  function haritaYedegi() {
    clearTimeout(haritaBekci);
    const yeniden = haritaDene.getAttribute("aria-disabled") === "true";
    haritaDene.removeAttribute("aria-disabled");
    haritaDene.textContent = "Haritayı yeniden dene";
    haritaKutu.dataset.hata = "";
    haritaKutu.hidden = true;
    haritaYedek.hidden = false;
    haritaSoz = yeniden ? "Harita yine açılamadı." : "Harita açılamadı.";
    semtleriCiz();
  }
  function haritaGeldi() {
    clearTimeout(haritaBekci);
    if (!("hata" in haritaKutu.dataset)) return;
    const odakta = haritaYedek.contains(document.activeElement);
    delete haritaKutu.dataset.hata;
    haritaDene.removeAttribute("aria-disabled");
    haritaYedek.hidden = true;
    haritaKutu.hidden = false;
    if (odakta) haritaKutu.focus({ preventScroll: true }); // basılan düğme kayboldu
    harita.invalidateSize();
    if (sonYanit) haritaGuncelle(sonYanit.items, durum.nokta ? null : sonYanit.origin, durum.nokta ? null : sonYanit.radiusKm);
  }
  // Hiç karo gelmeden süre dolarsa (ağ asılı kaldıysa) da yedeğe geçilir; geç gelen karo haritayı geri açar
  function bekciKur() { clearTimeout(haritaBekci); haritaBekci = setTimeout(haritaYedegi, 9000); }
  function semtleriCiz() {
    if (!("hata" in haritaKutu.dataset)) return;
    const gruplar = new Map();
    (sonYanit ? sonYanit.items : []).forEach((x) => { const a = x.area.label; if (!gruplar.has(a)) gruplar.set(a, []); gruplar.get(a).push(x); });
    const acik = new Set(Array.from(haritaListe.querySelectorAll("details[open]"), (x) => x.dataset.semt));
    haritaListe.replaceChildren(...Array.from(gruplar, ([ad, ilanlar], sira) => {
      const li = el("li"), kutu = el("details"), baslik = el("summary"), ul = el("ul");
      kutu.dataset.semt = ad;
      kutu.open = acik.size ? acik.has(ad) : sira === 0;
      baslik.append(el("span", "", ad), el("small", "", ilanlar.length + " ilan"));
      ul.append(...ilanlar.map((x) => {
        const s = el("li"), a = el("a", "", x.title);
        a.href = ilanAdresi(x.id);
        a.addEventListener("click", () => kartiTasi(x.id));
        s.append(a, el("span", "", tl(x.dailyPriceKurus)));
        s.addEventListener("pointerenter", () => kartVurgula(x.id, true));
        s.addEventListener("pointerleave", () => kartVurgula(x.id, false));
        return s;
      }));
      kutu.append(baslik, ul);
      li.append(kutu);
      return li;
    }));
    haritaListe.hidden = !gruplar.size;
    if (haritaDene.getAttribute("aria-disabled") !== "true") haritaHata.textContent = haritaSoz + (gruplar.size ? " Bu sayfadaki ilanlara semt semt bakabilirsin." : "");
  }
  haritaDene.addEventListener("click", () => {
    if (haritaDene.getAttribute("aria-disabled") === "true") return;
    haritaDene.setAttribute("aria-disabled", "true"); // odak düğmede kalsın diye disabled değil
    haritaDene.textContent = "Deneniyor…";
    karoHatasi = 0;
    if (harita) { karoKatmani.redraw(); bekciKur(); return; }
    const b = document.createElement("script"); // haritanın kendi betiği hiç inmemişse
    b.src = "vendor/leaflet/leaflet.js";
    b.onload = () => { haritaKutu.hidden = false; if (haritaKur()) haritaGuncelle(sonYanit ? sonYanit.items : [], null, null); haritaKutu.hidden = "hata" in haritaKutu.dataset; };
    b.onerror = haritaYedegi;
    document.head.append(b);
  });

  function haritaKur() {
    if (harita) return true;
    if (!window.L || typeof window.L.map !== "function") {
      haritaYedegi();
      return false;
    }
    try {
      const L = window.L;
      harita = L.map(haritaKutu, { zoomControl: true, scrollWheelZoom: false, keyboard: true, attributionControl: true })
        .setView([40.35, 27.972], 13);
      harita.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>').setPosition("bottomleft"); // sağ altta asistan balonu var
      const karolar = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 17,
        minZoom: 9,
        referrerPolicy: "strict-origin-when-cross-origin", // OSM kuralı: geçerli Referer; yalnız site kökü gider
        crossOrigin: false,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap katkıda bulunanlar</a>',
      });
      karolar.on("tileerror", () => {
        karoHatasi++;
        if (karoHatasi === 4 && !karoGeldi) haritaYedegi();
      });
      let karoGeldi = false;
      karolar.on("tileload", () => { karoGeldi = true; haritaGeldi(); });
      karoKatmani = karolar;
      bekciKur();
      karolar.addTo(harita);
      pinKatmani = L.layerGroup().addTo(harita);
      merkezKatmani = L.layerGroup().addTo(harita);
      kumeKatmani = L.layerGroup().addTo(harita);
      harita.on("zoomend", kumele);
      // Kişi haritayı oynatınca "Bu bölgede ara" çıkar; kendi yaptığımız sığdırma sayılmaz
      harita.on("dragstart", () => { elleOynatildi = true; });
      harita.on("moveend", () => { if (kendiHareket) { kendiHareket = false; return; } if (elleOynatildi) bolgeDugme.hidden = false; });
      haritaKutu.addEventListener("click", (o) => { if (o.target.closest(".leaflet-control-zoom")) elleOynatildi = true; }, true);
      haritaKutu.addEventListener("wheel", () => { if (harita.scrollWheelZoom.enabled()) elleOynatildi = true; }, { passive: true });
      haritaKutu.addEventListener("dblclick", () => { elleOynatildi = true; });
      haritaKutu.append(bolgeDugme);
      L.DomEvent.disableClickPropagation(bolgeDugme);
      // Fare tekerleği yalnız harita tıklanınca yakınlaştırsın (sayfa kaydırması haritaya takılmasın)
      harita.once("focus click", () => harita.scrollWheelZoom.enable());
      return true;
    } catch (e) {
      harita = null;
      haritaYedegi();
      return false;
    }
  }

  let haritaElde = false;     // sonuç "Bu bölgede ara" ile geldiyse görünüm olduğu yerde kalır
  let elleOynatildi = false;
  let kendiHareket = false;
  let seciliPin = null;
  const kumeler = new Map();  // ilan → içinde durduğu küme işareti
  const bolgeDugme = el("button", "bve-bolgede", "Bu bölgede ara");
  bolgeDugme.type = "button";
  bolgeDugme.hidden = true;
  bolgeDugme.addEventListener("click", () => {
    const m = harita.getCenter(), s = harita.getBounds();
    const km = Math.max(m.distanceTo([m.lat, s.getEast()]), m.distanceTo([s.getNorth(), m.lng])) / 1000;
    const yaricap = [1, 5, 10, 25].find((x) => x >= km * 0.9) || 25;
    bolgeDugme.hidden = true;
    degistir({ nokta: m.lat.toFixed(2) + "," + m.lng.toFixed(2), yaricap: String(yaricap), bolge: "", cihaz: false, konumMetin: "" }, { haritadan: true });
  });
  function sigdir(hareketli) {
    kendiHareket = true;
    harita.fitBounds(sonSinir, { padding: [40, 40], maxZoom: 14, animate: hareketli && !azalt() });
    setTimeout(() => { kendiHareket = false; }, 400); // görünüm hiç değişmediyse moveend gelmez
  }

  function haritaGuncelle(ilanlar, merkez, yaricapKm) {
    semtleriCiz();
    if (!haritaKur()) return;
    const L = window.L;
    const acikKalan = seciliPin !== null && ilanlar.some((x) => x.id === seciliPin) ? seciliPin : null;
    seciliPin = null;
    kumeKatmani.clearLayers();
    kumeler.clear();
    pinKatmani.clearLayers();
    merkezKatmani.clearLayers();
    pinler.clear();
    const noktalar = [];
    ilanlar.forEach((ilan) => {
      if (!ilan.approx) return;
      const pin = document.createElement("span");
      pin.className = "v2-pin__etiket";
      pin.textContent = tl(ilan.dailyPriceKurus);
      const isaret = L.marker([ilan.approx.lat, ilan.approx.lng], {
        icon: L.divIcon({ className: "v2-pin", html: pin, iconSize: null }),
        keyboard: false,   // klavye kullanıcıları aynı ilanlara listeden ulaşır
        title: ilan.title,
        riseOnHover: true,
      });
      isaret.bindPopup(() => pinKarti(ilan), { closeButton: true, autoPanPadding: [24, 24], maxWidth: 260 });
      isaret.on("mouseover", () => kartVurgula(ilan.id, true));
      isaret.on("mouseout", () => kartVurgula(ilan.id, false));
      isaret.on("popupopen", () => { seciliPin = ilan.id; kendiHareket = true; pinVurgula(ilan.id, true); kartVurgula(ilan.id, true); });
      isaret.on("popupclose", () => { if (seciliPin === ilan.id) seciliPin = null; pinVurgula(ilan.id, false); kartVurgula(ilan.id, false); });
      isaret.addTo(pinKatmani);
      pinler.set(ilan.id, isaret);
      noktalar.push([ilan.approx.lat, ilan.approx.lng]);
    });
    if (merkez) {
      const ikon = L.divIcon({ className: "v2-merkez", html: "<span></span>", iconSize: [18, 18] });
      L.marker([merkez.lat, merkez.lng], { icon: ikon, keyboard: false, interactive: false }).addTo(merkezKatmani);
      if (yaricapKm) {
        L.circle([merkez.lat, merkez.lng], { radius: yaricapKm * 1000, className: "v2-yaricap", interactive: false }).addTo(merkezKatmani);
        noktalar.push(...[[0, 1], [1, 0], [0, -1], [-1, 0]].map(([a, b]) => [merkez.lat + (a * yaricapKm) / 111, merkez.lng + (b * yaricapKm) / 84]));
      } else {
        noktalar.push([merkez.lat, merkez.lng]);
      }
    }
    sonSinir = noktalar.length ? noktalar : null;
    if (sonSinir && !haritaElde) { elleOynatildi = false; bolgeDugme.hidden = true; sigdir(true); }
    if (acikKalan !== null && pinler.has(acikKalan)) pinler.get(acikKalan).openPopup();
    kumele();
  }

  /* Üç ya da daha çok fiyat etiketi üst üste geliyorsa sayı balonunda toplanır; balona basınca
     o bölgeye yakınlaşılır. En yakın düzeyde ve seçili ilanda kümeleme yapılmaz. */
  function kumele() {
    if (!harita || !haritaKutu.offsetWidth) return;
    const L = window.L;
    kumeKatmani.clearLayers();
    kumeler.clear();
    const kalan = Array.from(pinler, ([id, p]) => ({ id, p, n: harita.latLngToLayerPoint(p.getLatLng()) }));
    const yakinDuzey = harita.getZoom() >= 16;
    while (kalan.length) {
      const ilk = kalan.shift();
      const grup = yakinDuzey || ilk.id === seciliPin ? [ilk] : [ilk].concat(kalan.filter((x) => x.id !== seciliPin && ilk.n.distanceTo(x.n) < 34));
      if (grup.length < 3) { if (!pinKatmani.hasLayer(ilk.p)) ilk.p.addTo(pinKatmani); continue; }
      grup.forEach((x) => { pinKatmani.removeLayer(x.p); const i = kalan.indexOf(x); if (i >= 0) kalan.splice(i, 1); });
      const sinir = L.latLngBounds(grup.map((x) => x.p.getLatLng()));
      const kap = el("span", "v2-pin__etiket bve-kume", String(grup.length));
      const k = L.marker(sinir.getCenter(), { icon: L.divIcon({ className: "v2-pin", html: kap, iconSize: null }), keyboard: false, title: grup.length + " ilan: yakınlaştırmak için bas", riseOnHover: true });
      k.on("click", () => { kendiHareket = true; harita.flyToBounds(sinir.pad(0.4), { maxZoom: 17, duration: azalt() ? 0 : 0.45, animate: !azalt() }); });
      k.on("mouseover", () => grup.forEach((x) => kartVurgula(x.id, true)));
      k.on("mouseout", () => grup.forEach((x) => kartVurgula(x.id, false)));
      k.addTo(kumeKatmani);
      grup.forEach((x) => kumeler.set(x.id, k));
    }
    pinleriAyir();
  }
  function kartVurgula(id, acik) {
    const k = $('.v2-kart[data-ilan="' + id + '"]', liste);
    if (k) k.classList.toggle("v2-kart--vurgu", acik || seciliPin === id);
  }

  // P12: aynı semtteki fiyat etiketleri üst üste binmesin. Konumlar zaten yaklaşık olduğu için
  // çakışan etiket, boş yer bulana kadar birkaç piksel yukarı/aşağı ya da yana kayar.
  function pinleriAyir() {
    if (!harita || !haritaKutu.offsetWidth) return;
    const bosluk = 4;
    const yerlesen = [];
    const etiketler = [];
    kumeKatmani.eachLayer((k) => {
      const e = k.getElement() && k.getElement().querySelector(".v2-pin__etiket"), n = harita.latLngToLayerPoint(k.getLatLng());
      if (e) yerlesen.push({ x: n.x, y: n.y, w: e.offsetWidth + bosluk, h: e.offsetHeight + bosluk });
    });
    pinler.forEach((isaret) => {
      const kok = isaret.getElement();
      const e = kok && kok.querySelector(".v2-pin__etiket");
      if (e) etiketler.push({ e, n: harita.latLngToLayerPoint(isaret.getLatLng()), w: e.offsetWidth + bosluk, h: e.offsetHeight + bosluk });
    });
    etiketler.forEach((p) => {
      const adaylar = [[0, 0]];
      for (let k = 1; k <= 4; k++) {
        adaylar.push([0, -k * p.h], [0, k * p.h]);
        for (let s = 0; s < k; s++) {
          adaylar.push([p.w, -s * p.h], [-p.w, -s * p.h], [p.w, s * p.h], [-p.w, s * p.h]);
        }
      }
      const bos = ([x, y]) => yerlesen.every((q) =>
        Math.abs(p.n.x + x - q.x) >= (p.w + q.w) / 2 || Math.abs(p.n.y + y - q.y) >= (p.h + q.h) / 2);
      const [x, y] = adaylar.find(bos) || [0, 0];
      yerlesen.push({ x: p.n.x + x, y: p.n.y + y, w: p.w, h: p.h });
      p.e.style.translate = x + "px " + y + "px"; // CSS'teki transform ile birleşir
    });
  }

  // Harita kutusunun boyu değişirse (hata iletisi, pencere, liste/harita geçişi) Leaflet yeniden ölçer
  // ve son sonuçlara yeniden sığar; yoksa yarıçap dairesi kutudan taşabilir.
  let sonSinir = null;
  if ("ResizeObserver" in window) {
    let bekleyen = 0;
    new ResizeObserver(() => {
      if (!harita || bekleyen) return;
      bekleyen = requestAnimationFrame(() => {
        bekleyen = 0;
        if (!haritaKutu.offsetWidth) return;
        harita.invalidateSize();
        if (sonSinir && !elleOynatildi && !haritaElde && seciliPin === null) sigdir(false); // kişinin seçtiği görünüm bozulmaz
        kumele();
      });
    }).observe(haritaKutu);
  }

  function pinKarti(ilan) {
    const kutu = el("div", "v2-pin-kart");
    if (ilan.image) {
      const g = el("div", "v2-pin-kart__gorsel"), img = document.createElement("img");
      img.src = ilan.image.src; img.alt = ""; img.width = 240; img.height = 150; img.decoding = "async";
      const kalp = favoriDugmesi(ilan);
      kalp.addEventListener("click", () => favoriTikla(kalp));
      g.append(img, kalp);
      kutu.append(g);
    }
    kutu.append(el("p", "v2-pin-kart__baslik", ilan.title));
    kutu.append(el("p", "v2-pin-kart__yer", ilan.area.label + (ilan.distanceKm !== null && !durum.nokta ? " · " + mesafe(ilan.distanceKm) : "")));
    const fiyat = el("p", "v2-pin-kart__fiyat");
    fiyat.append(el("strong", "", tl(ilan.dailyPriceKurus)), document.createTextNode(" / gün"));
    const dugmeler = el("div", "v2-pin-kart__dugmeler");
    const ac = el("a", "v2-dugme v2-dugme--kucuk", "İlanı aç");
    ac.href = ilanAdresi(ilan.id);
    ac.addEventListener("click", () => kartiTasi(ilan.id));
    const d = el("button", "v2-dugme v2-dugme--kucuk v2-dugme--ikincil", "Hızlı bak");
    d.type = "button";
    d.addEventListener("click", () => { harita.closePopup(); onizle(ilan.id, null); });
    dugmeler.append(ac, d);
    kutu.append(fiyat, dugmeler);
    return kutu;
  }

  function pinVurgula(id, acik) {
    const p = kumeler.get(id) || pinler.get(id);
    if (!p || !p.getElement()) return;
    if (!acik && seciliPin === id) return;
    p.getElement().classList.toggle("v2-pin--vurgu", acik);
    if (acik) p.setZIndexOffset(1000); else p.setZIndexOffset(0);
  }

  // Dar ekran: liste ↔ harita geçişi
  const genisEkran = window.matchMedia("(min-width: 64em)");
  function gecisAyarla() {
    haritaGecis.hidden = false;
    delete govde.dataset.haritaAcik;
    haritaGecis.setAttribute("aria-pressed", "false");
    $("[data-harita-gecis-metin]").textContent = "Haritayı göster";
    if (harita) setTimeout(() => harita.invalidateSize(), 0);
    gecisGorunurluk();
  }
  // P12: araç çubuğu ekranın altındayken yüzen düğme onu örtmesin; çubuk yukarı çıkınca görünür
  const aracCubugu = $(".v2-arama__arac");
  // Kategoriler birden çok satır tutabilir: yapışkan harita çubuğun gerçek boyuna göre yerleşir
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => sayfa.style.setProperty("--arac-boy", aracCubugu.offsetHeight + "px")).observe(aracCubugu);
  }
  function gecisGorunurluk() {
    if (genisEkran.matches) return;
    const ortuyor = aracCubugu.getBoundingClientRect().bottom > window.innerHeight - 80;
    haritaGecis.hidden = ortuyor && !("haritaAcik" in govde.dataset);
  }
  let gecisBekliyor = false;
  function gecisPlanla() {
    if (gecisBekliyor) return;
    gecisBekliyor = true;
    requestAnimationFrame(() => { gecisBekliyor = false; gecisGorunurluk(); });
  }
  window.addEventListener("scroll", gecisPlanla, { passive: true });
  window.addEventListener("resize", gecisPlanla, { passive: true });
  genisEkran.addEventListener("change", gecisAyarla);
  gecisAyarla();
  haritaGecis.addEventListener("click", () => {
    const ac = !("haritaAcik" in govde.dataset);
    if (ac) govde.dataset.haritaAcik = ""; else delete govde.dataset.haritaAcik;
    haritaGecis.setAttribute("aria-pressed", String(ac));
    $("[data-harita-gecis-metin]").textContent = ac ? (genisEkran.matches ? "Haritayı kapat" : "Listeyi göster") : "Haritayı göster";
    if (harita) {
      harita.invalidateSize();
      if (sonYanit) haritaGuncelle(sonYanit.items, sonYanit.origin, sonYanit.radiusKm);
    }
    if (genisEkran.matches) return; // masaüstünde harita listenin yanında açılır, sayfa yerinde kalır
    (ac ? $("[data-harita-bolum]") : sonucBaslik).scrollIntoView({ block: "start", behavior: "auto" });
  });

  /* -------------------------------------------------------------------
     6. FAVORİLER
     ------------------------------------------------------------------- */
  function yerelFavoriler() {
    try {
      const v = JSON.parse(localStorage.getItem(FAVORI_ANAHTAR) || "[]");
      return Array.isArray(v) ? v.filter((x) => Number.isInteger(x) && x > 0).slice(0, 50) : [];
    } catch (e) { return []; }
  }
  function yerelYaz(ids) {
    try {
      if (ids.length) localStorage.setItem(FAVORI_ANAHTAR, JSON.stringify(ids.slice(0, 50)));
      else localStorage.removeItem(FAVORI_ANAHTAR);
    } catch (e) { /* özel mod: yalnız bu sayfada kalır */ }
  }

  const favoriDugmesi = (ilan) => BVKart.favoriDugmesi(ilan, favoriler.has(ilan.id));
  const favoriDugmeDurumu = BVKart.favoriDurumu;

  function favoriTikla(d) {
    const id = Number(d.dataset.favori);
    const x = ilanBul(id);
    const ad = x ? x.title : "ilan";
    const ekle = !favoriler.has(id);
    // 2026-12-22: favori yalnız üyelere. Girişsiz tıklayan giriş sayfasına gider, girişten sonra bu sayfaya döner.
    if (ekle && !oturum.girisli) { BVE.girise(id); return; }
    BVE.kalpAt(d, ekle);
    if (oturum.girisli) { BVE.favoriYap(id, ekle, ad); return; }  // iyimser; sunucu reddederse geri döner
    favoriler.delete(id);
    yerelYaz(Array.from(favoriler));
    favoriDugmeDurumu(d, false, ad);
    BVE.bildir("Favorilerinden çıkarıldı: " + ad, { anahtar: "favori" });
  }
  // Bu sayfadaki, haritadaki ve başka sekmelerdeki bütün kalpler aynı duyuruyla güncellenir
  document.addEventListener("bendevar:favori", (o) => {
    const { id, ekli } = o.detail;
    if (ekli) favoriler.add(id); else favoriler.delete(id);
    $$('[data-favori="' + id + '"]').forEach((d) => favoriDugmeDurumu(d, ekli, (ilanBul(id) || { title: "ilan" }).title));
  });

  async function oturumuYukle() {
    try {
      const s = await api("/api/auth/session");
      if (!s.authenticated) return;
      oturum = { girisli: true, csrf: s.csrfToken, ad: s.user.displayName };
      BVE.favori.csrf = s.csrfToken;
      const yerel = yerelFavoriler();
      if (yerel.length) {
        const r = await api("/api/me/favorites/merge", {
          method: "POST",
          headers: { "content-type": "application/json", "x-csrf-token": oturum.csrf },
          body: JSON.stringify({ listingIds: yerel }),
        });
        yerelYaz([]);
        favoriler = new Set(r.listingIds);
      } else {
        favoriler = new Set((await api("/api/me/favorites")).listingIds);
      }
      const bekleyen = BVE.bekleyenFavori();
      if (bekleyen && !favoriler.has(bekleyen)) { favoriler.add(bekleyen); BVE.favoriYap(bekleyen, true, (ilanBul(bekleyen) || { title: "ilan" }).title); }
    } catch (e) {
      favoriler = new Set(yerelFavoriler()); // oturum servisi yoksa yerel favorilerle devam
    }
  }

  /* -------------------------------------------------------------------
     7. ÖNİZLEME
     ------------------------------------------------------------------- */
  const oniz = $("[data-onizleme]");
  let onizTetik = null;
  function onizle(id, tetik) {
    const ilan = ilanBul(id);
    if (!ilan) return;
    const g = (s) => $("[data-o-" + s + "]", oniz);
    if (ilan.image) { g("img").src = ilan.image.src; g("img").alt = ilan.image.alt; }
    const kutu = g("img").parentNode, eskiKalp = $("[data-favori]", kutu), kalp = favoriDugmesi(ilan);
    kalp.addEventListener("click", () => { if (!oturum.girisli) oniz.close(); favoriTikla(kalp); });
    if (eskiKalp) eskiKalp.replaceWith(kalp); else kutu.append(kalp);
    g("kategori").textContent = [ilan.brand, ilan.model].filter(Boolean).join(" ") || ilan.category.name;
    g("baslik").textContent = ilan.title;
    g("yer").textContent = ilan.area.label + ", " + ilan.area.city + (ilan.distanceKm !== null && !durum.nokta ? " · " + mesafe(ilan.distanceKm) + ", kuş uçuşu" : "") + " (yaklaşık konum)";
    g("fiyat").textContent = tl(ilan.dailyPriceKurus) + " / gün";
    g("depozito").textContent = ilan.depositKurus ? tl(ilan.depositKurus) + ", iade edilebilir" : "Yok";
    g("kondisyon").textContent = KONDISYON[ilan.condition];
    g("sure").textContent = ilan.minDays === ilan.maxDays ? ilan.minDays + " gün" : "En az " + ilan.minDays + ", en çok " + ilan.maxDays + " gün";
    g("teslim").textContent = teslimYaz(ilan.delivery);
    g("ilan").onclick = () => kartiTasi(ilan.id);
    g("musait").textContent = ilan.availability === "available" && sonYanit.dates
      ? gunYaz(sonYanit.dates.start) + "–" + gunYaz(sonYanit.dates.end) + " arası müsait"
      : "İlan sayfasındaki takvimde";
    g("aciklama").replaceChildren(...ilan.description.split("\n\n").map((p) => el("p", "", p)));
    g("ilan").href = ilanAdresi(ilan.id);
    onizTetik = tetik;
    if (tetik && document.activeElement !== tetik) tetik.focus({ preventScroll: true });
    oniz.showModal();
    oniz.scrollTop = 0;
  }
  $("[data-onizleme-kapat]").addEventListener("click", () => oniz.close());
  oniz.addEventListener("close", () => {
    if (onizTetik && (document.activeElement === document.body || !document.activeElement)) onizTetik.focus();
  });
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    oniz.addEventListener("click", (o) => { if (o.target === oniz) oniz.close(); });
  }

  // Header'daki "Konum seç" paneli (v2.js) semt kaydedince arama o semte taşınır
  document.addEventListener("bendevar:konum", (o) => {
    const metin = String(o.detail || "").trim();
    if (!durum.nokta && metin === yerAdi(durum)) return; // değişiklik zaten buradan çıktı
    const b = metin ? bolgeEslestir(metin) : null;
    degistir({ bolge: b ? b.slug : "", konumMetin: b ? "" : metin, cihaz: false, nokta: "" });
  });

  /* -------------------------------------------------------------------
     BAŞLANGIÇ
     ------------------------------------------------------------------- */
  if (KIYAS) KIYAS.kur({
    bul: ilanBul, adres: ilanAdresi, mesafe: mesafe, gun: gunYaz,
    tarih: () => (durum.alis && durum.iade ? { alis: durum.alis, iade: durum.iade } : null),
    tasi: (x) => { if (!ilanBul(x.id)) onizEk.push(x); kartiTasi(x.id); },
  });

  (async function basla() {
    durum = urldenOku(location.search);
    if (durum.cihaz) {
      try { cihaz = JSON.parse(sessionStorage.getItem(CIHAZ_ANAHTAR) || "null"); } catch (e) { cihaz = null; }
      if (!cihaz || typeof cihaz.lat !== "number") { cihaz = null; durum.cihaz = false; }
    }
    const gezinme = performance.getEntriesByType("navigation")[0];
    const sakli = GECIS.oku(GECIS.KESFET);
    const geriMi = (gezinme && gezinme.type === "back_forward") || (sakli && sakli.geri);
    const donulen = geriMi && sakli && sakli.yanit && sakli.url === location.pathname + location.search && Date.now() - sakli.t < 30 * 60000 ? sakli : null;
    arayuzuDoldur();
    iskeletGoster();

    const [alanlar] = await Promise.all([
      api("/api/areas").then((r) => r.areas).catch(() => []),
      oturumuYukle(),
    ]);
    bolgeler = alanlar;
    if (!oturum.girisli) favoriler = new Set(yerelFavoriler());

    // Ana sayfadan gelen serbest metin (konum=Moda) ya da header'da kayıtlı semt → bölge
    if (durum.bolge && !bolgeBul(durum.bolge)) durum.bolge = "";
    if (!durum.bolge && !durum.cihaz && !durum.nokta) {
      const metin = durum.konumMetin || BVCerez.oku(KONUM_ANAHTAR) || "";
      const b = metin ? bolgeEslestir(metin) : null;
      durum.bolge = b ? b.slug : "";
      durum.konumMetin = b ? "" : metin;
    }
    if (!konumVar(durum)) { durum.yaricap = ""; if (durum.sirala === "mesafe") durum.sirala = "uygunluk"; }
    if (durum.alis && durum.alis < bugun) { durum.alis = ""; durum.iade = ""; }
    if (durum.alis && durum.iade <= durum.alis) { durum.alis = ""; durum.iade = ""; }
    if (!location.search) { const t = BVCerez.oku(SIRA_TERCIH); if (SIRA_API[t]) durum.sirala = t; }
    history.replaceState({ arama: true }, "", urlYap(durum));
    arayuzuDoldur();
    if (bolgeler.length) konumEsle();
    // Geri dönüşte liste ve kaydırma konumu hemen gelir; sonuçlar arkada tazelenir
    if (donulen) {
      sonucuCiz(donulen.yanit, { hareketsiz: true });
      window.scrollTo({ top: donulen.y, behavior: "instant" });
    }
    await ara({ odak: false, hareketsiz: Boolean(donulen) });
    if (KIYAS && geriMi) KIYAS.donus();
    bakilanlariCiz();
  })();

  /* Son bakılanlar: yalnız bu tarayıcıda tutulan ilan numaraları; fiyat ve durum sunucudan tazelenir. */
  const bakilan = el("section", "bve-bakilan");
  bakilan.hidden = true;
  bakilan.setAttribute("aria-labelledby", "bakilan-baslik");
  sayfalar.after(bakilan);
  async function bakilanlariCiz() {
    const ids = BVE.sonBakilan.oku();
    if (!ids.length) { bakilan.hidden = true; return; }
    try {
      const y = await api("/api/listings?ids=" + ids.join(","));
      const sirali = ids.map((id) => y.items.find((x) => x.id === id)).filter(Boolean).slice(0, 6);
      if (!sirali.length) { bakilan.hidden = true; return; }
      onizEk = onizEk.concat(sirali);
      const ust = el("div", "bve-bakilan__ust"), h = el("h3", "", "Son baktıkların"), t = el("button", "bve-etkin__hepsi", "Temizle");
      h.id = "bakilan-baslik";
      t.type = "button";
      t.setAttribute("aria-label", "Son baktıklarını temizle");
      t.addEventListener("click", () => { BVE.sonBakilan.temizle(); bakilan.hidden = true; sonucBaslik.focus({ preventScroll: true }); BVE.bildir("Son baktıkların temizlendi."); });
      ust.append(h, t);
      const ul = el("ul", "bve-bakilan__liste");
      ul.append(...sirali.map((x) => {
        const li = el("li"), a = el("a");
        a.href = ilanAdresi(x.id);
        a.dataset.ilanBag = String(x.id);
        if (x.image) { const img = document.createElement("img"); img.src = x.image.src; img.alt = ""; img.width = 160; img.height = 120; img.loading = "lazy"; img.decoding = "async"; a.append(img); }
        a.append(el("strong", "", x.title), el("span", "", tl(x.dailyPriceKurus) + " / gün"));
        li.append(a, favoriDugmesi(x));
        return li;
      }));
      ul.addEventListener("click", kartTiklama);
      bakilan.replaceChildren(ust, ul);
      bakilan.hidden = false;
    } catch (e) { bakilan.hidden = true; }
  }

  // Tarayıcı sayfayı bellekten geri getirdiyse kalpler ve son bakılanlar tazelenir
  window.addEventListener("pageshow", async (o) => {
    if (!o.persisted) return;
    bakilanlariCiz();
    if (!oturum.girisli) return;
    try {
      const y = new Set((await api("/api/me/favorites")).listingIds);
      $$("[data-favori]").forEach((d) => { const id = Number(d.dataset.favori); if (y.has(id) !== favoriler.has(id)) favoriDugmeDurumu(d, y.has(id), (ilanBul(id) || { title: "ilan" }).title); });
      favoriler = y;
    } catch (e) { /* eski durum kalır */ }
  });
  document.addEventListener("bendevar:cevrimici", () => { if (!hataKutu.hidden) ara({ odak: false }); });
})();
