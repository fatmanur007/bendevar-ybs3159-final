/* =====================================================================
   BendeVar 2.0 — Ana sayfa "Planını hazırla" (plan.js) · 2026-12-24
   ---------------------------------------------------------------------
   Üç yaşam sahnesi; fotoğraftaki işaretler ve yandaki liste aynı seçimi değiştirir.
   - Ürün, fiyat ve müsaitlik /api/listings'ten gelir; ilan yoksa öyle yazılır, arama yolu verilir.
   - Seçilen ilanın numarası saklanır. İlan kapanır ya da günlere uymazsa yerine başkası konmaz; nedeni yazılır, seçim kişiye kalır.
   - Plan yalnız bir hazırlıktır: talep, rezervasyon ya da ödeme oluşturmaz, sunucuya kaydedilmez.
     Bu sekmede (sessionStorage) durur; ilandan geri dönünce olduğu gibi gelir.
   - JS yoksa fotoğraf ve üç kategori bağlantısı kalır (index.html).
   ===================================================================== */
(function () {
  "use strict";
  const kok = document.querySelector("[data-plan]");
  if (!kok) return;
  const $ = (s) => kok.querySelector(s);

  // x, y: işaretin fotoğraftaki yeri (%). Yeri olmayan ihtiyaç fotoğrafta görünmez, yalnız listeden eklenir.
  const SAHNELER = {
    film: { kategori: "oyun-sinema", ilk: ["projeksiyon", "sandalye"], esyalar: [
      { ad: "Projeksiyon", anahtar: "projeksiyon", q: "projeksiyon", x: 56.5, y: 65.5, sol: true },
      { ad: "Perde", anahtar: "perde", q: "perde", x: 49, y: 33 },
      { ad: "Sandalye", anahtar: "sandalye", q: "sandalye", x: 90, y: 70 },
      { ad: "Hoparlör", anahtar: "hoparlor", q: "hoparlör" },
    ] },
    kamp: { kategori: "kamp-piknik", ilk: ["cadir", "sandalye"], esyalar: [
      { ad: "Çadır", anahtar: "cadir", q: "çadır", x: 61, y: 52 },
      { ad: "Masa ve sandalye", anahtar: "sandalye", q: "sandalye", x: 7.5, y: 53 },
      { ad: "Sırt çantası", anahtar: "canta", q: "sırt çantası", x: 7, y: 81 },
      { ad: "Güç istasyonu", anahtar: "guc", q: "güç istasyonu" },
      { ad: "Buzdolabı", anahtar: "dolap", q: "buzdolabı", soz: "buzdolab" },
    ] },
    foto: { kategori: "foto-video", ilk: ["kamera", "tripod"], esyalar: [
      { ad: "Kamera", anahtar: "kamera", q: "kamera", kategori: "foto-video", x: 70, y: 36 },
      { ad: "Tripod", anahtar: "tripod", q: "tripod", kategori: "foto-video", x: 68.5, y: 66 },
      { ad: "Sırt çantası", anahtar: "canta", q: "sırt çantası", x: 7, y: 72 },
      { ad: "Mikrofon", anahtar: "mikrofon", q: "yaka mikrofonu", soz: "mikrofon" },
    ] },
  };

  const PV = window.BVPlan, tl = PV.tl;
  const azalt = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const bugun = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  function el(tag, oz, ...ic) {
    const n = document.createElement(tag);
    Object.entries(oz || {}).forEach(([k, v]) => { if (k === "onclick") n.addEventListener("click", v); else if (v !== null && v !== false) n.setAttribute(k, v === true ? "" : v); });
    n.append(...ic.filter((x) => x !== null && x !== undefined));
    return n;
  }
  const svg = (d) => { const k = document.createElement("span"); k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'; return k.firstChild; };
  const ARTI = "M12 6v12M6 12h12", TIK = "M6 12.5l4 4 8-9", KAPAT = "M7 7l10 10M17 7L7 17";

  /* ilan: her sahnede eşya → seçili ilan numarası. galeri: galeriden gelen ilanlar ("Başka ilan"la geri dönülebilsin).
     dokunuldu: kişi o sahnenin listesini kendisi değiştirdi. teklif: galeriden gelen, henüz karar verilmemiş ilanlar. */
  const durum = { sahne: "film", secim: {}, ilan: {}, galeri: {}, dokunuldu: {}, teklif: null, alis: "", iade: "" };
  Object.keys(SAHNELER).forEach((s) => { durum.secim[s] = SAHNELER[s].ilk.slice(); durum.ilan[s] = {}; durum.galeri[s] = {}; });
  const ilanlariSuz = (s, v) => Object.fromEntries(SAHNELER[s].esyalar.map((e) => [e.anahtar, v && v[e.anahtar]]).filter(([, id]) => Number.isInteger(id) && id > 0));
  function oku() {
    const v = PV.oku();
    if (!v) return;
    if (SAHNELER[v.sahne]) durum.sahne = v.sahne;
    Object.keys(SAHNELER).forEach((s) => {
      if (v.secim && Array.isArray(v.secim[s])) durum.secim[s] = SAHNELER[s].esyalar.map((e) => e.anahtar).filter((a) => v.secim[s].includes(a));
    });
    Object.keys(SAHNELER).forEach((s) => {
      durum.ilan[s] = ilanlariSuz(s, v.ilan ? v.ilan[s] : v.tercih); // tercih: 24 Aralık öncesi kayıt
      durum.galeri[s] = ilanlariSuz(s, v.galeri && v.galeri[s]);
      durum.dokunuldu[s] = v.dokunuldu ? Boolean(v.dokunuldu[s]) : durum.secim[s].join() !== SAHNELER[s].ilk.join() || Object.keys(durum.ilan[s]).length > 0;
    });
    durum.teklif = v.teklif && SAHNELER[v.teklif.sahne] && Object.keys(ilanlariSuz(v.teklif.sahne, v.teklif.ilanlar)).length ? { sahne: v.teklif.sahne, ilanlar: ilanlariSuz(v.teklif.sahne, v.teklif.ilanlar) } : null;
    const t = /^\d{4}-\d{2}-\d{2}$/;
    durum.alis = durum.iade = "";
    if (t.test(v.alis) && v.alis >= bugun) { durum.alis = v.alis; if (t.test(v.iade) && v.iade > v.alis) durum.iade = v.iade; }
    durum.kesif = v.kesif || null;
  }
  oku();
  /* Galeriden "Film gecesi planla" ile gelindi (index.html?plan=film&ilan=projeksiyon:17,sandalye:14#plan): sahne ve galeride
     gösterilen ilanlar gelir, günler olduğu gibi kalır. Kişi bu sahnenin listesini kendisi değiştirmişse üstüne yazılmaz, sorulur.
     Adres temizlenir ki geri dönünce ya da yenileyince sonradan yapılan seçimin üstüne yazılmasın. */
  const adresten = new URLSearchParams(location.search), istenen = adresten.get("plan");
  const galeriden = istenen !== null && Object.hasOwn(SAHNELER, istenen);
  if (istenen !== null) {
    if (galeriden) {
      const gelen = ilanlariSuz(istenen, Object.fromEntries((adresten.get("ilan") || "").split(",").map((x) => x.split(":")).map(([a, id]) => [a, /^\d{1,9}$/.test(id || "") ? Number(id) : 0])));
      if (Object.keys(gelen).length) galeridenAl(istenen, gelen);
    }
    adresten.delete("plan"); adresten.delete("ilan");
    try { history.replaceState(history.state, "", location.pathname + (adresten.size ? "?" + adresten : "") + (galeriden ? "" : location.hash)); } catch (e) { /* adres olduğu gibi kalır */ }
  }
  if (galeriden) durum.sahne = istenen;
  function galeriyiUygula(s, gelen) {
    durum.secim[s] = Object.keys(gelen);
    durum.ilan[s] = Object.assign({}, gelen);
    durum.dokunuldu[s] = false;
    durum.teklif = null;
  }
  function galeridenAl(s, gelen) {
    durum.galeri[s] = Object.assign({}, gelen);
    const ayni = durum.secim[s].length === Object.keys(gelen).length && durum.secim[s].every((a) => gelen[a] && gelen[a] === durum.ilan[s][a]);
    if (ayni) durum.teklif = null;
    else if (durum.dokunuldu[s]) durum.teklif = { sahne: s, ilanlar: gelen };
    else galeriyiUygula(s, gelen);
  }
  /* kesif: "Keşfet'e geç" denince Keşfet'in üstünde görünen eşya listesi (js/arama.js › plan şeridi) */
  const kesifYap = () => ({ kategori: SAHNELER[durum.sahne].kategori, esyalar: durum.secim[durum.sahne].map((a) => { const e = esyaBul(a); return { ad: e.ad, q: e.q, kategori: e.kategori || "", id: durum.ilan[durum.sahne][a] || 0 }; }) });
  const sakla = () => { if (durum.kesif) durum.kesif = kesifYap(); PV.yaz(durum); };

  const alis = $("[data-plan-alis]"), iade = $("[data-plan-iade]"), liste = $("[data-plan-liste]"), ekle = $("[data-plan-ekle]");
  const toplam = $("[data-plan-toplam]"), toplamNot = $("[data-plan-toplam-not]"), git = $("[data-plan-git]"), tarihHata = $("[data-plan-hata]");
  const isaretler = $("[data-plan-isaretler]"), sahneKap = $("[data-plan-sahne]");

  const gunSayisi = () => PV.gunSayisi(durum.alis, durum.iade);
  const tarihli = (p) => { if (gunSayisi() > 0) { p.set("alis", durum.alis); p.set("iade", durum.iade); } return p; };
  const esyaBul = (a) => SAHNELER[durum.sahne].esyalar.find((e) => e.anahtar === a);
  function kesfetAdresi(e) {
    const p = new URLSearchParams();
    if (e) { p.set("q", e.q); if (e.kategori) p.set("kategori", e.kategori); } else p.set("kategori", SAHNELER[durum.sahne].kategori);
    const semt = window.BVCerez && window.BVCerez.oku("bendevar-konum");
    if (semt) p.set("konum", semt);
    return "urunler.html?" + tarihli(p);
  }

  /* ---------- Katalog ---------- */
  const bellek = new Map(); // sorgu → { durum, items }
  const sorguAdi = (e) => e.q + "|" + (e.kategori || "") + "|" + (gunSayisi() > 0 ? durum.alis + durum.iade : "");
  // Arama açıklamaya da bakar ("perde" matkap ilanında da geçer): planda yalnız başlığında eşyanın adı geçen ilan sayılır
  const uygun = (e, v) => (v.correction ? [] : v.items.filter((x) => x.title.toLocaleLowerCase("tr-TR").includes(e.soz || e.q)));
  async function getir(e) {
    const ad = sorguAdi(e), eski = bellek.get(ad), sahne = durum.sahne;
    if (eski && eski.durum !== "hata") return;
    const kayit = { durum: "yukleniyor", items: [] };
    bellek.set(ad, kayit);
    const p = new URLSearchParams({ q: e.q });
    if (e.kategori) p.set("category", e.kategori);
    if (gunSayisi() > 0) { p.set("start", durum.alis); p.set("end", durum.iade); }
    const iptal = new AbortController(), sure = setTimeout(() => iptal.abort(), 12000);
    async function sor() {
      const y = await fetch("/api/listings?" + p, { headers: { accept: "application/json" }, signal: iptal.signal });
      if (!y.ok) throw new Error(String(y.status));
      return uygun(e, await y.json());
    }
    try {
      kayit.items = await sor();
      let doluMu = false;
      if (!kayit.items.length && p.has("start")) { p.delete("start"); p.delete("end"); doluMu = (await sor()).length > 0; } // hiç yok mu, bu günlerde mi dolu
      kayit.durum = kayit.items.length ? "var" : doluMu ? "dolu" : "yok";
    } catch (hata) { kayit.durum = "hata"; }
    clearTimeout(sure);
    // İlan henüz seçilmediyse ilk uygun ilan seçilir ve sabitlenir; günler sonradan değişse de kendiliğinden başkasına dönmez
    if (kayit.durum === "var" && !durum.ilan[sahne][e.anahtar] && durum.secim[sahne].includes(e.anahtar)) { durum.ilan[sahne][e.anahtar] = kayit.items[0].id; sakla(); }
    if (durum.sahne === sahne) { hazirla(); ciz(); }
  }
  const detay = new Map(); // ilan numarası → { durum, ilan }
  function detayGetir(id) {
    if (!id || (detay.has(id) && detay.get(id).durum !== "hata")) return;
    detay.set(id, { durum: "yukleniyor" });
    PV.ilan(id).then((r) => { detay.set(id, r); ciz(); });
  }
  const seciliId = (e) => durum.ilan[durum.sahne][e.anahtar];
  function hazirla() {
    durum.secim[durum.sahne].forEach((a) => { const e = esyaBul(a); if (!bellek.has(sorguAdi(e))) getir(e); if (!detay.has(seciliId(e))) detayGetir(seciliId(e)); });
    if (durum.teklif && durum.teklif.sahne === durum.sahne) Object.values(durum.teklif.ilanlar).forEach((id) => { if (!detay.has(id)) detayGetir(id); });
  }
  /** Eşyanın satırı: d = var | yukleniyor | yok | dolu | hata | kapali | engel; engel ve var'da x ilandır. */
  function bak(e) {
    const k = bellek.get(sorguAdi(e)) || { durum: "yukleniyor", items: [] }, id = seciliId(e);
    if (!id) return { d: k.durum === "var" ? "yukleniyor" : k.durum, k: k };
    const r = detay.get(id) || { durum: "yukleniyor" };
    if (r.durum !== "var") return { d: r.durum, k: k };
    const neden = PV.engel(r.ilan, durum.alis, durum.iade);
    return { d: neden ? "engel" : "var", neden: neden, x: r.ilan, k: k };
  }

  /* ---------- Liste ---------- */
  const satirlar = new Map(); // eşya → <li>; seçim değişince yalnız değişen satır yenilenir
  function satirCiz(e) {
    const { d, x, k, neden } = bak(e), secili = seciliId(e), galeriId = durum.galeri[durum.sahne][e.anahtar];
    // Galeriden gelen ilan arama sonucunda olmayabilir: sırada her zaman yeri vardır
    const galeriUygun = galeriId && !(detay.has(galeriId) && detay.get(galeriId).durum === "var" && PV.engel(detay.get(galeriId).ilan, durum.alis, durum.iade));
    const adaylar = Array.from(new Set([galeriUygun ? galeriId : 0].concat(k.items.map((y) => y.id), d === "var" ? secili : 0).filter(Boolean)));
    const baskasi = adaylar.filter((id) => id !== secili);
    const degistirIlan = (id) => { durum.ilan[durum.sahne][e.anahtar] = id; durum.dokunuldu[durum.sahne] = true; sakla(); hazirla(); ciz(); };
    const imza = [durum.sahne, sorguAdi(e), d, secili, adaylar.join()].join("|");
    let li = satirlar.get(e.anahtar);
    if (li && li.dataset.imza === imza) return li;
    const yeni = !li;
    if (!li) { li = el("li", { class: "v2-plan__oge" }); satirlar.set(e.anahtar, li); }
    const odak = li.contains(document.activeElement) ? document.activeElement.dataset.is : null;
    li.dataset.imza = imza;
    li.dataset.durum = d;
    const cikar = el("button", { type: "button", class: "v2-plan__cikar", "data-is": "cikar", "aria-label": e.ad + ": plandan çıkar", onclick: () => degistir(e.anahtar) }, svg(KAPAT));
    let gorsel, metin;
    if (x) {
      const adres = "ilan.html?" + tarihli(new URLSearchParams({ id: String(x.id) }));
      gorsel = el("span", { class: "v2-plan__gorsel" });
      if (x.image) gorsel.append(el("img", { src: x.image.src, alt: "", width: 400, height: 300, decoding: "async", "data-plan-ilan": String(x.id) }));
      li.dataset.ilanNo = String(x.id);
      const bag = el("a", { href: adres, class: "v2-plan__bag", "data-is": "bag", onclick: () => {
        if (window.BVGecis && x.image) window.BVGecis.yaz(window.BVGecis.KART, { id: x.id, baslik: x.title, yer: x.area.label + ", " + x.area.city, kategori: x.category.name, src: x.image.src, alt: x.image.alt });
      } }, x.title);
      const alt = el("p", { class: "v2-plan__alt" }, el("strong", {}, tl(x.dailyPriceKurus)), " / gün");
      metin = el("div", { class: "v2-plan__metin" }, bag, el("p", { class: "v2-plan__yer" }, x.area.label), alt);
      if (d === "engel") {
        alt.append(el("span", { class: "v2-plan__engel" }, neden));
        if (baskasi.length) alt.append(el("button", { type: "button", class: "v2-plan__baska", "data-is": "baska", "aria-label": e.ad + " için bu günlere uyan başka ilan seç", onclick: () => degistirIlan(baskasi[0]) }, "Uygun ilan seç"));
        else if (k.durum !== "yukleniyor") alt.append(el("a", { class: "v2-bag v2-plan__ara", "data-is": "baska", href: kesfetAdresi(e) }, "Keşfet'te ara"));
      } else if (baskasi.length) {
        const sira = adaylar.indexOf(secili);
        alt.append(el("button", { type: "button", class: "v2-plan__baska", "data-is": "baska", "aria-label": e.ad + " için başka ilan göster, " + (sira + 1) + " / " + adaylar.length, onclick: () => degistirIlan(adaylar[(sira + 1) % adaylar.length]) }, "Başka ilan (" + (sira + 1) + "/" + adaylar.length + ")"));
      }
    } else {
      delete li.dataset.ilanNo;
      gorsel = el("span", { class: "v2-plan__gorsel v2-plan__gorsel--bos", "aria-hidden": "true" });
      const soz = { yukleniyor: "İlanlara bakılıyor…", yok: "Şu an yayında ilan yok.", dolu: "Seçtiğin günlere uyan ilan yok.", hata: "İlanlar alınamadı.", kapali: "Seçtiğin ilan artık yayında değil." }[d];
      metin = el("div", { class: "v2-plan__metin" }, el("p", { class: "v2-plan__ad" }, e.ad), el("p", { class: "v2-plan__yer" }, soz));
      if (d === "hata") metin.append(el("button", { type: "button", class: "v2-plan__baska", "data-is": "baska", onclick: () => { getir(e); detayGetir(secili); ciz(); } }, "Yeniden dene"));
      else if (d === "kapali" && baskasi.length) metin.append(el("button", { type: "button", class: "v2-plan__baska", "data-is": "baska", "aria-label": e.ad + " için başka ilan seç", onclick: () => degistirIlan(baskasi[0]) }, "Başka ilan seç"));
      else if (d !== "yukleniyor") metin.append(el("a", { class: "v2-bag v2-plan__ara", "data-is": "bag", href: kesfetAdresi(e) }, "Keşfet'te ara"));
    }
    li.replaceChildren(gorsel, metin, cikar);
    if (odak) (li.querySelector('[data-is="' + odak + '"]') || cikar).focus({ preventScroll: true });
    if (yeni && hazir && !azalt() && li.animate) li.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: Math.min(satirlar.size - 1, 3) * 60, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "backwards" });
    return li;
  }

  let hazir = false;
  function ciz() {
    const s = SAHNELER[durum.sahne], secili = durum.secim[durum.sahne];
    Array.from(satirlar.keys()).forEach((a) => { if (!secili.includes(a)) satirlar.delete(a); });
    const ogeler = secili.map((a) => satirCiz(esyaBul(a)));
    // Aynı düğümler yerinde kalır: odak ve görsel kaybolmaz
    Array.from(liste.children).forEach((n) => { if (!ogeler.includes(n)) n.remove(); });
    ogeler.forEach((n, i) => { if (liste.children[i] !== n) liste.insertBefore(n, liste.children[i] || null); });
    $("[data-plan-bos]").hidden = secili.length > 0;

    s.esyalar.forEach((e) => {
      const d = isaretler.querySelector('[data-esya="' + e.anahtar + '"]'), var_ = secili.includes(e.anahtar);
      if (d && d.getAttribute("aria-pressed") !== String(var_)) { d.setAttribute("aria-pressed", String(var_)); d.firstElementChild.replaceChildren(svg(var_ ? TIK : ARTI)); }
    });
    const eklenebilir = s.esyalar.filter((e) => !secili.includes(e.anahtar));
    ekle.hidden = !eklenebilir.length;
    ekle.querySelector("div").replaceChildren(...eklenebilir.map((e) => el("button", { type: "button", class: "v2-plan__cip", "data-ekle": e.anahtar, "aria-label": e.ad + ": plana ekle", onclick: () => degistir(e.anahtar) }, svg(ARTI), e.ad)));
    toplamCiz();
    teklifCiz();
    // Keşfet, plandaki eşyalardan başka ilanı olan ilkinin alternatifleriyle açılır; plandaki ilanlar orada en üstte durur
    git.href = kesfetAdresi(secili.map(esyaBul).find((e) => bak(e).k.items.some((y) => y.id !== seciliId(e))) || null);
    git.textContent = gunSayisi() > 0 ? "Bu günlerle Keşfet'e geç" : "Keşfet'te devam et";
  }

  function toplamCiz() {
    const kayitlar = durum.secim[durum.sahne].map((a) => bak(esyaBul(a)));
    const bulunan = kayitlar.filter((z) => z.d === "var"), gunluk = bulunan.reduce((t, z) => t + z.x.dailyPriceKurus, 0), gun = gunSayisi();
    if (kayitlar.some((z) => z.d === "yukleniyor")) { toplam.textContent = "Hesaplanıyor…"; toplamNot.textContent = ""; return; }
    if (!bulunan.length) { toplam.textContent = "Toplam yok"; toplamNot.textContent = kayitlar.length ? "Seçtiğin eşyalar için gösterilecek fiyat bulunamadı." : "Eşya ekleyince burada görünür."; return; }
    toplam.textContent = gun > 0 ? "Yaklaşık " + tl(gunluk * gun) : tl(gunluk) + " / gün";
    const eksik = kayitlar.length - bulunan.length;
    toplamNot.textContent = (gun > 0 ? gun + " gün × " + tl(gunluk) + ", " : "") + bulunan.length + " eşya" + (eksik ? "; uygun olmayan " + eksik + " eşya toplamda yok" : "") + "." + (gun > 0 ? "" : durum.alis ? " İade gününü de seçersen toplamı hesaplarız." : durum.iade ? " Alış gününü de seçersen toplamı hesaplarız." : " Gün seçersen toplamı hesaplarız.");
  }

  /* Galeriden gelen ilanlar kişinin değiştirdiği listeden farklıysa karar onundur; seçene dek listesi olduğu gibi kalır. */
  const teklifKap = el("div", { class: "v2-plan__teklif", role: "group", "aria-label": "Galerideki ilanlar", hidden: true });
  liste.before(teklifKap);
  function teklifCiz() {
    const t = durum.teklif && durum.teklif.sahne === durum.sahne ? durum.teklif : null, idler = t ? Object.values(t.ilanlar) : [];
    const k = idler.map((id) => detay.get(id)), hazirMi = t && k.every((x) => x && x.durum !== "yukleniyor");
    const imza = hazirMi ? idler.join() + k.map((x) => x.durum).join() : "";
    if (teklifKap.dataset.imza === imza) return;
    teklifKap.dataset.imza = imza;
    teklifKap.hidden = !hazirMi;
    if (!hazirMi) { teklifKap.replaceChildren(); return; }
    const acik = k.filter((x) => x.durum === "var").map((x) => x.ilan);
    const karar = (uygula) => { if (uygula) galeriyiUygula(t.sahne, t.ilanlar); durum.teklif = null; sakla(); hazirla(); ciz(); const b = liste.querySelector("a, button"); if (b) b.focus({ preventScroll: true }); };
    teklifKap.replaceChildren(
      el("p", {}, el("strong", {}, "Galeridekiler listenden farklı."), " " + (acik.length ? acik.map((x) => x.title).join(", ") + ": " + tl(acik.reduce((n, x) => n + x.dailyPriceKurus, 0)) + " / gün." : "")),
      el("div", {}, el("button", { type: "button", class: "v2-plan__cip", onclick: () => karar(true) }, "Galeridekileri kullan"), el("button", { type: "button", class: "v2-plan__cip", onclick: () => karar(false) }, "Listemi koru")));
  }

  function degistir(a) {
    const s = durum.secim[durum.sahne], i = s.indexOf(a);
    const cikan = i >= 0;
    const odakta = document.activeElement && (liste.contains(document.activeElement) || ekle.contains(document.activeElement));
    if (cikan) s.splice(i, 1); else s.push(a);
    durum.dokunuldu[durum.sahne] = true;
    durum.secim[durum.sahne] = SAHNELER[durum.sahne].esyalar.map((e) => e.anahtar).filter((x) => s.includes(x));
    sakla();
    hazirla();
    ciz();
    // Basılan düğme yer değiştirdi: odak aynı eşyanın yeni düğmesine geçer
    if (odakta) { const n = cikan ? ekle.querySelector('[data-ekle="' + a + '"]') : satirlar.get(a) && satirlar.get(a).querySelector('[data-is="cikar"]'); if (n) n.focus({ preventScroll: true }); }
  }

  /* ---------- Sahne ---------- */
  let sahneNo = 0;
  function isaretleriKur() {
    isaretler.replaceChildren(...SAHNELER[durum.sahne].esyalar.filter((e) => e.x).map((e, i) => {
      const d = el("button", { type: "button", class: "v2-plan__isaret", "data-esya": e.anahtar, "aria-pressed": "false", "aria-label": e.ad + " planda", onclick: () => degistir(e.anahtar) },
        el("i", {}, svg(ARTI)), el("span", {}, e.ad));
      d.style.left = e.x + "%"; d.style.top = e.y + "%"; d.style.animationDelay = 300 + i * 90 + "ms";
      if (e.x > 70 || e.sol) d.dataset.yon = "sol";
      return d;
    }));
  }
  async function sahneGoster() {
    const no = ++sahneNo, kare = kok.querySelector('[data-kare="' + durum.sahne + '"]'), img = kare.querySelector("img");
    kok.querySelectorAll("[data-plan-sec] input").forEach((r) => { r.checked = r.value === durum.sahne; });
    satirlar.clear();
    liste.replaceChildren();
    hazirla();
    isaretler.replaceChildren();
    ciz();
    // Yavaş ağda yeni fotoğraf hazır olana dek eskisi ekranda kalır; boş kare görünmez
    sahneKap.setAttribute("aria-busy", "true");
    img.loading = "eager";
    // decode() yoğun anda çok gecikebilir: fotoğraf zaten ekrandaysa beklenmez, indiyse en çok 300 ms beklenir
    const indi = () => img.complete && img.naturalWidth > 0;
    if (!(indi() && kare.hasAttribute("data-aktif"))) {
      if (!indi()) await Promise.race([new Promise((t) => { img.addEventListener("load", t, { once: true }); img.addEventListener("error", t, { once: true }); }), new Promise((t) => setTimeout(t, 8000))]);
      await Promise.race([img.decode().catch(() => {}), new Promise((t) => setTimeout(t, 300))]);
    }
    if (no !== sahneNo) return;
    sahneKap.removeAttribute("aria-busy");
    kok.querySelectorAll("[data-kare]").forEach((k) => k.toggleAttribute("data-aktif", k === kare));
    isaretleriKur();
    ciz();
  }
  $("[data-plan-sec]").addEventListener("change", (o) => { durum.sahne = o.target.value; sakla(); sahneGoster(); });

  // Üzerine gelince ya da odaklanınca öbür fotoğraflar inmeye başlar: geçiş beklemez
  ["pointerover", "focusin"].forEach((t) => $("[data-plan-sec]").addEventListener(t, () => kok.querySelectorAll("[data-kare] img").forEach((i) => { i.loading = "eager"; }), { once: true }));
  git.addEventListener("click", () => { durum.kesif = kesifYap(); sakla(); });

  /* ---------- Tarihler ---------- */
  function tarihYaz() { alis.min = bugun; iade.min = durum.alis || bugun; alis.value = durum.alis; iade.value = durum.iade; }
  function tarihDegisti() {
    const a = alis.value, i = iade.value;
    let hata = "";
    if (a && a < bugun) hata = "Alış bugünden önce olamaz.";
    else if (a && i && i <= a) hata = "İade, alıştan en az bir gün sonra olmalı.";
    tarihHata.textContent = hata; tarihHata.hidden = !hata;
    (a && a < bugun ? alis : iade).toggleAttribute("aria-invalid", Boolean(hata));
    if (!hata) { alis.removeAttribute("aria-invalid"); iade.removeAttribute("aria-invalid"); }
    durum.alis = hata ? "" : a; durum.iade = hata ? "" : i;
    iade.min = a || bugun;
    sakla();
    hazirla();
    ciz();
  }
  let tarihZaman = 0;
  [alis, iade].forEach((g) => g.addEventListener("change", () => { clearTimeout(tarihZaman); tarihZaman = setTimeout(tarihDegisti, 150); }));

  /* ---------- Derinlik: ön plan fareyle birkaç piksel kayar ---------- */
  sahneKap.addEventListener("pointermove", (o) => {
    if (o.pointerType !== "mouse" || azalt()) return;
    const r = sahneKap.getBoundingClientRect();
    sahneKap.style.setProperty("--kx", (((o.clientX - r.left) / r.width - 0.5) * -14).toFixed(1) + "px");
    sahneKap.style.setProperty("--ky", (((o.clientY - r.top) / r.height - 0.5) * -8).toFixed(1) + "px");
  }, { passive: true });
  sahneKap.addEventListener("pointerleave", () => { sahneKap.style.removeProperty("--kx"); sahneKap.style.removeProperty("--ky"); });

  /* ---------- Başlangıç: bölüm yaklaşınca yüklenir ---------- */
  tarihYaz();
  function basla() { if (hazir) return; sahneGoster(); hazir = true; }
  if ("IntersectionObserver" in window) {
    const g = new IntersectionObserver((x) => { if (x.some((y) => y.isIntersecting)) { g.disconnect(); basla(); } }, { rootMargin: "600px 0px" });
    g.observe(kok);
  } else basla();
  if (galeriden) {
    sakla();
    basla();
    // Klavye odağı seçili sahnede başlar; sayfa yerine oturunca bölüm başlığın altına gelir
    const gotur = () => {
      const r = kok.querySelector("[data-plan-sec] input:checked"), o = document.activeElement;
      if (o && o !== document.body && o !== r) return; // kişi bu arada başka bir yere geçti
      r.focus({ preventScroll: true });
      kok.scrollIntoView({ block: "start", behavior: "instant" });
    };
    gotur();
    // Tarayıcı adresteki #plan'a giderken odağı sıfırlayabilir: yükleme bitince bir kez daha bakılır
    if (document.readyState !== "complete") addEventListener("load", () => requestAnimationFrame(gotur), { once: true });
  }
  // Geri tuşuyla bellekten gelen sayfa: günler Keşfet'te değişmiş, ilan kapanmış olabilir
  window.addEventListener("pageshow", (o) => { if (!o.persisted) return; oku(); tarihYaz(); bellek.clear(); detay.clear(); PV.temizle(); if (hazir) sahneGoster(); });
  document.addEventListener("bendevar:cevrimici", () => { if (hazir) durum.secim[durum.sahne].forEach((a) => { const e = esyaBul(a), k = bellek.get(sorguAdi(e)); if (k && k.durum === "hata") getir(e); detayGetir(seciliId(e)); }); });
  document.addEventListener("bendevar:konum", () => { if (hazir) ciz(); });
})();
