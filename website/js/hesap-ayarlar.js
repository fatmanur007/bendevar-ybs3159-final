/* =====================================================================
   BendeVar 2.0 — Hesabım › Ayarlar (hesap-ayarlar.js) · A02
   ---------------------------------------------------------------------
   Tasarım: onaylanan "Ayarlar Önizleme v2". Adresler: #ayarlar ve #ayarlar/<kategori>.
   Bölüm gezintisini js/hesap.js yapar; Ayarlar açılınca BVAyarlar.git(kategori, odakla) çağrılır.
   Veri: /api/me/settings, /password, /blocks, /addresses, /sessions, /security,
   /summary, /closure-check, /export, /google/*, /two-factor/*. Çerez: BVCerez. Görünüm: BVTema. QR kod: BVQr (js/qr.js).
   - Sunucudan ya da kişiden gelen her metin e() ile kaçırılır; HTML'e ham veri konmaz.
   - Sitede açık olmayan özellik "Kullanılamıyor" yazar; çalışıyormuş gibi davranmaz.
   - Anahtarlar sırayla kaydedilir: hızlı değişiklikte son seçim geçerlidir, hata olursa sunucudaki değere döner.
   ===================================================================== */
(function () {
  "use strict";
  const kok = document.querySelector("[data-ay]"), BV = window.BV;
  if (!kok || !BV) return;
  const azalt = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- İkonlar (Lucide, ISC) ---------- */
  const I = {
    kalkan: '<path d="M20 13c0 5-3.500 7.500-7.660 8.950a1 1 0 0 1-.670-.010C7.500 20.500 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.500-1.200 6.240-2.720a1.170 1.170 0 0 1 1.520 0C14.510 3.810 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    zil: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .740-1.673C19.410 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    parmak: '<path d="M12 10a2 2 0 0 0-2 2c0 1.020-.100 2.510-.260 4"/><path d="M14 13.120c0 2.380 0 6.380-1 8.880"/><path d="M17.290 21.020c.120-.600.430-2.300.500-3.020"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.010"/><path d="M21.800 16c.200-2 .131-5.354 0-6"/><path d="M5 19.500C5.500 18 6 15 6 12a6 6 0 0 1 .340-2"/><path d="M8.650 22c.210-.660.450-1.320.570-2"/><path d="M9 6.800a6 6 0 0 1 9 5.200v2"/>',
    konum: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    ayar: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    cuzdan: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    disli: '<path d="M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    ok: '<path d="M5 12h14M12 5l7 7-7 7"/>', geri: '<path d="M19 12H5M12 19l-7-7 7-7"/>', cengel: '<path d="m9 18 6-6-6-6"/>', tik: '<path d="M20 6 9 17l-5-5"/>', arti: '<path d="M5 12h14M12 5v14"/>',
    uyari: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.010"/>', bilgi: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.010"/>',
    goz: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.750 10.750 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.750 10.750 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    gozkapa: '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.490"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.750 10.750 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.750 10.750 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    ekran: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>', telefon: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.010"/>',
    kilit: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>', kisi: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>', carpi: '<path d="M18 6 6 18M6 6l12 12"/>',
  };
  const ik = (a, s) => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"' + (s ? ' class="' + s + '"' : "") + ">" + I[a] + "</svg>";
  const e = (t) => String(t === null || t === undefined ? "" : t).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

  const K = [
    { id: "guvenlik", ad: "Giriş ve güvenlik", ikon: "kalkan", not: "Hesabın her zaman güvende olsun." },
    { id: "bildirim", ad: "Bildirim tercihleri", ikon: "zil", not: "Senin için önemli gelişmelerden haberdar ol." },
    { id: "gizlilik", ad: "Gizlilik ve paylaşım", ikon: "parmak", not: "Bilgilerin üzerinde kontrol sahibi ol." },
    { id: "adresler", ad: "Özel adreslerim", ikon: "konum", not: "Teslim alma noktalarını kolayca yönet." },
    { id: "genel", ad: "Genel tercihler", ikon: "ayar", not: "BendeVar'ı kendi tarzına uyarla." },
    { id: "odeme", ad: "Ödeme ayarları", ikon: "cuzdan", not: "Ödeme tercihlerini tek yerden yönet." },
    { id: "hesap", ad: "Hesap yönetimi", ikon: "disli", not: "Hesap durumunu ve kişisel verilerini yönet." },
  ];
  /** Açık kategorinin sunucudan gelen verisi. Kategori her açılışta yeniden okur. */
  let V = {};

  /* ---------- Parçalar ---------- */
  /** Bilgi satırı. icerik verilirse sağdaki bağlantı satırın altındaki alanı açar. deger: e() ile kaçırılmış ya da sabit metin. */
  function satir(o) {
    const no = "ay-a-" + o.id;
    let sag = o.sag || "";
    if (o.icerik) sag = '<button class="ay-bag' + (o.tehlike ? " ay-bag--tehlike" : "") + '" type="button" data-ac="' + o.id + '" data-ad="' + e(o.eylem) + '" aria-expanded="false" aria-controls="' + no + '" aria-label="' + e(o.ad + ": " + o.eylem) + '">' + e(o.eylem) + "</button>" + sag;
    return '<div class="ay-satir' + (o.sinif ? " " + o.sinif : "") + '" data-satir="' + o.id + '"><div class="ay-satir__ust"><div><h3>' + e(o.ad) + '</h3><p class="ay-satir__deger" data-deger>' + o.deger + "</p></div>" +
      (o.sagHam || '<div class="ay-bagler">' + sag + "</div>") + "</div>" +
      (o.icerik ? '<div class="ay-acilir" id="' + no + '" hidden><div><div class="ay-ic" data-ic>' + o.icerik + "</div></div></div>" : "") + '<p class="ay-durum" data-durum role="status"></p></div>';
  }
  const alan = (ad, etiket, o = {}) => '<div class="ay-alan"><label for="ay-' + (o.on || "") + ad + '">' + etiket + (o.istege && !o.ipucu ? " <small>(isteğe bağlı)</small>" : "") + '</label><div class="ay-kutu"><input id="ay-' + (o.on || "") + ad + '" name="' + ad + '" type="' + (o.tur || "text") + '" value="' + e(o.deger || "") + '" autocomplete="' + (o.oto || "off") + '"' + (o.sinir ? ' maxlength="' + o.sinir + '"' : "") + (o.rakam ? ' inputmode="numeric"' : "") + (o.istege ? "" : ' aria-required="true"') + (o.ipucu ? ' placeholder="' + o.ipucu + '"' : "") + ">" +
    (o.tur === "password" ? '<button class="ay-goz" type="button" data-goz aria-pressed="false" aria-label="Parolayı göster">' + ik("goz") + "</button>" : "") + '</div><p class="ay-hata" data-hata="' + ad + '" id="ay-h-' + (o.on || "") + ad + '" hidden></p>' + (o.ek || "") + "</div>";
  const dugmeler = (ad, o = {}) => '<div class="ay-dugmeler"><button class="ay-dugme' + (o.sinif ? " " + o.sinif : "") + '" type="submit">' + ad + '</button><button class="ay-bag" type="button" data-vazgec>Vazgeç</button></div>';
  const sabit = (t, iyi) => '<span class="ay-sabit' + (iyi ? " ay-sabit--iyi" : "") + '">' + (iyi ? ik("tik") : "") + t + "</span>";
  const madde = (liste) => '<ul class="ay-maddeler">' + liste.map((m) => '<li class="' + (m[2] || "") + '">' + ik(m[0]) + "<span>" + m[1] + "</span></li>").join("") + "</ul>";
  const iskelet = (n) => '<div aria-hidden="true">' + '<div class="ay-iskelet"><i></i><i></i></div>'.repeat(n) + '</div><p class="v2-gizli" role="status">Yükleniyor</p>';
  const sayfa = (ic) => '<div class="ay-sayfa">' + ic + "</div>";
  const duzen = (sol, yanBaslik, yan) => '<div class="ay-duzen"><div>' + sol + '</div><aside class="ay-yan"><h3>' + yanBaslik + "</h3>" + yan.map((p) => "<p>" + p.replace(/e-posta\p{L}*/giu, '<span class="ay-tek">$&</span>') + "</p>").join("") + "</aside></div>";
  const secim = (ad, liste, secili) => '<fieldset class="ay-secim"><legend class="v2-gizli">' + ad[1] + "</legend>" + liste.map((x) => '<label><input type="radio" name="' + ad[0] + '" value="' + x[0] + '"' + (x[0] === secili ? " checked" : "") + "><span><b>" + x[1] + "</b><span>" + x[2] + "</span></span></label>").join("") + "</fieldset>";
  const acilamadi = (metin, ozellik) => '<div class="ay-bos ay-bos--kucuk ay-bos--hata"><p class="ay-durum ay-durum--hata" role="alert">' + ik("uyari") + "<span>" + e(metin) + '</span></p><button class="ay-bag" type="button" ' + ozellik + ">Yeniden dene</button></div>";
  /** Parola isteyen kısa form. Parolası olmayan (Google ile açılmış) hesap nereden parola belirleyeceğini görür. */
  const parolaIste = (is, dugme, aciklama, o = {}) => '<p class="ay-aciklama">' + aciklama + '</p><form class="ay-form" data-form="' + is + '" novalidate><input type="text" name="username" autocomplete="username" value="' + e(V.eposta) + '" hidden>' +
    alan("password", "Parolan", { on: is + "-", tur: "password", oto: "current-password", sinir: 128 }) + (o.kod ? alan("code", "Doğrulama kodu ya da kurtarma kodu", { on: is + "-", oto: "one-time-code", sinir: 40 }) : "") + dugmeler(dugme, o) +
    '<p class="ay-aciklama">Google ile giriyorsan parolan olmayabilir. <a class="ay-bag" href="sifre.html">Şifremi unuttum</a> sayfasında e-postana gelen kodla bir parola belirle, sonra yeniden giriş yap.</p></form>';

  const MOD = { renter: "Kiralayan görünümü", owner: "Eşya sahibi görünümü" };
  const CEREZ = { zorunlu: "Yalnızca zorunlu çerezler", tercih: "Zorunlu ve kolaylık çerezleri" };
  const cerezOku = () => (/(?:^|; )bv_cerez=(tercih|zorunlu)(?:;|$)/.exec(document.cookie) || [])[1] || null;
  const cerezYaz = () => CEREZ[cerezOku()] || "Henüz seçim yapmadın; yalnızca zorunlu çerezler kullanılıyor";
  const KAPALI = "Bu sitede henüz açık değil";
  const yokSag = () => sabit("Kullanılamıyor");
  const ayYil = (t) => new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date(t));
  const saatli = (t) => BV.gun(t, true) + " " + new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(new Date(t)).replace(":", ".");

  /* ---------- Adresler ---------- */
  const YENI = { district: "Bandırma", city: "Balıkesir" }; // ilan sihirbazıyla aynı başlangıç değerleri (kirala.html)
  const adresYaz = (a) => e([a.line1, a.line2, a.neighborhood, a.district, a.city].filter(Boolean).join(", "));
  const adresForm = (a, on, ad) => '<form class="ay-form ay-form--genis" data-form="adres" data-no="' + (a.id || "") + '" novalidate>' + alan("label", "Adres adı", { on: on, deger: a.label, sinir: 40 }) + alan("line1", "Adres satırı", { on: on, deger: a.line1, sinir: 200 }) + alan("line2", "Daire, kat, tarif", { on: on, deger: a.line2, sinir: 200, istege: true }) +
    '<div class="ay-ikili">' + alan("neighborhood", "Mahalle", { on: on, deger: a.neighborhood, sinir: 80 }) + alan("district", "İlçe", { on: on, deger: a.district, sinir: 80 }) + alan("city", "İl", { on: on, deger: a.city, sinir: 80 }) + alan("postalCode", "Posta kodu", { on: on, deger: a.postalCode, sinir: 5, rakam: true, istege: true, ipucu: "İsteğe bağlı" }) + "</div>" + dugmeler(ad) + "</form>";
  function adresler() {
    if (!V.adres.length) return sayfa('<div class="ay-bos" data-satir="yeni"><span class="ay-ikon">' + ik("konum") + '</span><h3 tabindex="-1">Kayıtlı adresin yok</h3><p>Eşyanı kapından teslim ediyorsan adresini ekle. İlan verirken tek dokunuşla seçersin.</p><button class="ay-dugme" type="button" data-ilk-adres>Adres ekle</button><p class="ay-durum" data-durum role="status"></p></div>');
    return sayfa(V.adres.map((a) => satir({ id: "adres" + a.id, sinif: "ay-adres", ad: a.label, deger: adresYaz(a), eylem: "Düzenle", icerik: adresForm(a, "d" + a.id + "-", "Adresi kaydet"),
      sag: '<button class="ay-bag ay-bag--tehlike" type="button" data-adres-sil="' + a.id + '" aria-label="' + e(a.label) + ' adresini sil">Sil</button>' })).join("") +
      (V.adres.length < 10 ? '<div class="ay-alt-eylem" data-satir="yeni"><button class="ay-dugme ay-dugme--cizgi" type="button" data-ac="yeni" data-ad="Adres ekle" aria-expanded="false" aria-controls="ay-a-yeni">' + ik("arti") + 'Adres ekle</button><div class="ay-acilir" id="ay-a-yeni" hidden><div><div class="ay-ic">' + adresForm(YENI, "y-", "Adresi ekle") + "</div></div></div></div>"
        : '<div class="ay-alt-eylem"><p class="ay-aciklama">En fazla 10 adres kaydedebilirsin. Yeni adres için önce birini sil.</p></div>'));
  }

  /* ---------- Engellenenler ve oturumlar ---------- */
  const engeller = () => !V.engel.length ? '<div class="ay-bos ay-bos--kucuk"><h3 tabindex="-1">Engellediğin kimse yok</h3><p>Birini mesaj penceresinden engelleyebilirsin.</p></div>'
    : '<ul class="ay-liste">' + V.engel.map((k) => '<li><span class="ay-yuz">' + ik("kisi") + "</span><span><b>" + e(k.name) + "</b><small>" + BV.gun(k.createdAt) + ' tarihinde engelledin</small></span><button class="ay-bag" type="button" data-engel="' + k.id + '" aria-label="' + e(k.name) + ' adlı kişinin engelini kaldır">Engeli kaldır</button></li>').join("") + "</ul>";
  const engelOzeti = () => (V.engel.length ? V.engel.length + " kişi" : "Kimse yok");
  const cihazAdi = (c) => (c.device.system === "iPad" ? "iPad" : { phone: "Telefon", computer: "Bilgisayar" }[c.device.kind] || "Tanınmayan cihaz");
  const cihazlar = () => '<ul class="ay-liste">' + V.oturum.map((c) => {
    const ad = c.current ? { Telefon: "Bu telefon", Bilgisayar: "Bu bilgisayar", iPad: "Bu iPad" }[cihazAdi(c)] || "Bu cihaz" : cihazAdi(c);
    const bilgi = ([c.device.browser, c.device.system].filter(Boolean).join(", ") || "Tarayıcı bilgisi yok") + ". " + (c.current ? "Şu an açık" : "Son görülme " + saatli(c.lastSeenAt));
    return '<li><span class="ay-yuz">' + ik(c.device.kind === "phone" ? "telefon" : "ekran") + "</span><span><b>" + ad + "</b><small>" + e(bilgi) + "</small></span>" + (c.current ? sabit("Bu cihaz", true) : '<button class="ay-bag" type="button" data-cihaz="' + c.id + '" aria-label="' + e(ad + ", " + bilgi) + ': oturumu kapat">Oturumu kapat</button>') + "</li>";
  }).join("") + "</ul>";
  const oturumOzeti = () => (V.oturum.length === 1 ? "Yalnızca bu cihaz" : V.oturum.length + " cihaz");

  /* ---------- Görünüm kartları ---------- */
  const minik = (z, k, c, y, ye) => '<rect width="150" height="94" fill="' + z + '"/><rect width="150" height="15" fill="' + k + '"/><rect x="9" y="5" width="22" height="5" rx="2.500" fill="' + ye + '"/><rect x="112" y="5" width="29" height="5" rx="2.500" fill="' + c + '"/><rect x="9" y="25" width="56" height="7" rx="3.500" fill="' + y + '"/>' + [9, 55, 101].map((x) => '<rect x="' + x + '" y="42" width="40" height="42" rx="6" fill="' + k + '" stroke="' + c + '"/><rect x="' + (x + 6) + '" y="48" width="11" height="11" rx="3.500" fill="' + ye + '"/><rect x="' + (x + 6) + '" y="66" width="26" height="4" rx="2" fill="' + y + '"/><rect x="' + (x + 6) + '" y="74" width="18" height="3" rx="1.500" fill="' + c + '"/>').join("");
  const acikM = minik("#F5F7F5", "#FFFFFF", "#D5DED8", "#17251C", "#08783B"), koyuM = minik("#111814", "#1A231D", "#3A4A40", "#EDF3EE", "#35C274");
  const temaKart = (d, ad, not, ic) => '<label><input type="radio" name="ay-tema" value="' + d + '"><svg class="ay-minik" viewBox="0 0 150 94" aria-hidden="true" focusable="false"><defs><clipPath id="ay-y-' + d + '"><path d="M88 0h62v94H62z"/></clipPath></defs>' + ic + "</svg><b>" + ad + '</b><small data-tema-not="' + d + '">' + not + "</small></label>";

  /* ---------- Google ve iki adım satırları ---------- */
  function googleSatiri() {
    const g = V.guvenlik.google, o = { id: "google", ad: "Google hesabı" };
    if (g.linked) return satir({ ...o, deger: e(g.emailHint) + " bağlı", eylem: "Kaldır", tehlike: true, icerik: parolaIste("googleKaldir", "Bağlantıyı kaldır", "Kaldırınca bu hesaba Google ile girilemez; e-postan ve parolanla girersin. İstediğinde yeniden bağlarsın.", { sinif: "ay-dugme--tehlike" }) });
    if (!g.available) return satir({ ...o, deger: KAPALI, sag: yokSag() });
    return satir({ ...o, deger: g.disabled ? "Bağlantı kaldırıldı, Google ile giriş kapalı" : "Bağlı değil", eylem: "Bağla", icerik: parolaIste("googleBagla", "Google ile devam et", "Bağlayınca parolanı yazmadan girersin. Google'ın sayfasına gidip buraya dönersin.", { sinif: "ay-dugme--cizgi" }) });
  }
  function ikiSatiri() {
    const t = V.guvenlik.twoFactor, o = { id: "iki", ad: "İki adımlı doğrulama" };
    if (t.enabled) return satir({ ...o, deger: "Açık. " + t.recoveryCodesLeft + " kurtarma kodun kaldı", eylem: "Kapat", tehlike: true, icerik: parolaIste("ikiKapat", "İki adımlı doğrulamayı kapat", "Kapatınca girişte yalnızca parolan sorulur.", { sinif: "ay-dugme--tehlike", kod: true }) });
    if (!t.available) return satir({ ...o, deger: KAPALI, sag: yokSag() });
    return satir({ ...o, deger: "Kapalı", eylem: "Kur", icerik: parolaIste("ikiKur", "Kurulumu başlat", "Girişte parolana ek olarak telefonundaki doğrulama uygulamasının kodu istenir.") });
  }

  const kontrol = () => {
    const k = V.kapatma, s = (n, var_, yok) => (n ? ["uyari", "<b>" + n + " " + var_ + "</b>", "engel"] : ["tik", yok]);
    return madde([s(k.activeRentals, "süren kiralaman var.", "Süren kiralaman yok."), s(k.pendingRequests, "bekleyen kiralama talebin var.", "Bekleyen kiralama talebin yok."), s(k.openDisputes, "açık anlaşmazlığın var.", "Açık anlaşmazlığın yok."), s(k.openDamageReports, "sonuçlanmamış hasar kaydın var.", "Sonuçlanmamış hasar kaydın yok."),
      s(k.unsettledPayments, "sonuçlanmamış ödeme ya da depozito kaydın var.", "Sonuçlanmamış ödeme ya da depoziton yok."), ["bilgi", "Bu işlem siteden kendiliğinden yapılmıyor. Talebini iletişim formundan “Hesap ve veriler” konusuyla gönderirsin; destek ekibi değerlendirir.", "kapali"]]) +
      '<div class="ay-dugmeler"><a class="ay-dugme ay-dugme--cizgi" href="iletisim.html">İletişim formunu aç</a></div>';
  };

  /* ---------- Kategoriler: al() veriyi okur, ciz() çizer ---------- */
  const ayarAl = async () => { await Promise.allSettled(Object.values(kuyruk).map((x) => x.is)); V.ayar = (await BV.get("/api/me/settings")).settings; };
  const epostaAl = async () => { const o = await BV.oturum(); if (!o) throw new Error("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene."); if (!o.authenticated) throw Object.assign(new Error("Oturumun kapandı. Yeniden giriş yap."), { status: 401 }); V.eposta = o.user.email; V.dogrulandi = o.user.emailVerified; };
  const al = {
    guvenlik: () => Promise.all([epostaAl(), BV.get("/api/me/security").then((r) => { V.guvenlik = r; }), oturumAl()]),
    bildirim: ayarAl,
    gizlilik: () => Promise.all([ayarAl(), engelAl()]),
    adresler: () => adresAl(),
    genel: ayarAl,
    odeme: null,
    hesap: () => Promise.all([epostaAl(), BV.get("/api/me/summary").then((r) => { V.ozet = r; }), BV.get("/api/me/closure-check").then((r) => { V.kapatma = r; })]),
  };
  async function oturumAl() { V.oturum = (await BV.get("/api/me/sessions")).sessions; }
  async function engelAl() { V.engel = (await BV.get("/api/me/blocks")).blocks; }
  async function adresAl() { const r = await BV.get("/api/me/addresses"); V.adres = r.addresses; V.adresIlan = r.usedByListings || []; }

  const C = {
    guvenlik: () => duzen(sayfa(
      satir({ id: "parola", ad: "Parola", deger: "Yalnızca sen bilirsin; kimse senden istemez", eylem: "Güncelle", icerik: '<form class="ay-form" data-form="parola" novalidate><input type="text" name="username" autocomplete="username" value="' + e(V.eposta) + '" hidden>' + alan("currentPassword", "Mevcut parolan", { tur: "password", oto: "current-password", sinir: 128 }) +
        alan("newPassword", "Yeni parola", { tur: "password", oto: "new-password", sinir: 128, ek: '<ul class="ay-kural" data-kurallar><li>' + ik("tik") + "En az 12 karakter</li><li>" + ik("tik") + "En az 1 rakam</li><li>" + ik("tik") + "En az 1 büyük harf</li></ul>" }) + dugmeler("Parolayı değiştir") + "</form>" }) +
      satir({ id: "eposta", ad: "E-posta ile giriş", deger: e(V.eposta), sag: V.dogrulandi ? sabit("Doğrulandı", true) : sabit("Doğrulanmadı") }) + googleSatiri() + ikiSatiri() +
      satir({ id: "oturum", ad: "Aktif oturumlar", deger: oturumOzeti(), eylem: "Yönet", icerik: '<div data-liste="cihaz">' + cihazlar() + "</div>" }) +
      satir({ id: "cikis", ad: "Diğer cihazlardan çıkış", deger: "Bu cihaz dışındaki oturumlar kapanır", eylem: "Yönet", icerik: '<p class="ay-aciklama">Tanımadığın bir oturum varsa bunu kullan, ardından parolanı değiştir.</p><button class="ay-dugme ay-dugme--cizgi" type="button" data-hepsi>Diğer cihazlardan çık</button>' })),
      "Parolanı değiştirdiğinde", ["Diğer cihazlardaki bütün oturumların kapanır, bu cihazda açık kalırsın.", "BendeVar senden e-posta ya da mesajla parola istemez.", "Oturum listesindeki cihaz bilgisi, tarayıcının girişte bildirdiği bilgidir. Konumun tutulmaz."]),

    bildirim: () => {
      const s = (id, ad, not) => satir({ id: "b-" + id, ad: ad, deger: not, sagHam: '<label class="ay-anahtar"><input type="checkbox" role="switch" data-anahtar="' + id + '" aria-label="' + ad + '"' + (V.ayar[id] ? " checked" : "") + "><span></span></label>" });
      return duzen(sayfa(s("notifyRentalEmail", "Kiralama talepleri ve durum değişiklikleri", "Yeni talep, onay, ret ve iptaller") + s("notifyMessageEmail", "Yeni mesajlar", "Biri sana yazdığında") + s("notifyReminderEmail", "Teslim ve iade hatırlatmaları", "Buluşma günü yaklaşırken") + s("marketingEmail", "Kampanya ve yenilikler", "İznini istediğin an geri alabilirsin; izin geçmişin kayıt altında tutulur")),
        "E-posta bildirimleri", ["Bu tercihler e-posta içindir. Site içi bildirimlerin Bildirimler sekmesinde görünmeye devam eder.", "E-postalar yalnızca doğrulanmış adrese gider ve mesajının içeriğini taşımaz."].concat(V.ayar.emailDelivery === "dev_mailbox" ? ["Site deneme sürümünde: bildirimler şu an gerçek adreslere gönderilmiyor."] : []));
    },

    gizlilik: () => duzen(sayfa(
      satir({ id: "engel", ad: "Engellenen kullanıcılar", deger: engelOzeti(), eylem: "Yönet", icerik: '<div data-liste="engel">' + engeller() + "</div>" }) +
      satir({ id: "cerez", ad: "Çerez tercihleri", deger: cerezYaz(), eylem: "Düzenle", icerik: '<form class="ay-form" data-form="cerez">' + secim(["cerez", "Çerez tercihi"], [["zorunlu", "Yalnızca zorunlu", "Oturumun, bu tercihin, favorilerin, ilan taslağın ve görünümün."], ["tercih", "Zorunlu ve kolaylık", "Konumun, sıralaman, son aramaların ve baktığın ilanlar da hatırlanır."]], cerezOku() || "zorunlu") + dugmeler("Seçimimi kaydet") + "</form>" }) +
      satir({ id: "profil", ad: "Profil görünürlüğü", deger: "İlanlarına bakanlar yalnızca temel bilgilerini görür", eylem: "Görüntüle", icerik: madde([["goz", "<b>Görünür:</b> ilk adın, fotoğrafın, hakkında yazın, semtin, üyelik ayın, seviyen, kiralama sayın ve değerlendirmelerin."], ["gozkapa", "<b>Görünmez:</b> e-posta adresin ve özel adreslerin.", "kapali"], ["kilit", "Bu kural herkes için aynıdır; kişiye göre değiştirilemez.", "kapali"]]) }) +
      satir({ id: "paylasim", ad: "Adres paylaşımı", deger: "Yalnızca kesinleşen kiralamada, o kiracıyla ve kiralama sürerken", sag: sabit(ik("kilit") + "Sabit kural") }) +
      satir({ id: "izin", ad: "Kampanya e-postası izni", deger: V.ayar.marketingEmail ? "Açık" : "Kapalı", sag: '<a class="ay-bag" href="#ayarlar/bildirim" aria-label="Kampanya e-postası iznini yönet">Yönet</a>' })),
      "Birini engellediğinde", ["O kişi sana mesaj yazamaz ve yeni kiralama talebi gönderemez.", "Engeli kaldırınca yazışmanız yeniden açılır."]),

    adresler: () => duzen('<div data-liste="adres">' + adresler() + "</div>", "Adreslerini yalnızca sen görürsün", ["İlanlarında semt adı ve yaklaşık konum yer alır.", "Açık adresin, kesinleşen kiralamada yalnızca o kiracıyla ve yalnızca kiralama sürerken paylaşılır."]),

    genel: () => duzen(sayfa(
      '<div class="ay-satir" data-satir="tema"><div class="ay-satir__ust"><div><h3 id="ay-tema-b">Görünüm</h3><p class="ay-satir__deger">Seçimin bu tarayıcıda saklanır</p></div></div><fieldset class="ay-tema" aria-labelledby="ay-tema-b">' +
        temaKart("sistem", "Sistem", "Cihazını izler", acikM + '<g clip-path="url(#ay-y-sistem)">' + koyuM + "</g>") + temaKart("acik", "Açık", "Her zaman açık", acikM) + temaKart("koyu", "Koyu", "Her zaman koyu", koyuM) + "</fieldset></div>" +
      satir({ id: "mod", ad: "Hesabım açıldığında", deger: MOD[V.ayar.defaultMode], eylem: "Düzenle", icerik: '<form class="ay-form" data-form="mod">' + secim(["mod", "Hesabım açıldığında gösterilecek görünüm"], [["renter", MOD.renter, "Favorilerin ve kiralama taleplerin."], ["owner", MOD.owner, "İlanların, gelen talepler ve kazançların."]], V.ayar.defaultMode) + dugmeler("Kaydet") + "</form>" })),
      "Sistem görünümü", ["Cihazın koyuya geçince BendeVar da geçer. Cihazın açık temadaysa Sistem ile Açık aynı görünür."]),

    odeme: () => '<div class="ay-not" role="note">' + ik("bilgi") + "<p><b>Çevrim içi ödeme deneme modunda.</b> Gerçek para hareketi olmaz; kart ya da banka hesabı eklenemez.</p></div>" + duzen(sayfa(
      satir({ id: "yontem", ad: "Ödeme yöntemi", deger: "Kayıtlı kart yok. Kart bilgisi saklanmıyor.", sag: yokSag() }) +
      satir({ id: "alma", ad: "Ödeme alma", deger: "Banka hesabı bağlanamıyor. Kazançların deneme kaydı olarak görünür.", sag: yokSag() }) +
      satir({ id: "gecmis", ad: "Ödeme geçmişi", deger: "Bütün kayıtların Ödeme geçmişi sekmesinde", sag: '<a class="ay-bag" href="#odemeler" aria-label="Ödeme geçmişi sekmesini aç">Görüntüle</a>' })),
      "Depozito", ["Depozito kazanç ya da ücret değildir. Kiralama özetinde ayrı satırda görünür."]),

    hesap: () => duzen(sayfa(
      satir({ id: "durum", ad: "Hesap durumu", deger: "Üyelik başlangıcı: " + ayYil(V.ozet.memberSince), sag: sabit("Aktif", true) }) +
      satir({ id: "kvkk", ad: "Kişisel veri talebi", deger: "Bilgi alma, düzeltme ya da silme", eylem: "Yönet", icerik: '<p class="ay-aciklama">Talebini iletişim formundan “Hesap ve veriler” konusunu seçerek gönderirsin.</p><a class="ay-dugme ay-dugme--cizgi" href="iletisim.html">İletişim formunu aç</a>' }) +
      satir({ id: "indir", ad: "Verilerimi indir", deger: "Profilin, ilanların, kiralamaların ve yazdığın mesajlar", eylem: "Hazırla", icerik: parolaIste("indir", "Kopyamı indir", "Kendi verilerin tek dosyada (JSON) iner. Başkalarının adı, adresi ve sana yazdıkları dosyada yer almaz. Bu dosya kişisel veri talebinin yerine geçmez.", { sinif: "ay-dugme--cizgi" }) })) +
      '<section class="ay-kritik" aria-labelledby="ay-kritik-b"><h3 id="ay-kritik-b">Hesabını kapatma</h3>' + sayfa(
        satir({ id: "dondur", ad: "Hesabı devre dışı bırak", deger: "Siteden yapılamıyor, talebini destek ekibi değerlendirir", eylem: "İncele", tehlike: true, icerik: kontrol() }) +
        satir({ id: "sil", ad: "Hesabı sil", deger: "Siteden yapılamıyor, talebini destek ekibi değerlendirir", eylem: "İncele", tehlike: true, icerik: kontrol() })) + "</section>",
      "Hesabını kapatmadan önce", ["Süren kiralamaların, açık anlaşmazlıkların ve bekleyen ödemelerin sonuçlanmış olmalı."]),
  };

  /* ---------- Çizim ve gezinme ---------- */
  const kart = (k, yatay) => '<a class="ay-kart' + (yatay ? " ay-kart--yatay" : "") + '" href="#ayarlar/' + k.id + '" data-kart="' + k.id + '"><span class="ay-ikon">' + ik(k.ikon) + "</span>" + ik("ok", "ay-ok") + '<span class="ay-kart__yazi"><b>' + k.ad + "</b><span>" + k.not + "</span></span></a>";
  function anaEkran() {
    kok.className = "ay";
    kok.innerHTML = '<header class="ay-ust"><nav class="ay-iz" aria-label="Konum"><a href="#profil">Hesabım</a>' + ik("cengel") + '<span aria-current="page">Ayarlar</span></nav><h2 id="ayarlar-baslik" tabindex="-1">Hesap ayarları</h2><p>BendeVar deneyimini kendine göre şekillendir.</p></header>' +
      '<ul class="ay-izgara">' + K.slice(0, 6).map((k) => "<li>" + kart(k) + "</li>").join("") + "</ul>" + kart(K[6], true) + '<p class="ay-dip">' + ik("kalkan") + "Gizliliğin ve güvenliğin bizim için önemli.</p>";
  }
  let sira = 0; // geç gelen yanıt, o arada açılan başka kategorinin üstüne yazmasın
  async function detay(k) {
    const benim = ++sira;
    kok.className = "ay ay-detay";
    kok.innerHTML = '<a class="ay-geri" href="#ayarlar">' + ik("geri") + 'Ayarlara dön</a><header class="ay-ust"><h2 id="ayarlar-baslik" tabindex="-1">' + k.ad + "</h2><p>" + k.not + '</p></header><div data-govde aria-busy="true"></div>';
    const g = kok.querySelector("[data-govde]");
    if (al[k.id]) {
      g.innerHTML = '<div class="ay-duzen"><div>' + sayfa(iskelet(3)) + "</div></div>";
      try { await al[k.id](); } catch (h) {
        if (benim !== sira) return;
        g.removeAttribute("aria-busy");
        g.innerHTML = '<div class="ay-duzen"><div>' + sayfa(h.status === 401 ? '<div class="ay-bos ay-bos--kucuk ay-bos--hata"><p class="ay-durum ay-durum--hata" role="alert">' + ik("uyari") + '<span>Oturumun kapandı. Yeniden giriş yap.</span></p><button class="ay-bag" type="button" data-giris>Giriş yap</button></div>' : acilamadi(h.message || "Ayarlar açılamadı.", "data-kategori-tekrar")) + "</div></div>";
        return;
      }
      if (benim !== sira) return;
    }
    g.removeAttribute("aria-busy");
    g.innerHTML = C[k.id]();
    if (k.id === "genel") temaYaz();
    if (k.id === "guvenlik") googleDonusu();
  }
  let onceki = null;
  /** js/hesap.js çağırır: bölüm açıldığında ve adres değiştiğinde. Tanınmayan kategori ana ekranı açar. */
  function git(kategori, odakla) {
    const k = K.find((x) => x.id === kategori);
    if (k) detay(k); else { sira++; anaEkran(); }
    if (odakla) {
      const odak = !k && onceki && kok.querySelector('[data-kart="' + onceki + '"]') || kok.querySelector("h2");
      const ust = document.querySelector(".v2-calisma__govde").getBoundingClientRect().top;
      if (ust < 0) window.scrollBy({ top: ust - 96, behavior: "instant" });
      odak.focus({ preventScroll: true });
      if (odak.dataset.kart) odak.scrollIntoView({ block: "nearest", behavior: "instant" });
      if (!azalt.matches && kok.animate) kok.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(.23,1,.32,1)" });
    }
    onceki = k ? k.id : "";
  }
  window.BVAyarlar = { git: git };

  /* ---------- Açılır alan ---------- */
  const satirBul = (id) => kok.querySelector('[data-satir="' + id + '"]');
  const gorunurAlan = (a) => a.querySelector("input:not([hidden]):not([type=radio]), input:checked");
  function kapat(s, odakla) {
    const d = s.querySelector("[data-ac]"), a = s.querySelector(".ay-acilir");
    if (!d || !a || d.getAttribute("aria-expanded") !== "true") return;
    if (s.hasAttribute("data-kodlar")) return ikiYenile(); // tek seferlik kodlar ekranda kalmasın
    if (s.querySelector("[data-form=ikiAc]")) return ikiVazgec(); // kurulum anahtarı ve QR kod sayfada kalmasın
    d.setAttribute("aria-expanded", "false");
    if (d.classList.contains("ay-bag")) { d.textContent = d.dataset.ad; d.setAttribute("aria-label", s.querySelector("h3").textContent + ": " + d.dataset.ad); }
    a.classList.remove("bitti", "acik"); a.inert = true;
    const f = a.querySelector("form"); if (f) { f.reset(); hatalar(f, {}); kuralYaz(f); f.querySelectorAll("[data-goz][aria-pressed=true]").forEach(gozCevir); }
    setTimeout(() => { if (!a.classList.contains("acik")) a.hidden = true; }, azalt.matches ? 0 : 230);
    if (odakla) d.focus();
  }
  function ac(s) {
    kok.querySelectorAll("[data-satir]").forEach((x) => { if (x !== s) kapat(x); });
    kok.querySelectorAll("[data-durum]").forEach((p) => p.replaceChildren());
    const d = s.querySelector("[data-ac]"), a = s.querySelector(".ay-acilir"), l = a.querySelector("[data-liste]");
    d.setAttribute("aria-expanded", "true");
    if (d.classList.contains("ay-bag")) { const t = a.querySelector("form") ? "Vazgeç" : "Kapat"; d.textContent = t; d.setAttribute("aria-label", s.querySelector("h3").textContent + ": " + t); }
    a.hidden = false; a.inert = false; a.getBoundingClientRect(); a.classList.add("acik");
    setTimeout(() => { if (a.classList.contains("acik")) a.classList.add("bitti"); }, azalt.matches ? 0 : 230);
    if (l) listeYenile(l.dataset.liste);
    const g = gorunurAlan(a); if (g) g.focus({ preventScroll: true });
    setTimeout(() => a.scrollIntoView({ block: "nearest", behavior: azalt.matches ? "auto" : "smooth" }), 240);
  }

  /* Listeler açılınca sunucudan yenilenir: başka cihazda yapılan değişiklik görünür */
  const L = {
    cihaz: { al: oturumAl, ciz: cihazlar, sonra: () => deger("oturum", oturumOzeti()) },
    engel: { al: engelAl, ciz: engeller, sonra: () => deger("engel", engelOzeti()) },
  };
  async function listeYenile(ad) {
    const y = kok.querySelector('[data-liste="' + ad + '"]');
    y.setAttribute("aria-busy", "true");
    try { await L[ad].al(); if (!y.isConnected) return; y.innerHTML = L[ad].ciz(); L[ad].sonra(); } catch (h) { if (y.isConnected && !girisGerek(h)) y.innerHTML = acilamadi(h.message || "Liste açılamadı.", 'data-tekrar="' + ad + '"'); }
    y.removeAttribute("aria-busy");
  }
  function durum(id, metin, hata) {
    const s = satirBul(id), p = s && s.querySelector("[data-durum]");
    if (!p) return;
    p.className = "ay-durum" + (hata ? " ay-durum--hata" : ""); p.innerHTML = ik(hata ? "uyari" : "tik") + "<span>" + e(metin) + "</span>";
    clearTimeout(p.sure); if (!hata) p.sure = setTimeout(() => p.replaceChildren(), 6000);
  }
  function deger(id, metin) { const s = satirBul(id); if (s) s.querySelector("[data-deger]").textContent = metin; }
  /** Oturum bu sırada kapandıysa giriş penceresi açılır; girişten sonra bu ekrana dönülür. */
  function girisGerek(h) { if (h.status !== 401) return false; BV.giriseGit(); return true; }

  /* ---------- Formlar ---------- */
  function hatalar(f, h) {
    let ilk = null;
    f.querySelectorAll("[data-hata]").forEach((p) => {
      const ad = p.dataset.hata, g = f.elements[ad], m = h[ad];
      p.hidden = !m; p.innerHTML = m ? ik("uyari") + "<span>" + e(m) + "</span>" : "";
      if (m) { g.setAttribute("aria-invalid", "true"); g.setAttribute("aria-describedby", p.id); ilk = ilk || g; } else { g.removeAttribute("aria-invalid"); g.removeAttribute("aria-describedby"); }
    });
    if (ilk) ilk.focus();
    return !ilk;
  }
  const KURAL = [(v) => [...v].length >= 12, (v) => /[0-9]/.test(v), (v) => /\p{Lu}/u.test(v)]; // iletiler: BV.parolaKurali
  function kuralYaz(f) { const l = f.querySelector("[data-kurallar]"); if (l) KURAL.forEach((k, i) => l.children[i].classList.toggle("tamam", k(f.elements.newPassword.value))); }
  function gozCevir(d) { const g = d.previousElementSibling, ac = g.type === "password"; g.type = ac ? "text" : "password"; d.setAttribute("aria-pressed", String(ac)); d.setAttribute("aria-label", ac ? "Parolayı gizle" : "Parolayı göster"); d.innerHTML = ik(ac ? "gozkapa" : "goz"); }
  /** İşlem sürerken düğme beklemede kalır. Sonucu ya da hatayı olduğu gibi geçirir. */
  async function mesgul(d, metin, is) {
    const eski = d.innerHTML; d.style.minWidth = d.offsetWidth + "px"; d.setAttribute("aria-busy", "true"); d.innerHTML = '<span class="ay-doner" aria-hidden="true"></span>' + metin;
    try { return await is(); } finally { d.innerHTML = eski; d.removeAttribute("aria-busy"); d.style.minWidth = ""; }
  }
  /** Sunucu hatası: alan hatası alanın altına, kalanı satırın altına yazılır. */
  function formHatasi(f, h) {
    if (!f.isConnected || girisGerek(h)) return;
    const bilinen = Object.fromEntries(Object.entries(h.fields || {}).filter(([a]) => f.querySelector('[data-hata="' + a + '"]')));
    if (Object.keys(bilinen).length) return hatalar(f, bilinen);
    durum(f.closest("[data-satir]").dataset.satir, h.message, true);
  }
  function bitir(id, yazi, mesaj, ad, v) { const s = satirBul(id); s.querySelectorAll("input[name=" + ad + "]").forEach((r) => { r.defaultChecked = r.value === v; }); kapat(s, true); deger(id, yazi); durum(id, mesaj); }
  const parolaDolu = (f) => { const h = {}; if (!f.elements.password.value) h.password = "Parolanı yaz."; if (f.elements.code && !f.elements.code.value.trim()) h.code = "Kodu yaz."; return hatalar(f, h); };

  const G = {
    async parola(f, d) {
      const h = {}, y = f.elements.newPassword.value, m = f.elements.currentPassword.value, k = BV.parolaKurali(y);
      if (!m) h.currentPassword = "Mevcut parolanı yaz.";
      if (!y) h.newPassword = "Yeni parolanı yaz."; else if (k) h.newPassword = k; else if (y === m) h.newPassword = "Yeni parolan eskisinden farklı olmalı.";
      if (!hatalar(f, h)) return;
      const r = await mesgul(d, "Değiştiriliyor…", () => BV.post("/api/me/password", { currentPassword: m, newPassword: y }));
      if (!d.isConnected) return; // bu sırada başka kategoriye geçildi
      kapat(satirBul("parola"), true); durum("parola", r.message); listeYenile("cihaz");
    },
    async cerez(f, d) {
      const v = f.elements.cerez.value, serit = document.querySelector('.v2-cerez [data-cerez="' + v + '"]');
      if (serit) serit.click(); else window.BVCerez.sec(v); // şerit açıksa aynı seçim onunla yapılır ve kapanır
      if (cerezOku() !== v) return durum("cerez", "Tercihin kaydedilemedi: tarayıcın çerezleri engelliyor.", true);
      bitir("cerez", CEREZ[v], "Çerez tercihin kaydedildi.", "cerez", v);
    },
    async mod(f, d) { const v = f.elements.mod.value; const r = await mesgul(d, "Kaydediliyor…", () => BV.patch("/api/me/settings", { defaultMode: v })); if (d.isConnected) bitir("mod", MOD[r.settings.defaultMode], "Tercihin kaydedildi.", "mod", v); },
    async adres(f, d) {
      const a = {}, h = {}; ["label", "line1", "line2", "neighborhood", "district", "city", "postalCode"].forEach((x) => { a[x] = f.elements[x].value.trim(); });
      [["label", "Adres adı", 1], ["line1", "Adres satırı", 3], ["neighborhood", "Mahalle", 2], ["district", "İlçe", 2], ["city", "İl", 2]].forEach((x) => { if (!a[x[0]]) h[x[0]] = x[1] + " alanını doldur."; else if (a[x[0]].length < x[2]) h[x[0]] = x[1] + " en az " + x[2] + " karakter olmalı."; });
      if (a.postalCode && !/^\d{5}$/.test(a.postalCode)) h.postalCode = "Posta kodu 5 rakam olmalı.";
      if (!hatalar(f, h)) return;
      const no = f.dataset.no, r = (await mesgul(d, "Kaydediliyor…", () => (no ? BV.patch("/api/me/addresses/" + no, a) : BV.post("/api/me/addresses", a)))).address;
      if (!d.isConnected) return;
      if (no) V.adres = V.adres.map((x) => (x.id === r.id ? r : x)); else V.adres.push(r);
      adresCiz("adres" + r.id, no ? "Adresin güncellendi." : "Adresin eklendi.");
    },
    async indir(f, d) {
      if (!parolaDolu(f)) return;
      const v = await mesgul(d, "Hazırlanıyor…", () => BV.post("/api/me/export", { password: f.elements.password.value }));
      if (!d.isConnected) return;
      dosya(JSON.stringify(v, null, 2), "application/json", "bendevar-verilerim-" + BV.bugun() + ".json");
      kapat(satirBul("indir"), true); durum("indir", "Dosyan indirildi. İçinde kişisel verilerin var; güvenli bir yerde sakla.");
    },
    async googleBagla(f, d) { if (!parolaDolu(f)) return; const r = await mesgul(d, "Açılıyor…", () => BV.post("/api/me/google/link", { password: f.elements.password.value })); if (d.isConnected && new URL(r.url).origin === "https://accounts.google.com") location.assign(r.url); },
    async googleKaldir(f, d) { if (!parolaDolu(f)) return; const r = await mesgul(d, "Kaldırılıyor…", () => BV.post("/api/me/google/unlink", { password: f.elements.password.value })); if (d.isConnected) { V.guvenlik.google = r.google; yerine("google", googleSatiri(), "Google bağlantısı kaldırıldı."); } },
    async ikiKur(f, d) {
      if (!parolaDolu(f)) return;
      const r = await mesgul(d, "Hazırlanıyor…", () => BV.post("/api/me/two-factor/setup", { password: f.elements.password.value }));
      if (!d.isConnected) return;
      const ic = f.closest("[data-ic]");
      const qr = window.BVQr && window.BVQr.svg(r.uri, "Kurulum QR kodu. Okutamıyorsan kurulum anahtarını elle yaz."); // tarayıcının içinde çizilir
      ic.innerHTML = (qr ? '<div class="ay-kurulum">' + qr + '<div><p class="ay-aciklama">Doğrulama uygulamanda hesap ekle ve bu kodu okut. Okutamıyorsan “kurulum anahtarı gir” seçeneğiyle aşağıdaki anahtarı yaz.</p>' : '<div><div><p class="ay-aciklama">Doğrulama uygulamanda hesap ekle, “kurulum anahtarı gir” seçeneğiyle bu anahtarı yaz.</p>') + '<p class="ay-anahtar-metni">' + e(r.secret.replace(/(.{4})(?=.)/g, "$1 ")) + '</p><a class="ay-bag" href="' + e(r.uri) + '">Bu cihazdaki uygulamada aç</a></div></div><form class="ay-form" data-form="ikiAc" novalidate>' + alan("code", "Uygulamadaki 6 haneli kod", { on: "ac-", oto: "one-time-code", sinir: 7, rakam: true }) + dugmeler("Doğrula ve aç") + "</form>";
      ic.querySelector("input").focus();
    },
    async ikiAc(f, d) {
      const kod = f.elements.code.value.replace(/\s/g, "");
      if (!hatalar(f, /^\d{6}$/.test(kod) ? {} : { code: "6 haneli kodu yaz." })) return;
      const r = await mesgul(d, "Doğrulanıyor…", () => BV.post("/api/me/two-factor/enable", { code: kod }));
      if (!d.isConnected) return;
      V.guvenlik.twoFactor = r.twoFactor; V.kod = r.recoveryCodes;
      const s = satirBul("iki"), ic = s.querySelector("[data-ic]"); s.setAttribute("data-kodlar", ""); deger("iki", "Açık. Kurtarma kodlarını şimdi kaydet"); s.querySelector("[data-ac]").textContent = "Bitti";
      ic.innerHTML = '<p class="ay-aciklama" tabindex="-1">Telefonunu kaybedersen bu kodlarla girersin. Her kod bir kez geçer ve yalnızca şimdi gösterilir.</p><ul class="ay-kodlar">' + V.kod.map((x) => "<li>" + e(x) + "</li>").join("") + '</ul><div class="ay-dugmeler"><button class="ay-dugme" type="button" data-kod-indir>Kodları indir</button><button class="ay-bag" type="button" data-kod-bitti>Kaydettim</button></div>';
      ic.firstChild.focus(); listeYenile("cihaz");
    },
    async ikiKapat(f, d) { if (!parolaDolu(f)) return; const r = await mesgul(d, "Kapatılıyor…", () => BV.post("/api/me/two-factor/disable", { password: f.elements.password.value, code: f.elements.code.value })); if (d.isConnected) { V.guvenlik.twoFactor = r.twoFactor; yerine("iki", ikiSatiri(), "İki adımlı doğrulama kapatıldı."); } },
  };
  function dosya(icerik, tur, ad) { const u = URL.createObjectURL(new Blob([icerik], { type: tur })), a = document.createElement("a"); a.href = u; a.download = ad; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); }
  function yerine(id, html, mesaj) { satirBul(id).outerHTML = html; const d = satirBul(id).querySelector("[data-ac]"); if (d) d.focus({ preventScroll: true }); durum(id, mesaj); }
  function ikiVazgec() { yerine("iki", ikiSatiri(), "Kurulum tamamlanmadı; iki adımlı doğrulama kapalı."); }
  function ikiYenile() { V.kod = null; yerine("iki", ikiSatiri(), "İki adımlı doğrulama açık. Sonraki girişlerinde kod istenir."); }
  /** İlanda kullanılan adres silinemez: hangi ilanlar olduğu ve düzenleme bağlantısı satırın içinde gösterilir. */
  function adresIlanlari(s, ilan) {
    s.querySelector("[data-deger]").innerHTML = "Bu adres silinemez: " + ilan.length + " ilanının teslim adresi. Önce bu ilanlarda başka bir adres seç." +
      '<span class="ay-ilanlar">' + ilan.map((x) => "<span><span>" + e(x.title) + " <small>(" + e(x.statusLabel) + ")</small></span>" + (x.canEdit ? '<a class="ay-bag" href="kirala.html?ilan=' + Number(x.id) + '&adim=4" aria-label="' + e(x.title) + ' ilanının adresini değiştir">Adresi değiştir</a>' : "<small>Bu ilan için destek ekibine yaz</small>") + "</span>").join("") + "</span>";
    const b = s.querySelector(".ay-bagler"); b.innerHTML = '<button class="ay-bag" type="button" data-sil-vazgec>Kapat</button>'; b.firstChild.focus({ preventScroll: true });
    s.scrollIntoView({ block: "nearest", behavior: azalt.matches ? "auto" : "smooth" });
  }
  function adresCiz(id, mesaj) { const y = kok.querySelector('[data-liste="adres"]'); y.innerHTML = adresler(); const s = satirBul(id), d = s ? s.querySelector("[data-ac]") : y.querySelector("[data-ac], h3"); if (d) d.focus({ preventScroll: true }); if (mesaj) durum(s ? id : V.adres.length ? "adres" + V.adres[0].id : "yeni", mesaj); }

  /* ---------- Bildirim anahtarları ----------
     Anahtar başına tek istek yürür. İstek sürerken değişen seçim, yanıt gelince gönderilir;
     böylece eski yanıt yeni tercihin üstüne yazamaz. Hata olursa anahtar sunucudaki son değere döner. */
  const kuyruk = {};
  function anahtarSec(ad, istenen) {
    const q = kuyruk[ad] || (kuyruk[ad] = { sunucu: V.ayar[ad], istenen: istenen, is: null });
    q.istenen = istenen;
    if (!q.is) q.is = (async () => {
      let hata = null;
      while (q.istenen !== q.sunucu && !hata) { const v = q.istenen; try { await BV.patch("/api/me/settings", { [ad]: v }); q.sunucu = v; } catch (h) { hata = h; } }
      if (V.ayar) V.ayar[ad] = q.sunucu;
      delete kuyruk[ad];
      const g = kok.querySelector('[data-anahtar="' + ad + '"]');
      if (g) {
        g.checked = q.sunucu;
        if (!hata) durum("b-" + ad, q.sunucu ? "Açıldı ve kaydedildi." : "Kapatıldı ve kaydedildi."); else if (!girisGerek(hata)) durum("b-" + ad, "Kaydedilemedi. " + hata.message, true);
      }
    })();
  }

  kok.addEventListener("submit", async (o) => { o.preventDefault(); const f = o.target, d = f.querySelector("[type=submit]"); if (d.getAttribute("aria-busy") === "true") return; const s = f.closest("[data-satir]").querySelector("[data-durum]"); if (s) s.replaceChildren(); try { await G[f.dataset.form](f, d); } catch (h) { formHatasi(f, h); } });
  kok.addEventListener("input", (o) => {
    const g = o.target, f = g.form; if (!f) return;
    if (g.getAttribute("aria-invalid")) { g.removeAttribute("aria-invalid"); const p = f.querySelector('[data-hata="' + g.name + '"]'); if (p) p.hidden = true; }
    if (g.name === "newPassword") kuralYaz(f);
  });
  kok.addEventListener("change", (o) => {
    const g = o.target;
    if (g.name === "ay-tema") { window.BVTema.sec(g.value); temaYaz(); }
    if (g.dataset.anahtar) anahtarSec(g.dataset.anahtar, g.checked);
  });
  kok.addEventListener("keydown", (o) => { if (o.key !== "Escape") return; const s = o.target.closest("[data-satir]"); if (s && s.querySelector("[aria-expanded=true]")) { o.stopPropagation(); kapat(s, true); } });
  /** Satırdaki tek düğmelik işlem; hata satırın altında söylenir. */
  async function isle(d, metin, is, sonra) { const s = d.closest("[data-satir]"); try { const r = await mesgul(d, metin, is); if (d.isConnected) sonra(r); } catch (h) { if (d.isConnected && !girisGerek(h)) durum(s.dataset.satir, h.message, true); } }
  kok.addEventListener("click", (o) => {
    const d = o.target.closest("button"); if (!d || d.getAttribute("aria-busy") === "true") return;
    const s = d.closest("[data-satir]"), v = d.dataset;
    if ("ac" in v) return d.getAttribute("aria-expanded") === "true" ? kapat(s, true) : ac(s);
    if ("vazgec" in v) return kapat(s, true);
    if ("goz" in v) return gozCevir(d);
    if ("giris" in v) return BV.giriseGit();
    if ("tekrar" in v) return listeYenile(v.tekrar);
    if ("kategoriTekrar" in v) { git(onceki, false); return kok.querySelector("h2").focus({ preventScroll: true }); }
    if ("kodIndir" in v) return dosya("BendeVar kurtarma kodları\n" + BV.gun(BV.bugun()) + "\nHer kod bir kez geçer.\n\n" + V.kod.join("\n") + "\n", "text/plain", "bendevar-kurtarma-kodlari.txt");
    if ("kodBitti" in v) return ikiYenile();
    if ("engel" in v) return isle(d, "Kaldırılıyor…", () => BV.del("/api/me/blocks/" + v.engel), () => { const k = V.engel.find((x) => String(x.id) === v.engel); V.engel = V.engel.filter((x) => x !== k); const y = kok.querySelector('[data-liste="engel"]'); y.innerHTML = engeller(); deger("engel", engelOzeti()); durum("engel", k.name + " artık engelli değil."); y.querySelector("button, h3").focus(); });
    if ("cihaz" in v) return isle(d, "Kapatılıyor…", () => BV.del("/api/me/sessions/" + v.cihaz), () => { V.oturum = V.oturum.filter((x) => String(x.id) !== v.cihaz); kok.querySelector('[data-liste="cihaz"]').innerHTML = cihazlar(); deger("oturum", oturumOzeti()); durum("oturum", "Oturum kapatıldı."); satirBul("oturum").querySelector("[data-ac]").focus(); });
    if ("hepsi" in v) return isle(d, "Kapatılıyor…", () => BV.post("/api/me/sessions/close-others"), (r) => { V.oturum = V.oturum.filter((c) => c.current); deger("oturum", oturumOzeti()); kapat(s, true); durum("cikis", r.closed ? "Diğer cihazlardaki " + r.closed + " oturum kapandı." : "Açık başka oturum yoktu."); });
    if ("ilkAdres" in v) { d.closest(".ay-sayfa").innerHTML = '<div class="ay-alt-eylem ay-alt-eylem--ilk" data-satir="yeni"><h3>Yeni adres</h3>' + adresForm(YENI, "y-", "Adresi ekle") + '<p class="ay-durum" data-durum role="status"></p></div>'; const b = kok.querySelector("[data-vazgec]"); b.removeAttribute("data-vazgec"); b.setAttribute("data-bosa-don", ""); return kok.querySelector("input[name=label]").focus(); }
    if ("bosaDon" in v) { kok.querySelector('[data-liste="adres"]').innerHTML = adresler(); return kok.querySelector("[data-ilk-adres]").focus(); }
    if ("adresSil" in v) { // önce satır içinde sorulur
      const b = d.parentElement, ilan = V.adresIlan.filter((x) => String(x.addressId) === v.adresSil); kapat(s);
      if (ilan.length) return adresIlanlari(s, ilan);
      b.innerHTML = '<button class="ay-bag ay-bag--tehlike" type="button" data-sil-onay="' + v.adresSil + '">Evet, sil</button><button class="ay-bag" type="button" data-sil-vazgec>Vazgeç</button>';
      s.querySelector("[data-deger]").textContent = "Bu adres silinsin mi?"; return b.lastChild.focus();
    }
    if ("silVazgec" in v) return adresCiz(s.dataset.satir);
    if ("silOnay" in v) return isle(d, "Siliniyor…", async () => { try { await BV.del("/api/me/addresses/" + v.silOnay); } catch (h) { if (h.code === "ADDRESS_IN_LISTINGS") await adresAl(); throw h; } }, () => { const a = V.adres.find((x) => String(x.id) === v.silOnay); V.adres = V.adres.filter((x) => x !== a); adresCiz("", a.label + " adresi silindi."); });
  });

  /* ---------- Görünüm, çerez şeridi, Google dönüşü ---------- */
  function temaYaz() {
    const s = window.BVTema.secili(); kok.querySelectorAll("[name=ay-tema]").forEach((r) => { r.checked = r.value === s; });
    const n = kok.querySelector('[data-tema-not="sistem"]'); if (n) n.textContent = "Cihazını izler" + (s === "sistem" ? ", şu an " + (window.BVTema.etkin() === "koyu" ? "koyu" : "açık") : "");
  }
  new MutationObserver(temaYaz).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
  document.addEventListener("change", (o) => { if (o.target.closest("[data-tema-sec]")) setTimeout(temaYaz); });
  document.addEventListener("click", (o) => { if (o.target.closest(".v2-cerez")) setTimeout(() => { deger("cerez", cerezYaz()); const v = cerezOku(); kok.querySelectorAll("input[name=cerez]").forEach((r) => { r.defaultChecked = r.checked = r.value === (v || "zorunlu"); }); }); });
  const DONUS = {
    baglandi: ["Google hesabın bağlandı."], iptal: ["Google bağlantısı tamamlanmadı.", 1], hata: ["Google bağlantısı şu an kurulamadı. Biraz sonra yeniden dene.", 1], adres: ["Bu Google hesabı bir Gmail adresi değil.", 1],
    oturum: ["Bağlantı başka bir oturumda başlatılmış. Buradan yeniden dene.", 1], bagli: ["Hesabına zaten bir Google hesabı bağlı.", 1], kullanimda: ["Bu Google hesabı başka bir BendeVar hesabında kullanılıyor.", 1],
  };
  function googleDonusu() {
    const u = new URL(location.href), n = DONUS[u.searchParams.get("google")];
    if (!n) return;
    u.searchParams.delete("google"); history.replaceState(history.state, "", u.href);
    durum("google", n[0], Boolean(n[1]));
  }
})();
