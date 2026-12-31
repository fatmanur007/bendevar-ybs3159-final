/* =====================================================================
   CRM çekirdeği (crm-cekirdek.js) · P16
   Biçimler, yönlendirme yardımcıları, filtre, tablo, form, yan panel, onay ve bildirim.
   Sunucudan gelen metin DOM'a yalnız textContent ile yazılır (BV.el).
   ===================================================================== */

const BV = window.BV;
export const { el, gunEkle, bugun, kurusOku, kurusYaz } = BV;
/** Rolün görmediği tutar yanıtta hiç yoktur (undefined): çizgi yazılır. */
export const para = (k) => (k === undefined || k === null ? "—" : BV.para(k));
export const api = { get: BV.get, post: BV.post, patch: BV.patch, put: BV.put, del: BV.del };
export const $ = (s, k = document) => k.querySelector(s);

/** Uygulama durumu: oturum bilgisi /api/crm/session'dan gelir. */
export const D = { oturum: null, kaynak: "all", yenile: () => {}, git: () => {} };
export const rol = (...r) => r.some((x) => D.oturum.user.roles.includes(x));
export const modul = (m) => D.oturum.modules.includes(m);

/* ---------- Simge seti (24'lük ızgara, tek kalınlık) ---------- */
const YOL = {
  asistan: "M4.5 5.5h15v10.5H11l-4.5 3.5V16h-2zM8.5 10.8l2.2 2.1 4.6-4.6",
  genel: "M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z",
  musteriler: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.8 3.5 2.8 3.5 5.6",
  kiralamalar: "M4 7h13l-3-3M20 17H7l3 3M4 7v4M20 17v-4",
  ilanlar: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  finans: "M4 7h16v12H4zM4 11h16M8 15h3",
  hizmet: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  pazarlama: "M4 10v4h3l8 5V5l-8 5zM18.5 9a4 4 0 0 1 0 6",
  analitik: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  sistem: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1",
  takvim: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h3M13 14h3M8 17h3",
  ekip: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19c0-3 2.4-5 5.5-5 1.3 0 2.4.3 3.3.9M17 12l4 1.6v2.7c0 2.3-1.6 3.9-4 4.7-2.4-.8-4-2.4-4-4.7v-2.7z",
  segmentler: "M12 3a9 9 0 1 0 9 9h-9zM16 3.9A9 9 0 0 1 20.1 8H16z",
  rfm: "M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM4 16h4v4H4z",
  kohort: "M4 5h16M4 10h12M4 15h8M4 20h4",
  karsilastir: "M8 4v16M16 4v16M4 9l4-4 4 4M12 15l4 4 4-4",
  pasif: "M4 6l5 5 4-3 7 8M20 11v5h-5",
  parcalar: "M4 8V5h3l1.5-2h7L17 5h3v14H4zM9 12.5l2.2 2.2 4-4.2",
  sikayet: "M5 21V4h11l-1.5 4L16 12H5M5 4v17",
  uyusmazlik: "M12 4v16M7 20h10M5 7h14M5 7l-2.5 6h5zM19 7l-2.5 6h5z",
  gorevler: "M9 6h11M9 12h11M9 18h11M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M4 18h2",
  menu: "M4 7h16M4 12h16M4 17h16", kapat: "M6 6l12 12M18 6L6 18", geri: "M15 5l-7 7 7 7", yenile: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
  cikis: "M14 4H5v16h9M10 12h11M17 8l4 4-4 4", site: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6", arti: "M12 5v14M5 12h14", sirala: "M7 10l5 5 5-5", bos: "M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5", duzenle: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
};
export function simge(ad) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "simge");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", YOL[ad]);
  s.append(p);
  return s;
}

