/* =====================================================================
   CRM › Uyuşmazlık dosyası (crm-dosya.js)
   Hasarlı ya da eksik iade: operasyon beyanları inceler ve gerekçeli öneri gönderir, yönetici karar verir.
   Kim ne yapabilir sorusunun cevabı sunucudan gelir (can.*); her uç yetkiyi ve aşamayı yeniden denetler.
   Kanıt fotoğrafları yalnız uyuşmazlık açıkken gelir; kapanınca sayısı ve yüklenme zamanı kalır.
   ===================================================================== */

import { D, adres, an, api, aralik, bilgi, bolum, dugme, durum, ek, el, enAz, form, kurusOku, kurusYaz, onayla, panel, panelYenile, para, tablo } from "./crm-cekirdek.js";
import { talepPaneli } from "./crm-hizmet.js";
import { kiralamaPaneli, uyusmazlikKarari } from "./crm-kira.js";

const RENK = { awaiting_renter: "bilgi", inspection: "uyari", returned: "uyari", awaiting_decision: "hata", decided: "iyi" };
export const dosyaAsamasi = (d) => durum(d.state, d.stateLabel, RENK[d.state]);

const EVRE = { handover: "Teslimde", during: "Kiralama sırasında", return: "İadede" };
const YOL = [["awaiting_renter", "Kiracı yanıtı"], ["inspection", "Operasyon incelemesi"], ["awaiting_decision", "Yönetici kararı"], ["decided", "Sonuç"]];
function asamaYolu(d) {
  const no = YOL.findIndex(([k]) => k === (d.state === "returned" ? "inspection" : d.state));
  return el("ol", { class: "dosya-yol", "aria-label": "Dosyanın aşaması" }, ...YOL.map(([k, ad], i) => el("li", { class: i < no || d.state === "decided" ? "bitti" : null, "aria-current": i === no ? "step" : null }, ad)));
}

/** Küçük resimler; basınca fotoğrafın tamamı yeni sekmede açılır. */
const fotograflar = (l) => (l.length ? el("ul", { class: "kanitlar" }, ...l.map((f) => {
  const ad = `${EVRE[f.stage] || f.stage}, ${f.uploader === "owner" ? "eşya sahibi" : "kiracı"}`;
  return el("li", null, el("a", { href: f.src, target: "_blank", rel: "noopener", "aria-label": `${ad}, fotoğrafı büyük aç` }, el("img", { src: f.thumb, alt: "", loading: "lazy" })), el("span", null, ad));
})) : null);

function oneriFormu(d, id) {
  const ust = d.limitKurus ?? 0;
  return bolum("Çözüm önerisi", form({
    aciklama: ust ? `Sahibin istediği kesinti ${para(ust)}. 0 ile bu tutar arasında öner; kesintiyi ve iadeyi yönetici onaylar.` : "Sahip kesinti istemedi. Öneri tutarı 0 olur; gerekçe yöneticinin kararına yardım eder.",
    alanlar: [
      { ad: "amount", etiket: "Önerilen kesinti (TL)", deger: d.proposal ? kurusYaz(d.proposal.recommendedKurus) : "0", inputmode: "decimal", en: 12, kilitli: !ust },
      { ad: "reason", etiket: "Gerekçe", tur: "uzun", en: 900, ipucu: "En az 20 karakter. Hangi beyana ve kayda dayandığını yaz. Yalnız ekip görür." },
    ],
    dugme: "Yönetici onayına gönder", basari: "Öneri yöneticiye gönderildi.",
    dogrula: (x) => { const k = kurusOku(x.amount || "0"); return { ...(ust && Number.isNaN(k) ? { amount: "Tutarı sayı olarak yaz." } : ust && k > ust ? { amount: `En çok ${para(ust)} olabilir.` } : {}), ...enAz("reason", 20)(x) }; },
    gonder: async (x) => { await api.post(`/api/crm/disputes/${id}/proposal`, { recommendedKurus: ust ? kurusOku(x.amount || "0") || 0 : 0, reason: x.reason }); await panelYenile(); },
  }));
}
const geriGonder = (id) => onayla({
  baslik: "Dosya operasyona geri gönderilsin mi?", metin: "Operasyon ekibi gerekçeni okur ve yeni öneri hazırlar. Kesinti ya da iade yapılmaz.", dugme: "Geri gönder",
  alanlar: [{ ad: "reason", etiket: "Neyin tamamlanması gerekiyor?", tur: "uzun", en: 900, ipucu: "En az 20 karakter." }], dogrula: enAz("reason", 20),
  yap: async (x) => { await api.post(`/api/crm/disputes/${id}/return`, { reason: x.reason }); await panelYenile(); return "Dosya operasyona geri gönderildi."; },
});

