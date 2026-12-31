/* =====================================================================
   CRM giriş noktası (crm.js) · P16 — oturum, menü, yönlendirme, otomatik yenileme
   Adres biçimi: /crm/#/modul/alt?filtre=değer. Menüde görünmeyen modülü elle yazmak veri vermez;
   her uç sunucuda yeniden yetkilendirilir.
   ===================================================================== */

import { $, AD, D, adres, api, bildir, bilgi, dugme, el, gun, hataKutusu, iskelet, islem, panel, panelKapat, pencereAcik, simge } from "./crm-cekirdek.js";
import { analitik, pazarlama, taslaktan } from "./crm-analitik.js";
import { asistan } from "./crm-asistan.js";
import { anaEkran, denetim } from "./crm-calisma.js";
import { gorevler, gunlukIsler } from "./crm-gorev.js";
import { dosyaPaneli } from "./crm-dosya.js";
import { kampanyaAc, kampanyaTasarla } from "./crm-kampanya.js";
import { parcalar } from "./crm-kontrol.js";
import { segmentSayfasi } from "./crm-segment.js";
import { hizmet, iletisimPaneli, talepPaneli } from "./crm-hizmet.js";
import { iadeler, talepAnalizi } from "./crm-saha.js";
import { finans, ilanPaneli, ilanlar, kiralamaAc, kiralamaPaneli, kiralamalar } from "./crm-kira.js";
import { musteriler } from "./crm-musteri.js";
import { sistem } from "./crm-sistem.js";
import { takvim } from "./crm-takvim.js";

const MODUL = {
  genel: ["Özet", anaEkran], denetim: ["Departman denetimi", denetim], parcalar: ["Parça kontrolü", parcalar], iadeler: ["İade işlemleri", iadeler], talep: ["Talep analizi", talepAnalizi], segmentler: ["Müşteri segmentasyonu", segmentSayfasi], gorevler: ["Görevler", (r) => (r.p[0] === "gunluk" ? gunlukIsler(r) : gorevler(r))], takvim: ["Takvim", takvim], musteriler: ["Müşteriler", musteriler], kiralamalar: ["Kiralamalar", kiralamalar], ilanlar: ["Eşya ve ilanlar", ilanlar], finans: ["Finans", finans],
  hizmet: ["Müşteri hizmetleri", hizmet], pazarlama: ["Pazarlama", pazarlama], analitik: ["Analitik", analitik], sistem: ["Ekip ve yetkilendirme", sistem], asistan: ["Asistan", asistan],
};
const kap = $("[data-icerik]");
const sakla = { al: (k) => { try { return localStorage.getItem("bvcrm." + k); } catch { return null; } }, yaz: (k, v) => { try { localStorage.setItem("bvcrm." + k, v); } catch { /* özel pencere */ } } };