/* ---------- Biçimler ---------- */
const tam = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
const ondalik = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const kisa = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
export const sayi = (n) => (n === null || n === undefined ? "—" : tam.format(n));
export const tl = (k) => (k === null || k === undefined ? "—" : tam.format(Math.round(k / 100)) + " TL"); // gösterge: tam lira
export const tlKisa = (k) => kisa.format(k / 100);
export const yuzde = (n) => (n === null || n === undefined ? "—" : "%" + ondalik.format(n));
export const sure = (s) => (s === null || s === undefined ? "—" : s < 1 / 60 ? "1 dk’dan az" : s < 1 ? Math.round(s * 60) + " dk" : s < 48 ? ondalik.format(s) + " sa" : ondalik.format(s / 24) + " gün");
const gunB = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const gunK = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
const ayB = new Intl.DateTimeFormat("tr-TR", { month: "short", year: "numeric", timeZone: "UTC" });
const anB = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
// Tarihin parçaları satır sonunda ayrılmasın: boşluklar bölünmez
const bitisik = (m) => m.replace(/ /g, "\u00a0");
export const gun = (s, kisaMi) => (s ? bitisik((kisaMi ? gunK : gunB).format(new Date(s + "T00:00:00Z"))) : "—");
export const ay = (s) => ayB.format(new Date(s + "-01T00:00:00Z"));
export const an = (iso) => (iso ? anB.format(new Date(iso)) : "—");
export const gunAn = (iso) => (iso ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date(iso)).replace(/ /g, "\u00a0") : "—");
export const aralik = (a, b) => `${gun(a, a.slice(0, 4) === b.slice(0, 4))} – ${gun(b)}`;

export const AD = {
  tur: { renter: "Kiralayan", owner: "Eşya sahibi", both: "Kiralayan ve sahip", unknown: "Belirsiz" },
  musteriDurum: { active: "Etkin", suspended: "Askıda", inactive: "Kayıt kapalı" }, // hesap/kayıt durumu; yaşam durumu ayrı (yasam)
  yasam: { active: "Aktif", new: "Yeni müşteri", passive: "Pasif müşteri", not_completed: "İşlemi tamamlanmadı", no_activity: "Hiç işlem yok" },
  musteriRol: { renter: "Kiracı", owner: "Eşya sahibi", both: "Kiracı ve eşya sahibi", unknown: "Rolü belli değil" },
  kanal: { web: "Web", app: "Uygulama", referral: "Tavsiye" },
  kampanyaKanal: { email: "E-posta", sms: "SMS", in_app: "Uygulama içi" },
  kaynak: { web: "Web", crm: "CRM", synthetic: "Örnek veri" },
  talep: { open: "Yeni ya da yanıt bekliyor", in_progress: "İnceleniyor", waiting_user: "Kullanıcıdan Bilgi Bekleniyor", resolved: "Çözüldü", closed: "Kapatıldı" }, // toplu süzgeç; tek kayıtta sunucunun stageLabel adı yazılır
  oncelik: { urgent: "Acil", high: "Yüksek", normal: "Normal", low: "Düşük" },
  sla: { met: "Hedefte yanıtlandı", missed: "Geç yanıtlandı", overdue: "Hedef geçti", waiting: "Süre işliyor", unmeasured: "Ölçülemiyor" },
  uyusmazlik: { none: "Yok", open: "Açık", resolved: "Karara bağlandı" },
  // P18-D6: ilk yanıt ve çözüm hedefinin durumu (iç operasyon hedefi; hizmet garantisi değildir)
  hedef: { within: "Hedef süresi içinde", approaching: "Hedef süre yaklaşıyor", breached: "Hedef süre aşıldı", completed: "Tamamlandı", unmeasured: "Hesaplanamıyor" },
  rol: { admin: "Yönetici", ops: "Operasyon", marketing: "Pazarlama" },
  aktor: { renter: "Kiracı", owner: "Eşya sahibi", ops: "Operasyon", admin: "Yönetici", system: "Sistem", staff: "Ekip" },
};
const RENK = {
  iyi: ["active", "published", "completed", "paid", "resolved", "met", "free", "released", "succeeded", "within"],
  uyari: ["pending", "approved", "pending_review", "high", "waiting_user", "waiting", "refund_pending", "on_hold", "reviewing", "busy", "approaching"],
  hata: ["suspended", "cancelled", "rejected", "failed", "overdue", "missed", "urgent", "expired", "removed", "breached"],
  bilgi: ["confirmed", "in_progress", "new", "open", "authorized", "held", "partially_refunded", "refunded"],
};
export function durum(kod, ad, zorla) {
  const r = zorla || Object.keys(RENK).find((k) => RENK[k].includes(kod));
  return el("span", { class: "durum" + (r ? " durum--" + r : "") }, ad);
}
const ETIKET = { demo: "Demo", test: "Test" };
export const kaynakEtiketi = (t) => (ETIKET[t] ? el("span", { class: "durum durum--kaynak" }, ETIKET[t]) : null);
/** CRM bütün kayıtları tek listede gösterir. Örnek işletme verisinin kiralama, talep ve ilan numaraları bu sınırın üstündedir (sunucu: crm-veri.js DERS_NO). */
export const ornekKayit = (id) => Number(id) > 1e9;

