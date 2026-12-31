/* =====================================================================
   BendeVar 2.0 — Eksik ya da hasarlı parça dili (sorun.js)
   Bildirimdeki parçaları okur; iki taraftan ne beklendiğini ve sonraki adımı tek yerden yazar.
   Taleplerim (hesap.js), kiralama ayrıntısı (kiralama.js) ve buluşma ekranı (bulusma.js) aynı cümleleri kullanır.
   window.BVSorun: { yaz, oku, beklenen, kutu, parcalar }
   ===================================================================== */
window.BVSorun = (function () {
  "use strict";
  const el = window.BV.el;
  const KALIP = /^Sorunlu parça: ([\s\S]+?)\. Açıklama: ([\s\S]*)$/;

  function yaz(adlar, not) { return "Sorunlu parça: " + adlar.join("; ") + ". Açıklama: " + not.trim(); }
  /** Serbest yazılmış bildirimde parça listesi boş döner; metin olduğu gibi gösterilir. */
  function oku(metin) {
    const m = KALIP.exec(metin || "");
    return m ? { parcalar: m[1].split("; "), not: m[2] } : { parcalar: [], not: metin || "" };
  }

  /* Her cümlenin iki hâli var: okuyan kişiye ve karşı tarafı anlatırken. */
  const SOZ = {
    coz: ["Eksiği tamamla ya da sorunu yerinde çöz.", "Eksiği tamamlaması ya da sorunu yerinde çözmesi bekleniyor."],
    cozGeri: ["Sorunu yerinde çöz, sonra bildirimini geri çek.", "Sorunu çözüp bildirimini geri çekmesi bekleniyor."],
    geriCek: ["Sorun çözülünce bildirimini geri çek.", "Sorun çözülünce bildirimini geri çekmesi bekleniyor."],
    onayla: ["Eşya el değiştirdiyse iadeyi sorun kaydıyla onayla.", "İadeyi kendi ekranından onaylaması bekleniyor."],
    onayladi: ["Onayın kayıtlı, şimdi beklemen yeterli.", "Onayını verdi."],
    parcaVer: ["Eksik parça sendeyse geri ver; değilse mesajla çözüm öner.", "Eksik parçayı geri vermesi ya da çözüm önermesi bekleniyor."],
    yanitla: ["Bildirimi oku ve mesajla yanıt ver.", "Bildirimi okuyup yanıt vermesi bekleniyor."],
    teklif: ["Kesinti teklifini aşağıdan yanıtla.", "Kesinti teklifini yanıtlaması bekleniyor."],
    yok: ["Şu an yapman gereken bir şey yok.", "Şu an beklenen bir şey yok."],
  };
  /**
   * o: { asama: "teslim"|"iade", rol, bildiren: ["owner","renter"], onay: {owner, renter}, bitti, teklif }
   * → { ben, o, sonra }
   */
  function beklenen(o) {
    const bildirdi = function (r) { return o.bildiren.indexOf(r) !== -1; };
    const anahtar = function (r) {
      if (o.asama === "teslim") return r === "owner" ? (bildirdi("owner") ? "cozGeri" : "coz") : bildirdi("renter") ? "geriCek" : "yok";
      if (!o.bitti) return o.onay[r] ? "onayladi" : "onayla";
      if (o.teklif && r === "renter") return "teklif";
      return bildirdi(r) ? "geriCek" : r === "renter" ? "parcaVer" : "yanitla";
    };
    return {
      ben: SOZ[anahtar(o.rol)][0],
      o: SOZ[anahtar(o.rol === "owner" ? "renter" : "owner")][1],
      sonra: o.asama === "teslim" ? "Bildirim geri çekilince kontrol listesi yeniden açılır. Çözülmezse eşya el değiştirmeden kiralamayı iptal edebilirsiniz."
        : !o.bitti ? "İki onay da gelince kiralama kapanır, sorun kaydı açık kalır ve buradan izlenir."
          : "Çözülünce bildirim kapanır. Anlaşamazsanız destek talebi açın; otomatik bir bedel kesilmez.",
    };
  }
  /** satirlar: [[başlık, metin ya da öğe], …] */
  function kutu(satirlar) {
    return el("dl", { class: "v2-sira" }, ...satirlar.filter(Boolean).map(function (s) { return el("div", null, el("dt", null, s[0]), el("dd", null, s[1])); }));
  }
  /** Bildirimin parçaları ve açıklaması; iki sayfada da aynı görünür. */
  function parcalar(metin) {
    const b = oku(metin);
    return el("div", { class: "v2-sorun" },
      b.parcalar.length ? el("ul", { class: "v2-sorun__parcalar", "aria-label": "Sorunlu parçalar" }, ...b.parcalar.map(function (x) { return el("li", null, x); })) : null,
      b.not ? el("p", { class: "v2-kira__metin" }, b.not) : null);
  }
  return { yaz: yaz, oku: oku, beklenen: beklenen, kutu: kutu, parcalar: parcalar };
})();
