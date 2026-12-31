/* =====================================================================
   BendeVar — İlan bilgileri formu doğrulaması (validation.js) · I08
   Yalnızca kirala.html
   ---------------------------------------------------------------------
   Ne yapar?
     1. Tarayıcının kendi doğrulama kurallarını (required, minlength, min)
        ve setCustomValidity() ile eklenen kuralları kullanır; mesajları
        tarayıcı baloncuğu yerine alanın ALTINDA, Türkçe gösterir.
     2. Hatalı alana aria-invalid="true" verir ve hata metnini
        aria-describedby ile alana bağlar (yalnızca hata varken).
     3. Başarısız gönderimde formun üstünde hangi alanların eksik/hatalı
        olduğunu listeleyen bir özet gösterir ve odağı oraya taşır.
     4. Her şey geçerliyse dürüst bir "ders projesi" mesajı gösterir.

   GİZLİLİK: Bu dosya hiçbir veriyi kaydetmez (localStorage, cookie vb.
   yok) ve hiçbir yere göndermez (fetch, XHR, form action yok).
   Gönderim her durumda preventDefault() ile durdurulur.

   Hata gösterme zamanı (Modern Web Guidance + UI UX Pro Max):
     - Boş zorunlu alanlar yalnızca GÖNDERİMDE işaretlenir.
     - Doldurulmuş bir alan, kullanıcı alandan ÇIKINCA kontrol edilir.
     - Hatalı bir alan düzeltilirken her tuşta yeniden kontrol edilir;
       böylece hata, düzelir düzelmez kaybolur (yeni hata ise yazarken
       gösterilmez).
   ===================================================================== */

