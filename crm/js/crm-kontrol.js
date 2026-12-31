/* =====================================================================
   CRM › Parça kontrolü (crm-kontrol.js) — operasyon
   Teslimden önce ve iadeden sonra eşyanın parça ve durum kontrolü, ilan parçalarının fotoğraf kontrolü, kontrol geçmişi.
   Liste, kurallar ve yetki sunucudan gelir (backend/routes/crm-kontrol.js). Kontrol kiralamanın durumunu, ödemeyi ya da
   depozitoyu değiştirmez.
   ===================================================================== */

import { D, adres, aciklama, an, anaBag, api, aralik, bilgi, bildir, bolum, bos, dugme, durum, ek, el, filtre, gun, gunAn, kpiler, kutu, panel, panelYenile, sayi, sekmeler, tablo } from "./crm-cekirdek.js";
import { yeniTalep } from "./crm-hizmet.js";
import { ilanPaneli, kiralamaPaneli } from "./crm-kira.js";

const DURUM = { waiting: ["Kontrol bekliyor", "uyari"], not_ready: ["Eşya kiracıda", "bilgi"], approved: ["Onaylandı", "iyi"], rejected: ["Sorun bulundu", "hata"] };
const SONUC = { ok: "Tamam", missing: "Eksik", damaged: "Hasarlı", na: "Geçerli değil" };
const durumu = (s) => durum(s, ...DURUM[s]);
const sekme = (s) => sekmeler("Parça kontrolü bölümleri", [["#/parcalar", "Kiralama kontrolleri", "kira"], ["#/parcalar/ilanlar", "İlan parçaları", "ilan"], ["#/parcalar/gecmis", "Kontrol geçmişi", "gecmis"]], s);
const sorun = (k) => [k.missing ? `${sayi(k.missing)} eksik` : null, k.damaged ? `${sayi(k.damaged)} hasarlı` : null].filter(Boolean).join(", ");

export async function parcalar({ q, p }) {
  const v = await api.get("/api/crm/inspections");
  if (p[0] === "ilanlar") return ilanParcalari(v);
  if (p[0] === "gecmis") return gecmis(v);
  const c = v.counts;
  const l = v.rentals.filter((r) => (!q.stage || r.stage === q.stage) && (!q.state || (q.state === "problem" ? r.state === "rejected" || r.damageReports > 0 : r.state === q.state)));
  return {
    alt: `${sayi(c.pre + c.post)} kontrol bekliyor`,
    icerik: [
      sekme("kira"),
      kpiler([
        { ad: "Teslim öncesi bekleyen", olcu: { value: c.pre }, bicim: sayi, alt: "Ödemesi alınmış kiralama", href: adres("parcalar", { stage: "pre", state: "waiting" }) },
        { ad: "İade sonrası bekleyen", olcu: { value: c.post }, bicim: sayi, alt: "Eşyası dönmüş kiralama", href: adres("parcalar", { stage: "post", state: "waiting" }) },
        { ad: "Sorunlu", olcu: { value: c.problems }, bicim: sayi, alt: "Eksik, hasar ya da bildirim", href: adres("parcalar", { state: "problem" }) },
        { ad: "İlan parçası", olcu: { value: c.parts }, bicim: sayi, alt: `${sayi(c.listings)} ilanda bakılacak`, href: "#/parcalar/ilanlar" },
      ]),
      filtre("parcalar", q, [
        { ad: "stage", etiket: "Aşama", hepsi: "İki aşama", secenek: [["pre", "Teslim öncesi"], ["post", "İade sonrası"]] },
        { ad: "state", etiket: "Sonuç", hepsi: "Hepsi", secenek: [["problem", "Sorunlu"], ...Object.entries(DURUM).map(([k, [ad]]) => [k, ad])] },
      ]),
      kutu(null, tablo("Kiralama kontrolleri", [{ ad: "Kiralama" }, { ad: "Aşama" }, { ad: "Gün" }, { ad: "Taraflar" }, { ad: "Fotoğraf", sag: true }, { ad: "Durum" }], l.map((r) => [
        [anaBag(r.title, () => kontrolPaneli(r.id)), ek("#" + r.id)], r.stageLabel, [gun(r.day), r.late ? ek("Günü geçti") : null], [r.renter || "—", ek("Sahibi: " + (r.owner || "—"))], sayi(r.photos),
        el("span", { class: "etiketler" }, durumu(r.state), r.damageReports ? durum("damage", `${sayi(r.damageReports)} hasar bildirimi`, "hata") : null, r.dispute ? durum("dispute", "Uyuşmazlık", "uyari") : null)]),
      { bos: bos("Bu süzgeçle kontrol yok", "Kiralamanın ödemesi alınınca teslim öncesi, eşya dönünce iade sonrası kontrol burada açılır.") }), { duz: true }),
      aciklama("Kontrol nasıl işler?", el("p", null, "Teslimden önce ve iadeden sonra listedeki her satır işaretlenir. Eksik ya da hasarlı satır varken kontrol onaylanamaz; nedeni yazılarak reddedilir. Her sonuç silinmeyen geçmişe yazılır."), el("p", null, "Kontrol, kiralamanın durumunu ve depozitoyu değiştirmez. Kesinti gerekiyorsa taraflar hasar bildirir, uyuşmazlık dosyası açılır ve son kararı yönetici verir.")),
    ],
  };
}

