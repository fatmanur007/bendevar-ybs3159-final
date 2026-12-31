/* =====================================================================
   BendeVar 2.0 — Çerez tercihi (cerez.js) · bütün site sayfaları, öbür betiklerden önce
   ---------------------------------------------------------------------
   İlk girişte tercih sorulur; alt bilgideki "Çerez tercihleri" ile yeniden açılır.
   - Zorunlu: oturum çerezi (bv_oturum), bu tercihin kendisi (bv_cerez), girişsiz favoriler,
     yarım kalan ilan taslağı ve kişinin seçtiği görünüm (bendevar-tema, js/tema.js). Bunlar kişinin istediği işlev için gerekir.
   - Tercih (tek isteğe bağlı grup): semt, sıralama, son aramalar, son bakılanlar. İzin yoksa
     yalnız açık sekmede (sessionStorage) durur. İzin yokken ya da süresi dolmuşken kalıcı eski
     değer okunmaz; sayfa açılınca silinir, yeni izinde canlanmaz.
   Şerit sayfayı kilitlemez ve bir şeyin üstünü örtmez: yüksekliği --cerez-boy ile sayfaya bildirilir.
   Reklam, izleme ya da ölçüm çerezi yoktur.
   window.BVCerez: { oku(anahtar), sakla(anahtar, deger), sec("tercih"|"zorunlu"), ac(kimden), unut() }
   ===================================================================== */