/* ---------- Yönlendirme ---------- */
let sira = 0;
let oncekiYol = null;
function oku() {
  const [yol, s] = location.hash.replace(/^#\/?/, "").split("?");
  const p = yol.split("/").filter(Boolean).map(decodeURIComponent);
  return { yol: p.join("/"), ad: p[0] || "genel", p: p.slice(1), q: Object.fromEntries(new URLSearchParams(s || "")) };
}
/** Birleşen ve taşınan ekranların eski adresleri yeni yerine gider; süzgeç korunur. */
const ESKI = {
  "analitik/rfm": "segmentler/rfm", "analitik/pasif": "segmentler/risk", "analitik/segment": "pazarlama/analiz/segment", "analitik/gelistirme": "analitik", "pazarlama/performans": "pazarlama/analiz", "pazarlama/mevsim": "pazarlama/takvim", "pazarlama/planlar": "pazarlama",
  "finans/iadeler": "iadeler", "finans/odemeler": "finans", "finans/hakedisler": "finans", "genel/gostergeler": "genel", "genel/gruplar": "segmentler", "genel/oneriler": "asistan", "genel/kampanyalar": "pazarlama/analiz", sistem: "sistem/ekip", "sistem/tanimlar": "sistem/ekip",
};
/** Menüde açık sayfaya en uzun eşleşen satır; başlık da aynı addan gelir. */
const alanYolu = (href) => href.replace(/^(?:\/crm\/)?#\//, ""); // panodaki bölümün satırı, aynı bölüm burada açıkken de seçili görünür
function menuSatiri(yol) {
  const l = D.alan.menu.flatMap((g) => g.items).filter((m) => { const y = alanYolu(m.href); return (yol || "genel") === y || yol.startsWith(y + "/"); });
  return l.sort((a, b) => alanYolu(b.href).length - alanYolu(a.href).length)[0]; // eşitlikte alanın kendi satırı öndedir
}
async function ciz({ sessiz = false } = {}) {
  const r = oku();
  if (Object.hasOwn(ESKI, r.yol)) return location.replace(adres(ESKI[r.yol], r.q));
  if (!MODUL[r.ad]) return D.git("#/genel");
  if (r.ad === "genel" && !D.alan.modules.includes("genel")) return location.replace(adres(alanYolu(D.alan.menu[0].items[0].href), r.q)); // yönetici panelinin özeti yok: ilk menü satırı (Finans) açılır
  if (!D.alan.modules.includes(r.ad)) { // bölüm başka panelde: yetkisi varsa oraya geçer, yoksa aşağıda "açık değil" yazar
    const a = D.oturum.workspaces.find((x) => x.modules.includes(r.ad));
    if (a) return location.replace(a.path + location.hash);
  }
  const no = ++sira;
  const satir = menuSatiri(r.yol);
  const ad = satir && alanYolu(satir.href) === (r.yol || "genel") ? satir.label : null;
  document.querySelectorAll("[data-menu] a").forEach((a) => (satir && a.getAttribute("href") === satir.href ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const yeni = oncekiYol !== r.yol;
  if (yeni) menuKapat();
  const ilerleme = $("[data-ilerleme]");
  if (yeni) { kap.replaceChildren(iskelet()); baslikYaz(ad || MODUL[r.ad][0], ""); }
  else if (!sessiz) { ilerleme.hidden = false; kap.setAttribute("aria-busy", "true"); }
  // Filtre kullanılırken odak, yazılan metin ve imleç yeri korunur
  try {
    if (!D.oturum.modules.includes(r.ad)) throw Object.assign(new Error("Bu bölüm rolüne açık değil."), { status: 403 });
    const v = await MODUL[r.ad][1]({ q: r.q, p: r.p });
    if (no !== sira) return;
    const o = document.activeElement;
    const odak = !yeni && kap.contains(o) && o.id ? { id: o.id, deger: o.type === "search" ? o.value : null } : null;
    const acik = [...kap.querySelectorAll("details")].map((d) => d.open);
    baslikYaz(v.baslik || ad || MODUL[r.ad][0], v.alt || "");
    kap.replaceChildren(...[v.icerik].flat(3).filter(Boolean));
    if (!yeni) [...kap.querySelectorAll("details")].forEach((d, i) => { d.open = Boolean(acik[i]); });
    kap.querySelectorAll(".sekmeler").forEach((s) => { const a = s.querySelector("[aria-current=page]"); if (a) s.scrollLeft = a.offsetLeft - s.offsetLeft - (s.clientWidth - a.offsetWidth) / 2; });
    if (odak) { const g = document.getElementById(odak.id); if (g) { if (odak.deger !== null) g.value = odak.deger; g.focus({ preventScroll: true }); if (odak.deger !== null) g.setSelectionRange(g.value.length, g.value.length); } }
    if (yeni) { scrollTo(0, 0); if (oncekiYol !== null) $("[data-baslik]").focus({ preventScroll: true }); }
    oncekiYol = r.yol;
    akis?.guncellendi();
  } catch (h) {
    if (no !== sira) return;
    if (h.status === 401) return kapi("giris");
    if (sessiz) return false; // arka plan yenilemesi başarısızsa ekrandaki veri kalır
    kap.replaceChildren(hataKutusu(h, h.status === 403 ? null : () => ciz()), h.status === 403 ? el("p", null, el("a", { class: "dugme", href: "#/genel" }, D.alan.home + " ekranına dön")) : "");
    oncekiYol = r.yol;
    if (!(h.status >= 400)) console.error(h);
  } finally {
    if (no === sira) { ilerleme.hidden = true; kap.removeAttribute("aria-busy"); }
  }
}
function baslikYaz(b, alt) {
  $("[data-baslik]").textContent = b;
  $("[data-alt-baslik]").textContent = alt;
  document.title = b + " | BendeVar CRM";
}
D.git = (h) => { if (location.hash === h) ciz(); else location.hash = h; };

/* ---------- Canlı güncelleme (crm-canli.js) ----------
   Sunucu değişen konuyu iletir; açık bölüm o konuya bağlıysa verisi yeniden istenir. Pencere açıkken ya da alana
   yazılırken ekran değiştirilmez: iş bitince yenilenir. */
const canli = window.BVCanli;
let akis = null;
let bayat = false;
let surer = false;
D.yenile = ({ bayatsa } = {}) => { if (bayatsa) return tazele(); bayat = false; return ciz({ sessiz: true }); };
const mesgul = () => pencereAcik() || (document.activeElement?.matches("input, textarea, select") && kap.contains(document.activeElement));
async function tazele() {
  if (!bayat || surer || !D.oturum || mesgul()) return;
  surer = true;
  bayat = false;
  const once = canli.oku(kap);
  const yol = location.hash;
  akis.durum("yenileniyor");
  try {
    D.oturum.sources = (await api.get("/api/crm/session")).sources; // gün değişince dönem seçenekleri de ilerler
    const oldu = await ciz({ sessiz: true });
    if (oldu === false) akis.durum("hata");
    else if (yol === location.hash) canli.vurgula(kap, once);
  } catch (h) { if (h.status === 401) kapi("giris"); else akis.durum("hata"); } finally { surer = false; }
  if (bayat) setTimeout(tazele, 400); // yenilenirken yeni değişiklik geldi
}

/* ---------- Bildirim zili (crm-bildirim.js) ---------- */
let zil = null;
function isPaneli(id) {
  return panel("Atanan iş", async () => {
    const x = (await api.get("/api/crm/work?source=web")).items.find((i) => i.id === id);
    if (!x) return el("p", null, "Bu iş artık listede değil.");
    return { baslik: x.title, icerik: [x.desc ? el("p", { class: "cok-satir" }, x.desc) : null, bilgi([["Sorumlu", x.who || "Atanmadı"], ["Son gün", x.due ? gun(x.due) : "Belirtilmedi"], ["Ekleyen", x.author || "Ekip"], ["Bağlı kiralama", String(x.ids.length)]]),
      x.done ? el("p", { class: "not" }, "Bu iş tamamlandı.") : el("div", { class: "eylemler" }, islem("Tamamlandı olarak işaretle", async () => { await api.patch("/api/crm/work/" + id, { done: true }); panelKapat(); }, "İş tamamlandı.", { ana: true }))] };
  });
}
const ZIL_AC = {
  customer: (h) => D.git(adres("musteriler/" + h.id)), segments: () => D.git("#/segmentler"), report: () => D.git("#/hizmet/sikayetler"),
  listing: (h) => ilanPaneli(h.id), rental: (h) => kiralamaPaneli(h.id), ticket: (h) => talepPaneli(h.id), message: (h) => iletisimPaneli(h.id, h.ref), dispute: (h) => dosyaPaneli(h.id), work: (h) => isPaneli(h.id), campaign: (h) => kampanyaAc(h.id),
};

/* Sohbet balonu (crm-bot.js) kaydı ve kampanya taslağını bu ekranın kendi pencerelerinde açtırır */
addEventListener("bvcrm:ac", (e) => (e.detail.kind === "rental" ? kiralamaAc(e.detail) : ZIL_AC[e.detail.kind]?.(e.detail)));
addEventListener("bvcrm:kampanya", (e) => kampanyaTasarla(null, null, taslaktan(e.detail)));

/* ---------- Menü ---------- */
const yan = $("[data-yan]");
const menuDugme = $("[data-menu-ac]");
const dar = matchMedia("(max-width: 1000px)");
function menuKapat(odak) {
  delete yan.dataset.acik;
  $("[data-perde]").hidden = true;
  window.BVTema.menuEsitle();
  if (odak) menuDugme.focus();
}
menuDugme.append(simge("menu"));
menuDugme.addEventListener("click", () => {
  if (window.BVTema.menuCevir()) return;
  yan.dataset.acik = "";
  $("[data-perde]").hidden = false;
  window.BVTema.menuEsitle();
  (yan.querySelector("[aria-current]") || yan.querySelector("a")).focus();
});
$("[data-perde]").addEventListener("click", () => menuKapat(true));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && "acik" in yan.dataset && dar.matches) menuKapat(true); });
document.addEventListener("focusin", (e) => { if ("acik" in yan.dataset && dar.matches && !yan.contains(e.target)) menuKapat(); });

const tutamac = $("[data-tutamac]");
function genislik(w, kaydet) {
  const g = Math.max(208, Math.min(320, Math.round(w)));
  document.documentElement.style.setProperty("--yan", g + "px");
  tutamac.setAttribute("aria-valuenow", g);
  if (kaydet) sakla.yaz("yan", g);
}
tutamac.addEventListener("pointerdown", (e) => { tutamac.setPointerCapture(e.pointerId); tutamac.dataset.suruyor = ""; e.preventDefault(); });
tutamac.addEventListener("pointermove", (e) => { if ("suruyor" in tutamac.dataset) genislik(e.clientX); });
tutamac.addEventListener("lostpointercapture", () => { delete tutamac.dataset.suruyor; genislik(Number(tutamac.getAttribute("aria-valuenow")), true); });
tutamac.addEventListener("keydown", (e) => { const y = { ArrowLeft: -16, ArrowRight: 16 }[e.key]; if (y) { e.preventDefault(); genislik(Number(tutamac.getAttribute("aria-valuenow")) + y, true); } });

/* ---------- Giriş kapısı ve başlangıç ---------- */
function kapi(tur, metin) {
  akis?.kes();
  D.oturum = null;
  $("[data-duzen]").hidden = true;
  $("[data-kapi]").hidden = false;
  document.title = "BendeVar CRM";
  const donus = /^#\/[a-z0-9/-]{0,80}$/.test(location.hash.split("?")[0]) ? location.hash.split("?")[0] : "";
  $("[data-kapi-metin]").textContent = metin || { giris: "Bu alan BendeVar ekibine açıktır. Devam etmek için ekip hesabınla giriş yap.", yetki: "Bu hesabın CRM yetkisi yok. Yetkiyi bir yönetici verebilir." }[tur];
  $("[data-kapi-eylem]").replaceChildren(tur === "giris" ? el("a", { class: "dugme dugme--ana", href: "/giris.html?donus=" + encodeURIComponent((/^\/crm\/[a-z]+$/.test(location.pathname) ? location.pathname : "/crm/yonetim") + donus) }, "Giriş yap") : tur === "yetki" ? el("a", { class: "dugme", href: "/index.html" }, "Siteye dön") : dugme("Yeniden dene", () => location.reload()));
}
async function basla() {
  const o = await window.BV.oturum();
  if (!o) return kapi("hata", "Sunucuya ulaşılamadı. Bağlantıyı denetleyip yeniden dene.");
  if (!o.authenticated) return kapi("giris");
  try { D.oturum = await api.get("/api/crm/session"); } catch (h) { return kapi(h.status === 403 ? "yetki" : h.status === 401 ? "giris" : "hata", h.status ? undefined : h.message); }
  D.alan = D.oturum.workspaces.find((a) => a.path === location.pathname.replace(/\/$/, "")) || D.oturum.workspaces[0];
  document.body.dataset.alan = D.alan.code;
  $("[data-menu]").replaceChildren(...D.alan.menu.flatMap((g) => [
    el("li", { class: "yan__grup" }, g.title), ...g.items.map((m) => el("li", null, el("a", { href: m.href }, simge(m.icon), el("span", null, m.label)))),
  ]));
  $("[data-kimlik-ad]").textContent = D.oturum.user.name;
  $("[data-kimlik-rol]").textContent = D.oturum.user.roles.map((r) => AD.rol[r]).join(", ");
  $("[data-alan-ad]").textContent = D.alan.title;
  $("[data-alanlar]").replaceWith(window.BVAlanSec.kur(D.oturum.panels, D.alan.role));
  $("[data-site]").replaceChildren(simge("site"), "Siteye git");
  $("[data-cikis]").replaceChildren(simge("cikis"), "Çıkış yap");
  $("[data-cikis]").addEventListener("click", async () => { try { await api.post("/api/auth/logout"); kapi("giris"); } catch (h) { bildir(h.message, true); } });
  $("[data-yenile]").replaceChildren(simge("yenile"));
  $("[data-yenile]").addEventListener("click", async () => { await ciz(); bildir("Veriler yenilendi."); });
  $("[data-tema-yeri]").replaceWith(window.BVTema.temaDugmesi("simge-dugme"));
  window.BVTema.menuEsitle();
  $("[data-atla]").addEventListener("click", (e) => { e.preventDefault(); kap.focus(); });
  if (Number(sakla.al("yan"))) genislik(Number(sakla.al("yan")));
  $("[data-kapi]").hidden = true;
  $("[data-duzen]").hidden = false;
  addEventListener("hashchange", () => ciz());
  // Kayıt bağlantısına panelden tıklanınca panel kapanır
  document.addEventListener("click", (e) => { const a = e.target.closest("dialog a[href^='#/']"); if (a) document.querySelectorAll("dialog[open]").forEach((d) => d.close()); });
  zil = window.BVBildirim.kur({ kap: $("[data-zil]"), sinif: "simge-dugme", ac: (h) => ZIL_AC[h.kind](h) });
  akis = canli.basla({
    kap: $("[data-canli]"), oturumYok: () => kapi("giris"),
    degisti: (konular) => { zil.yenile(); if (canli.ilgili(oku().ad, konular)) { bayat = true; tazele(); } },
  });
  kap.addEventListener("focusout", () => setTimeout(tazele, 300)); // yazma bitince bekleyen değişiklik gelir
  await ciz();
}
basla();