/* ---------- Adres ---------- */
export function adres(yol, q) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q || {})) if (v !== undefined && v !== null && v !== "") p.set(k, v);
  const s = p.toString();
  return "#/" + yol + (s ? "?" + s : "");
}
export const sorgu = (q) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q || {})) if (v !== undefined && v !== null && v !== "") p.set(k, v);
  return p.toString() ? "?" + p : "";
};

/* ---------- Küçük parçalar ---------- */
export const dugme = (metin, tik, o = {}) =>
  el("button", { class: "dugme" + (o.ana ? " dugme--ana" : "") + (o.tehlike ? " dugme--tehlike" : ""), type: "button", onclick: tik, "aria-label": o.ad }, o.simge ? simge(o.simge) : null, metin);
export const bagDugme = (metin, href, o = {}) => el("a", { class: "dugme" + (o.ana ? " dugme--ana" : ""), href }, metin);
export function kutu(baslik, icerik, o = {}) {
  const b = baslik ? el("div", { class: "kutu__ust" }, el("h2", null, baslik), o.sag || null, o.alt ? el("p", null, o.alt) : null) : null;
  return el("section", { class: "kutu" + (o.sinif ? " " + o.sinif : "") }, b, o.duz ? el("div", o.ust ? { class: "duz-ust" } : null, ...[icerik].flat()) : el("div", { class: "kutu__ic" }, ...[icerik].flat()));
}
export const bolum = (baslik, ...icerik) => el("section", null, baslik ? el("h3", null, baslik) : null, ...icerik.flat());
/** Açılır açıklama: "Nasıl hesaplanır?" gibi metinler ekranı doldurmaz, isteyen açar. */
export const aciklama = (baslik, ...icerik) => el("details", { class: "aciklama" }, el("summary", null, baslik), el("div", null, ...icerik.flat()));
export const bos = (baslik, metin, eylem) => el("div", { class: "bos" }, simge("bos"), el("h3", null, baslik), metin ? el("p", null, metin) : null, eylem || null);
export const bilgi = (ciftler) => el("dl", { class: "bilgi" }, ...ciftler.filter(Boolean).flatMap(([a, d]) => [el("dt", null, a), el("dd", null, ...[d ?? "—"].flat())]));
export const iskelet = () => el("div", { class: "iskelet", role: "status" }, el("span", { class: "gizli" }, "Yükleniyor"), el("i"), el("i"), el("i"));
export const hataKutusu = (h, yeniden) => el("div", { class: "hata-kutu", role: "alert" }, el("p", null, h.message || "Beklenmeyen bir hata oldu."), yeniden ? dugme("Yeniden dene", yeniden) : null);
export function sekmeler(ad, liste, secili) {
  return el("nav", { class: "sekmeler", "aria-label": ad }, ...liste.filter(Boolean).map(([href, metin, kod]) => el("a", { href, "aria-current": kod === secili ? "page" : null }, metin)));
}
export function lejant(liste) {
  return el("p", { class: "lejant" }, ...liste.map(([ad, renk]) => {
    const i = el("i");
    i.style.background = renk;
    return el("span", null, i, ad);
  }));
}