(function () {
  "use strict";

  const AD = "bv_cerez";
  const TERCIH = ["bendevar-konum", "bendevar-siralama", "bendevar-son-aramalar", "bendevar-son-bakilan"];
  const YARIM_YIL = 180 * 24 * 60 * 60;

  function secim() { const m = /(?:^|; )bv_cerez=(tercih|zorunlu)(?:;|$)/.exec(document.cookie); return m ? m[1] : null; }
  function dene(fn) { try { return fn(); } catch (e) { return null; } }
  function kaliciSil() { TERCIH.forEach(function (a) { dene(function () { localStorage.removeItem(a); }); }); }

  function oku(a) {
    const s = dene(function () { return sessionStorage.getItem(a); });
    return s || (secim() === "tercih" ? dene(function () { return localStorage.getItem(a); }) : null);
  }
  /** Boş değer kaydı siler. İzin yoksa değer yalnız bu sekmede kalır. */
  function sakla(a, deger) {
    dene(function () { sessionStorage.removeItem(a); });
    dene(function () { localStorage.removeItem(a); });
    if (deger === null || deger === undefined || deger === "") return;
    dene(function () { (secim() === "tercih" ? localStorage : sessionStorage).setItem(a, deger); });
  }

  /** Tercihi yazar. Tarayıcı çerezi saklamadıysa false döner; kaydedilmiş gibi davranılmaz. */
  function sec(deger) {
    const elde = TERCIH.map(oku); // eski izinle okunur; yenisiyle yerine yazılır
    document.cookie = AD + "=" + deger + "; Max-Age=" + YARIM_YIL + "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
    TERCIH.forEach(function (a, i) { sakla(a, elde[i]); });
    return secim() === deger;
  }

  /** Çıkışta: arama, konum ve gezinme izleri sonraki kişiye kalmasın. Çerez tercihi ve hesaba bağlı ilan yedeği durur. */
  function unut() {
    kaliciSil();
    dene(function () { Object.keys(sessionStorage).forEach(function (a) { if (/^(bendevar|bv)-/.test(a)) sessionStorage.removeItem(a); }); });
  }

  if (secim() !== "tercih") kaliciSil();

  /* ---------- Şerit ---------- */
  let kutu = null, donus = null, izle = null;
  const kok = document.documentElement;
  function olc() { if (kutu) kok.style.setProperty("--cerez-boy", Math.ceil(kutu.getBoundingClientRect().height) + "px"); }
  function kapat() {
    if (!kutu) return;
    kutu.remove();
    kutu = null;
    if (izle) { izle.disconnect(); izle = null; }
    kok.style.removeProperty("--cerez-boy");
    if (donus) { donus.focus(); donus = null; }
  }
  function uygula(deger) {
    if (sec(deger)) { kapat(); return; }
    const d = kutu && kutu.querySelector("[data-cerez-durum]");
    if (d) d.textContent = "Tercihin kaydedilemedi: tarayıcın çerezleri engelliyor. Siteyi kullanabilirsin; seçimlerin yalnız bu sekmede kalır.";
  }
  function yonet(acik) {
    kutu.querySelector(".v2-cerez__ayrinti").hidden = !acik;
    kutu.querySelector("[data-cerez-yonet]").setAttribute("aria-expanded", String(acik));
    olc();
  }
  function ac(kimden) {
    if (kutu) { if (kimden) { donus = kimden; kutu.querySelector("h2").focus({ preventScroll: true }); } return; }
    const suan = secim();
    kutu = document.createElement("section");
    kutu.className = "v2-cerez";
    kutu.setAttribute("aria-labelledby", "cerez-baslik");
    kutu.innerHTML =
      '<div class="v2-cerez__ic"><div class="v2-cerez__metin"><h2 id="cerez-baslik" tabindex="-1">Çerez tercihleri</h2>' +
      '<p>Oturum için zorunlu çerez kullanıyoruz. İzin verirsen konumunu, sıralamanı, son aramalarını ve baktığın ilanları sonraki ziyaretlerin için bu tarayıcıda saklarız. <a class="v2-bag" href="cerezler.html" data-yasal>Çerez Politikası</a></p></div>' +
      '<div class="v2-cerez__dugmeler"><button class="v2-dugme v2-dugme--kucuk v2-dugme--ikincil" type="button" data-cerez="zorunlu">Tümünü reddet</button><button class="v2-dugme v2-dugme--kucuk v2-dugme--ikincil" type="button" data-cerez="tercih">Tümünü kabul et</button>' +
      '<button class="v2-cerez__yonet" type="button" data-cerez-yonet aria-expanded="false" aria-controls="cerez-ayrinti">Tercihleri yönet</button></div>' +
      '<div class="v2-cerez__ayrinti" id="cerez-ayrinti" hidden><p><strong>Zorunlu</strong> Oturumun, bu tercihin, girişsiz favorilerin, ilan taslağın ve seçtiğin görünüm. Kapatılamaz.</p>' +
      '<label><input type="checkbox" data-cerez-tercih><span><strong>Kolaylık</strong> Konum, sıralama, son aramalar ve baktığın ilanlar. Kapalıyken sekmeyi kapatınca silinir.</span></label>' +
      '<button class="v2-dugme v2-dugme--kucuk" type="button" data-cerez-kaydet>Seçimimi kaydet</button></div>' +
      '<p class="v2-cerez__durum" data-cerez-durum role="status"></p></div>';
    kutu.querySelector("[data-cerez-tercih]").checked = suan === "tercih";
    kutu.addEventListener("click", function (o) {
      const d = o.target.closest("button");
      if (!d) return;
      if (d.dataset.cerez) uygula(d.dataset.cerez);
      else if (d.hasAttribute("data-cerez-yonet")) yonet(d.getAttribute("aria-expanded") !== "true");
      else if (d.hasAttribute("data-cerez-kaydet")) uygula(kutu.querySelector("[data-cerez-tercih]").checked ? "tercih" : "zorunlu");
      else if (d.hasAttribute("data-cerez-kapat")) kapat();
    });
    const yer = document.querySelector(".skip-link");
    if (yer) yer.after(kutu); else document.body.prepend(kutu); // klavyede ilk sırada
    if (suan) { // yeniden açıldı: seçim zaten var, vazgeçilebilir
      const x = document.createElement("button");
      x.type = "button"; x.className = "v2-cerez__kapat"; x.setAttribute("data-cerez-kapat", ""); x.setAttribute("aria-label", "Değiştirmeden kapat"); x.textContent = "×";
      kutu.firstChild.append(x);
      kutu.addEventListener("keydown", function (o) { if (o.key === "Escape") { o.stopPropagation(); kapat(); } });
      yonet(true);
    }
    olc();
    if (window.ResizeObserver) { izle = new ResizeObserver(olc); izle.observe(kutu); }
    if (kimden) { donus = kimden; kutu.querySelector("h2").focus({ preventScroll: true }); }
  }

  document.addEventListener("click", function (o) {
    const d = o.target.closest && o.target.closest("[data-cerez-ac]");
    if (d) ac(d);
  });
  // Başka sekmede seçim yapıldıysa burada da sorma; izin geri alındıysa kalıcı kayıt kalmasın.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    if (secim() !== "tercih") kaliciSil();
    if (secim() && kutu && !donus) kapat();
  });
  if (!secim()) ac(null);

  window.BVCerez = { oku: oku, sakla: sakla, sec: sec, ac: ac, unut: unut };
})();
