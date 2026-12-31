/* =====================================================================
   Destek bildirimi şablonu (backend/lib/eposta-sablon.js) · P15
   Düz metin + sade HTML. Dış görsel, bağlantı ve izleme pikseli yok.
   Ziyaretçinin yazdığı her şey HTML'de kaçışlanır; konu satırına girmez.
   ===================================================================== */

const kacis = (m) => String(m).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const tarih = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" });

const zaman = (t) => `${tarih.format(new Date(t))} (Türkiye saati)`;

/** İletişim formundan gelen başvuru. Gönderen giriş yapmamıştır. */
export function destekBildirimi({ kod, konu, baslik, kiralama, ad, eposta, mesaj, tarihIso, sentetik }) {
  return kur({ baslik: "Yeni iletişim mesajı", konuSatiri: `BendeVar başvurusu ${kod}: ${konu}`, mesaj, sentetik, satirlar: [
    ["Başvuru numarası", kod],
    ["Konu", konu],
    ...(baslik ? [["Başlık", baslik]] : []),
    ...(kiralama ? [["Yazdığı kiralama no", `#${kiralama}`]] : []),
    ["Gönderen", ad],
    ["E-posta", eposta],
    ["Tarih", zaman(tarihIso)],
  ],
  uyari: "Gönderenin adresi doğrulanmadı. Kişisel bilgi istemeden ya da paylaşmadan önce kimliğini teyit et.",
  son: "Başvuruyu CRM'de takip et: Müşteri hizmetleri > Mesajlar. Bu ileti otomatik gönderildi." });
}

const ONCELIK = { low: "Düşük", normal: "Normal", high: "Yüksek", urgent: "Acil" };
/** Giriş yapmış kullanıcının destek talebi. Kullanıcının yazdığı başlık konu satırına girmez. */
export function talepBildirimi({ no, konu, oncelik, baslik, kiralama, ad, eposta, mesaj, tarihIso, sentetik }) {
  return kur({ baslik: "Yeni destek talebi", konuSatiri: `${oncelik === "urgent" ? "ACİL: " : ""}BendeVar destek talebi #${no}: ${konu}`, mesaj, sentetik, satirlar: [
    ["Talep numarası", `#${no}`],
    ["Konu", konu],
    ["Başlık", baslik],
    ["Öncelik", ONCELIK[oncelik]],
    ...(kiralama ? [["Kiralama", `#${kiralama}`]] : []),
    ["Gönderen", ad],
    ["E-posta", eposta],
    ["Tarih", zaman(tarihIso)],
  ],
  uyari: "Yanıtı CRM'den yaz: kullanıcı onu sitedeki talebinde görür. Bu iletiye verilen yanıt talebe eklenmez.",
  son: "Talebi CRM'de aç: Müşteri hizmetleri > Destek talepleri. Sonradan eklenen fotoğraf ve yanıtlar yalnız orada görünür. Bu ileti otomatik gönderildi." });
}

function kur({ baslik, konuSatiri, satirlar, mesaj, uyari, son, sentetik }) {
  const test = "SENTETİK TEST: ayrılmış bir test adresiyle yazıldı, gerçek müşteri değil.";

  const text = [
    `BendeVar: ${baslik.charAt(0).toLocaleLowerCase("tr")}${baslik.slice(1)}`,
    ...(sentetik ? ["", test] : []),
    "",
    ...satirlar.map(([a, d]) => `${a}: ${d}`),
    "",
    "Mesaj:",
    mesaj,
    "",
    "--",
    uyari,
    son,
  ].join("\n");

  const p = PARAGRAF;
  const html = kabuk(baslik, `${sentetik ? `<p style="${p}padding:10px 12px;background:#F1ECFA;border-left:4px solid #6B4FBB;">${kacis(test)}</p>\n` : ""}<table cellpadding="0" cellspacing="0" style="margin:0 0 20px;font-size:14px;line-height:1.5;">
${satirlar.map(([a, d]) => `<tr><th align="left" valign="top" style="padding:4px 16px 4px 0;color:#55645B;font-weight:normal;white-space:nowrap;">${a}</th><td style="padding:4px 0;word-break:break-word;">${kacis(d)}</td></tr>`).join("\n")}
</table>
<h2 style="margin:0 0 8px;font-size:16px;">Mesaj</h2>
<div style="margin:0 0 24px;padding:14px 16px;background:#F5F7F5;border-left:4px solid #08783B;font-size:15px;line-height:1.6;white-space:pre-wrap;word-break:break-word;">${kacis(mesaj)}</div>
<p style="${p}color:#55645B;">${kacis(uyari)}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${kacis(son)}</p>`);

  return { subject: `${sentetik ? "[TEST] " : ""}${konuSatiri}`, text, html };
}

