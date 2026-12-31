/* =====================================================================
   CRM görünümü (crm-tema.js) — açık/koyu mod ve açılır kapanır yan menü
   Sayfa çizilmeden önce çalışır (defer yok), böylece koyu modda beyaz parlama olmaz.
   Renkler CSS'te light-dark(açık, koyu) olarak durur; seçim yalnız color-scheme'i değiştirir (css/crm-tema.css).
   Tercih bu tarayıcıda saklanır; ilk açılışta açık moddur.
   ===================================================================== */
(function () {
  "use strict";
  const kok = document.documentElement;
  const genis = matchMedia("(min-width: 1001px)");
  const sakla = { al: (k) => { try { return localStorage.getItem("bvcrm." + k); } catch { return null; } }, yaz: (k, v) => { try { localStorage.setItem("bvcrm." + k, v); } catch { /* özel pencere */ } } };

  /* ---------- Koyu karşılık: OKLCH'de açıklık çevrilir, ton korunur ---------- */
  const dogru = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  function oklch(hex) {
    const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
    const [r, g, b] = [1, 3, 5].map((i) => dogru(parseInt(h.slice(i, i + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C: Math.hypot(a, c), H: (Math.atan2(c, a) * 180 / Math.PI + 360) % 360 };
  }
  const yaz = (L, C, H) => `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${H.toFixed(0)})`;
  /** rol: zemin | yazi | cizgi | dolgu (üstünde beyaz yazı duran renkli yüzey). Değişmesi gerekmeyen renk null döner. */
  function koyu(hex, rol) {
    const { L, C, H } = oklch(hex), ton = C < 0.004 ? 170 : H;
    if (rol === "zemin") return L < 0.72 ? null : L >= 0.985 ? "oklch(0.235 0.014 170)" : yaz(0.235 + (1 - L) * 0.72, Math.min(Math.max(C, 0.012), 0.06), ton);
    if (rol === "yazi") return L > 0.72 ? null : yaz(Math.min(0.94, 0.95 - (L - 0.2) * 0.4), Math.min(C, 0.13), ton);
    if (rol === "cizgi") return L >= 0.72 && C > 0.08 ? null : L >= 0.72 ? yaz(0.34 + (1 - L) * 0.6, Math.min(C, 0.05), ton) : L < 0.5 ? yaz(0.62, C, ton) : null;
    return L < 0.4 && C < 0.05 ? yaz(0.38, C, ton) : null;
  }
  const cift = (hex, rol) => { const k = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) ? koyu(hex, rol) : null; return k ? `light-dark(${hex}, ${k})` : hex; };

  /* ---------- Açık/koyu ---------- */
  const PATH = { gunes: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4", ay: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" };
  let dugme = null;
  const koyuMu = () => kok.dataset.tema === "koyu";
  function uygula(tema) {
    kok.dataset.tema = tema;
    const m = document.querySelector("meta[name=theme-color]");
    if (m) m.content = tema === "koyu" ? "#112D29" : "#FFFFFF";
    if (!dugme) return;
    dugme.querySelector("path").setAttribute("d", koyuMu() ? PATH.gunes : PATH.ay);
    const ad = koyuMu() ? "Açık moda geç" : "Koyu moda geç";
    dugme.setAttribute("aria-label", ad);
    dugme.title = ad;
  }
  function temaDugmesi(sinif) {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "simge"); s.setAttribute("aria-hidden", "true");
    s.append(document.createElementNS(NS, "path"));
    dugme = document.createElement("button");
    dugme.type = "button";
    dugme.className = sinif + " tema-dugme";
    dugme.append(s);
    dugme.addEventListener("click", () => { const t = koyuMu() ? "acik" : "koyu"; uygula(t); sakla.yaz("tema", t); });
    uygula(kok.dataset.tema);
    return dugme;
  }
  addEventListener("storage", (e) => { if (e.key === "bvcrm.tema" && e.newValue) uygula(e.newValue); });

  /* ---------- Yan menü: geniş ekranda kapanır, dar ekranda çekmece kalır ---------- */
  const menuDugme = () => document.querySelector("[data-menu-ac]");
  function menuEsitle() {
    const d = menuDugme();
    if (!d) return;
    const acik = genis.matches ? kok.dataset.menu !== "kapali" : "acik" in (document.querySelector("[data-yan]")?.dataset || {});
    const ad = genis.matches && acik ? "Menüyü kapat" : "Menüyü aç";
    d.setAttribute("aria-expanded", String(acik));
    d.setAttribute("aria-label", ad);
    d.title = ad;
  }
  /** Geniş ekranda menüyü kapatıp açar ve true döner; dar ekranda çekmeceyi sayfanın kendisi açar. */
  function menuCevir() {
    if (!genis.matches) return false;
    const kapat = kok.dataset.menu !== "kapali";
    if (kapat) kok.dataset.menu = "kapali"; else delete kok.dataset.menu;
    sakla.yaz("menu", kapat ? "kapali" : "acik");
    menuEsitle();
    return true;
  }
  genis.addEventListener("change", menuEsitle);

  uygula(sakla.al("tema") === "koyu" ? "koyu" : "acik");
  if (sakla.al("menu") === "kapali") kok.dataset.menu = "kapali";
  window.BVTema = { koyu, cift, temaDugmesi, menuCevir, menuEsitle };
})();
