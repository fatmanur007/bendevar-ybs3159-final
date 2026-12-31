/* =====================================================================
   BendeVar 2.0 — Destek merkezi (destek.js) · P10
   ---------------------------------------------------------------------
   destek.html[?talep=N][&kiralama=N]
   Veri: GET/POST /api/support/tickets, GET /api/support/tickets/:id,
   POST …/messages, …/attachments, …/close, …/reopen;
   kiralama seçenekleri: GET /api/me/rentals ve GET /api/owner/requests.
   Metin yalnız textContent ile yazılır. Öncelik kullanıcıdan alınmaz.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-destek]");
  if (!BV || !kok) return;
  const el = BV.el;
  const $ = function (s) { return document.querySelector(s); };
  // replaceChildren null/false değerleri "null" metni olarak yazar; önce ayıkla
  const koy = function (kap) { kap.replaceChildren.apply(kap, Array.prototype.slice.call(arguments, 1).filter(function (c) { return c != null && c !== false; })); };
  const an = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const zaman = function (iso) { return el("time", { datetime: iso }, an.format(new Date(iso))); };

  let talepId = null;
  let hesap = {};
  let sonGorulen = null; // açık talebin son hâli: yeni yanıt gelince ekran kendiliğinden yenilenir
  const yeniForm = $("[data-yeni-form]");
  const yanitForm = $("[data-yanit-form]");
  const ayrintiDurum = $("[data-ayrinti-durum]");

  function goster(secici) {
    $("[data-yukleniyor]").hidden = true;
    const e = $(secici);
    if (e) e.hidden = false;
  }
  function durumYaz(kutu, m, hata) {
    kutu.classList.toggle("v2-durum--hata", Boolean(hata));
    kutu.textContent = m || "";
  }

  /* ---------- Taleplerim ---------- */
  let listeOzeti = null;
  async function listeYukle() {
    const kap = $("[data-talepler]");
    try {
      const r = await BV.get("/api/support/tickets");
      if (!r.tickets.length) {
        kap.replaceChildren(el("div", { class: "v2-bos" }, window.BVKapi ? window.BVKapi.cizim("zil") : null, el("h3", null, "Henüz destek talebin yok"),
          el("p", null, "Bir sorun yaşarsan yandaki formdan yaz. Kiralamayla ilgiliyse kiralamayı seçmen ekibin işini hızlandırır.")));
        return;
      }
      const ozet = JSON.stringify(r.tickets);
      if (ozet === listeOzeti && kap.querySelector("ul")) return; // değişmedi: odak ve seçim bozulmasın
      listeOzeti = ozet;
      kap.replaceChildren(el("ul", { class: "v2-satirlar" }, ...r.tickets.map(function (t) {
        const a = el("a", { href: "destek.html?talep=" + t.id }, t.subject);
        a.addEventListener("click", function (o) {
          if (o.metaKey || o.ctrlKey || o.shiftKey || o.button !== 0) return;
          o.preventDefault();
          history.pushState(null, "", a.href);
          ac(t.id, true);
        });
        return el("li", { class: "v2-kutu v2-talep-satir" },
          el("p", { class: "v2-talep-satir__ust" }, BV.rozet(t.stage === "awaiting_reply" ? "in_progress" : t.status, t.statusLabel), el("span", null, t.categoryLabel + " · #" + t.id)),
          a,
          el("p", { class: "v2-ilan-satir__meta" }, "Son güncelleme ", zaman(t.updatedAt), " · " + t.messageCount + " ileti",
            t.rental ? " · " + t.rental.title : ""));
      })));
    } catch (h) {
      kap.replaceChildren(el("p", { class: "v2-durum v2-durum--hata" }, h.message));
    }
  }

  /* ---------- Talep ayrıntısı ---------- */
  const iz = function (v) { return JSON.stringify([v.ticket.status, v.ticket.updatedAt, v.messages.length]); };
  function ayrintiCiz(v) {
    const t = v.ticket;
    sonGorulen = { iz: iz(v), mesaj: v.messages.length };
    $("[data-ayrinti-baslik]").textContent = t.subject;
    koy($("[data-ayrinti-ust]"), BV.rozet(t.stage === "awaiting_reply" ? "in_progress" : t.status, t.statusLabel), el("span", null, t.categoryLabel + " · #" + t.id + " · açıldı "), zaman(t.createdAt),
      t.rental ? el("span", null, " · ", el("a", { href: "kiralama.html?id=" + t.rental.id }, t.rental.title)) : null,
      t.resolvedAt ? el("span", null, " · çözüldü ", zaman(t.resolvedAt)) : null);
    $("[data-gecmis]").replaceChildren.apply($("[data-gecmis]"), v.messages.map(function (m) {
      return el("li", { class: m.staff ? "v2-gecmis--ekip" : null },
        el("p", { class: "v2-gecmis__kim" }, m.author + " · ", zaman(m.createdAt)),
        m.body ? el("p", { class: "v2-mesaj__metin" }, m.body) : null,
        m.image ? el("a", { class: "v2-mesaj__resim", href: m.image.src, target: "_blank", rel: "noopener" },
          el("img", { src: m.image.thumb, alt: "Eklenen fotoğraf", width: m.image.width, height: m.image.height, loading: "lazy" })) : null);
    }));
    yanitForm.hidden = !t.canReply;
    const ipucu = t.status === "waiting_user" ? "Ekip senden bilgi bekliyor. Yanıtını yukarıdaki kutuya yaz." : t.status === "resolved" && t.canReopen ? "Talep çözüldü. Yanıt yazarsan yeniden açılır." : null;
    const ey = $("[data-ayrinti-eylemler]");
    ey.replaceChildren.apply(ey, [
      ipucu ? el("p", { class: "v2-alan__ipucu" }, ipucu) : null,
      t.canReopen ? el("button", { class: "v2-mini", type: "button", onclick: function (o) { eylem(o.currentTarget, "reopen", "Talep yeniden açıldı."); } }, "Yeniden aç") : null,
      t.canClose ? el("button", { class: "v2-mini", type: "button", onclick: function (o) { eylem(o.currentTarget, "close", "Talep kapatıldı."); } }, "Talebi kapat") : null,
      t.status === "closed" ? el("p", { class: "v2-alan__ipucu" }, "Bu talep kapandı. Yeni bir sorun için yeni talep açabilirsin.") : null,
    ].filter(Boolean));
    document.title = t.subject + " · Destek | BendeVar";
  }
  async function ac(id, odakla) {
    talepId = id;
    $("[data-talepler-bolum]").hidden = true;
    $("[data-ayrinti]").hidden = false;
    durumYaz(ayrintiDurum, "Yükleniyor…");
    try {
      ayrintiCiz(await BV.get("/api/support/tickets/" + id));
      durumYaz(ayrintiDurum, "");
      if (odakla) $("[data-ayrinti-baslik]").focus();
    } catch (h) {
      $("[data-ayrinti-baslik]").textContent = h.status === 404 ? "Talep bulunamadı" : "Talep açılamadı";
      $("[data-gecmis]").replaceChildren();
      $("[data-ayrinti-ust]").replaceChildren();
      $("[data-ayrinti-eylemler]").replaceChildren();
      yanitForm.hidden = true;
      durumYaz(ayrintiDurum, h.status === 404 ? "Bağlantı yanlış olabilir ya da bu talep senin hesabına ait değil." : h.message, true);
      if (odakla) $("[data-ayrinti-baslik]").focus();
    }
  }
  function kapat() {
    talepId = null;
    $("[data-ayrinti]").hidden = true;
    $("[data-talepler-bolum]").hidden = false;
    document.title = "Destek | BendeVar";
    listeYukle();
    $("#talepler-baslik").focus();
  }
  async function eylem(dugme, yol, basari) {
    dugme.disabled = true;
    try {
      ayrintiCiz(await BV.post("/api/support/tickets/" + talepId + "/" + yol));
      durumYaz(ayrintiDurum, basari);
      $("[data-ayrinti-baslik]").focus();
    } catch (h) {
      durumYaz(ayrintiDurum, h.message, true);
      dugme.disabled = false;
    }
  }
  $("[data-listeye-don]").addEventListener("click", function (o) {
    if (o.metaKey || o.ctrlKey || o.shiftKey || o.button !== 0) return;
    o.preventDefault();
    history.pushState(null, "", "destek.html");
    kapat();
  });
  window.addEventListener("popstate", function () {
    const t = Number(new URLSearchParams(location.search).get("talep"));
    if (Number.isInteger(t) && t > 0) ac(t, true); else kapat();
  });

  yanitForm.addEventListener("submit", async function (o) {
    o.preventDefault();
    const alan = yanitForm.elements.body;
    const m = alan.value.trim();
    if (!m) { alan.setAttribute("aria-invalid", "true"); durumYaz(ayrintiDurum, "Göndermek için bir yanıt yaz.", true); alan.focus(); return; }
    alan.removeAttribute("aria-invalid");
    const d = yanitForm.querySelector("button[type=submit]");
    d.disabled = true;
    durumYaz(ayrintiDurum, "Gönderiliyor…");
    try {
      ayrintiCiz(await BV.post("/api/support/tickets/" + talepId + "/messages", { body: m }));
      alan.value = "";
      yanitIzle.temiz();
      durumYaz(ayrintiDurum, "Yanıtın ekibe ulaştı.");
    } catch (h) {
      durumYaz(ayrintiDurum, h.message, true);
    } finally {
      d.disabled = false;
    }
  });
  $("[data-ek-sec]").addEventListener("change", async function (o) {
    const girdi = o.currentTarget;
    const dosya = girdi.files && girdi.files[0];
    if (!dosya) return;
    if (dosya.size > 10 * 1024 * 1024) { durumYaz(ayrintiDurum, "Fotoğraf en çok 10 MB olabilir.", true); girdi.value = ""; return; }
    const fd = new FormData();
    fd.append("dosya", dosya);
    girdi.disabled = true;
    durumYaz(ayrintiDurum, "Fotoğraf yükleniyor… Konum bilgisi silinerek yeniden kaydedilir.");
    try {
      ayrintiCiz(await BV.yukle("/api/support/tickets/" + talepId + "/attachments", fd, function (p) { durumYaz(ayrintiDurum, p < 1 ? "Fotoğraf yükleniyor… %" + Math.round(p * 100) : "Fotoğraf işleniyor… Konum bilgisi siliniyor."); }));
      durumYaz(ayrintiDurum, "Fotoğraf eklendi. Yalnız sen ve destek ekibi görürsünüz.");
    } catch (h) {
      durumYaz(ayrintiDurum, h.message, true);
    } finally {
      girdi.value = "";
      girdi.disabled = false;
    }
  });

  /* ---------- Yeni talep ---------- */
  async function kiralamaSecenekleri(secili) {
    const sec = yeniForm.elements.rentalId;
    const [ben, sahip] = await Promise.all([
      BV.get("/api/me/rentals").then(function (r) { return r.rentals; }).catch(function () { return []; }),
      BV.get("/api/owner/requests").then(function (r) { return r.requests; }).catch(function () { return []; }),
    ]);
    const secenek = function (k, rol) {
      return el("option", { value: k.id, selected: k.id === secili }, "#" + k.id + " · " + k.listing.title + " · " + BV.gun(k.start, true) + " – " + BV.gun(k.end, true) + " (" + rol + ", " + k.statusLabel.toLocaleLowerCase("tr-TR") + ")");
    };
    const gruplar = [];
    if (ben.length) gruplar.push(el("optgroup", { label: "Kiraladıklarım" }, ...ben.map(function (k) { return secenek(k, "kiracı"); })));
    if (sahip.length) gruplar.push(el("optgroup", { label: "İlanlarıma gelenler" }, ...sahip.map(function (k) { return secenek(k, "eşya sahibi"); })));
    sec.append.apply(sec, gruplar);
  }
  const adSoyadMi = function (v) { return /\S{2,}\s+\S{2,}/.test(v.trim()); };
  const anahtarUret = function () { return Array.from(crypto.getRandomValues(new Uint8Array(16)), function (b) { return b.toString(16).padStart(2, "0"); }).join(""); };
  let istekAnahtari = anahtarUret(); // aynı form ikinci kez giderse sunucu yeni talep açmaz
  const adiYaz = function () { yeniForm.elements.contactName.value = (hesap.ad || "").replace(/\s*\(demo\)\s*$/, ""); $("#yeni-eposta").value = hesap.eposta || ""; };
  window.BVE.alanDenetimi(yeniForm, {
    subject: function (v) { return v.length < 5 ? "Konu en az 5 karakter olmalı." : ""; },
    contactName: function (v) { return adSoyadMi(v) ? "" : "Adını ve soyadını yaz."; },
    body: function (v) { return v.length < 20 ? "Ne olduğunu en az 20 karakterle anlat. Şu an " + v.length + " karakter." : ""; },
  });
  const yeniIzle = window.BVE.degisiklikIzle(yeniForm), yanitIzle = window.BVE.degisiklikIzle(yanitForm);
  yeniForm.addEventListener("submit", async function (o) {
    o.preventDefault();
    if (yeniForm.querySelector("button[type=submit]").disabled) return; // gönderim sürüyor: ikinci talep açılmasın
    const f = yeniForm.elements;
    const hatalar = {};
    if (!adSoyadMi(f.contactName.value)) hatalar.contactName = "Adını ve soyadını yaz.";
    if (!f.category.value) hatalar.category = "Talep kategorisini seç.";
    const konu = f.subject.value.trim();
    if (konu.length < 5) hatalar.subject = "Konu en az 5 karakter olmalı.";
    const metin = f.body.value.trim();
    if (metin.length < 20) hatalar.body = "Ne olduğunu en az 20 karakterle anlat. Şu an " + metin.length + " karakter.";
    const durum = yeniForm.querySelector("[data-durum]");
    const kutu = yeniForm.querySelector("[data-hata-kutu]");
    const ilk = BV.alanHatalari(yeniForm, hatalar);
    if (ilk) { kutu.hidden = true; durum.textContent = ""; ilk.focus(); return; }
    const d = yeniForm.querySelector("button[type=submit]");
    d.disabled = true;
    durum.textContent = "Gönderiliyor…";
    try {
      const govde = { contactName: f.contactName.value.trim(), category: f.category.value, subject: konu, body: metin, requestKey: istekAnahtari };
      if (f.rentalId.value) govde.rentalId = Number(f.rentalId.value);
      const r = await BV.post("/api/support/tickets", govde);
      yeniForm.reset();
      adiYaz();
      istekAnahtari = anahtarUret();
      yeniIzle.temiz();
      window.BVE.bildir("Talebin alındı (#" + r.ticket.id + ").", { tur: "basari" });
      durum.textContent = "Talebin alındı (#" + r.ticket.id + "). Ekip yanıt verdiğinde bildirim alırsın.";
      history.pushState(null, "", "destek.html?talep=" + r.ticket.id);
      talepId = r.ticket.id;
      $("[data-talepler-bolum]").hidden = true;
      $("[data-ayrinti]").hidden = false;
      ayrintiCiz(r);
      durumYaz(ayrintiDurum, "Talebin alındı. Fotoğraf eklemek istersen aşağıdan ekleyebilirsin.");
      $("[data-ayrinti-baslik]").focus();
    } catch (h) {
      durum.textContent = "";
      const alan = BV.alanHatalari(yeniForm, h.fields || {});
      if (alan) alan.focus();
      else { kutu.textContent = h.message; kutu.hidden = false; kutu.focus(); }
    } finally {
      d.disabled = false;
    }
  });

  /* ---------- Başlangıç ---------- */
  BV.oturum().then(async function (o) {
    if (!o) { goster("[data-api-yok]"); return; }
    if (!o.authenticated) {
      const g = $("[data-giris-gerek]");
      g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("destek.html" + location.search);
      goster("[data-giris-gerek]");
      return;
    }
    goster("[data-destek]");
    const p = new URLSearchParams(location.search);
    const kira = Number(p.get("kiralama"));
    hesap = { ad: o.user.displayName, eposta: o.user.email };
    adiYaz();
    kiralamaSecenekleri(Number.isInteger(kira) && kira > 0 ? kira : null);
    if (kira > 0) yeniForm.elements.category.value = "rental";
    const t = Number(p.get("talep"));
    if (Number.isInteger(t) && t > 0) ac(t, false);
    else listeYukle();
    // Ekip yanıt verince ya da durum değişince sayfa yenilenmeden görünür; yazılmakta olan yanıta dokunulmaz
    BV.canli(async function () {
      if (!talepId) { await listeYukle(); return; }
      const id = talepId, v = await BV.get("/api/support/tickets/" + id);
      if (id !== talepId || !sonGorulen || iz(v) === sonGorulen.iz) return;
      const yeniYanit = v.messages.length > sonGorulen.mesaj && v.messages[v.messages.length - 1].staff;
      ayrintiCiz(v);
      durumYaz(ayrintiDurum, yeniYanit ? "Destek ekibinden yeni yanıt geldi." : "Talebin durumu: " + v.ticket.statusLabel + ".");
    });
  });
})();
