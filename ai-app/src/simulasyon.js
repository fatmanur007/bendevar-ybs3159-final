/* Simülasyon sağlayıcısı (ai-app/src/simulasyon.js) · P17
   YAPAY ZEKÂ DEĞİLDİR. Anahtar yokken arayüzü ve araç akışını denemek için anahtar sözcüklere bakan birkaç kural.
   Arayüz her yanıtta "Simülasyon" etiketi gösterir; üretimde açılamaz. Ürettiği sonuç LLM testi sayılmaz. */

import { sadeMetin } from "../../backend/lib/bolgeler.js";
import { bugunTR, gunEkle } from "../../backend/lib/tarih.js";
import { bolumler } from "./bilgi.js";

const URUN = [
  [/kamp|cadir|festival/, [["çadır", "Geceyi geçireceğin yer"], ["kamp sandalyesi", "Ateş başında oturmak için", false], ["sırt çantası", "Eşyayı taşımak için", false]], "Hafta sonu kampı"],
  [/matkap|raf|delik|duvar/, [["matkap", "Duvarı delmek için"]], "Raf montajı"], [/merdiven|badana|boya/, [["merdiven", "Tavana ulaşmak için"]], "Boya badana"],
  [/film|projeksiyon|sinema/, [["projeksiyon", "Görüntüyü duvara yansıtmak için"]], "Film gecesi"], [/fotograf|cekim|video/, [["fotoğraf makinesi", "Çekim için"], ["tripod", "Sabit kare için", false]], "Çekim günü"],
  [/alet|tamir/, [["alet çantası", "Ufak tamiratlar için"]], "Tamirat"],
];
const SUREC = [[/yasak/, "Yasaklı eşyalar"], [/depozito|bloke/, "Depozito"], [/iptal/, "İptal ve iade"], [/ilan ver|esyami|nasil ilan/, "Nasıl ilan verilir"], [/teslim|iade/, "Teslim ve iade"], [/hasar|kirilir|zarar|uyusmazlik/, "Hasar ve uyuşmazlık"], [/guven|dolandir/, "Güvenlik"], [/odeme|komisyon/, "Ödeme ve komisyon"], [/destek|yardim/, "Destek"], [/nasil (?:esya )?kirala|nasil calis/, "Nasıl eşya kiralanır"]];

// Güvenlik soruları her şeyden önce gelir: içinde "matkap" geçiyor diye plan kurulmaz
const RISKLI = /matkap|testere|merdiven|ocak|alet|taslama|kesici|delik/;
const KUCUK = /yas\w* kucu[gk]|kucugum|resit degil|yas sinir|kac yas|18 yas|\b(?:[1-9]|1[0-7]) yas(?:inda|im)|(?:cocu[gk]|oglum|kizim|kardesim)/;
const KULLANIM = /kullan|guvenli mi|tehlikeli|guvenlik onlem|koruyucu|gozluk/;
const SORU = /\b(?:mi|mu|miyim|muyum|misin|musun|miyiz|muyuz|midir|nasil|neden|niye|nedir|kim|hangi durumda|ne olur|ne demek|ne yap\w*)\b/;
const ARAMA = /\bvar mi|bul|lazim|ihtiyac|ariyorum|oner|kirala|goster|listele|yapacag|gidiyor|gidece|istiyorum|alabilir/;
const guvenlikBolumu = (m) => {
  const soru = SORU.test(m) || m.includes("?");
  if (/yas sinir|kac yas/.test(m) || (KUCUK.test(m) && (KULLANIM.test(m) || (RISKLI.test(m) && !/cocu[gk]|oglum|kizim|kardesim/.test(m))))) return "18 yaş altı";
  return soru && KULLANIM.test(m) && !/\bvar mi/.test(m) ? "Güvenli kullanım" : null;
};

