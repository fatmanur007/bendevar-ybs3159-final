/* =====================================================================
   BendeVar 2.0 — Görünüm tercihi (tema.js) · <head> içinde, stillerden önce, bekletmeden çalışır
   ---------------------------------------------------------------------
   Sistem / Açık / Koyu. İlk boyamadan önce <html data-tema="acik|koyu"> yazılır; açılışta renk sıçramaz.
   Seçim bu tarayıcıda "bendevar-tema" adıyla kalır (kişinin açıkça istediği ayar). "Sistem" seçilince kayıt silinir.
   Seçici: başlıktaki Görünüm düğmesi, mobil menü ve Hesabım › Ayarlar ([data-tema-yeri]).
   window.BVTema: { sec("sistem"|"acik"|"koyu"), secili(), etkin() }
   ===================================================================== */
(function () {
  "use strict";
  const ANAHTAR = "bendevar-tema";
  const kok = document.documentElement;
  const sistem = window.matchMedia("(prefers-color-scheme: dark)");
  const SECENEK = [
    ["sistem", "Sistem", '<rect x="3.5" y="5" width="17" height="11.5" rx="1.5"/><path d="M9 20h6M12 16.500V20"/>'],
    ["acik", "Açık", '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>'],
    ["koyu", "Koyu", '<path d="M19.500 14.300A8 8 0 0 1 9.700 4.500a8 8 0 1 0 9.800 9.800z"/>'],
  ];
  let gecici = null; // depolama kapalıysa seçim yalnız bu sayfada geçerli

  function secili() {
    let v = gecici;
    try { v = localStorage.getItem(ANAHTAR) || gecici; } catch (e) { /* depolama kapalı */ }
    return v === "acik" || v === "koyu" ? v : "sistem";
  }
  function etkin() { const s = secili(); return s === "sistem" ? (sistem.matches ? "koyu" : "acik") : s; }
  function uygula() {
    const t = etkin();
    kok.dataset.tema = t;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === "koyu" ? "#0D3520" : "#08783B";
    document.querySelectorAll("[data-tema-sec] input").forEach(function (i) { i.checked = i.value === secili(); });
  }
  function sec(v) {
    gecici = v === "sistem" ? null : v;
    try { if (gecici) localStorage.setItem(ANAHTAR, v); else localStorage.removeItem(ANAHTAR); } catch (e) { /* depolama kapalı */ }
    // Renkler tek seferde değişsin: yüzlerce ögenin ayrı ayrı solması dalgalı görünür
    kok.setAttribute("data-tema-degisiyor", "");
    uygula();
    requestAnimationFrame(function () { requestAnimationFrame(function () { kok.removeAttribute("data-tema-degisiyor"); }); });
  }
  uygula();
  sistem.addEventListener("change", uygula);
  window.addEventListener("storage", function (o) { if (o.key === ANAHTAR || o.key === null) { gecici = null; uygula(); } });
  window.addEventListener("pageshow", uygula);

  /* ---------- Seçici ---------- */
  let no = 0;
  function secici(baslik) {
    const ad = "bv-tema-" + (++no);
    const f = document.createElement("fieldset");
    f.className = "v2-tema-sec";
    f.setAttribute("data-tema-sec", "");
    const l = document.createElement("legend");
    l.textContent = baslik;
    f.append(l);
    const kap = document.createElement("div");
    kap.className = "v2-tema-sec__kap";
    SECENEK.forEach(function (s) {
      const e = document.createElement("label");
      e.innerHTML = '<input type="radio" name="' + ad + '" value="' + s[0] + '"><span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round">' + s[2] + "</svg>" + s[1] + "</span>";
      kap.append(e);
    });
    f.append(kap);
    f.addEventListener("change", function (o) { sec(o.target.value); });
    return f;
  }
  document.addEventListener("DOMContentLoaded", function () {
    if (document.querySelector('[popovertarget="v2-tema-panel"]')) {
      const p = document.createElement("div");
      p.className = "v2-panel v2-panel--tema";
      p.id = "v2-tema-panel";
      p.setAttribute("popover", "");
      p.setAttribute("aria-label", "Görünüm");
      p.append(secici("Görünüm"));
      document.querySelector("[data-v2-baslik]").after(p);
    }
    const alt = document.querySelector(".v2-cekmece__alt");
    if (alt) alt.append(secici("Görünüm"));
    document.querySelectorAll("[data-tema-yeri]").forEach(function (y) { y.append(secici(y.dataset.temaYeri || "Görünüm")); });
    uygula();
  });

  window.BVTema = { sec: sec, secili: secili, etkin: etkin };
})();
