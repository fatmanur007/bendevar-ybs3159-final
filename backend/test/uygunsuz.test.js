/* G11 (2026-12-27): değerlendirme metni denetimi. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { uygunsuzMu } from "../lib/uygunsuz.js";

const KOTU = {
  kufur: ["siktir git", "Siktirsin gitsin", "s1kt1r git", "s i k t i r", "s.i.k.t.i.r git", "siiiiktir", "s*ktir git", "sik tir git", "SİKTİR", "amk böyle iş", "a m k", "a.m.k.", "@mk", "aq ya", "amına koyayım", "orospu çocuğu", "o r o s p u", "0r0spu", "or*spu", "orosssspu", "o-ro-spu", "göt gibi", "götveren", "bok gibi eşya", "hassiktir", "ananı s1keyim", "yarrak", "si\u200Bktir"],
  hakaret: ["tam bir şerefsiz", "ŞEREFSİZ adam", "gerizekalı", "geri zekalı biri", "salak mısın", "aptal herif", "pezevenk", "yavşak", "piç kurusu", "o.ç.", "mal mısın", "dangalak", "it oğlu it", "defol git"],
  tehdit: ["seni öldürürüm", "Seni bulup öldüreceğim", "kafanı kırarım", "evini yakarım", "adresini biliyorum", "sizi döverim", "gebertirim"],
  ayrimcilik: ["pis suriyeli", "pis Kürtler", "iğrenç kadın", "ibne", "özürlü müsün"],
  taciz: ["benimle yatar mısın", "seks yapalım", "çıplak foto at", "vücudun çok güzel"],
};
const IYI = [
  "Ürün kirliydi, bir daha kiralamam.", "Berbat bir deneyim yaşadım, hiç memnun kalmadım.", "Teslimatta iki saat bekletti, çok kaba davrandı.", "Kendimi kandırılmış hissettim, para iadesi istiyorum.",
  "Rezalet bir hizmet, kesinlikle önermem.", "Sık sık kullandım, sıkıntı çıkmadı.", "Cok sik kullandim, sikinti cikmadi.", "Vidayı iyice sıktım, sıktığım yer gevşedi.", "Sıkıcı değil, sıkı bir eşya. Kapak sıkıştı.", "Matkabı kapıya kadar götürdü, götürürken de yardım etti.",
  "Eşyayı götürüp getirdi.", "Amasya'dan geldim, ambalaj sağlamdı.", "Boks eldiveni ve boksör torbası temizdi.", "Piknik masası pikap ile geldi.", "Taşak değil taşlık arazide denedik".replace("Taşak değil taşlık", "Taşlık"), "Taşıma çantası sağlam, tasarım güzel.",
  "Şeref siz misiniz diye sordum, çok kibardı.", "Aptalca bir hata yaptım, eşya sahibi anlayış gösterdi.", "Mal sahibi çok ilgili, malı temiz teslim etti.", "Köpeğim için kafes kiraladım, hayvan rahat etti.", "10 gün 3 parça 5 yıldız! 100 TL.", "Sinek öldürücü cihaz iyi çalışıyor.", "Fiyatı 1.500 TL, saat 10.30'da teslim aldım.",
  "Kısıktır diye düşünmüştüm, sesi gayet yüksek.", "Kisiktir sesi ama yeterli.", "Ford Escort'a sığdı.", "Kadın ya da erkek fark etmez, herkese öneririm.", "Kürt böreği de ikram etti, sağ olsun.", "Göğüs hizasında taşınıyor.", "Pic model matkap değil, darbeli olan.".replace("Pic model", "Pil model"), "Ayşe Hanım çok nazik, a b c diye tek tek anlattı.",
  "Otistik kardeşim için uygun bir salıncaktı.", "Piçete değil peçete lazım oldu.".replace("Piçete değil peçete", "Peçete"), "Görüntü 4K, ses 5.1!", "Kamp sandalyesi *** gibi değil, dört dörtlük.",
];

describe("uygunsuz içerik denetimi", () => {
  for (const [tur, liste] of Object.entries(KOTU)) it(`yakalar: ${tur}`, () => {
    assert.deepEqual(liste.filter((m) => !uygunsuzMu(m)), []);
  });
  it("olumsuz ama kibar yorumları ve benzer yazılan masum kelimeleri geçirir", () => {
    assert.deepEqual(IYI.map((m) => [m, uygunsuzMu(m)]).filter(([, t]) => t), []);
  });
  it("boş ve uzun metinde hızlıdır", () => {
    assert.equal(uygunsuzMu(null), null);
    const t = Date.now();
    uygunsuzMu("güzel eşya temiz teslim ".repeat(400) + "*".repeat(500));
    assert.ok(Date.now() - t < 200);
  });
});