export function simulasyonSaglayici() {
  let no = 0;
  const cagir = (...c) => ({ metin: "", cagrilar: c.map(([ad, arg]) => ({ id: `sim-${++no}`, ad, arg })) });
  const bitir = (s) => ({ ...s, icerik: { role: "model", parts: [...(s.metin ? [{ text: s.metin }] : []), ...s.cagrilar.map((c) => ({ functionCall: { id: c.id, name: c.ad, args: c.arg } }))] }, kullanim: { giren: null, cikan: null } });
  return {
    ad: "simulation", simule: true, model: "kurallı simülasyon",
    async uret({ sistem, icerik, araclar }) {
      const son = icerik.at(-1);
      const soru = [...icerik].reverse().find((c) => c.role === "user" && c.parts[0].text)?.parts[0].text ?? "";
      const mesaj = sadeMetin(soru.split("MESAJ:").at(-1));
      const sonuc = son.parts.filter((p) => p.functionResponse).map((p) => ({ ad: p.functionResponse.name, v: p.functionResponse.response }));
      if (araclar.some((a) => a.name === "donem_ozeti")) return bitir(yonetici(mesaj, sonuc, cagir, new Set(araclar.map((a) => a.name))));
      if (sonuc.length) return bitir(musteriSonuc(sonuc));

      const bugun = bugunTR();
      const tarihler = mesaj && soru.split("MESAJ:").at(-1).match(/\d{4}-\d{2}-\d{2}/g);
      const cumartesi = gunEkle(bugun, (6 - new Date(bugun + "T00:00:00Z").getUTCDay() + 7) % 7 || 7);
      const gunler = tarihler?.length >= 2 ? { alis: tarihler[0], iade: tarihler[1] } : /hafta sonu/.test(mesaj) ? { alis: cumartesi, iade: gunEkle(cumartesi, 2) } : /yarin/.test(mesaj) ? { alis: gunEkle(bugun, 1), iade: gunEkle(bugun, 2) } : {};
      const gorulen = icerik.flatMap((c) => c.parts).filter((p) => p.functionResponse?.name === "plan_kur").at(-1)?.functionResponse.response.kalemler?.filter((k) => k.secilen) ?? [];
      if (/karsilastir/.test(mesaj) && gorulen.length) {
        const k = gorulen.find((x) => mesaj.includes(sadeMetin(x.urun))) ?? gorulen[0];
        return bitir(cagir(["ilan_karsilastir", { ilan_idler: [k.secilen.numara, ...(k.diger_numaralar ?? [])].slice(0, 3) }]));
      }
      if (/kiralamalarim|talebim|kiralamam /.test(mesaj)) return bitir(cagir(["hesabim", {}]));
      if (/kaca kiraya|kac lira|fiyat belirle/.test(mesaj)) return bitir(cagir(["fiyat_rehberi", { aranan: (URUN.find(([k]) => k.test(mesaj)) ?? URUN[1])[1][0][0] }]));
      const ilan = mesaj.match(/ilan(?: no)? (\d{1,6})|(\d{1,6}) numarali/);
      if (ilan && gunler.alis && /talep|kirala|hazirla/.test(mesaj)) return bitir(cagir(["kiralama_hazirla", { ilan_id: Number(ilan[1] ?? ilan[2]), ...gunler }]));
      const guvenli = guvenlikBolumu(mesaj);
      if (guvenli) return bitir({ metin: (guvenli === "18 yaş altı" && SORU.test(mesaj) && RISKLI.test(mesaj) && !/yas sinir|kac yas/.test(mesaj) ? "Hayır. " : "") + bolumler(sistem).find((x) => x.ad === guvenli).metin, cagrilar: [] });
      const surec = SUREC.find(([k]) => k.test(mesaj));
      const urun = URUN.find(([k]) => k.test(mesaj));
      if (surec && (!urun || /nedir|nasil|ne demek|kural|ne olur/.test(mesaj))) {
        const b = bolumler(sistem).find((x) => x.ad === surec[1]);
        if (b) return bitir({ metin: b.metin, cagrilar: [] });
      }
      // Eşya adı geçen ama ilan istemeyen soru: ilgisiz plan göstermek yerine bilmediğini söyler
      if (urun && SORU.test(mesaj) && !ARAMA.test(mesaj)) return bitir({ metin: "Bu soruyu yanıtlayamıyorum: bu kopyada yapay zekâ bağlı değil, yalnız hazır kurallar çalışıyor. Eşyanın kılavuzuna bakabilir, sahibine ya da Destek sayfasına sorabilirsin. İlan aramamı istersen neye ihtiyacın olduğunu yaz.", cagrilar: [] });
      if (urun) {
        const butce = mesaj.match(/butce\w* (\d[\d ]*)/)?.[1]?.replace(/ /g, "");
        return bitir(cagir(["plan_kur", { baslik: urun[2], kalemler: urun[1].map(([aranan, neden, gerekli = true]) => ({ aranan, neden, gerekli })), ...gunler, ...(butce ? { toplam_butce_tl: Number(butce) } : {}) }]));
      }
      // "Planı yenile", "daha ucuzunu bul", "bu hafta sonu": son plan aynı kalemlerle yeniden kurulur
      const onceki = icerik.flatMap((c) => c.parts).filter((p) => p.functionCall?.name === "plan_kur").at(-1)?.functionCall.args;
      if (onceki && /plani|ucuz|yakin|hafta sonu|yarin/.test(mesaj)) return bitir(cagir(["plan_kur", { baslik: onceki.baslik, kalemler: onceki.kalemler, ...gunler, ...(/ucuz/.test(mesaj) ? { oncelik: "ucuz" } : /yakin/.test(mesaj) ? { oncelik: "yakin" } : {}) }]));
      return bitir({ metin: "Bu, yapay zekâ bağlı olmayan simülasyon. Kamp, matkap, merdiven, film gecesi ya da fotoğraf çekimi için eşya arayabilir; depozito, teslim ve iptal kurallarını anlatabilirim.", cagrilar: [] });
    },
  };
}
function musteriSonuc(sonuc) {
  const hazir = sonuc.find((s) => s.ad === "kiralama_hazirla");
  if (hazir) return { metin: hazir.v.durum === "hazir" ? "Özetin hazır. Bilgileri kontrol et; uygunsa ekrandaki düğmeyle onayla." : hazir.v.aciklama ?? "Özet hazırlanamadı.", cagrilar: [] };
  const plan = sonuc.find((s) => s.ad === "plan_kur")?.v;
  if (plan?.kalemler?.some((k) => k.secilen)) return { metin: `İhtiyacına göre bir plan hazırladım.${plan.butceye_gore ? ` Toplam ${plan.secilenlerin_toplam_kirasi}; bütçene göre ${plan.butceye_gore}.` : ""} Seçimleri değiştirebilirsin.`, cagrilar: [] };
  const ek = sonuc[0];
  if (ek.v.hata) return { metin: ek.v.hata, cagrilar: [] };
  if (ek.ad === "ilan_karsilastir") return { metin: "İlanları yan yana koydum.", cagrilar: [] };
  if (ek.ad === "fiyat_rehberi") return { metin: ek.v.benzer_ilan ? "Benzer ilanların fiyat aralığı aşağıda." : ek.v.aciklama, cagrilar: [] };
  if (ek.ad === "hesabim") return { metin: ek.v.aciklama ?? (ek.v.kiraladiklarim.length ? "Son kiralamaların aşağıda." : "Henüz kiralama kaydın yok."), cagrilar: [] };
  const ilanlar = sonuc.flatMap((s) => (s.v.ilanlar ?? []).slice(0, 2));
  const bos = sonuc.filter((s) => s.v.hata || !s.v.ilanlar?.length).length;
  if (!ilanlar.length) return { metin: sonuc[0].v.hata ?? "Bu ölçütlerle uygun ilan bulamadım. Tarihi ya da semti değiştirip yeniden deneyebilirsin.", cagrilar: [] };
  return { metin: `İhtiyacına uyabilecek ilanlar aşağıda.${bos ? " Bazı ürün türlerinde uygun ilan çıkmadı." : ""} ${ilanlar.map((l) => `[ilan:${l.numara}]`).join(" ")}`, cagrilar: [] };
}
const OZETLER = ["yonetici_ozeti", "pazarlama_ozeti", "operasyon_ozeti"];
function yonetici(mesaj, sonuc, cagir, var_) {
  if (!sonuc.length) {
    const ozet = OZETLER.find((x) => var_.has(x));
    const no = mesaj.match(/kiralama(?: no)? ?#?(\d{1,7})|#(\d{1,7})/);
    if (no && var_.has("kiralama_bak")) return cagir(["kiralama_bak", { kiralama_no: Number(no[1] ?? no[2]) }]);
    if (/^(?:merhaba|selam|gunaydin|iyi gunler)\b/.test(mesaj)) return { metin: "Merhaba. Günün önceliklerini özetleyebilir, göstergeleri yorumlayabilir ya da CRM'in kullanımını anlatabilirim.", cagrilar: [] };
    if (/nasil|nerede|ne demek|kac saat/.test(mesaj)) return cagir(["crm_rehberi", { konu: /kampanya/.test(mesaj) ? (var_.has("yonetici_ozeti") ? "kampanya_onayi" : "kampanya_hazirlama") : /destek|yanit/.test(mesaj) ? "destek" : /kiralama/.test(mesaj) ? "kiralama_yonetimi" : /segment|rfm|kohort/.test(mesaj) ? "segmentler" : "olcu_tanimlari" }]);
    if (/gecik/.test(mesaj) && var_.has("kiralama_listesi")) return cagir(["kiralama_listesi", { odak: "overdue" }]);
    if (/finans|mutabakat|komisyon/.test(mesaj) && var_.has("finans_ozeti")) return cagir(["finans_ozeti", {}]);
    if (/kampanyalar|onay bekleyen kampanya/.test(mesaj) && var_.has("kampanya_durumu")) return cagir(["kampanya_durumu", {}]);
    if (ozet && /gunun|bugun|karar|oncelik|risk|firsat/.test(mesaj) && !/kampanya|taslak/.test(mesaj)) return cagir([ozet, {}]);
    if (/brifing|genel durum/.test(mesaj)) return cagir(...["donem_ozeti", ozet, "rfm_ozeti", "hizmet_ozeti"].filter((x) => var_.has(x)).map((x) => [x, {}]));
    if (/kampanya|taslak/.test(mesaj)) return cagir(["kampanya_taslagi", { rfm_segment: /risk/.test(mesaj) ? "at_risk" : /yeni/.test(mesaj) ? "new" : "hibernating", kanal: "email", ad: "Yeniden görüşelim", gerekce: "Uzun süredir kiralamayan segmente mevsimlik hatırlatma.", mesaj_onerisi: "Bu mevsim ihtiyacın olan eşya yakınında olabilir. Güncel ilanlara göz at." }]);
    if (/rfm|segment/.test(mesaj)) return cagir(["rfm_ozeti", {}]);
    if (/destek|hizmet|talep|oncelik/.test(mesaj)) return cagir(["hizmet_ozeti", {}]);
    return cagir(["donem_ozeti", {}]);
  }
  const { ad, v } = sonuc.find((s) => !s.v.hata) ?? sonuc[0];
  if (v.hata) return { metin: v.hata, cagrilar: [] };
  if (ad === "kampanya_taslagi") return { metin: "Taslak önerisi hazır. Kaydedilmedi ve gönderilmedi; uygun bulursan forma aktarabilirsin.", cagrilar: [] };
  if (ad === "crm_rehberi") return { metin: v.anlatim, cagrilar: [] };
  if (ad === "kiralama_bak") return { metin: `Kiralama ${v.kiralama}: ${v.durum}. ${v.alis} – ${v.iade}, kira ${v.kira_toplami}.`, cagrilar: [] };
  if (ad === "kiralama_listesi") return { metin: `${v.secim}: ${v.toplam}.`, cagrilar: [] };
  if (ad === "kampanya_durumu") return { metin: `Onay bekleyen kampanya: ${v.onay_bekleyen}, aktif: ${v.aktif}.`, cagrilar: [] };
  if (ad === "finans_ozeti") return { metin: `Mutabakat: ${v.mutabakat}.\n${v.kalemler.map((x) => `- ${x.ad}: ${x.deger}`).join("\n")}`, cagrilar: [] };
  if (OZETLER.includes(ad)) {
    const s = ad === "yonetici_ozeti" ? [`Karar bekleyen dosya: ${v.karar_bekleyen.length}`, `Mutabakat: ${v.mutabakat}`, ...v.uyarilar.slice(0, 3)]
      : ad === "pazarlama_ozeti" ? [`Pasifleşme sinyali: ${v.pasiflesme_sinyali}`, `İlk ay dönüşü: ${v.ilk_ay_donusu}`, `Temas önerilmeyen: ${v.temas_disi}`]
      : v.oncelik_sirasi.length ? v.oncelik_sirasi : ["Bekleyen öncelikli iş yok"];
    return { metin: `Kaynak: ${v.kaynak}.\n${s.map((x) => `- ${x}`).join("\n")}`, cagrilar: [] };
  }
  const satir = ad === "donem_ozeti" ? v.gostergeler.map((g) => `- ${g.ad}: ${g.deger}${g.degisim ? ` (${g.degisim})` : ""}`) : ad === "rfm_ozeti" ? v.segmentler.slice(0, 5).map((s) => `- ${s.ad}: ${s.musteri}, pay ${s.pay}`) : [`- Açık talep: ${v.acik_talep}`, ...(v.oncelikli ?? []).slice(0, 4).map((t) => `- ${t.no}: ${t.konu}, öncelik ${t.oncelik}, ilk yanıt ${t.ilk_yanit}`)];
  return { metin: `Kaynak: ${v.kaynak}.\n${satir.join("\n")}`, cagrilar: [] };
}
