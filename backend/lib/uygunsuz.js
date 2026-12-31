/* =====================================================================
   Değerlendirmelerde uygunsuz içerik denetimi (G11, 2026-12-27)
   ---------------------------------------------------------------------
   Küfür, hakaret, tehdit, ayrımcılık ve cinsel taciz ifadelerini Türkçe
   yazımın kaçamaklarıyla birlikte yakalar: rakam/simge (s1kt1r, @mk), harf
   aralığı ve noktalama (o r o s p u, s.i.k.t.i.r), uzatma (siiiktir),
   yıldızlama (s*ktir). Dış servise metin gitmez.
   Kusursuz değildir: kaçırdığı yorum için herkes "Bildir" kullanabilir, ekip
   CRM'den gizler. Olumsuz ama kibar yorum ("berbattı, dolandırıldım gibi
   hissettim") bilerek serbesttir; kişiye yönelik hakaret değil, deneyimdir.
   ===================================================================== */
import { sadeMetin } from "./bolgeler.js";

export const UYGUNSUZ_UYARISI = "Değerlendirmeniz topluluk kurallarına uygun olmayan ifadeler içeriyor. Lütfen metninizi düzenleyerek tekrar deneyin.";

/* Tek kelime kökleri; sadeleştirilmiş (ı→i, ş→s…) kelimenin başından karşılaştırılır. */
const KELIME = [
  ["kufur", /^(?:has+)?siktir|^sik(?:eyim|erim|erler|eriz|ey|ik|iklar|im|imde|imin|tigim|ecegim|ecem|ko)(?:\w{0,6})$|^(?:amk|aq|amq|amina(?:ko\w*)?|aminako\w*|amcik\w*|amcig\w*|ananisik\w*)$|^o(?:ro|ru|r)sp?[bp]?u|^yarra[kg]|^yarag(?:im|i)|^tas+ag(?:im|i)|^dalyara|^got(?:u|un|une|unu|umun|veren\w*|lek\w*|oglan\w*)?$|^bok(?:tan|u|unu|lu|un)?$|^(?:fuck|bitch|asshole|motherf|whore|bullshit)/],
  ["hakaret", /^pezeven[kg]|^gavat|^kahpe|^kaltak|^surtuk|^fahise|^kevase|^kancik|^yavsak|^pust(?:lar|un|sun|luk)?$|^pic(?:ler|sin|lik|in)?$|^serefsiz|^haysiyetsiz|^namussuz|^soysuz|^gerizekal|^salak|^aptal(?!ca)|^dangalak|^embesil|^ahmak|^beyinsiz|^asagilik|^cibilliyetsiz|^itog|^esekog|^sapik|^okuzsun|^hayvansin|^kopeksin/],
  ["ayrimcilik", /^ibne|^nonos|^spastik|^zenci|^nigg|^faggot/],
  ["taciz", /^seks|^porno|^sevis(?:elim|mek|sek)|^azdi(?:m|n|rdi)|^memeleri(?:n|ni)$/],
];
/* Birden çok kelimeden anlaşılanlar; aradaki boşluk tek boşluğa inmiştir. */
const IFADE = [
  ["kufur", /\bsiktir (?:git|ol|lan)|\bamina (?:ko[yd]|k)\b|\bamina ko[yd]\w*|\b(?:ananin?|ananizin?|anasinin?) (?:am|si[kc]|avrad)\w*|\bsenin? (?:ananin?|avradin)\b/],
  ["hakaret", /\bgeri zekal\w*|\bit oglu\b|\bkopeg?in oglu|\besek (?:oglu|herif)|\b(?:hayvan|okuz|mal|manyak) herif|\b(?:mal|manyak|okuz|hayvan) mi(?:sin|siniz)\b|\bmals(?:in|iniz)\b|\bmanyaks(?:in|iniz)\b|\bdefol(?: git)?\b/],
  ["tehdit", /\b(?:seni|sizi|onu) (?:\w+ )?(?:oldur|gebert|dov(?:er|ec)|bicak|vurur|vurac|mahved)\w*|\bgebert(?:irim|ecegim|ecem)\b|\boldurec(?:egim|em)\b|\b(?:kafani|agzini|burnunu|bacaklarini|kemiklerini) (?:burnunu )?(?:kir|dag)\w*|\bevini(?:zi)? (?:bas|yak)(?:ar|ac)\w*|\badresini(?:zi)? biliyorum|\bnerede oturdugunu(?:zu)? biliyor\w*/],
  ["ayrimcilik", /\b(?:pis|igrenc|lanet|kahrolasi|asagilik|cahil) (?:kurt|turk|suriyeli|ermeni|rum|cingene|arap|yahudi|alevi|sunni|hristiyan|multeci|gocmen|escinsel|gey|gay|lezbiyen|trans|kadin|engelli|sakat|koylu)(?:ler|lar)?\b|\b(?:ozurlu|sakat|otistik) (?:mu|mi)s\w*/],
  ["taciz", /\b(?:benimle|bana|seninle) (?:yat|sevis)\w*|\bkoynu(?:na|ma)\b|\b(?:ciplak|nude) (?:foto|resim|gorun)\w*|\b(?:memeler|goguslerin|kalcan|kalcalarin|vucudun)\w* (?:cok |ne )?(?:guzel|seksi|hos|iri|buyuk)|\bescort (?:bayan|kiz)/],
];
/* Bölünerek ya da yıldızlanarak yazılınca da aranan ağır kökler */
const AGIR = ["siktir", "orospu", "pezevenk", "yarrak", "amcik", "serefsiz", "gerizekali", "gotveren", "kahpe", "ibne", "yavsak", "amk", "pic"];