export function dosyaPaneli(id) {
  return panel("Uyuşmazlık dosyası #" + id, async () => {
    const d = await api.get(`/api/crm/disputes/${id}/review`);
    const r = d.rental;
    const kisi = (k) => el("a", { href: adres("musteriler/u" + k.id) }, k.name || "Adsız hesap");
    const adimlar = d.steps.map((s) => el("div", { class: "ileti" + (s.kind === "proposal" ? " ileti--ekip" : "") },
      el("p", { class: "ikincil" }, `${s.kind === "proposal" ? "Operasyon önerisi" : "Yönetici geri gönderdi"}: ${s.author || "Ekip"}, ${an(s.createdAt)}`),
      s.kind === "proposal" ? el("p", null, el("strong", null, `Önerilen kesinti ${para(s.recommendedKurus)}`)) : null, s.reason ? el("p", { class: "cok-satir" }, s.reason) : null));
    const f = d.finance;
    return { baslik: `#${id} ${r.title}`, icerik: [
      asamaYolu(d),
      el("div", { class: "eylemler" }, dosyaAsamasi(d), dugme("Kiralama kaydını aç", () => kiralamaPaneli(id))),
      d.returned ? el("p", { class: "not not--uyari" }, el("strong", null, "Yönetici geri gönderdi: "), d.returned.reason) : null,
      bilgi([["Kiracı", kisi(r.renter)], ["Eşya sahibi", kisi(r.owner)], ["Tarih", aralik(r.start, r.end)], ["Durum", r.statusLabel], ["İade alındı", an(r.returnedAt)],
        ["Depozito", d.deposit ? `${para(d.deposit.amountKurus)}, ${d.deposit.statusLabel}` : "Yok"], ["Kesinti teklifi", d.claim ? [`${para(d.claim.amountKurus)}, ${d.claim.statusLabel}`, d.claim.note ? ek(d.claim.note) : ""] : "Sahip henüz kesinti istemedi"]]),
      bolum("Beyanlar", ...(d.statements.length ? d.statements.map((s) => el("div", { class: "ileti" }, el("p", { class: "ikincil" }, `${s.reporterRole === "owner" ? "Eşya sahibi" : "Kiracı"}, ${an(s.createdAt)}`), el("p", { class: "cok-satir" }, s.description))) : [el("p", { class: "ikincil" }, "Yazılı beyan yok.")])),
      bolum("Kanıt fotoğrafları", d.evidence.length ? tablo("Kanıt fotoğrafları", [{ ad: "Aşama" }, { ad: "Yükleyen" }, { ad: "Fotoğraf", sag: true }, { ad: "Son yükleme" }], d.evidence.map((x) => [EVRE[x.stage] || x.stage, x.uploader === "owner" ? "Eşya sahibi" : "Kiracı", String(x.photos), an(x.lastAt)]), { sik: true }) : el("p", { class: "ikincil" }, "Fotoğraf yüklenmemiş."),
        fotograflar(d.photos),
        el("p", { class: "alan__ipucu" }, d.evidenceNote)),
      d.tickets.length ? bolum("Bağlı destek talepleri", el("ul", { class: "satirlar" }, ...d.tickets.map((t) => el("li", null, el("button", { class: "metin-dugme", type: "button", onclick: () => talepPaneli(t.id) }, t.subject), el("span", { class: "ikincil" }, an(t.createdAt)))))) : null,
      adimlar.length ? bolum("İnceleme geçmişi", el("div", null, ...adimlar)) : null,
      d.can.propose ? oneriFormu(d, id) : null,
      f ? bolum("Kararın para tarafı", bilgi([["Kiracının ödediği", `${para(f.totalKurus)}, ${f.paymentLabel}`], ["Platform komisyonu", para(f.commissionKurus)], ["Sahibin payı", para(f.ownerEarningKurus)], ["Hak ediş", f.payout ? `${para(f.payout.amountKurus)}, ${f.payout.statusLabel}` : "Oluşmadı"],
        ["İade", f.refunds.length ? f.refunds.map((x) => `${para(x.amountKurus)}, ${{ pending: "bekliyor", succeeded: "tamamlandı", failed: "başarısız" }[x.status]}`).join("; ") : "Yok"]])) : null,
      d.can.decide && d.state !== "awaiting_decision" ? el("p", { class: "not" }, "Operasyon önerisi henüz yok. İstersen öneriyi beklemeden karar verebilirsin.") : null,
      d.can.sendBack ? el("div", { class: "eylemler" }, dugme("Operasyona geri gönder", () => geriGonder(id))) : null,
      uyusmazlikKarari({ decision: d.decision, rental: { dispute: r.dispute }, decisionLimitKurus: d.state === "awaiting_renter" ? null : d.limitKurus }, id, { kurus: d.state === "awaiting_decision" ? d.proposal.recommendedKurus : 0, dosyada: true }),
      !D.oturum.can.decideDisputes && d.state === "awaiting_decision" ? el("p", { class: "not" }, "Öneri yöneticide. Karar verilince dosya kapanır ya da gerekçesiyle geri gelir.") : null,
    ] };
  });
}
