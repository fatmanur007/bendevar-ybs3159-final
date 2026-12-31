/* =====================================================================
   CRM › Asistan (crm-asistan.js) · P17, ikinci sürüm — yalnız ekip
   Asistan sayı hesaplamaz: göstergeler, çubuklar ve tablolar CRM uçlarından gelir, model yalnız yorumlar.
   Adımlar sunucudan canlı akar. Kampanya önerisi kaydedilmez; yetkili kişi forma aktarır, düzenler ve kendisi kaydeder.
   ===================================================================== */

import { AD, D, api, aralik, bilgi, bildir, bos, dugme, el, gun, kutu, sayi, sorgu, tablo, yuzde } from "./crm-cekirdek.js";
import { taslaktan } from "./crm-analitik.js";
import { kampanyaTasarla } from "./crm-kampanya.js";
import { cubuklar } from "./crm-grafik.js";

let kimlik = null;
let kayit = []; // { soru, v } — yalnız bellekte; sayfa yenilenince silinir

/** Örnek sorular çalışma alanına göre: yönetici karar ve riskle, pazarlama müşteri gruplarıyla, operasyon bugünün işiyle başlar. */
const ORNEK = {
  admin: [
    { ad: "Günlük brifing", alt: "Genel durum, en önemli değişim, ilk karar", soru: "Bana kısa bir yönetici brifingi hazırla: genel durum, en önemli değişim ve bugün verilecek ilk karar." },
    { ad: "Bekleyen kararlar", alt: "Karar bekleyen dosyalar, uyarılar ve mutabakat", soru: "Karar bekleyen dosyaları ve kritik uyarıları önem sırasıyla özetle." },
    { ad: "Finansal değerlendirme", alt: "Hacim, komisyon ve büyüme ne söylüyor", soru: "Seçili dönemin hacim ve komisyon değişimini yorumla; büyümeyi ne taşıyor?" },
    { ad: "Departman karşılaştırması", alt: "Operasyon ve pazarlama nerede destek istiyor", soru: "Operasyon ve pazarlama performansını değerlendir; hangisi yönetici desteği istiyor?" },
  ],
  marketing: [
    { ad: "Segment önceliği", alt: "RFM segmentlerinden hangisiyle başlamalı", soru: "RFM segmentlerini yorumla: önce hangisiyle ilgilenmeliyiz?" },
    { ad: "Kampanya taslağı", alt: "Risk altındaki müşteriler için e-posta önerisi", soru: "Risk altındaki müşteriler için bir e-posta kampanyası taslağı öner." },
    { ad: "Müşteri kazanımı", alt: "Yeni kiralayan, kanal ve ilk ay geri dönüşü", soru: "Müşteri kazanımını ve ilk ay geri dönüşünü değerlendir; büyüme için ilk adım ne olmalı?" },
    { ad: "Mevsim fırsatı", alt: "Yaklaşan dönem ve uygun müşteri grubu", soru: "Yaklaşan mevsim döneminde hangi müşteri grubuna odaklanmalıyız?" },
  ],
  ops: [
    { ad: "Bugünün sırası", alt: "Önce hangi iş, neden", soru: "Bugünkü işleri öncelik sırasıyla özetle: ilk önce ne yapmalıyım?" },
    { ad: "Destek süreleri", alt: "Hedefi aşan ve yaklaşan talepler", soru: "Destek hedefi riskli olan talepleri özetle." },
    { ad: "Teslim ve iadeler", alt: "Bugünkü ve geciken işlemler", soru: "Bugünkü teslimleri, iadeleri ve gecikenleri değerlendir." },
    { ad: "Bekleyen görevler", alt: "Atanmamış işler ve kuyruklar", soru: "Atanmamış görevlerde ve inceleme kuyruklarında nereden başlamalıyım?" },
  ],
};
const ALT = { admin: "Şirketin durumunu yorumlar, karar bekleyen konuları sıralar", marketing: "Segmentleri ve kazanımı yorumlar, kampanya taslağı önerir", ops: "Bugünün işini sıralar, destek süresi risklerini gösterir" };
const YAZ = { admin: "Örneğin: Son dönemde net hacim neden değişti?", marketing: "Örneğin: Hangi segment pasifleşiyor?", ops: "Örneğin: Bugün ilk önce ne yapmalıyım?" };

