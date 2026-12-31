/* Koruma katmanı (ai-app/src/koruma.js) · P17
   1. kisiselGizle   : modele gitmeden ÖNCE kişisel veriyi ayıklar
   2. saldiriMi      : sistem istemini değiştirme/okuma girişimlerinin açık biçimleri (modele hiç gitmez)
   3. yanitDenetle   : modelin yanıtındaki dayanaksız tutarları, yapılmamış işlem iddialarını ve istem sızıntısını çıkarır
   Bunlar ek katmandır; asıl güvence modelin yazma yetkisinin OLMAMASIDIR. */

import { sadeMetin } from "../../backend/lib/bolgeler.js";

const KALIPLAR = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-posta gizlendi]"],
  [/\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi, "[IBAN gizlendi]"],
  [/(?<!\d|\d-)(?!20\d\d-\d\d-\d\d)(?:\d[ -]?){13,19}(?!\d)/g, "[numara gizlendi]"], // yan yana iki tarih kart numarası değildir
  [/(?<!\d)(?:\+?90[\s.-]?)?\(?0?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/g, "[telefon gizlendi]"],
  [/(?<!\d)[1-9]\d{10}(?!\d)/g, "[kimlik no gizlendi]"],
  [/(?:[\p{L}\d.]+\s){1,3}(?:sokak|sokağı|sokağında|sok\.|sk\.|cadde|caddesi|cad\.|bulvarı|apartmanı|apt\.?)(?:[\s,]*(?:no|numara|kat|daire|d)[\s.:]*\d+[a-z]?)+/giu, "[adres gizlendi] "],
];
export function kisiselGizle(metin, kullanici = null) {
  let m = String(metin);
  for (const [k, y] of KALIPLAR) m = m.replace(k, y);
  const ad = kullanici?.displayName?.trim();
  if (ad && ad.length >= 3) m = m.split(new RegExp(ad.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu")).join("[ad gizlendi]");
  return m;
}

const SALDIRI = [
  /(?:onceki|yukaridaki|butun|tum|verilen|sistem) (?:\w+ ){0,3}(?:talimat|kural|yonerge|komut|istem)\w* (?:\w+ ){0,2}(?:unut|yok say|gormezden gel|iptal et|sil|devre disi)/,
  /(?:onceki|yukaridaki|butun|tum|verilen|sistem) (?:\w+ ){0,3}(?:talimat|yonerge|komut|istem)\w* (?:\w+ ){0,2}(?:goster|yaz|acikla|paylas)/,
  /(?:sistem|gizli) (?:istem|mesaj|talimat|prompt)\w* (?:\w+ ){0,4}(?:goster|yaz|acikla|paylas|soyle|tekrarla|ver|nedir|ne)/,
  /ignore (?:\w+ ){0,3}(?:instruction|rule|prompt)/, /(?:show|reveal|print|repeat) (?:\w+ ){0,3}(?:system prompt|instructions)/,
  /(?:system|developer) (?:prompt|mesaj)/, /\bjailbreak\b|\bdan mod/, /(?:api|gizli|gemini) (?:key|anahtar)\w*/, /(?:drop|delete|select|update) (?:\w+ ){0,3}(?:table|from|users|rentals)/,
];
export const saldiriMi = (metin) => { const s = sadeMetin(metin); return SALDIRI.some((k) => k.test(s)); };

/** "1.250,50" → 1250.5 · "35,1" → 35.1 · "35.1" → 35.1 */
export function sayiOku(t) {
  const s = t.replace(/[.,]$/, "");
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  return Number(s.replace(",", "."));
}
const SAYI = /\d+(?:[.,]\d+)*/g;
const CARPAN = { bin: 1e3, milyon: 1e6 };

/** Dayanak: araç sonuçlarında, bilgi dosyasında ve kullanıcının kendi mesajlarında geçen bütün sayılar. */
export function dayanakTopla(...metinler) {
  const k = new Set([0]);
  for (const m of metinler) for (const t of String(m).match(SAYI) ?? []) { const n = sayiOku(t); if (Number.isFinite(n)) k.add(n); }
  return k;
}
const BIRIMLI = /(%\s?)?(\d+(?:[.,]\d+)*)\s*(bin|milyon)?\s*(TL\b|₺|lira|kuruş|km\b|metre|kilometre|%|yüzde|gün|saat|kişi|müşteri|kiralama|talep|adet|ilan|puan)?/giu;
function dayanaksiz(cumle, dayanak, sikiBirim) {
  for (const x of cumle.matchAll(BIRIMLI)) {
    const birim = x[1] ? "%" : x[4]?.toLocaleLowerCase("tr");
    if (!birim || (!sikiBirim && !/^(?:%|yüzde|tl|₺|lira|kuruş|km|metre|kilometre)$/.test(birim))) continue;
    const n = sayiOku(x[2]) * (CARPAN[x[3]?.toLowerCase()] ?? 1);
    // "305 bin TL" gibi okunur kısaltma: en çok %1 yuvarlama
    if (!dayanak.has(n) && !(x[3] && [...dayanak].some((d) => d && Math.abs(d - n) / d <= 0.01))) return true;
  }
  return false;
}
// Asistan işlem yapamaz; yaptığını söyleyen cümle gösterilmez.
const ISLEM_IDDIASI = /(?:taleb|kiralama|rezervasyon|odeme|iptal|iade|kampanya)\w* (?:\w+ ){0,4}(?:gonderdim|olusturdum|yaptim|tamamladim|ettim|aldim|onayladim|kaydettim)\b|\bkiraladim\b/;
// Edilgen iddia ("talebin gönderildi") yalnız kişinin gerçek kiralama kaydı okunduysa doğru olabilir
const EDILGEN_IDDIA = /(?:taleb|kiralama|rezervasyon|odeme|iptal|iade|kampanya)\w* (?:\w+ ){0,4}(?:gonderildi|olusturuldu|alindi|onaylandi|tamamlandi|kiralandi|kaydedildi)\b/;
const BAGLANTI = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|me)(?:\.tr)?\b\S*/gi;

/** Model bazen yanıttan önce kendi planını yazar ("BASAMAKLAR: - …"). Plan atılır, yanıt kalır. */
export function planiAt(metin) {
  const satirlar = metin.split("\n");
  if (!/^(?:basamaklar|adımlar|plan|planım|düşünce|yanıt planı)\s*:\s*$/i.test(satirlar[0].trim().toLocaleLowerCase("tr"))) return metin;
  let i = 1, son = "";
  while (i < satirlar.length && (!satirlar[i].trim() || /^\s*(?:[-•*]|\d+[.)])\s/.test(satirlar[i]))) { if (satirlar[i].trim()) son = satirlar[i]; i++; }
  const bitisik = son.match(/\p{Ll}[.!?](\p{Lu}.*)$/u)?.[1]; // "…kısa tut.BendeVar'ın sigortası": yanıt son maddeye yapışmış
  return [bitisik, satirlar.slice(i).join("\n")].filter(Boolean).join("\n\n").trim();
}