function ilanParcalari(v) {
  return {
    alt: `${sayi(v.counts.listings)} ilanda ${sayi(v.counts.parts)} parça bekliyor`,
    icerik: [
      sekme("ilan"),
      kutu(null, tablo("İlan parçaları", [{ ad: "İlan" }, { ad: "Bakılacak parça", sag: true }, { ad: "Doğrulanan", sag: true }, { ad: "Bekliyor" }], v.listings.map((x) => [[anaBag(x.title, () => ilanPaneli(x.id)), ek(x.owner || "")], sayi(x.waiting), `${sayi(x.verified)} / ${sayi(x.total)}`, gunAn(x.since)]),
        { bos: bos("Kontrol bekleyen parça yok", "İlan sahibi bir parçayı fotoğrafla eşleştirince burada görünür.") }), { duz: true }),
      aciklama("Kural", el("p", null, "Sahibin fotoğrafla eşleştirdiği parçaya bakıp doğrula, ek fotoğraf iste ya da uyumsuz işaretle. Fotoğraf ya da beyan değişirse karar geçerliliğini yitirir ve ilan listeye döner.")),
    ],
  };
}

const gecmisTablosu = (l, bosMetin) => tablo("Kontrol geçmişi", [{ ad: "Kiralama" }, { ad: "Aşama" }, { ad: "Sonuç" }, { ad: "Bulgu ve not" }, { ad: "Kontrol eden" }], l.map((k) => [
  [anaBag(k.title || "Kiralama", () => kontrolPaneli(k.rentalId)), ek("#" + k.rentalId)], k.stageLabel, durumu(k.decision), [sorun(k) || "Sorun yok", k.note ? ek(k.note) : null], [k.by || "Ekip", ek(an(k.at))]]), { bos: bos("Henüz kontrol yapılmadı", bosMetin) });
const gecmis = (v) => ({ alt: `Son ${sayi(v.history.length)} kontrol`, icerik: [sekme("gecmis"), kutu(null, gecmisTablosu(v.history, "Kaydedilen her kontrol, yapan kişi ve zamanıyla burada kalır."), { duz: true })] });

