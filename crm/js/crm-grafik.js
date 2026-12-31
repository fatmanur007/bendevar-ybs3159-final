/* =====================================================================
   CRM grafikleri (crm-grafik.js) · P16 — kütüphanesiz SVG
   Farklı ölçekteki iki ölçü asla tek eksende çizilmez: alt alta iki bölme, ortak zaman ekseni.
   Fare, dokunma ve klavye (sol/sağ ok) aynı ipucunu açar; her grafiğin tablo karşılığı vardır.
   ===================================================================== */

import { ay, el, gun, lejant } from "./crm-cekirdek.js";

export const YESIL = "#08783B";
export const MAVI = "#4C8FC7";
const NS = "http://www.w3.org/2000/svg";
const svg = (ad, oz, metin) => {
  const e = document.createElementNS(NS, ad);
  for (const [k, v] of Object.entries(oz || {})) if (v !== null && v !== undefined) e.setAttribute(k, v);
  if (metin !== undefined) e.textContent = metin;
  return e;
};
function tavan(n) {
  if (n <= 0) return 1;
  const t = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 2.5, 4, 5, 10].map((k) => k * t).find((x) => x >= n);
}
export const dilimAdi = (p, g) => (g === "month" ? ay(p.key) : g === "week" ? `${gun(p.start, true)} – ${gun(p.end, true)}` : gun(p.start));
const kisaAd = (p, g) => (g === "month" ? ay(p.key).split(" ")[0] : gun(p.start, true));

/**
 * noktalar: API series.points · tane: series.granularity
 * paneller: [{ ad, tur: "cizgi"|"yigin", boy, eksen, bicim, seriler: [{ ad, al, renk }] }]
 * tik(nokta): isteğe bağlı, dilimin kayıt listesine gider
 */