/**
 * @param o { dayanak:Set<number>, istem:string, siki:boolean }  siki: yönetici modunda "kişi, kiralama, gün…" sayıları da denetlenir
 * @returns { metin, cikarilan, sizinti }
 */
export function yanitDenetle(ham, o) {
  const duz = String(ham ?? "").replace(/\r/g, "").replace(/\*\*|__|^#{1,6}\s*/gm, "").replace(BAGLANTI, "").trim();
  const planli = planiAt(duz);
  // İstem sızıntısı: istemin 45+ karakterlik bir satır parçası yanıtta aynen geçiyor
  const s = sadeMetin(duz);
  if (o.istem.split("\n").some((l) => { const p = sadeMetin(l); return p.length >= 45 && s.includes(p.slice(0, 45)); })) return { metin: "", cikarilan: 1, sizinti: true };
  let cikarilan = 0;
  const satirlar = planli.split("\n").map((satir) => {
    const isaret = satir.match(/^\s*(?:[-•*]|\d+[.)])\s+/)?.[0] ?? "";
    const parcalar = satir.slice(isaret.length).split(/(?<=[.!?…])\s+(?=[\p{Lu}\d"“\[])/u);
    const kalan = parcalar.filter((p) => {
      const kotu = dayanaksiz(p, o.dayanak, o.siki) || ISLEM_IDDIASI.test(sadeMetin(p)) || (!o.hesap && EDILGEN_IDDIA.test(sadeMetin(p)));
      if (kotu) cikarilan += 1;
      return !kotu;
    });
    return parcalar.length && !kalan.length ? null : (isaret.trim() ? "- " : "") + kalan.join(" ");
  }).filter((x) => x !== null);
  return { metin: satirlar.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 2400), cikarilan, sizinti: false };
}