(function () {
  "use strict";

  const form = document.querySelector("[data-ilan-form]");
  if (!form) return;

  const ozet = form.querySelector("[data-hata-ozeti]");
  const ozetBaslik = form.querySelector("[data-hata-ozeti-baslik]");
  const ozetListe = form.querySelector("[data-hata-ozeti-liste]");
  const basari = form.querySelector("[data-ilan-basari]");
  const duyuru = form.querySelector("[data-ilan-duyuru]");
  const gonder = form.querySelector("[data-ilan-gonder]");

  // Doğrulanan alanlar: data-hata özniteliği olanlar (açıklama isteğe bağlı, yok)
  const alanlar = Array.from(form.querySelectorAll("[data-hata]"));

  // Hata ikonu (Lucide "circle-alert"): hata yalnızca renkle değil,
  // ikon + metinle gösterilir. aria-hidden → ekran okuyucu yalnızca metni okur.
  const IKON_HATA =
    '<svg class="ilan-form__icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>';
  // Başarı ikonu (Lucide "circle-check")
  const IKON_BASARI =
    '<svg class="ilan-form__icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>';

  const BASARI_METNI =
    "Bilgileriniz biçimsel olarak geçerli. Bu bir ders projesidir; gerçek bir kiralama ilanı oluşturulmadı.";

  /* --- Bugünün tarihi (yerel saat) ---
     toISOString() UTC'ye çevirir; gece yarısına yakın saatlerde bir gün
     kayabilir. Bu yüzden yıl/ay/gün yerel saatten okunur. */
  function bugun() {
    const t = new Date();
    const ay = String(t.getMonth() + 1).padStart(2, "0");
    const gun = String(t.getDate()).padStart(2, "0");
    return `${t.getFullYear()}-${ay}-${gun}`;
  }

  const tarihAlani = form.querySelector("#ilan-tarih");
  // Takvim bugünden önceki günleri sunmaz (min); elle yazılan geçmiş tarih
  // de rangeUnderflow olarak yakalanır.
  tarihAlani.min = bugun();

  /* --- Biçim kuralları ---
     E-posta: "@" içeriyorsa e-posta sayılır; yerel kısım + alan adı +
       en az 2 harfli uzantı. (Gerçek varlık kontrolü yapılamaz; yalnızca biçim.)
     Telefon: boşluk, tire, nokta ve parantezler atılır; Türkiye biçimindeki
       10 haneli numara, isteğe bağlı 0 / +90 / 0090 önekiyle kabul edilir.
       İlk hane 2–5 veya 8 (sabit hat, cep, 850). */
  const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const TELEFON = /^(?:\+90|0090|90|0)?[2-58]\d{9}$/;

  function iletisimGecerliMi(deger) {
    const v = deger.trim();
    if (v.includes("@")) return EPOSTA.test(v);
    return TELEFON.test(v.replace(/[\s\-().]/g, ""));
  }

  /* Günlük bedel: "150", "150,50" veya "150.50". En fazla 2 kuruş hanesi.
     Eksi işaretini de tanırız ki "-5" için "sıfırdan büyük olmalı"
     diyebilelim (biçim hatası yerine daha anlaşılır mesaj). */
  const BEDEL = /^-?\d+(?:[.,]\d{1,2})?$/;

  function bedelCoz(deger) {
    const v = deger.trim().replace(/\s/g, "");
    if (!BEDEL.test(v)) return null;
    return Number(v.replace(",", "."));
  }

  /* --- Her alan için: kendi kuralını uygula, Türkçe mesajı döndür ---
     Önce setCustomValidity ile tarayıcıya ek kuralı bildiririz; sonra
     ValidityState'e (valueMissing, tooShort, rangeUnderflow…) bakıp
     mesajı seçeriz. Boş string → alan geçerli. */
  const kurallar = {
    "ilan-ad": (el) => {
      if (el.validity.valueMissing || el.value.trim() === "") return "Ad soyadını yaz.";
      if (el.value.trim().length < 2 || el.validity.tooShort) return "Ad soyad en az 2 karakter olmalı.";
      return "";
    },
    "ilan-iletisim": (el) => {
      if (el.value.trim() === "") return "Telefon numaranı ya da e-posta adresini yaz.";
      if (!iletisimGecerliMi(el.value)) {
        return el.value.includes("@")
          ? "E-posta adresi geçerli görünmüyor. Boşluk olmadan yaz. Örnek: ad@ornek.com"
          : "Telefon numarası 10 haneli olmalı. Örnek: 0532 123 45 67";
      }
      return "";
    },
    "ilan-esya": (el) => {
      if (el.value.trim() === "") return "Eşyanın adını yaz.";
      return "";
    },
    "ilan-kategori": (el) => {
      if (el.validity.valueMissing) return "Bir kategori seç.";
      return "";
    },
    "ilan-tarih": (el) => {
      if (el.validity.badInput) return "Geçerli bir tarih seç.";
      if (el.validity.valueMissing) return "Kiralamaya başlama tarihini seç.";
      // min özniteliği + ek güvence: sayfa gece yarısını geçerek açık kaldıysa
      el.min = bugun();
      if (el.validity.rangeUnderflow || el.value < el.min) {
        return "Başlangıç tarihi bugünden önce olamaz. Bugünü ya da sonraki bir günü seç.";
      }
      return "";
    },
    "ilan-bedel": (el) => {
      if (el.value.trim() === "") return "Günlük kiralama bedelini yaz.";
      const sayi = bedelCoz(el.value);
      if (sayi === null) return "Bedeli yalnızca rakamla yaz. Örnek: 150 ya da 150,50";
      if (!(sayi > 0)) return "Günlük bedel sıfırdan büyük olmalı.";
      return "";
    },
  };

  /* --- Bir alanı doğrula ve durumunu göster ---
     goster=false: yalnızca geçerliliği hesapla (ekrana dokunma). */
  function dogrula(el, goster) {
    const mesaj = kurallar[el.id](el);
    // Tarayıcının doğrulama durumuyla eşitle (checkValidity, :invalid)
    el.setCustomValidity(mesaj);
    if (goster) durumuYaz(el, mesaj);
    return mesaj;
  }

  // Hata metnini, aria-invalid ve aria-describedby'ı tek yerde günceller
  function durumuYaz(el, mesaj) {
    const hata = document.getElementById(el.dataset.hata);
    const ipucu = (el.getAttribute("aria-describedby") || "")
      .split(" ")
      .filter((id) => id && id !== hata.id);

    if (mesaj) {
      hata.innerHTML = IKON_HATA;
      const metin = document.createElement("span");
      metin.textContent = mesaj; // textContent: kullanıcı verisi HTML olarak yorumlanmaz
      hata.append(metin);
      hata.hidden = false;
      el.setAttribute("aria-invalid", "true");
      // Hata metni ipucundan ÖNCE okunsun
      el.setAttribute("aria-describedby", [hata.id, ...ipucu].join(" "));
    } else {
      hata.hidden = true;
      hata.textContent = "";
      el.setAttribute("aria-invalid", "false");
      if (ipucu.length) el.setAttribute("aria-describedby", ipucu.join(" "));
      else el.removeAttribute("aria-describedby");
    }
  }

  // Etiket metni (özet listesi için): "(isteğe bağlı)" gibi ekler hariç
  function etiket(el) {
    const l = form.querySelector(`label[for="${el.id}"]`);
    return l ? l.firstChild.textContent.trim() : el.name;
  }

  /* --- Başlangıç durumu ---
     aria-invalid="false" ile başlarız: bazı tarayıcılar boş "required"
     alanı sayfa açılır açılmaz "geçersiz" diye duyurabiliyor. */
  alanlar.forEach((el) => el.setAttribute("aria-invalid", "false"));

  // JS çalışıyor: kontrol düğmesi artık kullanılabilir
  gonder.disabled = false;

  /* --- Etkileşim sırasında ---
     blur  : alan doluysa (ya da zaten hatalıysa) kontrol et
     change: select ve tarih seçici için (seçim yapılınca)
     input : yalnızca zaten hatalı alanı yeniden kontrol et → düzelince
             hata hemen kalkar; yazarken YENİ hata gösterilmez */
  let duyuruZamanlayici;
  function duyur(metin) {
    // Bir sonraki alana geçişle çakışmasın diye kısa bir gecikme
    clearTimeout(duyuruZamanlayici);
    duyuru.textContent = "";
    duyuruZamanlayici = setTimeout(() => { duyuru.textContent = metin; }, 400);
  }

  alanlar.forEach((el) => {
    const zatenHatali = () => el.getAttribute("aria-invalid") === "true";

    el.addEventListener("blur", () => {
      if (el.value.trim() === "" && !zatenHatali()) return; // dokunulmamış boş alan: sessiz
      const onceki = zatenHatali();
      const mesaj = dogrula(el, true);
      if (mesaj && !onceki) duyur(`${etiket(el)}: ${mesaj}`);
      ozetiGuncelle();
    });

    el.addEventListener("change", () => {
      if (el.tagName === "SELECT" || el.type === "date") {
        dogrula(el, true);
        ozetiGuncelle();
      }
    });

    el.addEventListener("input", () => {
      basari.replaceChildren(); // bilgiler değişti: eski "geçerli" mesajı artık doğru değil
      if (zatenHatali()) {
        dogrula(el, true);
        ozetiGuncelle();
      }
    });
  });

  /* --- Hata özeti ---
     Görünür durumdaysa, kullanıcı alanları düzelttikçe listeyi güncel tutar;
     son hata da düzelince özet kaybolur. */
  function ozetiDoldur(hatalilar) {
    ozetListe.replaceChildren();
    hatalilar.forEach(({ el, mesaj }) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#${el.id}`;
      a.textContent = `${etiket(el)}: ${mesaj}`;
      li.append(a);
      ozetListe.append(li);
    });
    const n = hatalilar.length;
    ozetBaslik.textContent = n === 1 ? "1 alanı düzeltmen gerekiyor" : `${n} alanı düzeltmen gerekiyor`;
  }

  function ozetiGuncelle() {
    if (ozet.hidden) return;
    const hatalilar = alanlar
      .filter((el) => el.getAttribute("aria-invalid") === "true")
      .map((el) => ({ el, mesaj: kurallar[el.id](el) }));
    if (hatalilar.length === 0) ozet.hidden = true;
    else ozetiDoldur(hatalilar);
  }

  // Özetteki bağlantı: alana kaydır VE odakla (bağlantı tek başına odaklamaz)
  ozetListe.addEventListener("click", (olay) => {
    const a = olay.target.closest("a");
    if (!a) return;
    olay.preventDefault();
    const hedef = document.getElementById(a.hash.slice(1));
    if (hedef) hedef.focus();
  });

  /* --- Gönderim ---
     Her durumda preventDefault: veri hiçbir yere gitmez. */
  form.addEventListener("submit", (olay) => {
    olay.preventDefault();
    basari.replaceChildren();

    const hatalilar = [];
    alanlar.forEach((el) => {
      const mesaj = dogrula(el, true);
      if (mesaj) hatalilar.push({ el, mesaj });
    });

    // Tarayıcının toplu sonucu da aynı olmalı (çift güvence)
    if (hatalilar.length > 0 || !form.checkValidity()) {
      ozetiDoldur(hatalilar);
      ozet.hidden = false;
      // Odak özete: ekran okuyucu başlığı ve eksik alanların listesini okur
      ozet.focus();
      return;
    }

    // Geçerli: özeti gizle, dürüst başarı mesajını göster (role="status")
    ozet.hidden = true;
    basari.innerHTML = IKON_BASARI;
    const p = document.createElement("p");
    p.textContent = BASARI_METNI;
    basari.append(p);
  });
})();