const PARAGRAF = "margin:0 0 16px;font-size:14px;line-height:1.5;";

/** Bütün iletilerin ortak çerçevesi. icerik güvenli HTML olmalı. */
function kabuk(baslik, icerik) {
  return `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><title>${kacis(baslik)}</title></head>
<body style="margin:0;padding:24px 12px;background:#F5F7F5;color:#17251C;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid #D5DED8;text-align:left;">
<tr><td style="padding:18px 24px;background:#08783B;color:#FFFFFF;font-size:20px;font-weight:bold;">BendeVar</td></tr>
<tr><td style="padding:24px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${kacis(baslik)}</h1>
${icerik}
</td></tr></table>
</td></tr></table>
</body></html>`;
}

/* ---------- Hesap iletileri (2026-12-23) ----------
   Kayıt formuna yazılan ad iletiye KONMAZ: adres sahibi doğrulanmadığından form, başkasına metin göndermek için kullanılamaz. */

const KOD_METNI = {
  dogrulama: {
    subject: "BendeVar: e-posta adresini doğrula",
    baslik: "E-posta adresini doğrula",
    giris: "BendeVar hesabını etkinleştirmek için bu kodu doğrulama ekranına gir:",
    son: "Bu hesabı sen açmadıysan bu e-postayı yok sayabilirsin.",
  },
  sifirlama: {
    subject: "BendeVar: parola sıfırlama kodu",
    baslik: "Parolanı sıfırla",
    giris: "Yeni parola belirlemek için bu kodu parola sıfırlama ekranına gir:",
    son: "Bu isteği sen yapmadıysan parolan değişmedi; bu e-postayı yok sayabilirsin.",
  },
};

/** amac: "dogrulama" | "sifirlama" */
export function kodIletisi(amac, { kod, dakika }) {
  const m = KOD_METNI[amac];
  const sure = `Kod ${dakika} dakika geçerli ve tek kullanımlık.`;
  const uyari = `Kodu kimseyle paylaşma; BendeVar ekibi senden kod istemez. ${m.son}`;
  return {
    subject: m.subject,
    text: `Merhaba,\n\n${m.giris}\n\n${kod}\n\n${sure}\n\n${uyari}`,
    html: kabuk(m.baslik, `<p style="${PARAGRAF}">Merhaba,</p>
<p style="${PARAGRAF}">${m.giris}</p>
<p style="margin:0 0 16px;padding:16px;background:#F5F7F5;border-left:4px solid #08783B;font-size:32px;font-weight:bold;letter-spacing:8px;">${kod}</p>
<p style="${PARAGRAF}">${sure}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${uyari}</p>`),
  };
}

export function parolaDegisti() {
  const metin = "BendeVar parolan az önce sıfırlandı ve açık oturumların kapatıldı.";
  const son = "Bunu sen yapmadıysan giriş sayfasındaki “sıfırlayabilirsin” bağlantısından hemen yeni bir kod iste ve e-posta hesabının güvenliğini kontrol et.";
  return {
    subject: "BendeVar: parolan değiştirildi",
    text: `Merhaba,\n\n${metin}\n\n${son}`,
    html: kabuk("Parolan değiştirildi", `<p style="${PARAGRAF}">Merhaba,</p>
<p style="${PARAGRAF}">${metin}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${son}</p>`),
  };
}

/** Hesapta yapılan değişikliğin haberi (parola, Google bağlantısı, iki adım). Metinler sabittir, kullanıcı girdisi konmaz. */
export function hesapHaberi({ konu, metin }) {
  const son = "Bunu sen yapmadıysan parolanı hemen sıfırla ve e-posta hesabının güvenliğini kontrol et.";
  return {
    subject: `BendeVar: ${konu}`,
    text: `Merhaba,\n\n${metin}\n\n${son}`,
    html: kabuk(konu.charAt(0).toLocaleUpperCase("tr") + konu.slice(1), `<p style="${PARAGRAF}">Merhaba,</p>
<p style="${PARAGRAF}">${kacis(metin)}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${son}</p>`),
  };
}