/* ---------- KPI şeridi ---------- */
export function kpiler(liste, donem) {
  liste = liste.filter((x) => x && x.olcu); // rolün görmediği ölçü yanıtta yoktur, kartı da çizilmez
  const k = el("div", { class: "kutu kpiler" });
  k.style.setProperty("--n", liste.length);
  liste.forEach((x) => {
    const o = x.olcu;
    const yok = o.value === null;
    const deger = el("span", { class: "kpi__deger" + (yok ? " kpi__deger--yok" : "") }, yok ? "Hesaplanamıyor" : x.bicim(o.value));
    let alt = x.alt || null;
    if (!alt && yok) alt = x.yok || "Bu dönemde ölçülecek kayıt yok";
    let yon = 0; // +1 iyi, -1 kötü (yalnız x.iyi verilmişse renklenir)
    if (!alt && donem) {
      if (x.puan && !yok && o.previous !== null && o.previous !== undefined) {
        // Oran göstergesi: göreli yüzde değil, puan farkı (%21,5 → %22,2 = 0,7 puan)
        const f = Math.round((o.value - o.previous) * 10) / 10;
        alt = el("span", null, el("b", null, (f > 0 ? "▲ " : f < 0 ? "▼ " : "") + ondalik.format(Math.abs(f)) + " puan"), f === 0 ? " değişim" : f > 0 ? " artış" : " azalış");
        yon = Math.sign(f);
      } else {
        alt = o.changePct === null ? (o.previous === 0 ? "Önceki dönem 0" : "Önceki dönem verisi yok")
          : el("span", null, el("b", null, (o.changePct > 0 ? "▲ " : o.changePct < 0 ? "▼ " : "") + yuzde(Math.abs(o.changePct))), o.changePct === 0 ? " değişim" : o.changePct > 0 ? " artış" : " azalış");
        yon = o.changePct === null ? 0 : Math.sign(o.changePct);
      }
    }
    const renk = x.iyi && yon ? (yon === x.iyi ? " kpi__alt--iyi" : " kpi__alt--kotu") : "";
    const once = x.onceki && donem && o.previous !== null && o.previous !== undefined ? el("span", { class: "kpi__once" }, "Önceki dönem: " + x.bicim(o.previous)) : null;
    k.append(el(x.href ? "a" : "div", { class: "kpi", href: x.href, title: x.tanim || null }, el("span", { class: "kpi__ad" }, x.ad), deger, el("span", { class: "kpi__alt" + renk }, alt || ""), once));
  });
  return k;
}

/* ---------- Filtre çubuğu: durum adres çubuğunda yaşar ---------- */
export function filtre(yol, q, alanlar, eylemler) {
  const degis = (ek) => D.git(adres(yol, { ...q, ...ek, page: undefined }));
  let zaman;
  const f = el("form", { class: "filtre", role: "search", onsubmit: (e) => { e.preventDefault(); clearTimeout(zaman); const a = $("[type=search]", f); if (a) degis({ [a.name]: a.value.trim() }); } });
  for (const a of alanlar.filter(Boolean)) {
    const id = "f-" + a.ad;
    let g;
    if (a.tur === "ara") {
      g = el("input", { class: "girdi", id, name: a.ad, type: "search", maxlength: 100, autocomplete: "off", placeholder: a.ornek, value: q[a.ad] || "" });
      g.addEventListener("input", () => { clearTimeout(zaman); zaman = setTimeout(() => degis({ [a.ad]: g.value.trim() }), 400); });
    } else if (a.tur === "tarih") {
      g = el("input", { class: "girdi", id, type: "date", value: a.deger ?? q[a.ad] ?? "", min: a.min, max: a.max });
      g.addEventListener("change", () => { if (g.value || !g.validity.badInput) degis({ ...(a.ek || {}), [a.ad]: g.value }); });
    } else {
      g = el("select", { class: "girdi", id });
      if (a.hepsi !== false) g.append(el("option", { value: "" }, a.hepsi || "Hepsi"));
      a.secenek.forEach(([v, t]) => g.append(el("option", { value: v, selected: String(a.deger ?? q[a.ad] ?? "") === String(v) }, t)));
      g.addEventListener("change", () => (a.degis ? a.degis(g.value, degis) : degis({ [a.ad]: g.value })));
    }
    f.append(el("div", { class: "alan" + (a.tur === "ara" ? " alan--ara" : "") }, el("label", { for: id }, a.etiket), g));
  }
  const dolu = alanlar.some((a) => a && q[a.ad] && a.temizle !== false);
  f.append(el("div", { class: "eylemler" }, dolu ? el("a", { class: "dugme", href: adres(yol) }, "Filtreleri temizle") : null, ...(eylemler || []).filter(Boolean)));
  return f;
}

