/* =====================================================================
   BendeVar 2.0 — İletişim formu (v2-iletisim.js) · P03 → P14 · iletisim.html
   ---------------------------------------------------------------------
   Ne yapar?
     1. "Bu konuda yaz" bağlantıları formdaki konuyu seçer ve odağı
        konu alanına taşır.
     2. Alanları kirala.html'deki desenle doğrular: boş zorunlu alan
        yalnız gönderimde, dolu alan çıkışta, hatalı alan her tuşta.
        Hata metni alanın altında, aria-invalid + aria-describedby ile.
     3. Başarısız kontrolde hata özetini gösterir ve odağı oraya taşır.
     4. Geçerli formu POST /api/contact'a, giriş yapılmışsa POST /api/support/tickets'a gönderir. Sonuç yalnız sunucu
        başvuru numarası dönünce "kaydedildi" der; hata olursa yazılanlar
        formda kalır. Aynı belirteçle yeniden deneme çift kayıt açmaz.
     KVKK penceresi ve okuma kutusu: js/yasal.js (kayıt formuyla ortak)

   GİZLİLİK: Yazılanlar tarayıcıda saklanmaz (localStorage/cookie yok).
   JS yoksa düğme devre dışı kalır.
   ===================================================================== */

(function () {
  "use strict";

  const BV = window.BV;
  const form = document.querySelector("[data-iletisim-form]");
  if (!form || !BV) return;

  const ozet = form.querySelector("[data-form-ozet]");
  const ozetBaslik = form.querySelector("[data-form-ozet-baslik]");
  const ozetListe = form.querySelector("[data-form-ozet-liste]");
  const sonuc = document.querySelector("[data-form-sonuc]");
  const durum = form.querySelector("[data-form-durum]");
  const gonder = form.querySelector("[data-form-gonder]");
  const yeni = sonuc.querySelector("[data-form-yeni]");
  const sayac = form.querySelector("[data-sayac]");
  const alanlar = Array.from(form.querySelectorAll("[data-alan]"));
  const kvkk = window.BVKvkkOnay(form);
  const konu = form.querySelector("#ilt-konu");
  const mesaj = form.querySelector("#ilt-mesaj");

  const IKON_HATA =
    '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>';

  // Biçim kontrolü: gerçek varlık denetlenemez, yalnız biçim
  const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const kurallar = {
    "ilt-konu": (el) => (el.value === "" ? "Bir kategori seç." : ""),
    "ilt-ad": (el) => {
      const v = el.value.trim();
      if (!/\S{2,}\s+\S{2,}/.test(v)) return "Adını ve soyadını yaz.";
      return "";
    },
    "ilt-baslik": (el) => (el.value.trim().length < 5 ? "Konuyu en az 5 karakterle yaz." : ""),
    "ilt-kiralama": (el) => (el.value.trim() === "" || /^#?[1-9]\d{0,9}$/.test(el.value.trim()) ? "" : "Yalnız kiralama numarasını yaz. Örnek: 24"),
    "ilt-eposta": (el) => {
      const v = el.value.trim();
      if (v === "") return "E-posta adresini yaz.";
      if (!EPOSTA.test(v)) return "E-posta adresi geçerli görünmüyor. Boşluk olmadan yaz. Örnek: ad@ornek.com";
      return "";
    },
    "ilt-mesaj": (el) => {
      const n = el.value.trim().length;
      if (n === 0) return "Açıklamanı yaz.";
      if (n < 20) return `Açıklama en az 20 karakter olmalı. Şu an ${n} karakter.`;
      if ((el.value.match(/https?:\/\/|\bwww\./gi) || []).length > 3) return "Açıklamada en çok 3 bağlantı olabilir.";
      return "";
    },
  };
  // Sunucudaki alan adı → formdaki alan
  const SUNUCU_ALANI = { topic: "ilt-konu", name: "ilt-ad", email: "ilt-eposta", message: "ilt-mesaj", subject: "ilt-baslik", rentalNumber: "ilt-kiralama", category: "ilt-konu", contactName: "ilt-ad", body: "ilt-mesaj", rentalId: "ilt-kiralama", privacyNoticeRead: "ilt-aydinlatma" };

  const etiket = (el) => (el === kvkk.kutu ? "KVKK" : form.querySelector(`label[for="${el.id}"]`).textContent.trim());
  const hatali = (el) => el.getAttribute("aria-invalid") === "true";

  function durumuYaz(el, metin) {
    if (el === kvkk.kutu) return kvkk.uyar(metin);
    const hata = document.getElementById(el.id + "-hata");
    const digerleri = (el.getAttribute("aria-describedby") || "")
      .split(" ")
      .filter((id) => id && id !== hata.id);
    if (metin) {
      hata.innerHTML = IKON_HATA;
      const span = document.createElement("span");
      span.textContent = metin;
      hata.append(span);
      hata.hidden = false;
      el.setAttribute("aria-invalid", "true");
      el.setAttribute("aria-describedby", [hata.id, ...digerleri].join(" "));
    } else {
      hata.hidden = true;
      hata.textContent = "";
      el.setAttribute("aria-invalid", "false");
      if (digerleri.length) el.setAttribute("aria-describedby", digerleri.join(" "));
      else el.removeAttribute("aria-describedby");
    }
  }

  function dogrula(el, goster) {
    const metin = kurallar[el.id](el);
    el.setCustomValidity(metin);
    if (goster) durumuYaz(el, metin);
    return metin;
  }

  function ozetiDoldur(liste) {
    ozetListe.replaceChildren();
    liste.forEach(({ el, metin }) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = "#" + el.id;
      a.textContent = `${etiket(el)}: ${metin}`;
      li.append(a);
      ozetListe.append(li);
    });
    ozetBaslik.textContent = liste.length === 1
      ? "1 alanı düzeltmen gerekiyor"
      : `${liste.length} alanı düzeltmen gerekiyor`;
  }

  function ozetiGuncelle() {
    if (ozet.hidden) return;
    const liste = alanlar.filter(hatali).map((el) => ({ el, metin: kurallar[el.id](el) }));
    if (hatali(kvkk.kutu)) liste.push({ el: kvkk.kutu, metin: kvkk.eksik() });
    if (liste.length === 0) ozet.hidden = true;
    else ozetiDoldur(liste);
  }

  function sayaciGuncelle() {
    sayac.textContent = `${mesaj.value.length} / ${mesaj.maxLength}`;
  }

  function durumYaz(metin, hata) {
    durum.classList.toggle("v2-form__durum--hata", Boolean(hata));
    durum.textContent = metin || "";
  }

  /* Form belirteci: sayfa açılınca alınır. Sunucu 3 saniyeden hızlı gönderimi geri çevirir. */
  const izle = window.BVE ? BVE.degisiklikIzle(form) : { temiz() {} };

  // Seçilen konuya göre ne yazmanın işe yarayacağını söyler
  const KONU_IPUCU = {
    kiralama: "Hangi eşya ve hangi tarihler olduğunu yazarsan daha çabuk yardımcı oluruz.",
    odeme: "Tutarı ve ödeme gününü yaz. Kart numarası yazma.",
    hasar: "Eşyanın adını, iade gününü ve neyin eksik ya da zarar görmüş olduğunu yaz.",
    hesap: "Hesabını açtığın e-posta adresini aşağıya yaz. Parolanı ya da doğrulama kodunu yazma.",
    ilan: "Hangi eşyayı vermek istediğini ve takıldığın adımı yaz.",
    oneri: "Fikrini kısaca anlat. İş birliğiyse kim olduğunu da ekle.",
  };
  const konuIpucu = form.querySelector("[data-konu-ipucu]");
  function konuYardimi() {
    const m = KONU_IPUCU[konu.value] || "";
    konuIpucu.textContent = m;
    konuIpucu.hidden = !m;
    document.querySelectorAll("[data-konu]").forEach((a) => {
      const secili = a.dataset.konu === konu.value;
      a.closest("li").toggleAttribute("data-secili", secili);
    });
  }
  konu.addEventListener("change", konuYardimi);

  /* Giriş yapan kullanıcının formu hesabına bağlı destek talebi açar (POST /api/support/tickets); ad ve e-posta hesaptan gelir. */
  const KATEGORI = { kiralama: "rental", odeme: "payment", hasar: "damage", hesap: "account", ilan: "listing", oneri: "other" };
  let uye = null;
  const anahtarUret = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  let istekAnahtari = anahtarUret();
  function uyeyiYaz() {
    if (!uye) return;
    const e = form.querySelector("#ilt-eposta");
    form.querySelector("#ilt-ad").value = uye.displayName.replace(/\s*\(demo\)\s*$/, "");
    e.value = uye.email;
    e.readOnly = true;
    form.querySelector("#ilt-eposta-ipucu").textContent = "Hesabının adresi. Yanıt gelince bu adrese bilgi verilir.";
  }
  BV.oturum().then((o) => {
    if (!o?.authenticated) return;
    uye = o.user;
    document.querySelectorAll("[data-hesapli]").forEach((x) => { x.hidden = false; });
    document.querySelectorAll("[data-hesapsiz]").forEach((x) => { x.hidden = true; });
    uyeyiYaz();
  });

  let belirtec = null;
  async function belirtecAl() {
    belirtec = (await BV.get("/api/contact/form")).token;
  }
  belirtecAl().catch(() => {}); // ulaşılamazsa gönderimde yeniden denenir

  // Başlangıç: JS çalışıyor, gönder düğmesi kullanılabilir
  alanlar.forEach((el) => el.setAttribute("aria-invalid", "false"));
  gonder.disabled = false;
  sayaciGuncelle();

  alanlar.forEach((el) => {
    el.addEventListener("blur", () => {
      if (el.value.trim() === "" && !hatali(el)) return; // dokunulmamış boş alan: sessiz
      dogrula(el, true);
      ozetiGuncelle();
    });
    el.addEventListener("change", () => {
      if (el.tagName === "SELECT") { dogrula(el, true); ozetiGuncelle(); }
    });
    el.addEventListener("input", () => {
      durumYaz("");
      if (hatali(el)) { dogrula(el, true); ozetiGuncelle(); }
    });
  });
  mesaj.addEventListener("input", sayaciGuncelle);
  kvkk.kutu.addEventListener("change", ozetiGuncelle);
  document.addEventListener("kvkk:okundu", ozetiGuncelle);

  // Özetteki bağlantı: alana kaydır ve odakla
  ozetListe.addEventListener("click", (olay) => {
    const a = olay.target.closest("a");
    if (!a) return;
    olay.preventDefault();
    const el = document.getElementById(a.hash.slice(1));
    if (el === kvkk.kutu) kvkk.odakla(); else el?.focus();
  });

  function hatalariGoster(liste) {
    ozetiDoldur(liste);
    ozet.hidden = false;
    ozet.focus();
  }

  async function gonderimYap() {
    const deger = (id) => document.getElementById(id).value;
    const kiralamaNo = Number(deger("ilt-kiralama").trim().replace("#", "")) || undefined;
    if (uye) {
      const y = await BV.post("/api/support/tickets", {
        contactName: deger("ilt-ad").trim(), category: KATEGORI[konu.value], subject: deger("ilt-baslik").trim(), body: mesaj.value.trim(), requestKey: istekAnahtari,
        ...(kiralamaNo ? { rentalId: kiralamaNo } : {}),
      });
      istekAnahtari = anahtarUret();
      return { reference: "#" + y.ticket.id, ticketId: y.ticket.id };
    }
    if (!belirtec) await belirtecAl();
    return BV.post("/api/contact", {
      topic: konu.value,
      name: deger("ilt-ad"),
      email: deger("ilt-eposta"),
      subject: deger("ilt-baslik"),
      ...(kiralamaNo ? { rentalNumber: kiralamaNo } : {}),
      message: mesaj.value,
      privacyNoticeRead: kvkk.kutu.checked,
      noticeVersion: kvkk.surum(),
      formToken: belirtec,
      extra: deger("ilt-ek"),
    });
  }

  form.addEventListener("submit", async (olay) => {
    olay.preventDefault();
    if (gonder.getAttribute("aria-disabled") === "true") return;
    const liste = [];
    alanlar.forEach((el) => {
      const metin = dogrula(el, true);
      if (metin) liste.push({ el, metin });
    });
    kvkk.uyar(kvkk.eksik());
    if (kvkk.eksik()) liste.push({ el: kvkk.kutu, metin: kvkk.eksik() });
    if (liste.length > 0) {
      durumYaz("");
      hatalariGoster(liste);
      return;
    }
    ozet.hidden = true;
    gonder.setAttribute("aria-disabled", "true"); // disabled değil: odak düğmede kalır
    durumYaz("Kaydediliyor…");
    try {
      const y = await gonderimYap();
      sonuc.querySelector("[data-basvuru-no]").textContent = y.reference;
      sonuc.querySelector("[data-sentetik-not]").hidden = !y.synthetic;
      sonuc.querySelector("[data-no-adi]").textContent = y.ticketId ? "Talep numaran:" : "Başvuru numaran:";
      sonuc.querySelector("[data-sonuc-metni]").textContent = y.ticketId ? "Talebin destek ekibine ulaştı. Yanıtı Taleplerim alanında ve bildirimlerinde görürsün."
        : "Talebin BendeVar ekibinin kutusunda. Sana onay e-postası göndermiyoruz; numarayı not et.";
      const bag = sonuc.querySelector("[data-sonuc-bag]");
      bag.hidden = !y.ticketId;
      if (y.ticketId) bag.querySelector("a").href = "destek.html?talep=" + y.ticketId;
      durumYaz("");
      form.hidden = true;
      sonuc.hidden = false;
      sonuc.focus();
      belirtec = null; // bu form kullanıldı
      izle.temiz();
    } catch (h) {
      const alanHatalari = Object.keys(h.fields || {})
        .filter((ad) => SUNUCU_ALANI[ad])
        .map((ad) => ({ el: document.getElementById(SUNUCU_ALANI[ad]), metin: h.fields[ad] }));
      if (alanHatalari.length) {
        alanHatalari.forEach(({ el, metin }) => durumuYaz(el, metin));
        durumYaz("");
        hatalariGoster(alanHatalari);
      } else {
        durumYaz((h.message || "Talep kaydedilemedi. Yeniden dene.") + (h.code === "NETWORK" ? " Yazdıkların duruyor." : ""), true);
      }
      // Süresi dolan ya da kullanılmış belirteç yenilenir; ağ hatasında AYNI belirteçle denenir (çift kayıt olmasın)
      if (h.code === "FORM_EXPIRED" || h.code === "FORM_USED") { belirtec = null; belirtecAl().catch(() => {}); }
    } finally {
      gonder.removeAttribute("aria-disabled");
    }
  });

  sonuc.querySelector("[data-no-kopyala]").addEventListener("click", (o) => {
    BVE.kopyala(o.currentTarget, sonuc.querySelector("[data-basvuru-no]").textContent, "Numara kopyalandı.");
  });
  yeni.addEventListener("click", () => {
    form.reset();
    uyeyiYaz();
    konuYardimi();
    alanlar.forEach((el) => durumuYaz(el, ""));
    kvkk.kutu.dispatchEvent(new Event("change")); // ipucu boş kutuya döner; metin bu sayfada zaten okundu
    sonuc.hidden = true;
    form.hidden = false;
    ozet.hidden = true;
    durumYaz("");
    sayaciGuncelle();
    belirtecAl().catch(() => {});
    konu.focus();
  });

  /* --- "Bu konuda yaz" bağlantıları ---
     Konuyu seçer; bölümün başını gösterip odağı konu alanına verir.
     JS yoksa bağlantı yalnız #yaz bölümüne atlar. */
  const hareketAzalt = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.querySelectorAll("[data-konu]").forEach((a) => {
    a.addEventListener("click", (olay) => {
      olay.preventDefault();
      if (form.hidden) yeni.click(); // önceki başvurunun sonucu açıksa forma dön
      konu.value = a.dataset.konu;
      konuYardimi();
      if (hatali(konu)) { dogrula(konu, true); ozetiGuncelle(); }
      document.getElementById("yaz").scrollIntoView({ behavior: hareketAzalt.matches ? "auto" : "smooth", block: "start" });
      konu.focus({ preventScroll: true });
    });
  });
})();
