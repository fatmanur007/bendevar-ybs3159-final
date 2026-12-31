/* =====================================================================
   BendeVar 2.0 — Galeri konsept planı (galeri-plan.js) · 2026-12-25
   ---------------------------------------------------------------------
   Konsept → ihtiyaç → ilan. İlanlar, ücretler, boş günler ve toplam sunucudan gelir; burada fiyat hesaplanmaz.
   - Her ilan tek eşyadır. Adet artınca aynı ihtiyaca uyan sıradaki boş ilan eklenir.
   - Uygun ilan yoksa açıkça yazılır; yerine başka bir şey konmaz.
   - Plan rezervasyon değildir. Sahipleri ayrı olduğu için talep her ilanın kendi sayfasından gönderilir.
   Seçim adres çubuğunda (paylaşılabilir) ve bu sekmede (sessionStorage) kalır.
   ===================================================================== */
(function () {
  "use strict";
  const bolum = document.querySelector("[data-gplan]");
  if (!bolum) return;
  const $ = (s) => bolum.querySelector(s);
  const liste = $("[data-gplan-liste]"), kap = $("[data-gplan-ihtiyac]"), form = $("[data-gplan-gun]"), hata = $("[data-gplan-hata]"), ozet = $("[data-gplan-ozet]");
  const ANAHTAR = "bendevar-galeri-plan";
  const SAYI = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const PUAN = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const tl = (k) => SAYI.format(k / 100) + " TL";
  const el = (ad, oz, ...ic) => { const n = document.createElement(ad); for (const k in oz || {}) { const v = oz[k]; if (v === false || v == null) continue; if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else if (k === "class") n.className = v; else if (v === true) n.setAttribute(k, ""); else n.setAttribute(k, v); } n.append(...ic.flat().filter((x) => x != null && x !== false && x !== "")); return n; };
  const bugun = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const ekle = (g, n) => { const t = new Date(g + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const GUN = /^\d{4}-\d{2}-\d{2}$/;

  const plan = { konsept: null, alis: "", iade: "", secim: {} }; // secim: ihtiyaç → [ilan numarası]
  let veri = null, acik = null, istekNo = 0, hesapNo = 0;

  async function al(yol) {
    const y = await fetch(yol, { headers: { accept: "application/json" } });
    const v = await y.json().catch(() => ({}));
    if (!y.ok) { const h = new Error((v.error && v.error.message) || "Bilgi alınamadı."); h.fields = v.error && v.error.fields; throw h; }
    return v;
  }
  const gunSorgu = () => "alis=" + plan.alis + "&iade=" + plan.iade;
  const secilenler = () => Object.values(plan.secim).flat();

  /* ---------- Kayıt: adres çubuğu ve sekme ---------- */
  function oku() {
    const p = new URLSearchParams(location.search);
    let v = {};
    try { v = JSON.parse(sessionStorage.getItem(ANAHTAR)) || {}; } catch (e) { /* kayıt yok */ }
    const konsept = p.get("plan") || v.konsept || null;
    const ayni = konsept === v.konsept;
    const gun = (a) => { const g = p.get(a) || v[a] || ""; return GUN.test(g) ? g : ""; };
    plan.konsept = konsept;
    plan.alis = gun("alis"); plan.iade = gun("iade");
    if (!plan.alis || !plan.iade || plan.alis < bugun() || plan.iade <= plan.alis) { plan.alis = bugun(); plan.iade = ekle(plan.alis, 2); }
    const ids = (p.get("ilanlar") || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    plan.istenen = ids.length ? ids : null; // paylaşılan bağlantı: ihtiyaçlara veri gelince dağıtılır
    plan.secim = ayni && !ids.length && v.secim && typeof v.secim === "object" ? v.secim : {};
    plan.hazir = ayni && !ids.length && Boolean(v.secim);
  }
  function yaz() {
    try { sessionStorage.setItem(ANAHTAR, JSON.stringify({ konsept: plan.konsept, alis: plan.alis, iade: plan.iade, secim: plan.secim })); } catch (e) { /* yalnız açık sayfada kalır */ }
    const u = new URL(location.href);
    u.searchParams.set("plan", plan.konsept); u.searchParams.set("alis", plan.alis); u.searchParams.set("iade", plan.iade);
    const ids = secilenler();
    if (ids.length) u.searchParams.set("ilanlar", ids.join(",")); else u.searchParams.delete("ilanlar");
    history.replaceState(history.state, "", u);
  }

  /* ---------- Konseptler ---------- */
  const adetYaz = (x) => (!x.count ? "Uygun ilan yok" : x.count + " ilan · " + (x.maxKurus && x.maxKurus !== x.minKurus ? SAYI.format(x.minKurus / 100) + "–" + tl(x.maxKurus) : tl(x.minKurus)) + " / gün");
  async function konseptleriCiz() {
    const v = await al("/api/konseptler?" + gunSorgu());
    if (!v.concepts.some((k) => k.slug === plan.konsept)) { plan.konsept = v.concepts[0].slug; plan.secim = {}; plan.hazir = false; plan.istenen = null; }
    if (liste.children.length) { v.concepts.forEach((k) => { liste.querySelector('[data-sayi="' + k.slug + '"]').textContent = adetYaz(k); }); return; }
    liste.replaceChildren(...v.concepts.map((k) => el("label", null,
      el("input", { type: "radio", name: "konsept", value: k.slug, checked: k.slug === plan.konsept, onchange: () => konseptSec(k.slug) }),
      k.image ? el("img", { src: k.image, alt: "", width: 320, height: 240, loading: "lazy", decoding: "async" }) : el("span", { class: "gd-foto-yok" }, "Fotoğraf yok"),
      el("b", null, k.name), el("small", { "data-sayi": k.slug }, adetYaz(k)))));
  }
  function konseptSec(slug) {
    plan.konsept = slug; plan.secim = {}; plan.hazir = false; plan.istenen = null; acik = null;
    const r = liste.querySelector('input[value="' + slug + '"]');
    if (r) r.checked = true;
    return ihtiyaclar();
  }

  /* ---------- İhtiyaçlar ---------- */
  const uygun = (x) => !x.status || x.status.ok;
  const bosta = (n) => { const s = secilenler(); return n.items.filter((x) => uygun(x) && !s.includes(x.id)); };
  async function ihtiyaclar() {
    const no = ++istekNo;
    kap.setAttribute("aria-busy", "true");
    try {
      const v = await al("/api/konseptler/" + encodeURIComponent(plan.konsept) + "?" + gunSorgu());
      if (no !== istekNo) return;
      veri = v;
      const eski = plan.secim;
      plan.secim = {};
      v.needs.forEach((n) => {
        const s = plan.istenen ? n.items.filter((x) => plan.istenen.includes(x.id)).map((x) => x.id) : (eski[n.key] || []).filter((id) => n.items.some((x) => x.id === id));
        plan.secim[n.key] = s.filter((id) => !secilenler().includes(id));
      });
      if (!plan.istenen && !plan.hazir) v.needs.forEach((n) => { const ilk = n.preselect && bosta(n)[0]; if (ilk) plan.secim[n.key] = [ilk.id]; });
      plan.istenen = null; plan.hazir = true;
      ciz();
      hesapla();
    } catch (e) {
      if (no !== istekNo) return;
      kap.replaceChildren(el("p", null, "İlanlar yüklenemedi. "), el("button", { class: "v2-dugme v2-dugme--kucuk v2-dugme--ikincil", type: "button", onclick: ihtiyaclar }, "Yeniden dene"));
    } finally { if (no === istekNo) kap.setAttribute("aria-busy", "false"); }
  }
  /** Yalnız kayıtlardaki güven bilgisi; puan yoksa puan yazılmaz. */
  function guven(x) {
    const s = x.owner, p = [x.areaLabel, s.firstName];
    if (x.rating.count) p.push(PUAN.format(x.rating.average) + " puan (" + x.rating.count + ")");
    else if (s.rating.count) p.push("sahibi " + PUAN.format(s.rating.average) + " puan (" + s.rating.count + ")");
    if (s.loyalty) p.push(window.BVKart.sadakatYaz(s.loyalty));
    if (s.completedRentals) p.push(s.completedRentals + " kiralama tamamladı");
    if (s.emailVerified) p.push("e-postası doğrulanmış");
    return p.filter(Boolean).join(" · ");
  }
  const ilanAdres = (x) => "ilan.html?id=" + x.id + "&alis=" + plan.alis + "&iade=" + plan.iade;
  const resim = (x) => el("img", { src: x.image.src, alt: "", width: x.image.width || 720, height: x.image.height || 540, loading: "lazy", decoding: "async" });
  const durumYaz = (x) => (uygun(x) ? el("small", null, "Seçtiğin günlerde boş") : el("small", { "data-dolu": true }, x.status.reason));

  function degisti(odak) { ciz(); hesapla(); if (odak) { const o = kap.querySelector(odak); if (o) o.focus(); } }
  function satir(n) {
    const secili = plan.secim[n.key].map((id) => n.items.find((x) => x.id === id));
    const kalan = bosta(n);
    const kimlik = "ihtiyac-" + n.key;
    const kutu = el("section", { class: "gd-ihtiyac", "aria-labelledby": kimlik });
    const baslik = el("h3", { id: kimlik }, n.name, el("small", null, adetYaz(n)));
    if (!n.items.length) {
      kutu.append(el("div", { class: "gd-ihtiyac__ust" }, baslik), el("p", { class: "gd-ihtiyac__yok" }, "Yayında bu işe uygun ilan yok. Sende varsa ", el("a", { class: "v2-bag", href: "kirala.html" }, "ilan verebilirsin"), "."));
      return kutu;
    }
    const arac = el("div", { class: "gd-ihtiyac__arac" });
    if (n.items.length > 1) arac.append(el("button", { class: "v2-dugme v2-dugme--kucuk v2-dugme--ikincil", type: "button", "data-degistir": n.key, "aria-expanded": String(acik === n.key), onclick: () => { acik = acik === n.key ? null : n.key; ciz(); kap.querySelector('[data-degistir="' + n.key + '"]').focus(); } }, secili.length ? "Karşılaştır ve değiştir" : "Seçenekleri gör"));
    const adet = secili.length;
    if (adet || kalan.length) arac.append(el("div", { class: "gd-adet", role: "group", "aria-label": n.name + " adedi" },
      el("button", { type: "button", "data-az": n.key, "aria-label": n.name + " sayısını azalt", disabled: !adet, onclick: () => { plan.secim[n.key].pop(); degisti("[data-" + (plan.secim[n.key].length ? "az" : "cok") + '="' + n.key + '"]'); } }, "−"),
      el("output", null, String(adet)),
      el("button", { type: "button", "data-cok": n.key, "aria-label": n.name + " sayısını artır", disabled: !kalan.length, title: kalan.length ? null : "Bu günlerde boş başka ilan yok", onclick: () => { plan.secim[n.key].push(kalan[0].id); degisti("[data-" + (bosta(n).length ? "cok" : "az") + '="' + n.key + '"]'); } }, "+")));
    kutu.append(el("div", { class: "gd-ihtiyac__ust" }, baslik, arac));
    secili.forEach((x) => kutu.append(el("div", { class: "gd-secili" }, resim(x),
      el("div", { class: "gd-secili__metin" }, el("a", { href: ilanAdres(x) }, x.title), el("strong", null, tl(x.dailyPriceKurus) + " / gün"), el("small", null, guven(x)), durumYaz(x)))));
    if (!adet && !kalan.length) kutu.append(el("p", { class: "gd-ihtiyac__yok" }, n.items.every((x) => !uygun(x)) ? "Bu günlerde boş ilan yok. Günleri değiştirmeyi dene." : "Uygun ilan planın başka bir satırında seçili."));
    if (acik === n.key) {
      const ilk = secili[0];
      const baska = secilenler().filter((id) => !ilk || id !== ilk.id);
      kutu.append(el("fieldset", { class: "gd-secenekler" }, el("legend", null, n.name + " için ilanlar"),
        n.items.map((x) => {
          const fark = ilk && x.id !== ilk.id ? x.dailyPriceKurus - ilk.dailyPriceKurus : 0;
          return el("label", { class: "gd-secenek" },
            el("input", { type: "radio", name: "secenek-" + n.key, checked: ilk && ilk.id === x.id, disabled: !uygun(x) || baska.includes(x.id), onchange: () => { plan.secim[n.key][0] = x.id; degisti('input[name="secenek-' + n.key + '"]:checked'); } }),
            resim(x), el("span", { class: "gd-secili__metin" }, el("b", null, x.title),
              el("strong", null, tl(x.dailyPriceKurus) + " / gün", fark ? " (" + (fark > 0 ? "+" : "−") + tl(Math.abs(fark)) + ")" : ""),
              el("small", null, guven(x)), baska.includes(x.id) ? el("small", null, "Planında zaten var") : durumYaz(x)));
        })));
    }
    return kutu;
  }
  function ciz() { kap.replaceChildren(...veri.needs.map(satir)); }

  /* ---------- Toplam ---------- */
  async function hesapla() {
    yaz();
    const no = ++hesapNo, ids = secilenler();
    if (!ids.length) { ozet.replaceChildren(el("p", { class: "gd-ozet__not" }, "Planında henüz eşya yok. Listeden ekleyebilirsin.")); return; }
    try {
      const v = await al("/api/plan/hesap?ilanlar=" + ids.join(",") + "&" + gunSorgu());
      if (no !== hesapNo) return;
      const t = v.totals, s = (a, d, c) => el("div", c ? { class: c } : null, el("dt", null, a), el("dd", null, d));
      const olan = v.items.filter((x) => x.ok), olmayan = v.items.filter((x) => !x.ok);
      ozet.replaceChildren(
        el("dl", null,
          s("Günlük ücret (" + t.items + " eşya)", tl(t.dailyKurus)), s("Süre", v.dates.days + " gün"), s("Kiralama bedeli", tl(t.rentalKurus)),
          t.serviceFeeKurus ? s("Hizmet bedeli", tl(t.serviceFeeKurus)) : null,
          s("Ödenecek toplam", tl(t.payableKurus), "gd-ozet__toplam"), s("İade edilecek depozito", t.depositKurus ? tl(t.depositKurus) : "Yok")),
        t.depositKurus ? el("p", { class: "gd-ozet__not" }, "Depozito toplama dahil değildir; kartta bloke edilir, iadeden 48 saat sonra kaldırılır.") : "",
        olmayan.length ? el("p", { class: "gd-ozet__not", role: "status" }, "Toplama girmeyen: " + olmayan.map((x) => (x.title || "Bir ilan") + " (" + x.reason.toLocaleLowerCase("tr") + ")").join(", ") + ".") : "",
        olan.length ? el("p", { class: "gd-ozet__not" }, "Her eşyanın sahibi ayrı. Talebi ilan sayfasından tek tek gönderirsin; plan gün tutmaz.") : "",
        el("ul", { class: "gd-ozet__talep" }, olan.map((x) => el("li", null, el("span", null, x.title), el("a", { class: "v2-bag", href: ilanAdres(x), "aria-label": x.title + " için talebe geç" }, "Talebe geç")))));
    } catch (e) {
      if (no === hesapNo) ozet.replaceChildren(el("p", { class: "gd-ozet__not" }, "Toplam hesaplanamadı. "), el("button", { class: "v2-dugme v2-dugme--kucuk v2-dugme--ikincil", type: "button", onclick: hesapla }, "Yeniden dene"));
    }
  }

  /* ---------- Günler ---------- */
  function gunDegisti(o) {
    const a = form.elements.alis, b = form.elements.iade;
    if (o && o.target === a && GUN.test(a.value) && b.value <= a.value) b.value = ekle(a.value, 1);
    const sorun = !GUN.test(a.value) || a.value < bugun() ? "Alış günü bugün ya da sonrası olmalı." : !GUN.test(b.value) || b.value <= a.value ? "İade, alıştan en az bir gün sonra olmalı." : a.value > ekle(bugun(), 365) || b.value > ekle(a.value, 365) ? "En çok bir yıl sonrasını seçebilirsin." : "";
    hata.textContent = sorun; hata.hidden = !sorun;
    if (sorun) return;
    b.min = ekle(a.value, 1);
    plan.alis = a.value; plan.iade = b.value;
    konseptleriCiz().catch(() => {});
    ihtiyaclar();
  }
  form.addEventListener("change", gunDegisti);
  form.addEventListener("submit", (o) => o.preventDefault());

  /* ---------- Açılış ---------- */
  document.addEventListener("click", (o) => {
    const a = o.target.closest("a[data-gplan-ac]");
    if (!a || bolum.hidden || o.metaKey || o.ctrlKey || o.shiftKey || o.button) return;
    o.preventDefault();
    konseptSec(a.dataset.gplanAc);
    bolum.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    liste.querySelector("input:checked").focus({ preventScroll: true });
  });
  oku();
  form.elements.alis.value = plan.alis; form.elements.alis.min = bugun(); form.elements.iade.value = plan.iade; form.elements.iade.min = ekle(plan.alis, 1);
  const istendi = new URLSearchParams(location.search).has("plan");
  konseptleriCiz().then(() => { bolum.hidden = false; return ihtiyaclar(); })
    .then(() => { if (istendi && location.hash === "#planla") bolum.scrollIntoView({ block: "start", behavior: "auto" }); })
    .catch(() => { bolum.hidden = true; });
})();
