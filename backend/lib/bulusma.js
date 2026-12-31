/* =====================================================================
   Buluşma kodu (backend/lib/bulusma.js) · teslim ve iadede iki tarafın eşleşmesi
   ---------------------------------------------------------------------
   Yalnız "ikimiz de aynı kiralamanın başındayız" demektir; hiçbir işlemi
   tamamlamaz, yetki vermez. Teslim ve iade onayı rentals.js'teki uçlardadır.
   Durum yalnız bu sürecin belleğindedir: veri tabanına, kayda ya da
   bildirime yazılmaz. Sunucu yeniden başlarsa yeni kod istenir.
   ===================================================================== */

import { randomInt, randomUUID } from "node:crypto";
import { AppError, safeEqual } from "./util.js";

export const KOD_MS = 5 * 60 * 1000;       // kodun ömrü
export const ESLESME_MS = 60 * 60 * 1000;  // eşleşmeden sonra kontrol ve onay süresi
export const YANLIS_SINIRI = 5;            // bu kadar yanlış denemede kod kapanır

/** Kodu gösteren taraf: teslimde eşya sahibi, iadede kiracı. */
export const GOSTEREN = Object.freeze({ teslim: "owner", iade: "renter" });

const hata = (kod, mesaj, durum = 409) => new AppError(durum, kod, mesaj);
const ESKI_MESAJ = {
  yenilendi: "Bu kod yenilendi. Karşı tarafın ekranındaki yeni kodu yaz.",
  sure: "Bu kodun süresi doldu. Karşı taraftan yeni kod iste.",
  kullanildi: "Bu kod daha önce kullanıldı. Karşı taraftan yeni kod iste.",
  kilit: "Çok fazla yanlış deneme oldu. Karşı taraftan yeni kod iste.",
};

export function bulusmaDefteri({ simdi = () => Date.now(), uret = () => String(randomInt(0, 1_000_000)).padStart(6, "0") } = {}) {
  const defter = new Map(); // "kiralama:aşama" → kayıt
  const acilis = randomUUID(); // yeniden başlamayı istemciye belli eder

  function al(id, asama) {
    const anahtar = `${id}:${asama}`;
    let k = defter.get(anahtar);
    if (!k) {
      if (defter.size > 5000) for (const [a, x] of defter) if (simdi() - x.dokunma > 24 * 3600 * 1000) defter.delete(a);
      k = { kod: null, bitis: 0, yanlis: 0, eslesme: 0, eslesen: null, liste: null, kapanis: null, eski: new Map(), dokunma: 0 };
      defter.set(anahtar, k);
    }
    // Süresi dolan kod ve eşleşme okunurken düşer
    if (k.kod && k.bitis <= simdi()) kapat(k, "sure");
    if (k.eslesme && k.eslesme + ESLESME_MS <= simdi()) { k.eslesme = 0; k.eslesen = null; k.kapanis = "eslesme-sure"; }
    k.dokunma = simdi();
    return k;
  }
  function kapat(k, neden) {
    if (k.kod) k.eski.set(k.kod, neden);
    while (k.eski.size > 20) k.eski.delete(k.eski.keys().next().value);
    k.kod = null;
    k.bitis = 0;
    k.kapanis = neden;
  }

  return {
    acilis,
    /** Kod açar. Geçerli kod varken yenile istenmezse aynısı kalır (çift tıklama yeni kod üretmez). */
    kodAc(id, asama, { yenile = false } = {}) {
      const k = al(id, asama);
      if (k.eslesme) throw hata("ALREADY_MATCHED", "Zaten eşleştiniz. Kontrol listesine geçebilirsiniz.");
      if (k.kod && !yenile) return k;
      if (k.kod) kapat(k, "yenilendi");
      const oteki = defter.get(`${id}:${asama === "iade" ? "teslim" : "iade"}`);
      let yeni;
      do yeni = uret(); while (k.eski.has(yeni) || oteki?.eski.has(yeni)); // eski bir kod yeniden çıkmasın
      Object.assign(k, { kod: yeni, bitis: simdi() + KOD_MS, yanlis: 0, kapanis: null });
      return k;
    },
    /** Kodu eşleştirir. Aynı kodun tekrarı (çift tıklama, yeniden bağlanma) aynı sonucu verir. */
    esles(id, asama, girilen, listeAl) {
      const k = al(id, asama);
      if (k.eslesme) {
        if (safeEqual(girilen, k.eslesen)) return { replay: true };
        throw hata("ALREADY_MATCHED", "Zaten eşleştiniz. Kontrol listesine geçebilirsiniz.");
      }
      if (k.kod && safeEqual(girilen, k.kod)) {
        k.liste = listeAl();
        k.eslesen = k.kod;
        k.eslesme = simdi();
        kapat(k, "kullanildi");
        return { replay: false };
      }
      if (asama === "iade" && defter.get(`${id}:teslim`)?.eski.has(girilen)) {
        throw hata("CODE_OTHER_STAGE", "Bu kod teslim içindi. İade için kiracının ekranındaki yeni kodu yaz.");
      }
      const eski = k.eski.get(girilen);
      if (eski) throw hata("CODE_STALE", ESKI_MESAJ[eski]);
      if (!k.kod) throw hata(k.kapanis === "kilit" ? "CODE_LOCKED" : "NO_CODE", ESKI_MESAJ[k.kapanis] && k.kapanis !== "kullanildi" ? ESKI_MESAJ[k.kapanis] : "Şu an geçerli bir kod yok. Karşı taraf kendi ekranında kod oluştursun.");
      k.yanlis += 1;
      if (k.yanlis >= YANLIS_SINIRI) { kapat(k, "kilit"); throw hata("CODE_LOCKED", ESKI_MESAJ.kilit); }
      throw hata("CODE_WRONG", `Kod eşleşmedi. Rakamları karşı tarafın ekranından yeniden kontrol et. Kalan deneme: ${YANLIS_SINIRI - k.yanlis}.`);
    },
    /** Yanlış başlatılan buluşmayı kapatır; kaydedilmiş onaylara dokunmaz. */
    vazgec(id, asama) {
      const k = al(id, asama);
      if (k.kod) kapat(k, "yenilendi");
      Object.assign(k, { eslesme: 0, eslesen: null, liste: null, kapanis: "vazgec" });
    },
    /** Dışarı verilen durum. Kodun kendisi yalnız gösteren tarafa yazılır. */
    durum(id, asama, rol) {
      const k = al(id, asama);
      const gosteren = GOSTEREN[asama] === rol;
      const sn = (t) => Math.max(0, Math.ceil((t - simdi()) / 1000));
      return {
        codeActive: Boolean(k.kod),
        code: gosteren && k.kod ? { value: k.kod, secondsLeft: sn(k.bitis), secondsTotal: KOD_MS / 1000, wrongAttempts: k.yanlis } : null,
        matched: Boolean(k.eslesme),
        closed: k.kod || k.eslesme ? null : k.kapanis,
      };
    },
    liste: (id, asama) => { const k = al(id, asama); return k.eslesme ? k.liste : null; },
  };
}
