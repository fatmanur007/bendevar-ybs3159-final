/* =====================================================================
   BendeVar 2.0 — Keşfet'te karşılaştırma (karsilastir.js) · 2026-12-24
   ---------------------------------------------------------------------
   İki ya da üç ilan yan yana: fiyat, konum ve özellikler. Seçim yalnız bu sekmede
   (sessionStorage) durur. Pencere açılınca bilgiler /api/listings?ids= ile tazelenir;
   yayından kalkan ilan öyle yazılır. İlandan geri dönünce pencere yeniden açılır.
   window.BVKarsilastir: { kur(secenek), isaretle(), donus() } — js/arama.js çağırır.
   ===================================================================== */
(function () {
  "use strict";
  const ANAHTAR = "bendevar-karsilastir", EN_COK = 3;
  const KONDISYON = { new: "Yeni", like_new: "Yeni gibi", good: "İyi", fair: "Orta" };
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const tl = (k) => TL.format(k / 100) + " TL";
  const azalt = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function el(tag, oz, ...ic) {
    const n = document.createElement(tag);
    Object.entries(oz || {}).forEach(([k, v]) => { if (k === "onclick") n.addEventListener("click", v); else if (v !== null && v !== false) n.setAttribute(k, v === true ? "" : v); });
    n.append(...ic.filter((x) => x !== null && x !== undefined && x !== ""));
    return n;
  }
  const kapatSvg = () => { const k = el("span"); k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'; return k.firstChild; };

  let secim = [], acikKaldi = false, yalnizFark = false, o = null; // o: arama.js'in verdiği yardımcılar
  try {
    const v = JSON.parse(sessionStorage.getItem(ANAHTAR) || "null");
    if (v && Array.isArray(v.secim)) secim = v.secim.filter((x) => x && Number.isInteger(x.id)).slice(0, EN_COK);
    acikKaldi = Boolean(v && v.acik);
    yalnizFark = Boolean(v && v.fark);
  } catch (e) { /* özel mod */ }
  const sakla = (acik) => { try { sessionStorage.setItem(ANAHTAR, JSON.stringify({ secim: secim, acik: Boolean(acik), fark: yalnizFark })); } catch (e) { /* özel mod */ } };

  /* ---------- Alttaki seçim çubuğu ---------- */
  const cubuk = el("section", { class: "v2-kiyas-cubuk", "aria-label": "Karşılaştırma seçimi", hidden: true });
  const kucukler = el("ul", { class: "v2-kiyas-cubuk__liste" });
  const ac = el("button", { type: "button", class: "v2-dugme v2-dugme--kucuk", "aria-haspopup": "dialog", onclick: () => goster() });
  const durum = el("p", { class: "v2-gizli", role: "status" });
  cubuk.append(kucukler, ac);
  function cubukCiz() {
    const once = cubuk.hidden;
    cubuk.hidden = !secim.length;
    document.documentElement.toggleAttribute("data-kiyas", secim.length > 0);
    kucukler.replaceChildren(...secim.map((x) => el("li", {}, x.src ? el("img", { src: x.src, alt: "", width: 64, height: 48 }) : null,
      el("button", { type: "button", "aria-label": x.title + ": karşılaştırmadan çıkar", onclick: () => { degistir(x); (kucukler.querySelector("button") || document.querySelector("[data-sonuc-baslik]")).focus({ preventScroll: true }); } }, kapatSvg()))));
    ac.textContent = secim.length < 2 ? "Bir ilan daha seç" : secim.length + " ilanı karşılaştır";
    ac.disabled = secim.length < 2;
    if (once && !cubuk.hidden && !azalt() && cubuk.animate) cubuk.animate([{ transform: "translate(-50%, 120%)" }, { transform: "translate(-50%, 0)" }], { duration: 280, easing: "cubic-bezier(0.23,1,0.32,1)" });
  }
  function isaretle() {
    document.querySelectorAll("[data-kiyasla]").forEach((d) => d.setAttribute("aria-pressed", String(secim.some((x) => x.id === Number(d.dataset.kiyasla)))));
  }
  function degistir(x) {
    const i = secim.findIndex((y) => y.id === x.id);
    if (i >= 0) secim.splice(i, 1);
    else if (secim.length >= EN_COK) { window.BVE.bildir("En çok üç ilan karşılaştırılır. Önce birini çıkar.", { anahtar: "kiyas" }); return; }
    else secim.push({ id: x.id, title: x.title, src: x.image ? x.image.src : x.src || "" });
    sakla(pencere.open);
    durum.textContent = secim.length + " ilan seçili.";
    cubukCiz();
    isaretle();
  }

  /* ---------- Pencere ---------- */
  const govde = el("div", { class: "v2-kiyas__govde" });
  const pencere = el("dialog", { class: "v2-kiyas", "aria-labelledby": "kiyas-baslik", closedby: "any" },
    el("div", { class: "v2-kiyas__ust" }, el("h2", { id: "kiyas-baslik" }, "Yan yana"),
      el("button", { type: "button", class: "v2-panel__kapat", "aria-label": "Karşılaştırmayı kapat", onclick: () => pencere.close() }, kapatSvg())),
    govde);
  pencere.addEventListener("close", () => { sakla(false); if (document.activeElement === document.body) (ac.disabled || cubuk.hidden ? document.querySelector("[data-sonuc-baslik]") : ac).focus({ preventScroll: true }); });
  if (!("closedBy" in HTMLDialogElement.prototype)) pencere.addEventListener("click", (e) => { if (e.target === pencere) pencere.close(); });

  async function al(ek) {
    const y = await fetch("/api/listings?" + new URLSearchParams(Object.assign({ ids: secim.map((x) => x.id).join(",") }, ek)), { headers: { accept: "application/json" } });
    if (!y.ok) throw new Error(String(y.status));
    return (await y.json()).items;
  }
  let no = 0;
  async function goster() {
    if (secim.length < 2) return;
    const bu = ++no, t = o.tarih();
    if (!govde.querySelector("table")) govde.replaceChildren(el("p", { class: "v2-kiyas__durum", role: "status" }, "İlanlar getiriliyor…"));
    if (!pencere.open) pencere.showModal();
    sakla(true);
    try {
      const [ilanlar, bos] = await Promise.all([al(), t ? al({ start: t.alis, end: t.iade }) : null]);
      if (bu !== no) return;
      tabloCiz(secim.map((x) => ilanlar.find((y) => y.id === x.id) || { id: x.id, title: x.title, src: x.src, yok: true }), bos && new Set(bos.map((x) => x.id)), t);
    } catch (e) {
      if (bu !== no) return;
      govde.replaceChildren(el("p", { class: "v2-kiyas__durum", role: "alert" }, "Bilgiler alınamadı. Bağlantını kontrol et."), el("button", { type: "button", class: "v2-dugme v2-dugme--kucuk", onclick: goster }, "Yeniden dene"));
    }
  }
  function tabloCiz(x, bos, t) {
    const var_ = x.filter((i) => !i.yok), enUcuz = Math.min(...var_.map((i) => i.dailyPriceKurus)), farkli = new Set(var_.map((i) => i.dailyPriceKurus)).size > 1;
    const icinde = (i) => { const m = /İçinde neler var:\s*([^\n]+)/.exec(i.description || ""); return m ? m[1].replace(/\.$/, "").split(/;\s*/).join(", ") : ""; };
    const teslim = (d) => (d.pickup && d.byOwner ? "Elden ya da sahibi getirir" : d.byOwner ? "Sahibi getirir" : "Elden teslim");
    const gun = t ? Math.round((Date.parse(t.iade) - Date.parse(t.alis)) / 864e5) : 0;
    const satirlar = [
      ["Günlük fiyat", (i) => el("span", {}, el("strong", {}, tl(i.dailyPriceKurus)), farkli && i.dailyPriceKurus === enUcuz ? el("small", {}, "en düşük") : null)],
      ["Konum", (i) => i.area.label + (i.distanceKm !== null && i.distanceKm !== undefined ? ", " + o.mesafe(i.distanceKm) : "")],
      [t ? o.gun(t.alis) + " – " + o.gun(t.iade) : "", (i) => (bos ? (bos.has(i.id) ? "Müsait" : gun < i.minDays ? "En az " + i.minDays + " gün kiralanır" : gun > i.maxDays ? "En çok " + i.maxDays + " gün kiralanır" : "Müsait değil") : "")],
      ["Durumu", (i) => KONDISYON[i.condition]],
      ["Marka, model", (i) => [i.brand, i.model].filter(Boolean).join(" ")],
      ["İçinde neler var", icinde],
      ["Teslim", (i) => teslim(i.delivery)],
      ["Kiralama süresi", (i) => (i.minDays === i.maxDays ? i.minDays + " gün" : i.minDays + "–" + i.maxDays + " gün")],
      ["Depozito", (i) => (i.depositKurus ? tl(i.depositKurus) : "Yok")],
      ["Değerlendirme", (i) => (i.rating && i.rating.count ? "5 üzerinden " + String(i.rating.average).replace(".", ",") + " (" + i.rating.count + ")" : "Henüz yok")],
    ].filter((s) => s[0] && var_.some((i) => s[1](i)));
    const bag = (i) => el("a", { href: o.adres(i.id), onclick: () => { sakla(true); o.tasi(i); } }, i.title);
    // Dar ekranda satır başlığı kendi satırına iner (display: grid); roller tablo anlamını korur
    const tablo = el("table", { role: "table", style: "--n:" + x.length },
      el("thead", { role: "rowgroup" }, el("tr", { role: "row" }, el("td", { role: "cell" }), ...x.map((i) => el("th", { scope: "col", role: "columnheader" },
        i.image || i.src ? el("img", { src: i.image ? i.image.src : i.src, alt: "", width: 400, height: 300, decoding: "async" }) : null,
        i.yok ? el("span", {}, i.title) : bag(i),
        el("button", { type: "button", class: "v2-kiyas__cikar", "aria-label": i.title + ": karşılaştırmadan çıkar", onclick: () => { degistir(i); if (secim.length < 2) pencere.close(); else goster().then(() => pencere.querySelector(".v2-panel__kapat").focus()); } }, "Çıkar"))))),
      el("tbody", { role: "rowgroup" }, ...satirlar.map((s) => el("tr", { role: "row", "data-ayni": var_.length > 1 && new Set(var_.map((i) => { const h = s[1](i); return h && h.textContent !== undefined ? h.textContent : h || ""; })).size === 1 }, el("th", { scope: "row", role: "rowheader" }, s[0]), ...x.map((i) => el("td", { role: "cell" }, i.yok ? (s[0] === "Günlük fiyat" ? "Artık yayında değil" : "–") : s[1](i) || "Belirtilmemiş"))))));
    const ayni = tablo.querySelectorAll("[data-ayni]"), hepsiAyni = ayni.length === satirlar.length;
    const kutu = el("input", { type: "checkbox" }), not = el("span", { role: "status" });
    const uygula = () => {
      ayni.forEach((s) => { s.hidden = yalnizFark; });
      not.textContent = !yalnizFark ? "" : hepsiAyni ? "Listelenen bilgilerin hepsi aynı." : ayni.length + " aynı satır gizlendi.";
    };
    kutu.checked = yalnizFark;
    kutu.addEventListener("change", () => { yalnizFark = kutu.checked; sakla(true); uygula(); });
    uygula();
    govde.replaceChildren(...(ayni.length ? [el("div", { class: "v2-kiyas__fark" }, el("label", {}, kutu, "Yalnız farkları göster"), not)] : []), tablo);
  }

  /* ---------- Bağlantı ---------- */
  function kur(yardimci) {
    o = yardimci;
    document.body.append(cubuk, durum, pencere);
    document.addEventListener("click", (e) => {
      const d = e.target.closest && e.target.closest("[data-kiyasla]");
      if (!d) return;
      const x = o.bul(Number(d.dataset.kiyasla));
      if (x) degistir(x);
    });
    cubukCiz();
  }
  /** İlan sayfasından geri dönüldü: açık bırakılan pencere yeniden açılır. */
  function donus() { if (acikKaldi && secim.length > 1 && !pencere.open) goster(); else sakla(pencere.open); acikKaldi = false; }
  window.BVKarsilastir = { kur: kur, isaretle: isaretle, donus: donus };
})();