/** Liste ekranlarının tarih süzgeci: hazır dönem ve özel aralık. bas, bit: adres çubuğundaki alan adları. */
export function donemAlanlari(q, bas = "from", bit = "to", etiket = "Tarih") {
  const { DONEMLER, donemAraligi, donemKodu } = window.BVKart;
  const kod = donemKodu(q[bas], q[bit]);
  return [
    { ad: "donem", etiket, hepsi: false, deger: kod, secenek: [...DONEMLER, ...(kod === "ozel" ? [["ozel", "Özel aralık"]] : [])], degis: (v, degis) => { if (v === "ozel") return; const a = donemAraligi(v); degis({ [bas]: a.start, [bit]: a.end }); } },
    { ad: bas, tur: "tarih", etiket: "İlk gün", max: q[bit] }, { ad: bit, tur: "tarih", etiket: "Son gün", min: q[bas] },
  ];
}
/** Dönem + kanal filtresi. Hazır dönemler kayıtların kapsam sonuna göredir. */
export function donemFiltresi(yol, q) {
  const k = D.oturum.sources[D.kaynak].scope;
  const bit = q.end || k.end;
  const bas = q.start || [gunEkle(bit, -89), k.start].sort()[1];
  const { DONEMLER, donemAraligi, donemKodu } = window.BVKart;
  const enErken = (g) => (g < k.start ? k.start : g);
  const secili = donemKodu(bas, bit, k.end, k.start);
  return filtre(yol, q, [
    { ad: "donem", etiket: "Dönem", hepsi: false, deger: secili, secenek: [...DONEMLER.filter(([x]) => x !== "gecen" || donemAraligi("gecen", k.end).end >= k.start), ...(secili === "ozel" ? [["ozel", "Özel aralık"]] : [])],
      degis: (v, degis) => { if (v === "ozel") return; const a = v === "hepsi" ? { start: k.start, end: k.end } : donemAraligi(v, k.end); degis({ start: enErken(a.start), end: a.end }); } },
    { ad: "start", tur: "tarih", etiket: "Başlangıç", deger: bas, min: k.start, max: bit, ek: { end: bit } },
    { ad: "end", tur: "tarih", etiket: "Bitiş", deger: bit, min: bas, max: k.end, ek: { start: bas } },
    D.oturum.sources.synthetic ? { ad: "channel", etiket: "Kanal", hepsi: "Bütün kanallar", secenek: Object.entries(AD.kanal) } : null,
  ]);
}
export const donemSorgusu = (q) => sorgu({ source: D.kaynak, start: q.start, end: q.end, channel: q.channel });
export const donemMetni = (v) => `${gun(v.period.start)} – ${gun(v.period.end)}` + (v.period.start === v.scope?.start ? " (kayıtlar bu ilk günde başlıyor)" : "") + (v.previousPeriod ? `, önceki dönem ${aralik(v.previousPeriod.start, v.previousPeriod.end)}` : "");

