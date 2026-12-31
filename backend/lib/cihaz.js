/* =====================================================================
   Oturumun cihaz özeti (backend/lib/cihaz.js) · A02
   ---------------------------------------------------------------------
   Kaynak yalnız girişte kaydedilen tarayıcı kimliğidir (User-Agent). Bilinen
   bir kalıba uymayan bölüm boş (null) döner; tahmin edilmez. Ham metin istemciye
   verilmez. IP adresi ve konum tutulmaz.
   ===================================================================== */

const TARAYICI = [ // sıra önemli: Edge ve Opera kendini Chrome, Chrome kendini Safari olarak da tanıtır
  [/\b(?:Edg|EdgA|EdgiOS)\/\d/, "Edge"],
  [/\b(?:OPR|Opera)\/\d/, "Opera"],
  [/\bSamsungBrowser\/\d/, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\/\d/, "Firefox"],
  [/\b(?:Chrome|CriOS)\/\d/, "Chrome"],
  [/\bVersion\/\d[\d.]* .*\bSafari\/\d/, "Safari"],
];
const SISTEM = [
  [/\biPhone\b/, "iPhone", "phone"],
  [/\biPad\b/, "iPad", "phone"],
  [/\bAndroid\b/, "Android", "phone"],
  [/\bWindows NT\b/, "Windows", "computer"],
  [/\bMacintosh\b/, "Mac", "computer"],
  [/\bCrOS\b/, "ChromeOS", "computer"],
  [/\bLinux\b/, "Linux", "computer"],
];

export function cihazOzeti(ua) {
  const metin = typeof ua === "string" ? ua : "";
  const s = SISTEM.find(([k]) => k.test(metin));
  return { browser: TARAYICI.find(([k]) => k.test(metin))?.[1] ?? null, system: s?.[1] ?? null, kind: s?.[2] ?? null };
}
