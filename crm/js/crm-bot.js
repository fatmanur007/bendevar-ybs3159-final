/* =====================================================================
   CRM sohbet balonu (crm-bot.js) — yönetici, operasyon ve pazarlama için ortak asistan
   Her CRM ekranında sağ altta durur. Yanıtlar POST /api/crm/asistan ucundan gelir; araçlar ve veriler kişinin rolüne
   göre sunucuda belirlenir. Bu dosya yetki vermez, yalnız çizer. Sohbet bu sekmede kalır, çıkışta silinir.
   ===================================================================== */
(() => {
  "use strict";
  const SAKLA = "bvcrm.bot";
  const duzen = document.querySelector("[data-duzen]");
  if (!duzen || !window.BV) return;

  const HAZIR = {
    admin: { alt: "Yönetici", giris: "Şirketin durumunu yorumlayabilir, bekleyen kararları ve kampanya onaylarını özetleyebilir, bir kiralamaya bakabilirim.", soru: ["Bugün hangi kararları vermeliyim?", "Bana kısa bir brifing hazırla", "Onay bekleyen kampanyaları değerlendir", "Finans tarafında dikkat etmem gereken ne var?"] },
    ops: { alt: "Operasyon", giris: "Bugünün işlerini sıralayabilir, geciken iadeleri ve destek taleplerini gösterebilir, bir kiralamaya bakabilirim.", soru: ["Bugün önce hangi işi yapmalıyım?", "Geciken iadeleri listele", "Hedefi riskli destek taleplerini göster", "Uyuşmazlık dosyası nasıl ilerliyor?"] },
    marketing: { alt: "Pazarlama", giris: "Müşteri gruplarını yorumlayabilir, kampanyaların durumunu gösterebilir, yeni kampanya taslağı önerebilirim.", soru: ["Bu hafta hangi müşteri grubuna odaklanmalıyız?", "Risk altındakiler için kampanya taslağı öner", "Kampanyalarımız ne durumda?", "Kampanya nasıl onaya gönderilir?"] },
  };
  const KANAL = { email: "E-posta", sms: "SMS", in_app: "Uygulama içi" };
  const YOL = {
    sohbet: ["M12 4c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-.9 0-1.8-.1-2.600-.3L5 20.400l.9-3.800c-1.500-1.300-2.400-3.200-2.400-5.400C3.500 7.200 7.300 4 12 4z", "M8.600 11.700c.9 1.500 2 2.200 3.400 2.200s2.500-.7 3.400-2.200"],
    asagi: ["M6 9.500l6 6 6-6"], gonder: ["M12 19V6", "M6 11.500L12 5.500l6 6"], yeni: ["M12 5v14", "M5 12h14"],
  };
  function el(ad, oz, ...ic) {
    const e = document.createElement(ad);
    for (const [k, v] of Object.entries(oz || {})) { if (v === null || v === undefined || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); }
    e.append(...ic.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return e;
  }
  function simge(ad) {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
    for (const d of YOL[ad]) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); s.append(p); }
    return s;
  }

  let kisi = null, rol = null, durum = null, kaydedebilir = false;
  let kimlik = null, kayit = [], mesgul = false, acik = false, hazir = false;
  let ui = null;
  const dar = matchMedia("(max-width: 640px)");

  const yaz = () => { try { sessionStorage.setItem(SAKLA, JSON.stringify({ kisi, kimlik, acik, kayit: kayit.slice(-20) })); } catch { /* kapalı ya da dolu: sohbet yalnız bu sayfada durur */ } };
  const oku = () => { try { const v = JSON.parse(sessionStorage.getItem(SAKLA) || "null"); return v && v.kisi === kisi && Array.isArray(v.kayit) ? v : null; } catch { return null; } };
  const sil = () => { try { sessionStorage.removeItem(SAKLA); } catch { /* kapalı */ } };
  const ekran = () => location.hash.replace(/^#\/?/, "").split(/[/?]/)[0] || "genel";

  /* ---------- Balon ---------- */
  const balon = el("button", { type: "button", class: "bot-balon", "aria-label": "Asistanı aç", "aria-expanded": "false", "aria-controls": "bot", hidden: true, onclick: () => (acik ? kapat() : ac()) }, simge("sohbet"), simge("asagi"));
  document.body.append(balon);

  /* ---------- Yanıtın çizimi ---------- */
  function metin(t) {
    const kap = el("div", { class: "bot-metin" });
    let liste = null;
    for (const s of String(t).split("\n").map((x) => x.trim()).filter(Boolean)) {
      if (s.startsWith("- ")) { if (!liste) { liste = el("ul"); kap.append(liste); } liste.append(el("li", null, s.slice(2))); continue; }
      liste = null;
      const o = s.match(/^Öneri:\s*(.+)$/);
      kap.append(o ? el("p", { class: "bot-oneri" }, el("strong", null, "Öneri "), o[1]) : el("p", null, s));
    }
    return kap;
  }
  function kanit(k, ilk) {
    const enCok = k.kind === "bars" ? Math.max(1, ...k.values) : 0;
    const govde = k.kind === "metrics"
      ? el("dl", { class: "bot-olcu" }, k.rows.map(([ad, deger, ek]) => el("div", null, el("dt", null, ad), el("dd", null, deger), ek && ek !== "—" ? el("dd", { class: "bot-ek" }, ek) : null)))
      : k.kind === "bars" ? el("ul", { class: "bot-cubuk" }, k.rows.map((r, i) => {
        const c = el("i"); c.style.width = Math.max(k.values[i] ? 2 : 0, (k.values[i] / enCok) * 100) + "%";
        return el("li", null, el("span", null, r[0]), el("b", null, r[1]), el("span", { class: "bot-iz", "aria-hidden": "true" }, c));
      }))
      : el("div", { class: "bot-kaydir", tabindex: "0", role: "group", "aria-label": k.title }, el("table", null, el("thead", null, el("tr", null, (k.columns || ["Talep", "Öncelik", "İlk yanıt"]).map((x) => el("th", { scope: "col" }, x)))), el("tbody", null, k.rows.map((r) => el("tr", null, r.map((x) => el("td", null, x)))))));
    return el("details", { class: "bot-kanit", open: ilk }, el("summary", null, k.title), govde);
  }
  function taslak(k) {
    return el("section", { class: "bot-taslak" }, el("h3", null, "Kampanya taslağı önerisi"),
      el("dl", null, [["Ad", k.name], ["Kanal", KANAL[k.channel]], ["Müşteri grubu", k.rfmSegmentLabel], ["Ulaşılabilir", `${k.audience.reachable.toLocaleString("tr-TR")} / ${k.audience.segmentSize.toLocaleString("tr-TR")} kişi`], ["Gerekçe", k.reason], ["Mesaj", k.messageIdea]].map(([a, d]) => el("div", null, el("dt", null, a), el("dd", null, d || "—")))),
      kaydedebilir ? el("button", { type: "button", class: "bot-dugme", onclick: () => { if (dar.matches) kapat(); dispatchEvent(new CustomEvent("bvcrm:kampanya", { detail: k })); } }, "Forma aktar") : null,
      el("p", { class: "bot-kucuk" }, kaydedebilir ? "Öneri kaydedilmedi. Formda düzenleyip kendin kaydedersin; ileti gönderilmez." : "Öneri kaydedilmedi. Kampanyayı yalnız pazarlama rolü kaydedebilir."));
  }
  const baglanti = (b) => (b.kind
    ? el("button", { type: "button", onclick: () => { if (dar.matches) kapat(); dispatchEvent(new CustomEvent("bvcrm:ac", { detail: { kind: b.kind, id: b.id } })); } }, b.label)
    : el("a", { href: b.href, onclick: () => { if (dar.matches) kapat(); } }, b.label));
  const oneriler = (l) => el("ul", { class: "bot-oneriler" }, l.map((s) => el("li", null, el("button", { type: "button", onclick: () => sor(s) }, s))));
  function yanit(v, son) {
    const k = (v.evidence || []).filter((x) => x.rows.length);
    return el("div", { class: "bot-yanit" },
      v.restarted ? el("p", { class: "bot-kucuk" }, "Önceki konuşmanın süresi doldu; bu soru yeni bir sohbette yanıtlandı.") : null,
      el("div", { class: "bot-balon-metin" }, metin(v.text)),
      v.campaign ? taslak(v.campaign) : null, k.map((x, i) => kanit(x, i === 0 && x.rows.length <= 8)),
      (v.links || []).length ? el("div", { class: "bot-baglar" }, v.links.map(baglanti)) : null,
      v.redacted ? el("p", { class: "bot-kucuk" }, "Sorundaki kişisel bilgi yapay zekâya gönderilmedi.") : null,
      v.simulated ? el("p", { class: "bot-kucuk" }, "Simülasyon: yapay zekâ bağlı değil.") : null,
      son && (v.suggestions || []).length ? oneriler(v.suggestions) : null,
      son && v.full ? oneriler([]).appendChild(el("li", null, el("button", { type: "button", onclick: yeniSohbet }, "Yeni sohbet başlat"))).parentElement : null);
  }
  const ben = (s) => el("p", { class: "bot-ben" }, s);

  /* ---------- Pencere ---------- */
  function kur() {
    const akis = el("div", { class: "bot-akis", role: "log", "aria-live": "polite", "aria-label": "Sohbet", tabindex: "0" });
    const girdi = el("textarea", { id: "bot-girdi", rows: "1", maxlength: "600", placeholder: "Sorunu yaz", autocomplete: "off" });
    const gonder = el("button", { type: "submit", class: "bot-gonder", "aria-label": "Gönder" }, simge("gonder"));
    const hata = el("p", { class: "bot-hata", role: "alert", hidden: true });
    const boy = () => { girdi.style.height = "auto"; girdi.style.height = Math.min(girdi.scrollHeight, 128) + "px"; };
    girdi.addEventListener("input", boy);
    girdi.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sor(girdi.value); } });
    const kok = el("section", { class: "bot", id: "bot", role: "dialog", "aria-labelledby": "bot-baslik", hidden: true },
      el("header", { class: "bot-ust" }, el("img", { src: "/assets/images/logo-header.webp", alt: "", width: "40", height: "40" }),
        el("div", null, el("h2", { id: "bot-baslik" }, "CRM Asistanı"), el("p", null, HAZIR[rol].alt)),
        el("button", { type: "button", "aria-label": "Yeni sohbet", title: "Yeni sohbet", onclick: yeniSohbet }, simge("yeni")),
        el("button", { type: "button", "aria-label": "Asistanı kapat", title: "Kapat", onclick: kapat }, simge("asagi"))),
      akis,
      el("div", { class: "bot-alt" }, hata, el("form", { novalidate: true, onsubmit: (e) => { e.preventDefault(); sor(girdi.value); } }, el("label", { class: "bot-gizli", for: "bot-girdi" }, "Sorun"), girdi, gonder),
        el("p", { class: "bot-kucuk" }, "Sayılar CRM'den gelir, asistan yorumlar ve yanılabilir. Kişisel bilgi yazma.")));
    kok.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); kapat(); } });
    document.body.append(kok);
    ui = { kok, akis, girdi, gonder, hata, boy };
  }
  function ciz() {
    const h = HAZIR[rol];
    ui.akis.replaceChildren(...(kayit.length ? kayit.flatMap((k, i) => [ben(k.s), yanit(k.v, i === kayit.length - 1)]) : [el("div", { class: "bot-yanit" },
      el("div", { class: "bot-balon-metin" }, el("p", null, "Merhaba, nasıl yardımcı olayım?"), el("p", null, h.giris)),
      durum.available ? oneriler(h.soru) : el("p", { class: "bot-hata" }, "Asistan kapalı: sunucuda yapay zekâ ayarlanmamış."))]));
    ui.gonder.disabled = !durum.available || mesgul;
  }
  const alta = () => { ui.akis.scrollTop = ui.akis.scrollHeight; };
  /** Uzun yanıtta sorunun başı görünür kalır. */
  const soruyaKaydir = () => { const s = ui.akis.querySelectorAll(".bot-ben"); const x = s[s.length - 1]; if (x) ui.akis.scrollTop = x.offsetTop - 12; };
  function kip() { const tam = acik && dar.matches; duzen.inert = tam; if (ui) { if (tam) ui.kok.setAttribute("aria-modal", "true"); else ui.kok.removeAttribute("aria-modal"); } }
  function ac(sessiz) {
    if (!ui) kur();
    acik = true; ui.kok.hidden = false;
    balon.setAttribute("aria-expanded", "true"); balon.setAttribute("aria-label", "Asistanı kapat");
    kip(); ciz(); alta(); yaz();
    if (!sessiz) ui.girdi.focus({ preventScroll: true });
  }
  function kapat() {
    if (!acik) return;
    const odak = ui.kok.contains(document.activeElement);
    acik = false; ui.kok.hidden = true;
    balon.setAttribute("aria-expanded", "false"); balon.setAttribute("aria-label", "Asistanı aç");
    kip(); yaz();
    if (odak) balon.focus({ preventScroll: true });
  }
  function yeniSohbet() { if (mesgul) return; kayit = []; kimlik = null; hataYaz(""); ciz(); yaz(); ui.girdi.focus(); }
  const hataYaz = (t) => { ui.hata.textContent = t; ui.hata.hidden = !t; };

  async function sor(soru) {
    const s = String(soru).trim();
    if (mesgul || !durum.available) return;
    if (!s) return ui.girdi.focus();
    const sahibi = kisi;
    mesgul = ui.gonder.disabled = true;
    hataYaz("");
    ui.girdi.value = ""; ui.boy();
    if (!kayit.length) ui.akis.replaceChildren();
    ui.akis.querySelectorAll(".bot-oneriler").forEach((x) => x.remove());
    const adimlar = new Map(), ol = el("ol", null, el("li", { class: "bot-adim bot-adim--run" }, "Soru değerlendiriliyor"));
    const yorum = el("li", { class: "bot-adim bot-adim--run" }, "Yanıt hazırlanıyor");
    ui.akis.append(ben(s), el("div", { class: "bot-bekle" }, ol));
    alta();
    try {
      const v = await window.BV.akis("/api/crm/asistan", { message: s, source: "all", screen: /^[a-z]{2,20}$/.test(ekran()) ? ekran() : "genel", ...(kimlik ? { conversation: kimlik } : {}) }, (a) => {
        const li = el("li", { class: "bot-adim bot-adim--" + a.state }, a.text);
        if (adimlar.has(a.id)) adimlar.get(a.id).replaceWith(li); else { if (!adimlar.size) ol.replaceChildren(); ol.append(li); }
        adimlar.set(a.id, li);
        yorum.remove();
        if (![...adimlar.values()].some((x) => x.classList.contains("bot-adim--run"))) ol.append(yorum);
        alta();
      });
      if (kisi !== sahibi) return;
      kimlik = v.conversation;
      const { text, evidence, campaign, links, suggestions, redacted, simulated, restarted, full } = v;
      kayit.push({ s, v: { text, evidence, campaign, links, suggestions, redacted, simulated, restarted, full } });
      kayit = kayit.slice(-20);
      yaz();
      mesgul = false;
      ciz(); soruyaKaydir();
    } catch (h) {
      if (kisi !== sahibi) return;
      mesgul = false;
      ciz(); alta();
      if (!ui.girdi.value) { ui.girdi.value = s; ui.boy(); }
      hataYaz((h.fields && Object.values(h.fields)[0]) || h.message);
    } finally { mesgul = false; ui.gonder.disabled = !durum.available; }
  }

  /* ---------- Oturum: CRM ekranı açılınca başlar, kapanınca sohbet silinir ---------- */
  const goster = () => { const v = hazir && !duzen.hidden && ekran() !== "asistan"; if (!v && acik) { kapat(); } balon.hidden = !v; };
  async function basla() {
    try {
      const [o, d] = await Promise.all([window.BV.get("/api/crm/session"), window.BV.get("/api/asistan/durum")]);
      const alan = o.workspaces.find((a) => a.path === location.pathname.replace(/\/$/, "")) || o.workspaces[0]; // panoda yöneticinin kendi alanı
      if (duzen.hidden || !alan) return;
      kisi = o.user.id; rol = alan.role; durum = d; kaydedebilir = o.can.editCampaigns && rol === "marketing"; hazir = true;
      const eski = oku();
      kimlik = eski ? eski.kimlik : null; kayit = eski ? eski.kayit : [];
      goster();
      if (eski && eski.acik && !balon.hidden && !dar.matches) ac(true);
    } catch { /* oturum yoksa kapı ekranı zaten görünür; balon çıkmaz */ }
  }
  function bitir() {
    if (!hazir) return;
    hazir = false; acik = false; kisi = null; kimlik = null; kayit = [];
    if (ui) { ui.kok.remove(); ui = null; }
    balon.setAttribute("aria-expanded", "false"); balon.setAttribute("aria-label", "Asistanı aç");
    kip(); goster(); sil();
  }
  new MutationObserver(() => (duzen.hidden ? bitir() : hazir || basla())).observe(duzen, { attributes: true, attributeFilter: ["hidden"] });
  addEventListener("hashchange", goster);
  dar.addEventListener("change", kip);
  if (!duzen.hidden) basla();
})();