const SIMGE = { "@": "a", 4: "a", 3: "e", "€": "e", 1: "i", "!": "i", "|": "i", 0: "o", 5: "s", $: "s", 7: "t", а: "a", е: "e", о: "o", р: "p", с: "c", х: "x", у: "y", і: "i", ѕ: "s" };
/** Harf içeren parçadaki rakam ve simgeleri harfe çevirir: "s1kt1r" → "siktir". "10", "3.5" ve sondaki "!" aynı kalır. */
const simgeCoz = (parca) => (/\p{L}/u.test(parca) ? parca.replace(/[!|]+$/, "").replace(/[@4310!|5$7€аеорсхуіѕ]/g, (h) => SIMGE[h] ?? h) : parca);
/** "sıktım", "sıktığım" gibi ı'lı kelimeler küfür kökü değildir. */
const masum = (ham) => /^s[ıI]k/.test(ham);

function bak(kelimeler) {
  for (const { ham, sade } of kelimeler) {
    const masumMu = masum(ham);
    const bicimler = new Set([sade, sade.replace(/(.)\1{2,}/g, "$1"), sade.replace(/(.)\1+/g, "$1")]);
    for (const [tur, desen] of KELIME) for (const b of bicimler) if (desen.test(b) && !(masumMu && b.startsWith("sik"))) return tur;
  }
  const cumle = kelimeler.map((k) => k.sade.replace(/(.)\1{2,}/g, "$1")).join(" ");
  for (const [tur, desen] of IFADE) if (desen.test(cumle)) return tur;
  return null;
}

/** Uygunsuzsa türünü (kufur, hakaret, tehdit, ayrimcilik, taciz), değilse null döndürür. */
export function uygunsuzMu(metin) {
  const ham = String(metin ?? "").normalize("NFKC").replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, "").replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
  const parcalar = ham.split(/\s+/).filter(Boolean).map(simgeCoz);
  const kelimeler = parcalar.flatMap((p) => p.split(/[^\p{L}\p{N}]+/u)).filter(Boolean).map((k) => ({ ham: k, sade: sadeMetin(k).replace(/ /g, "") })).filter((k) => k.sade);
  const ilk = bak(kelimeler);
  if (ilk) return ilk;
  if (/(?:^|[^\p{L}])[oö]\.?ç(?:$|[^\p{L}])/u.test(ham)) return "hakaret"; // kısaltma

  // Araya noktalama konmuş tek parça: "o-ro-spu", "am.k"
  for (const p of parcalar) {
    if (!/\p{L}[^\p{L}\p{N}\s]+\p{L}/u.test(p) || p.includes("/")) continue;
    const bitisik = p.replace(/[^\p{L}\p{N}]+/gu, "");
    const tur = AGIR.some((k) => sadeMetin(bitisik).startsWith(k)) && !masum(bitisik) ? "kufur" : null;
    if (tur) return tur;
  }
  // Harf harf yazım: "o r o s p u", "a m k" (en az üç tek harf yan yana)
  for (let i = 0; i < kelimeler.length; i++) {
    let birlesik = "", j = i;
    while (j < kelimeler.length && kelimeler[j].sade.length === 1) birlesik += kelimeler[j++].sade;
    if (j - i >= 3) {
      if (AGIR.some((k) => birlesik.replace(/(.)\1+/g, "$1").includes(k.replace(/(.)\1+/g, "$1")))) return "kufur";
      i = j;
    }
  }
  // İkiye bölünmüş uzun kökler: "sik tir", "oros pu" (kısa ya da özel adla karışan kökler bakılmaz: "Şeref siz")
  for (let i = 0; i + 1 < kelimeler.length; i++) {
    const ikili = kelimeler[i].sade + kelimeler[i + 1].sade;
    if (["siktir", "orospu", "pezevenk"].some((k) => ikili.startsWith(k)) && !masum(kelimeler[i].ham)) return "kufur";
  }
  // Yıldızlanmış yazım: "s*ktir", "or***u" (harflerin en az yarısı açık ve ilk harf duruyor)
  for (const p of ham.split(/\s+/)) {
    const m = p.replace(/^[^\p{L}*]+|[^\p{L}*]+$/gu, "");
    if (!/^\p{L}.*\*/u.test(m)) continue;
    const desen = [...m].map((h) => (h === "*" ? "." : sadeMetin(h))).join("");
    const acik = desen.replace(/\./g, "").length;
    if (!/^[a-z.]+$/.test(desen) || acik * 2 < desen.length) continue;
    if (AGIR.some((k) => desen.length >= k.length && new RegExp(`^${desen.slice(0, k.length)}$`).test(k))) return "kufur";
  }
  return null;
}