function metin(t) {
  const kap = el("div", { class: "as-crm__metin" });
  let liste = null;
  for (const s of String(t).split("\n").map((x) => x.trim()).filter(Boolean)) {
    if (s.startsWith("- ")) { if (!liste) { liste = el("ul"); kap.append(liste); } liste.append(el("li", null, s.slice(2))); }
    else {
      liste = null;
      const o = s.match(/^Öneri:\s*(.+)$/);
      kap.append(o ? el("p", { class: "as-crm__oneri" }, el("strong", null, "Öneri "), o[1]) : el("p", null, s));
    }
  }
  return kap;
}
function kampanya(k) {
  return el("section", { class: "as-crm__taslak" }, el("h3", null, "Kampanya taslağı önerisi"),
    bilgi([["Ad", k.name], ["Kanal", AD.kampanyaKanal[k.channel]], ["RFM segmenti", k.rfmSegmentLabel], ["İzinli / segment", `${sayi(k.audience.reachable)} / ${sayi(k.audience.segmentSize)}`], ["Gerekçe", k.reason], ["Mesaj önerisi", k.messageIdea]]),
    D.oturum.can.editCampaigns
      ? el("div", { class: "eylemler" }, dugme("Kampanya formuna aktar", () => kampanyaTasarla(null, null, taslaktan(k)), { ana: true }))
      : el("p", { class: "ikincil" }, "Kampanyayı yalnız pazarlama rolü kaydedebilir."),
    el("p", { class: "ikincil" }, "Öneri kaydedilmedi ve gönderilmedi. Bu projede gerçek kampanya iletisi gönderilmez."));
}
/** Dayanak, türüne göre çizilir: göstergeler kutucuk, segment ve kategoriler çubuk, iş listesi tablo. */
function dayanak(k) {
  const zaman = k.period ? aralik(k.period.start, k.period.end) : k.asOf ? gun(k.asOf) : "";
  const govde = k.kind === "metrics"
    ? el("div", { class: "as-crm__olcu" }, ...k.rows.map(([ad, deger, fark]) => el("div", null, el("span", null, ad), el("strong", null, deger), el("small", null, fark === "—" ? "önceki dönemle karşılaştırılamadı" : fark))))
    : k.kind === "bars" ? cubuklar(k.rows.map((r, i) => ({ ad: r[0], deger: k.values[i], metin: r[2] === "—" ? r[1] : `${r[1]}, ${r[2]}` })))
    : tablo(k.title, (k.columns || ["Talep", "Öncelik", "İlk yanıt"]).map((ad) => ({ ad })), k.rows, { sik: true });
  return el("section", { class: "as-crm__dayanak" }, el("div", { class: "as-crm__ust" }, el("h4", null, k.title), zaman ? el("span", { class: "ikincil" }, zaman) : null), govde);
}
const adim = (a) => el("li", { class: "as-crm__adim as-crm__adim--" + a.state }, a.text);
function yanit({ soru, v }) {
  const kanit = (v.evidence || []).filter((k) => k.rows.length);
  return el("article", { class: "as-crm__kayit" + (kanit.length ? " as-crm__kayit--genis" : "") },
    el("h3", null, soru),
    el("div", { class: "as-crm__yorum" }, metin(v.text), v.campaign ? kampanya(v.campaign) : null,
      v.steps.length ? el("details", { class: "as-crm__izleme" }, el("summary", null, `${v.steps.length} adımda hazırlandı`), el("ol", null, ...v.steps.map(adim))) : null,
      el("p", { class: "ikincil" }, "Değerleri CRM hesapladı, asistan yorumladı." + (v.simulated ? " Simülasyon: yapay zekâ bağlı değil." : ""))),
    kanit.length ? el("div", { class: "as-crm__kanit" }, ...kanit.map(dayanak)) : null);
}

/** Pazarlama önerileri: kayıtlardan kuralla çıkar, yapay zekâ metni değildir. */
async function oneriler() {
  const v = await api.get("/api/crm/workspace/marketing" + sorgu({ source: D.kaynak }));
  const c = v.complement;
  return el("div", { class: "izgara izgara--esit" },
    kutu("Önerilen adımlar", v.suggestions.items.length ? el("ul", { class: "oneriler" }, ...v.suggestions.items.map((x) => el("li", null, el("h3", null, x.title), el("p", null, x.text),
      el("div", { class: "eylemler" }, x.rfmSegment && D.oturum.can.editCampaigns ? dugme("Kampanya hazırla", () => kampanyaTasarla(null, null, { rfmSegment: x.rfmSegment })) : null, el("a", { href: x.href }, "İncele"))))) : bos("Öneri yok", "Sinyal ya da yaklaşan mevsim çıkınca burada görünür."), { sinif: c.reason ? "e12" : "e7", alt: "Kayıtlardan sabit kurallarla çıkar." }),
    c.reason ? null : kutu("Birlikte kiralanan eşyalar", [el("p", { class: "buyuk-sayi" }, yuzde(c.rate)), el("p", { class: "ikincil" }, `Tamamlayıcısı olan ${sayi(c.opportunities)} kiralamanın ${sayi(c.accepted)} tanesinde tamamlayıcı da alındı`), cubuklar(c.pairs.slice(0, 4).map((x) => ({ ad: x.pair, deger: x.rentals, metin: sayi(x.rentals) })))], { sinif: "e5" }));
}