export function zamanGrafigi({ ad, noktalar, tane, paneller, tik }) {
  const kok = el("div", { class: "grafik" });
  const ipucu = el("div", { class: "ipucu", hidden: true });
  const duyuru = el("p", { class: "gizli", "aria-live": "polite" });
  let secili = -1;
  let goster = () => {};

  function ciz(w) {
    const sol = 46;
    const sag = 10;
    const ustBosluk = 26;
    const altBosluk = 24;
    const h = paneller.reduce((t, p, i) => t + p.boy + ustBosluk + (i ? 14 : 0), 0) + altBosluk;
    const adim = (w - sol - sag) / noktalar.length;
    const x = (i) => sol + adim * (i + 0.5);
    const s = svg("svg", { viewBox: `0 0 ${w} ${h}`, height: h, role: "img", tabindex: 0, "aria-label": `${ad}. ${noktalar.length} dilim. Ok tuşlarıyla gezin; değerler aşağıdaki tabloda da var.` });
    let y0 = 0;
    const isaretler = [];
    for (const p of paneller) {
      if (y0) y0 += 14;
      const ust = y0 + ustBosluk;
      const taban = ust + p.boy;
      const toplam = (n) => (p.tur === "yigin" ? p.seriler.reduce((t, r) => t + r.al(n), 0) : Math.max(...p.seriler.map((r) => r.al(n))));
      const enCok = tavan(Math.max(...noktalar.map(toplam), 0));
      const y = (v) => taban - (v / enCok) * p.boy;
      s.append(svg("text", { x: 0, y: y0 + 12, class: "panel-ad" }, p.ad));
      for (const k of p.boy > 90 ? [0.5, 1] : [1]) {
        s.append(svg("line", { x1: sol, x2: w - sag, y1: y(enCok * k), y2: y(enCok * k), class: "kilavuz" }), svg("text", { x: sol - 8, y: y(enCok * k) + 4, "text-anchor": "end" }, p.eksen(enCok * k)));
      }
      s.append(svg("line", { x1: sol, x2: w - sag, y1: taban, y2: taban, class: "taban" }), svg("text", { x: sol - 8, y: taban + 4, "text-anchor": "end" }, "0"));
      if (p.tur === "yigin") {
        const g = Math.min(24, adim * 0.62);
        noktalar.forEach((n, i) => {
          let alt = taban;
          p.seriler.forEach((r, ri) => {
            const v = r.al(n);
            if (!v) return;
            const boy = Math.max(1.5, taban - y(v));
            const son = p.seriler.slice(ri + 1).every((z) => !z.al(n));
            const c = son ? Math.min(4, boy, g / 2) : 0;
            const t = alt - boy;
            s.append(svg("path", { d: `M${x(i) - g / 2} ${alt}V${t + c}q0 ${-c} ${c} ${-c}H${x(i) + g / 2 - c}q${c} 0 ${c} ${c}V${alt}z`, fill: r.renk, class: n.partial ? "yarim" : null }));
            alt = t - 2;
          });
        });
      } else {
        for (const r of p.seriler) {
          const d = noktalar.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(r.al(n)).toFixed(1)}`).join("");
          s.append(svg("path", { d: `${d}L${x(noktalar.length - 1)} ${taban}L${x(0)} ${taban}z`, fill: r.renk, opacity: 0.08 }));
          s.append(svg("path", { d, fill: "none", stroke: r.renk, "stroke-width": 2, "stroke-linejoin": "round" }));
          if (noktalar.length === 1) s.append(svg("circle", { cx: x(0), cy: y(r.al(noktalar[0])), r: 4, fill: r.renk }));
          const nokta = svg("circle", { r: 5, fill: r.renk, stroke: "#fff", "stroke-width": 2, visibility: "hidden" });
          isaretler.push((i) => { nokta.setAttribute("cx", x(i)); nokta.setAttribute("cy", y(r.al(noktalar[i]))); nokta.setAttribute("visibility", "visible"); });
          isaretler.gizle = [...(isaretler.gizle || []), () => nokta.setAttribute("visibility", "hidden")];
          s.append(nokta);
        }
      }
      y0 = taban;
    }
    const her = Math.ceil(noktalar.length / Math.max(1, Math.floor((w - sol) / 58)));
    noktalar.forEach((n, i) => { if (i % her === 0) s.append(svg("text", { x: x(i), y: h - 6, "text-anchor": "middle" }, kisaAd(n, tane))); });
    const imlec = svg("line", { y1: ustBosluk, y2: h - altBosluk, class: "imlec", visibility: "hidden" });
    s.append(imlec);

    goster = (i, duyur) => {
      secili = i;
      if (i < 0) { ipucu.hidden = true; imlec.setAttribute("visibility", "hidden"); (isaretler.gizle || []).forEach((f) => f()); return; }
      const n = noktalar[i];
      imlec.setAttribute("x1", x(i));
      imlec.setAttribute("x2", x(i));
      imlec.setAttribute("visibility", "visible");
      isaretler.forEach((f) => f(i));
      const satir = paneller.flatMap((p) => p.seriler.map((r) => [r.ad, p.bicim(r.al(n))]));
      ipucu.replaceChildren(el("strong", null, dilimAdi(n, tane) + (n.partial ? " (yarım dönem)" : "")), ...satir.map(([a, d]) => el("p", null, el("span", null, a), el("b", null, d))));
      ipucu.hidden = false;
      const en = ipucu.offsetWidth;
      const px = x(i) + 14 + en > w ? x(i) - en - 14 : x(i) + 14;
      ipucu.style.transform = `translate(${Math.max(0, px)}px, 20px)`;
      if (duyur) duyuru.textContent = dilimAdi(n, tane) + ": " + satir.map((z) => z.join(" ")).join(", ");
    };
    const bul = (e) => Math.max(0, Math.min(noktalar.length - 1, Math.floor((e.clientX - s.getBoundingClientRect().left - sol) / adim)));
    s.addEventListener("pointermove", (e) => goster(bul(e)));
    s.addEventListener("pointerdown", (e) => goster(bul(e)));
    s.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") goster(-1); });
    s.addEventListener("blur", () => goster(-1));
    s.addEventListener("keydown", (e) => {
      const y = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (y) { e.preventDefault(); goster(Math.max(0, Math.min(noktalar.length - 1, (secili < 0 ? (y > 0 ? -1 : noktalar.length) : secili) + y)), true); }
      else if (e.key === "Escape") goster(-1);
      else if (e.key === "Enter" && tik && secili >= 0) tik(noktalar[secili]);
    });
    if (tik) {
      s.style.cursor = "pointer";
      s.addEventListener("click", (e) => { if (e.detail) tik(noktalar[bul(e)]); });
    }
    kok.replaceChildren(s, ipucu, duyuru);
  }
  let son = 0;
  new ResizeObserver(([g]) => {
    const w = Math.floor(g.contentRect.width);
    if (w > 0 && w !== son) { son = w; requestAnimationFrame(() => ciz(w)); }
  }).observe(kok);

  const seriler = paneller.flatMap((p) => p.seriler.map((r) => ({ ...r, bicim: p.bicim })));
  const yigin = paneller.filter((p) => p.seriler.length > 1).flatMap((p) => p.seriler);
  return el("div", null,
    yigin.length ? lejant(yigin.map((r) => [r.ad, r.renk])) : null, kok,
    el("details", { class: "tablo-gor" }, el("summary", null, "Değerleri tabloda göster"),
      el("div", { class: "tablo-kap", tabindex: 0, role: "region", "aria-label": ad + " tablosu" }, el("table", { class: "tablo tablo--sik" },
        el("thead", null, el("tr", null, el("th", { scope: "col" }, "Dönem"), ...seriler.map((r) => el("th", { scope: "col", class: "sag" }, r.ad)))),
        el("tbody", null, ...noktalar.map((n) => el("tr", null, el("td", null, dilimAdi(n, tane) + (n.partial ? " (yarım)" : "")), ...seriler.map((r) => el("td", { class: "sag" }, r.bicim(r.al(n)))))))))));
}

/** Yatay çubuk listesi: [{ ad, deger, metin, href }] */
export function cubuklar(liste) {
  const enCok = Math.max(...liste.map((x) => x.deger), 1);
  return el("ul", { class: "cubuklar" }, ...liste.map((x) => {
    const i = el("i");
    i.style.width = (x.deger / enCok) * 100 + "%";
    return el("li", null, x.href ? el("a", { href: x.href }, x.ad) : el("span", null, x.ad), el("strong", { class: "sayi" }, x.metin), el("span", { class: "iz", "aria-hidden": "true" }, i));
  }));
}

/** Sıralı tek tonlu yeşil ölçek; metin rengi zemine göre seçilir (4,5:1). */
const TON = ["#F0F4F1", "#D9ECDF", "#B5DBC1", "#86C49A", "#2E8F58", "#08783B", "#0A5A30"];
export function isi(dugmeEl, deger, enCok) {
  const i = deger <= 0 || enCok <= 0 ? 0 : 1 + Math.min(5, Math.floor((deger / enCok) * 5.999));
  dugmeEl.style.setProperty("--h", i === 4 ? "#26804D" : TON[i]);
  dugmeEl.style.setProperty("--y", i >= 4 ? "#FFFFFF" : "#17251C");
  return dugmeEl;
}