/* ---------- Tablo ---------- */
/** kolonlar: [{ ad, sag, sirala }]; satır: hücre dizisi. siralama: { yol, q, varsayilan, yon } */
export function tablo(baslik, kolonlar, satirlar, o = {}) {
  if (!satirlar.length) return o.bos || bos("Kayıt yok");
  const s = o.siralama;
  const secili = s ? s.q.sort || s.varsayilan : null;
  const yon = s ? s.q.dir || (secili === s.varsayilan ? s.yon || "desc" : secili === "name" || secili === "title" ? "asc" : "desc") : null;
  const bas = kolonlar.map((k) => {
    const acik = s && k.sirala === secili;
    return el("th", { scope: "col", class: k.sag ? "sag" : null, "aria-sort": acik ? (yon === "asc" ? "ascending" : "descending") : null },
      s && k.sirala ? el("button", { type: "button", id: "s-" + k.sirala, onclick: () => D.git(adres(s.yol, { ...s.q, sort: k.sirala, dir: acik ? (yon === "asc" ? "desc" : "asc") : k.sirala === "name" || k.sirala === "title" ? "asc" : "desc", page: undefined })) }, k.ad, simge("sirala")) : k.ad);
  });
  return el("div", { class: "tablo-kap" + (o.kap ? " " + o.kap : ""), role: "region", "aria-label": baslik, tabindex: 0 }, el("table", { class: "tablo tablo--kart" + (o.sik ? " tablo--sik" : "") },
    el("caption", { class: "gizli" }, baslik), el("thead", null, el("tr", null, ...bas)),
    el("tbody", null, ...satirlar.map((h) => el("tr", null, ...h.map((x, i) => el("td", { "data-ad": kolonlar[i].ad, class: kolonlar[i].sag ? "sag" : null }, el("div", null, ...[x ?? "—"].flat()))))))));
}
export const anaBag = (metin, hedef) => (typeof hedef === "string" ? el("a", { class: "ana-bag", href: hedef }, metin) : el("button", { class: "ana-bag", type: "button", onclick: hedef }, metin));
/** Profil fotoğrafı; yoksa ya da açılmazsa adın baş harfleri. */
export function yuz(ad, src, buyuk) {
  const harf = String(ad || "").split(/\s+/).filter((x) => /^\p{L}/u.test(x)).slice(0, 2).map((x) => x[0].toLocaleUpperCase("tr")).join("") || "?";
  const kap = el("span", { class: "yuz" + (buyuk ? " yuz--buyuk" : ""), "aria-hidden": "true" }, harf);
  if (src) {
    const im = el("img", { src, alt: "", width: buyuk ? 64 : 32, height: buyuk ? 64 : 32, decoding: "async" });
    im.addEventListener("error", () => kap.replaceChildren(harf));
    kap.replaceChildren(im);
  }
  return kap;
}
export const ek = (...m) => el("span", { class: "ek" }, ...m);
export function sayfalar(v, yol, q) {
  const bas = v.total ? (v.page - 1) * (v.pageSize || 20) + 1 : 0;
  const son = Math.min(v.page * (v.pageSize || 20), v.total);
  const d = (n, m) => (n >= 1 && n <= v.pageCount ? el("a", { class: "dugme", href: adres(yol, { ...q, page: n > 1 ? n : undefined }) }, m) : null);
  return el("div", { class: "sayfalar" }, el("span", null, v.total ? `${sayi(bas)}–${sayi(son)} arası, toplam ${sayi(v.total)}` : "Toplam 0"),
    v.pageCount > 1 ? el("nav", { class: "eylemler", "aria-label": "Sayfalama" }, d(v.page - 1, "Önceki"), el("span", { class: "gizli" }, `Sayfa ${v.page} / ${v.pageCount}`), d(v.page + 1, "Sonraki")) : null);
}