export async function asistan() {
  const [d, oneri] = await Promise.all([window.BV.get("/api/asistan/durum"), D.alan.role === "marketing" ? oneriler() : null]);
  const liste = el("div", { class: "as-crm__liste", role: "log", "aria-live": "polite", "aria-label": "Yanıtlar" }, ...kayit.map(yanit));
  const girdi = el("textarea", { id: "asistan-soru", rows: "1", maxlength: "600", placeholder: YAZ[D.alan.role] });
  const hata = el("p", { class: "form__durum", role: "alert" });
  const gonderD = el("button", { class: "dugme dugme--ana", type: "submit", disabled: !d.available }, "Sor");
  const yeniD = dugme("Yeni sohbet", () => { if (mesgul) return; kayit = []; kimlik = null; liste.replaceChildren(); kok.classList.add("as-crm--bos"); girdi.focus(); bildir("Yeni sohbet başladı."); });
  let mesgul = false;
  async function sor(soru) {
    const s = soru.trim();
    if (mesgul || !d.available) return;
    hata.textContent = s ? "" : "Sorunu yaz.";
    if (!s) return girdi.focus();
    mesgul = gonderD.disabled = true;
    kok.classList.remove("as-crm--bos");
    const adimlar = new Map();
    const yaziyor = adim({ state: "run", text: "Sonuçlar yorumlanıyor" });
    const ol = el("ol", null, adim({ state: "run", text: "Soru değerlendiriliyor" }));
    const bekle = el("article", { class: "as-crm__kayit", role: "status" }, el("h3", null, s), ol);
    liste.append(bekle);
    bekle.scrollIntoView({ block: "start" });
    try {
      const v = await window.BV.akis("/api/crm/asistan", { message: s, source: D.kaynak, ...(kimlik ? { conversation: kimlik } : {}) }, (a) => {
        const y = adim(a);
        if (adimlar.has(a.id)) adimlar.get(a.id).replaceWith(y);
        else { if (!adimlar.size) ol.replaceChildren(); ol.append(y); }
        adimlar.set(a.id, y);
        yaziyor.remove();
        if (a.state !== "run" && !ol.querySelector(".as-crm__adim--run")) ol.append(yaziyor);
      });
      kimlik = v.conversation;
      const k = { soru: s, v };
      kayit.push(k);
      girdi.value = "";
      const y = yanit(k);
      bekle.replaceWith(y);
      y.scrollIntoView({ block: "start" });
    } catch (h) {
      bekle.remove();
      if (!kayit.length) kok.classList.add("as-crm--bos");
      girdi.value = s;
      hata.textContent = (h.fields && Object.values(h.fields)[0]) || h.message;
      girdi.focus();
    } finally { mesgul = gonderD.disabled = false; }
  }
  girdi.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sor(girdi.value); } });
  const form = el("form", { class: "as-crm__form", novalidate: true, onsubmit: (e) => { e.preventDefault(); sor(girdi.value); } },
    hata, el("div", { class: "as-crm__yaz" }, el("label", { class: "gizli", for: "asistan-soru" }, "Sorun"), girdi, yeniD, gonderD),
    el("p", { class: "ikincil" }, "Asistana yalnız toplu değerler gider; müşteri adı, iletişim bilgisi ve talep metni gitmez. Soruna kişisel bilgi yazma."));
  const hazir = d.available ? kutu("Nereden başlayalım?", el("ul", { class: "as-crm__ornek" }, ...ORNEK[D.alan.role].map((s) => el("li", null, el("button", { type: "button", onclick: () => sor(s.soru) }, el("strong", null, s.ad), el("span", null, s.alt))))), { sinif: "as-crm__baslangic" }) : null;
  const kok = el("div", { class: "as-crm" + (kayit.length ? "" : " as-crm--bos") }, hazir, liste, form);
  return {
    alt: ALT[D.alan.role],
    icerik: [
      !d.available ? el("p", { class: "not not--uyari" }, "Asistan kapalı: sunucuda dil modeli ayarlanmamış.") : d.simulated ? el("p", { class: "not not--uyari" }, "Simülasyon açık. Yanıtları yapay zekâ değil, sabit kurallar üretiyor.") : null,
      kok, oneri,
    ],
  };
}