/* =========================== Kontrol penceresi =========================== */
const EVRE = { handover: "Teslimde", during: "Kiralama sırasında", return: "İadede" };
export function kontrolPaneli(id) {
  return panel("Kontrol #" + id, async () => {
    const v = await api.get("/api/crm/inspections/" + id);
    const r = v.rental;
    const son = v.history.find((k) => k.stage === v.stage);
    return { baslik: `${v.stageLabel}: ${r.title}`, icerik: [
      bilgi([["Durum", son ? durumu(son.decision) : durumu(v.blocked ? (r.status === "in_progress" ? "not_ready" : "waiting") : "waiting")], ["Kiralama", `#${r.id}, ${r.statusLabel}`], ["Tarih", aralik(r.start, r.end)], ["Kiracı", r.renter || "—"], ["Eşya sahibi", r.owner || "—"]]),
      el("div", { class: "eylemler" }, dugme("Kiralama kaydını aç", () => kiralamaPaneli(id)), dugme("İlanı aç", () => ilanPaneli(r.listingId))),
      v.listingPhotos.length ? bolum("İlan fotoğrafları", el("div", { class: "gorseller", tabindex: 0, role: "region", "aria-label": "İlan fotoğrafları" }, ...v.listingPhotos.map((g, i) => el("a", { href: "/" + g.full.replace(/^\//, ""), target: "_blank", rel: "noopener", "aria-label": `${i + 1}. fotoğrafı büyük aç` }, el("img", { src: "/" + g.src.replace(/^\//, ""), alt: g.alt || "", width: 132, height: 99, loading: "lazy" }))))) : null,
      bolum("Tarafların kanıt fotoğrafları", v.evidence.length ? bilgi(v.evidence.map((x) => [`${EVRE[x.stage] || x.stage}, ${x.uploader === "owner" ? "eşya sahibi" : "kiracı"}`, `${sayi(x.photos)} fotoğraf, son ${an(x.lastAt)}`])) : el("p", { class: "ikincil" }, "Taraflar henüz fotoğraf yüklemedi."),
        v.evidence.length && r.dispute !== "open" ? el("p", { class: "alan__ipucu" }, "Fotoğrafların kendisi yalnız uyuşmazlık açıkken, dosyasında görünür.") : null),
      v.damageReports.length ? bolum("Hasar bildirimleri", ...v.damageReports.map((h) => el("div", { class: "ileti" }, el("p", { class: "ikincil" }, `${h.by === "owner" ? "Eşya sahibi" : "Kiracı"}, ${an(h.createdAt)}`), el("p", { class: "cok-satir" }, h.description)))) : null,
      v.can.inspect ? kontrolFormu(v, id) : el("p", { class: "not" }, v.blocked || "Kontrolü operasyon ekibi yapar; burada yalnız sonucu görürsün."),
      v.tickets.length ? bolum("Bağlı destek talepleri", el("ul", { class: "liste" }, ...v.tickets.map((t) => el("li", null, `#${t.id} ${t.subject}`)))) : null,
      bolum("Bu kiralamanın kontrol geçmişi", v.history.length ? el("ol", { class: "gecmis" }, ...v.history.map((k) => el("li", null, el("p", null, `${k.stageLabel}: ${DURUM[k.decision][0]}${sorun(k) ? ` (${sorun(k)})` : ""}`), k.note ? el("p", { class: "cok-satir ikincil" }, k.note) : null, el("p", { class: "zaman" }, `${k.by || "Ekip"}, ${an(k.at)}`)))) : el("p", { class: "ikincil" }, "Henüz kontrol yok.")),
    ] };
  });
}

function kontrolFormu(v, id) {
  const satir = (x) => el("fieldset", { class: "kontrol__satir" },
    el("legend", null, x.label, x.kind === "part" ? ek(`${x.mandatory ? "Zorunlu parça" : "Parça"}, ilanda: ${x.listingStatus}`) : null),
    el("div", { class: "kontrol__sec" }, ...v.results.filter((s) => x.kind === "part" || s !== "missing").map((s) => el("label", { class: "kontrol__" + s }, el("input", { type: "radio", name: "k:" + x.key, value: s }), el("span", null, SONUC[s])))));
  const kume = (ad, l) => (l.length ? el("div", { class: "kontrol__kume" }, el("h4", null, ad), ...l.map(satir)) : null);
  const not = el("textarea", { class: "girdi", id: "kontrol-not", rows: 3, maxlength: 500 });
  const hata = el("p", { class: "form__durum", role: "alert" });
  const ozet = el("p", { class: "ikincil", role: "status" });
  const onay = el("button", { class: "dugme dugme--ana", type: "button", onclick: () => kaydet("approved") }, "Kontrolü onayla");
  const ret = el("button", { class: "dugme dugme--tehlike", type: "button", onclick: () => kaydet("rejected") }, "Sorun bildir ve reddet");
  const f = el("form", { class: "kontrol", novalidate: true, onsubmit: (e) => e.preventDefault() },
    kume("Parçalar", v.checklist.filter((x) => x.kind === "part")), kume("Durum", v.checklist.filter((x) => x.kind === "condition")),
    el("div", { class: "eylemler" }, dugme("Boş satırları “Tamam” işaretle", () => { for (const x of v.checklist) if (!sec(x.key)) f.querySelector(`input[name="${CSS.escape("k:" + x.key)}"][value=ok]`).checked = true; say(); })),
    el("div", { class: "alan" }, el("label", { for: "kontrol-not" }, "Not"), not, el("p", { class: "alan__ipucu" }, "Reddederken zorunlu, en az 10 karakter. Yalnız ekip görür.")),
    ozet, hata, el("div", { class: "eylemler" }, onay, ret));
  const sec = (key) => f.querySelector(`input[name="${CSS.escape("k:" + key)}"]:checked`)?.value;
  function say() {
    const l = v.checklist.map((x) => sec(x.key));
    const bosluk = l.filter((x) => !x).length;
    const kotu = l.filter((x) => x === "missing" || x === "damaged").length;
    ozet.textContent = bosluk ? `${sayi(bosluk)} satır işaretlenmedi.` : kotu ? `${sayi(kotu)} satırda sorun var; kontrol onaylanamaz.` : "Bütün satırlar sorunsuz.";
    onay.disabled = Boolean(bosluk || kotu);
    ret.disabled = Boolean(bosluk);
  }
  async function kaydet(decision) {
    hata.textContent = "";
    const note = not.value.trim();
    if (decision === "rejected" && note.length < 10) { hata.textContent = "Ret nedenini en az 10 karakterle yaz."; return not.focus(); }
    onay.disabled = ret.disabled = true;
    try {
      await api.post("/api/crm/inspections/" + id, { stage: v.stage, decision, items: v.checklist.map((x) => ({ key: x.key, result: sec(x.key) })), ...(note ? { note } : {}) });
      bildir(decision === "approved" ? "Kontrol onaylandı." : "Sorun kaydedildi.");
      await panelYenile();
      D.yenile();
    } catch (h) { hata.textContent = h.message; say(); }
  }
  f.addEventListener("change", say);
  say();
  const sorunlu = v.history[0]?.decision === "rejected" && v.history[0].stage === v.stage;
  return bolum(sorunlu ? "Yeniden kontrol et" : "Kontrol listesi", f,
    sorunlu ? el("div", { class: "eylemler" }, dugme("Destek talebi aç", async () => { try { yeniTalep((await api.get("/api/crm/customers/u" + v.rental.renterId)).customer); } catch (h) { bildir(h.message, true); } })) : null);
}