/* ---------- Form ---------- */
/** alanlar: [{ ad, etiket, tur: metin|uzun|sec|tarih, deger, secenek, en, ipucu, kilitli }] ya da [alan, alan] (yan yana). */
export function form(o) {
  const durumP = el("p", { class: "form__durum", role: "alert" });
  const kimlik = "a" + Math.random().toString(36).slice(2, 8) + "-";
  const alan = (a) => {
    const id = kimlik + a.ad;
    const oz = { class: "girdi", id, name: a.ad, disabled: a.kilitli, "aria-describedby": id + "-h" + (a.ipucu ? " " + id + "-i" : "") };
    const g = a.tur === "uzun" ? el("textarea", { ...oz, maxlength: a.en, rows: 3 }, a.deger || "")
      : a.tur === "sec" ? el("select", oz, ...a.secenek.map(([v, t]) => el("option", { value: v, selected: String(a.deger ?? "") === String(v) }, t)))
      : el("input", { ...oz, type: a.tur === "tarih" ? "date" : a.tur === "eposta" ? "email" : "text", maxlength: a.en, value: a.deger ?? "", inputmode: a.inputmode, autocomplete: "off" });
    return el("div", { class: "alan" }, el("label", { for: id }, a.etiket), g, a.ipucu ? el("p", { class: "alan__ipucu", id: id + "-i" }, a.ipucu) : null, el("p", { class: "alan__hata", id: id + "-h", "data-hata": a.ad }));
  };
  const gonder = el("button", { class: "dugme dugme--ana" + (o.tehlike ? " dugme--tehlike" : ""), type: "submit" }, o.dugme);
  const f = el("form", { class: "form", novalidate: true }, o.aciklama ? el("p", { class: "ikincil" }, o.aciklama) : null, ...o.alanlar.map((a) => (Array.isArray(a) ? el("div", { class: "form__iki" }, ...a.map(alan)) : alan(a))), o.ara || null, durumP, el("div", { class: "eylemler" }, gonder, ...(o.eylemler || [])));
  const hatalar = (h) => {
    let ilk = null;
    f.querySelectorAll("[data-hata]").forEach((p) => {
      const m = h[p.dataset.hata] || "";
      p.textContent = m;
      const g = f.elements[p.dataset.hata];
      if (m) { g.setAttribute("aria-invalid", "true"); ilk = ilk || g; } else g.removeAttribute("aria-invalid");
    });
    if (ilk) ilk.focus();
    return Boolean(ilk);
  };
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    durumP.textContent = "";
    const v = {};
    for (const g of f.elements) if (g.name && !g.disabled) v[g.name] = g.value.trim();
    if (hatalar((o.dogrula && o.dogrula(v)) || {})) return;
    gonder.disabled = true;
    try {
      const m = await o.gonder(v);
      if (m !== null) bildir(m || o.basari || "Kaydedildi.");
    } catch (h) {
      if (!(h.fields && hatalar(h.fields))) durumP.textContent = h.message;
      else if (h.status === 409) durumP.textContent = h.message;
    }
    gonder.disabled = false;
  });
  return f;
}
export const enAz = (ad, n, etiket) => (v) => ((v[ad] || "").length < n ? { [ad]: `${etiket || "Gerekçe"} en az ${n} karakter olmalı.` } : {});

/* ---------- Bildirim ---------- */
export function bildir(metin, hata) {
  const k = $("[data-bildirimler]");
  const b = el("div", { class: "bildirim" + (hata ? " bildirim--hata" : "") }, metin);
  // Üst katmana yeniden alınır: açık pencerenin arkasında kalmasın
  if (k.showPopover) { if (k.matches(":popover-open")) k.hidePopover(); k.showPopover(); }
  k.append(b);
  setTimeout(() => { b.remove(); if (!k.children.length && k.hidePopover && k.matches(":popover-open")) k.hidePopover(); }, hata ? 8000 : 5000);
}

