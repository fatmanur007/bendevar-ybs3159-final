/* CRM › Ekip ve yetkilendirme (yalnız yönetici): ekip, rol ve erişim, denetim kaydı. */

import { AD, D, api, an, bos, dugme, durum, ek, el, filtre, form, kutu, onayla, panel, panelKapat, sayfalar, sayi, sekmeler, sorgu, tablo } from "./crm-cekirdek.js";

const sekme = (s) => sekmeler("Sistem bölümleri", [["#/sistem/ekip", "Ekip ve yetkiler", "ekip"], ["#/sistem/erisim", "Rol ve erişim", "erisim"], ["#/sistem/denetim", "Denetim kaydı", "denetim"]], s);

export async function sistem({ q, p }) {
  if (p[0] === "denetim") return denetim(q);
  if (p[0] === "erisim") return erisim(q);
  return ekip(await api.get("/api/crm/system"));
}

function ekip(v) {
  const uc = (id, r) => `/api/admin/users/${id}/roles/${r}`;
  const kaldir = (u, r) => onayla({ baslik: `${AD.rol[r]} yetkisi kaldırılsın mı?`, metin: `${u.name}, ${AD.rol[r].toLocaleLowerCase("tr")} işlemlerine erişemez.`, dugme: "Yetkiyi kaldır", tehlike: true, yap: async () => { await api.del(uc(u.id, r)); D.yenile(); return "Yetki kaldırıldı."; } });
  const ver = () => panel("Yetki ver", async () => form({
    aciklama: "Hesabın sitede kayıtlı olması gerekir. Hesap numarası müşteri sayfasındaki “Site hesabı” satırında yazar.",
    alanlar: [{ ad: "id", etiket: "Hesap numarası", inputmode: "numeric", en: 10 }, { ad: "role", etiket: "Yetki", tur: "sec", secenek: Object.entries(AD.rol) }], dugme: "Yetkiyi ver", dogrula: (x) => (/^[1-9][0-9]*$/.test(x.id) ? {} : { id: "Yalnız rakam yaz." }),
    gonder: async (x) => { await api.put(uc(x.id, x.role)); panelKapat(); D.yenile(); return "Yetki verildi."; },
  }));
  return {
    alt: `${v.staff.length} ekip hesabı`,
    icerik: [sekme("ekip"), el("div", { class: "eylemler" }, dugme("Yetki ver", ver, { ana: true, simge: "arti" })),
      kutu(null, tablo("Ekip", [{ ad: "Kişi" }, { ad: "Yetkiler" }, { ad: "Durum" }, { ad: "Son giriş" }, { ad: "İşlem" }], v.staff.map((u) => [[el("strong", null, u.name || "Adsız hesap"), ek("#" + u.id)], u.roles.map((r) => AD.rol[r]).join(", "), durum(u.status, AD.musteriDurum[u.status]), an(u.lastLoginAt),
        u.id === D.oturum.user.id ? "Kendi yetkin değiştirilemez" : el("div", { class: "eylemler" }, ...u.roles.map((r) => dugme("Kaldır: " + AD.rol[r], () => kaldir(u, r))))])), { duz: true })],
  };
}

/* ---------- Rol ve erişim matrisi (P18-F2): sunucunun gerçek kurallarından gelir ---------- */
async function erisim(q) {
  const v = await api.get("/api/crm/access");
  const roller = v.roles;
  const isaret = (izin) => (izin ? durum("ok", "Açık", "iyi") : el("span", { class: "ikincil" }, "Kapalı"));
  const hucre = (l) => roller.map((r) => isaret(l.includes(r.code)));
  const bolumAdi = Object.fromEntries(v.sections.map((b) => [b.code, b.label]));
  const secili = v.sections.some((b) => b.code === q.bolum) ? q.bolum : "";
  const uclar = v.endpoints.filter((u) => !secili || u.module === secili);
  const ozet = v.sections.map((b) => {
    const l = v.endpoints.filter((u) => u.module === b.code);
    return [el("strong", null, b.label), sayi(l.length), ...roller.map((r) => {
      const n = l.filter((u) => u.roles.includes(r.code)).length;
      return n === 0 ? el("span", { class: "ikincil" }, "Yok") : n === l.length ? durum("ok", "Hepsi", "iyi") : `${sayi(n)} / ${sayi(l.length)}`;
    })];
  });
  return {
    alt: `${sayi(v.endpoints.length)} rol korumalı uç, ${roller.length} rol; sunucunun kendi kurallarından üretilir`,
    icerik: [
      sekme("erisim"),
      el("p", { class: "not" }, "Bu tablo elle yazılmadı: sunucu açılırken her ucun rol koruması okunur, menü ve işlem kuralları da oturumun kullandığı tek dosyadan gelir. Kural değişirse tablo da kendiliğinden değişir. Yetki vermek ya da kaldırmak için “Ekip ve yetkiler” sekmesini kullan."),
      kutu("Modüller: menüde kim neyi görür", tablo("Modül erişimi", [{ ad: "Modül" }, ...roller.map((r) => ({ ad: r.label }))], v.modules.map((m) => [el("strong", null, m.label), ...hucre(m.roles)]), { sik: true }),
        { duz: true, alt: "Menüde görünmeyen bir bölümün adresini elle yazmak veri vermez; her uç sunucuda yeniden denetlenir." }),
      kutu("İşlem kuralları", tablo("İşlem kuralları", [{ ad: "İşlem" }, { ad: "Nerede denetlenir" }, ...roller.map((r) => ({ ad: r.label }))], v.capabilities.map((c) => [el("strong", null, c.label), el("span", { class: "ikincil" }, c.where), ...hucre(c.roles)]), { sik: true }),
        { duz: true, alt: "Uç açık olsa bile işleyici bu kuralı ayrıca uygular (örneğin ödemesi alınmış kiralamayı yalnız yönetici iptal eder)." }),
      kutu("Bölüm başına uç sayısı", tablo("Bölüm özeti", [{ ad: "Bölüm" }, { ad: "Uç", sag: true }, ...roller.map((r) => ({ ad: r.label }))], ozet, { sik: true }), { duz: true }),
      filtre("sistem/erisim", q, [{ ad: "bolum", etiket: "Bölüm", hepsi: "Bütün bölümler", secenek: v.sections.map((b) => [b.code, b.label]) }]),
      kutu(`Uçlar: ${sayi(uclar.length)}`, tablo("Uç erişimi", [{ ad: "Uç" }, { ad: "İşlem" }, { ad: "Bölüm" }, ...roller.map((r) => ({ ad: r.label }))],
        uclar.map((u) => [el("code", { class: "ek" }, `${u.method} ${u.path}`), u.action, bolumAdi[u.module] || u.module, ...hucre(u.roles)]), { sik: true, kap: "tablo-kap--dar" }),
        { duz: true, alt: "Girişsiz ya da yalnız giriş isteyen site uçları (ilan arama, kendi kiralamaların) bu listede yer almaz; onlar rol değil hesap sahipliğiyle korunur." }),
    ],
  };
}