/** Site içi bildirimin e-posta kopyası. Mesaj, yorum ya da destek metni konmaz; ayrıntı yalnız giriş yapınca görünür. */
export function bildirimIletisi({ baslik, adres }) {
  const son = "Bu e-postaları Hesabım › Ayarlar › Bildirimler bölümünden kapatabilirsin.";
  return {
    subject: `BendeVar: ${baslik}`,
    text: `${baslik}.\n\nAyrıntıyı görmek için BendeVar hesabına giriş yap:\n${adres}\n\n${son}`,
    html: kabuk(baslik, `<p style="${PARAGRAF}">Ayrıntıyı görmek için BendeVar hesabına giriş yap.</p>
<p style="margin:0 0 20px;"><a href="${kacis(adres)}" style="display:inline-block;padding:12px 18px;background:#08783B;color:#FFFFFF;text-decoration:none;font-weight:bold;">Ayrıntıyı gör</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${kacis(son)}</p>`),
  };
}

export function zatenHesap({ askida }) {
  const metin = askida
    ? "Bu e-posta adresiyle kayıtlı hesap şu an kullanıma kapalı; aynı adresle yeni hesap açılamaz. Yardım için sitedeki İletişim sayfasından bize yazabilirsin."
    : "Bu e-posta adresiyle zaten bir BendeVar hesabın var. Yeni hesap açılmadı; mevcut parolanla giriş yapabilir, unuttuysan giriş sayfasından sıfırlayabilirsin.";
  const son = "Bu kayıt denemesini sen yapmadıysan bir şey yapmana gerek yok.";
  return {
    subject: "BendeVar: bu e-postayla zaten hesabın var",
    text: `Merhaba,\n\n${metin}\n\n${son}`,
    html: kabuk("Bu e-postayla zaten hesabın var", `<p style="${PARAGRAF}">Merhaba, ${metin.charAt(0).toLocaleLowerCase("tr")}${metin.slice(1)}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${son}</p>`),
  };
}

/* ---------- Destek yanıtı (0045) ---------- */

/** Hesabı olan kullanıcıya: yanıt metni konmaz, talep giriş yapınca okunur. */
export function talepYaniti({ no, adres }) {
  const metin = `#${no} numaralı destek talebine BendeVar ekibi yanıt verdi. Yanıtı okumak ve cevap yazmak için talebini aç:`;
  const son = "Bu iletiye verilen cevap talebine eklenmez; cevabını sitede yaz. Bu e-postaları Hesabım › Ayarlar › Bildirimler bölümünden kapatabilirsin.";
  return {
    subject: `BendeVar: #${no} numaralı destek talebine yanıt geldi`,
    text: `Merhaba,\n\n${metin}\n${adres}\n\n${son}`,
    html: kabuk("Destek talebine yanıt geldi", `<p style="${PARAGRAF}">Merhaba,</p>
<p style="${PARAGRAF}">${kacis(metin)}</p>
<p style="margin:0 0 20px;"><a href="${kacis(adres)}" style="display:inline-block;padding:12px 18px;background:#08783B;color:#FFFFFF;text-decoration:none;font-weight:bold;">Yanıtı gör</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${kacis(son)}</p>`),
  };
}

/** İletişim formundan yazan, hesabı olmayan kişiye: yanıtın kendisi gider. */
export function iletisimYaniti({ kod, yanit }) {
  const son = `Bu ileti, ${kod} numaralı başvuruna yanıttır. Bize yazmadıysan yok sayabilirsin. Cevap yazarsan ileti BendeVar destek kutusuna gelir.`;
  return {
    subject: `BendeVar: ${kod} numaralı başvuruna yanıt`,
    text: `Merhaba,\n\n${yanit}\n\n--\n${son}`,
    html: kabuk("Başvuruna yanıt", `<p style="${PARAGRAF}">Merhaba,</p>
<div style="margin:0 0 24px;padding:14px 16px;background:#F5F7F5;border-left:4px solid #08783B;font-size:15px;line-height:1.6;white-space:pre-wrap;word-break:break-word;">${kacis(yanit)}</div>
<p style="margin:0;font-size:13px;line-height:1.5;color:#55645B;">${kacis(son)}</p>`),
  };
}