/* ---------- Yan panel (kayıt ayrıntısı) ---------- */
const panelEl = $("[data-panel]");
let yigin = [];
async function panelCiz(odakla) {
  const p = yigin.at(-1);
  const ic = $("[data-panel-ic]");
  const b = $("[data-panel-baslik]");
  $("[data-panel-geri]").hidden = yigin.length < 2;
  if (odakla) { b.textContent = p.baslik; ic.replaceChildren(iskelet()); ic.scrollTop = 0; b.focus(); }
  try {
    const v = await p.yukle();
    if (yigin.at(-1) !== p) return;
    if (v.baslik) b.textContent = v.baslik;
    ic.replaceChildren(...[v.icerik ?? v].flat(3).filter(Boolean));
  } catch (h) {
    if (yigin.at(-1) === p) ic.replaceChildren(hataKutusu(h, () => panelCiz(true)));
  }
}
export function panel(baslik, yukle) {
  yigin.push({ baslik, yukle });
  if (!panelEl.open) panelEl.showModal();
  return panelCiz(true);
}
/** İşlemden sonra: açık panel ve arkadaki sayfa yeniden okunur. */
export async function panelYenile() {
  if (panelEl.open) await panelCiz(false);
  D.yenile();
}
export const panelKapat = () => panelEl.close();
export const pencereAcik = () => panelEl.open || $("[data-onay]").open;
panelEl.addEventListener("close", () => { yigin = []; $("[data-panel-ic]").replaceChildren(); D.yenile({ bayatsa: true }); });
panelEl.addEventListener("click", (e) => { if (e.target === panelEl) panelEl.close(); });
$("[data-panel-kapat]").append(simge("kapat"));
$("[data-panel-kapat]").addEventListener("click", panelKapat);
$("[data-panel-geri]").append(simge("geri"));
$("[data-panel-geri]").addEventListener("click", () => { yigin.pop(); panelCiz(true); });

/* ---------- Onay penceresi ---------- */
/** İşlemi yapar, hata olursa pencerede gösterir. alanlar verilirse form da içerir. */
export function onayla(o) {
  const d = $("[data-onay]");
  const f = form({
    aciklama: o.metin, alanlar: o.alanlar || [], dogrula: o.dogrula, dugme: o.dugme, tehlike: o.tehlike, eylemler: [dugme("Vazgeç", () => d.close())],
    gonder: async (v) => { const m = await o.yap(v); d.close(); return m ?? o.basari; },
  });
  d.replaceChildren(el("h2", { id: "onay-baslik" }, o.baslik), f);
  d.showModal();
}

/** Tek tıklık işlem düğmesi: çalışırken kilitlenir, hata bildirim olur. */
export const islem = (metin, yap, basari, o = {}) => dugme(metin, async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try { await yap(); bildir(basari); await panelYenile(); } catch (h) { bildir(h.message, true); b.disabled = false; if (h.code === "STALE") panelYenile(); }
}, o);

/** Ekip notları bölümü (ilan ve kiralama: /api/admin/notes). */
export function ekipNotlari(tur, id, notlar) {
  return bolum("Ekip notları", notListesi(notlar), form({
    alanlar: [{ ad: "body", etiket: "Yeni not", tur: "uzun", en: 1000, ipucu: "Yalnız ekip görür; sonradan değiştirilemez." }], dugme: "Not ekle", basari: "Not eklendi.", dogrula: enAz("body", 3, "Not"),
    gonder: async (v) => { await api.post("/api/admin/notes", { targetType: tur, targetId: id, body: v.body }); await panelYenile(); },
  }));
}
export const notListesi = (n) => (n.length ? el("div", null, ...n.map((x) => el("div", { class: "ileti" }, el("p", { class: "ikincil" }, `${x.author || "Ekip"}, ${an(x.createdAt)}`), el("p", { class: "cok-satir" }, x.body)))) : el("p", { class: "ikincil" }, "Henüz not yok."));
export const gecmisListesi = (l) => (l.length ? el("ol", { class: "gecmis" }, ...l.map((x) => el("li", { class: x.tur || null }, el("p", null, x.metin), x.ek ? el("p", { class: "cok-satir ikincil" }, x.ek) : null, el("p", { class: "zaman" }, x.kim ? x.kim + ", " : "", an(x.zaman))))) : el("p", { class: "ikincil" }, "Kayıt yok."));