const ISLEM = {
  "customer.created": "Müşteri eklendi", "customer.updated": "Müşteri bilgisi değişti", "rental.cancelled_by_staff": "Kiralamayı ekip iptal etti", "rental.inspected": "Eşya kontrolü kaydedildi", "rental.stage_changed": "Kiralamanın durumu değişti", "crm.sync_repaired": "Eksik müşteri kaydı tamamlandı", "crm.sync_failed": "Müşteri kaydı eşlenemedi, yeniden denenecek", "campaign.simulated": "Kampanya simülasyonu çalıştı", "campaign.created": "Kampanya oluşturuldu", "campaign.updated": "Kampanya değişti", "season.updated": "Mevsim kampanyası değişti",
  "listing.equipment_declared": "Parça fotoğrafı eşleştirildi", "listing.equipment_reviewed": "Parça fotoğrafı için karar verildi",
  "staff_note.added": "Ekip notu eklendi", "user.suspended": "Hesap askıya alındı", "user.reinstated": "Askı kaldırıldı", "role.grant": "Yetki verildi", "role.revoke": "Yetki geri alındı", "listing.approved": "İlan onaylandı", "listing.rejected": "İlan reddedildi", "listing.changes_requested": "İlan için düzeltme istendi", "listing.pending_review": "İlan onaya gönderildi", "listing.suspended": "İlan askıya alındı", "listing.reinstated": "İlan yeniden yayında",
  "dispute.photos_viewed": "Uyuşmazlık fotoğraflarına bakıldı", "dispute.proposed": "Çözüm önerisi yöneticiye gönderildi", "dispute.returned": "Dosya operasyona geri gönderildi", "dispute.decided": "Uyuşmazlık karara bağlandı", "support.updated": "Destek talebi güncellendi", "support.reopened": "Talep yeniden açıldı", "contact.read": "Mesaj okundu", "contact.unread": "Mesaj okunmadı yapıldı", "contact.assigned": "Mesaja sorumlu atandı", "contact.status_changed": "Mesaj durumu değişti", "contact.received": "İletişim mesajı geldi", "support.assigned": "Talebe sorumlu atandı", "contact.replied": "İletişim mesajına yanıt yazıldı", "contact.priority_changed": "Mesajın önceliği değişti", "task.assigned": "Görev sorumlusu değişti",
  "auth.login": "Giriş yapıldı", "auth.logout": "Çıkış yapıldı", "auth.login_failed": "Başarısız giriş",
};
const HEDEF = { user: "Hesap", crm_customer: "Müşteri", listing: "İlan", rental: "Kiralama", campaign: "Kampanya", payment: "Ödeme", refund: "İade", payout: "Hak ediş", report: "Şikâyet", support_ticket: "Destek talebi", contact_message: "İletişim mesajı", listing_report: "İlan bildirimi", review: "Değerlendirme", conversation: "Konuşma", message: "Mesaj", address: "Adres", session: "Oturum" };
async function denetim(q) {
  const yol = "sistem/denetim";
  const v = await api.get("/api/admin/audit-events" + sorgu({ targetType: q.targetType, action: q.action, page: q.page }));
  const ayr = (m) => (m ? Object.entries(m).map(([k, x]) => `${k}: ${typeof x === "object" ? JSON.stringify(x) : x}`).join(", ") : "—");
  return { alt: `${sayi(v.total)} kayıt`, icerik: [sekme("denetim"), filtre(yol, q, [{ ad: "targetType", etiket: "Hedef", secenek: v.targetTypes.map((t) => [t, HEDEF[t] || t]) }, { ad: "action", etiket: "İşlem", secenek: Object.entries(ISLEM) }]),
    kutu(null, [tablo("Denetim kaydı", [{ ad: "İşlem" }, { ad: "Kim" }, { ad: "Hedef" }, { ad: "Ayrıntı" }, { ad: "Zaman" }], v.events.map((e) => [[el("strong", null, ISLEM[e.action] || e.action), ek(e.action)], e.actor, e.targetType ? `${HEDEF[e.targetType] || e.targetType}${e.targetId ? " #" + e.targetId : ""}` : "—", ek(ayr(e.metadata)), an(e.createdAt)]), { sik: true, bos: bos("Bu filtreyle kayıt yok") }), sayfalar(v, yol, q)], { duz: true })] };
}
