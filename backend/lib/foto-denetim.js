/* =====================================================================
   Fotoğraf denetimi (backend/lib/foto-denetim.js) · 2026-12-25
   ---------------------------------------------------------------------
   Sunucunun kendi ölçebildikleri: netlik, benzerlik özeti ve dosyadaki düzenleme programı izi.
   Fotoğraftaki eşyayı TANIMAZ: nesne tanıyan bir servis bağlı değildir, fotoğraf hiçbir yere gönderilmez.
   Sonuç yalnız uyarıdır; ilanı engellemez, sahtelik kararı vermez, fotoğrafı değiştirmez.
   ===================================================================== */

import sharp from "sharp";

const PIKSEL_SINIRI = 50_000_000;
/** Laplace farkının değişintisi. Sitedeki 108 net fotoğrafta en düşük 33; aynı fotoğraflar belirgin bulanıklaştırılınca ortanca 14 (2026-12-25 ölçümü). */
export const BULANIK_ESIK = 20;
/** 64 bitlik özetler arasında en çok bu kadar bit farklıysa aynı kare sayılır. */
export const BENZER_ESIK = 5;
const LAPLACE = { width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], scale: 1, offset: 128 };

const IZLER = [
  [/trainedAlgorithmicMedia|compositeWithTrained|midjourney|dall[·\- ]?e|stable diffusion|firefly/i, "yapay zekâ aracı"],
  [/photoshop|lightroom/i, "Adobe Photoshop / Lightroom"], [/\bgimp\b/i, "GIMP"], [/canva/i, "Canva"], [/picsart/i, "PicsArt"], [/snapseed/i, "Snapseed"], [/facetune/i, "Facetune"],
];
/** Dosyanın üst bilgisinde yazan program. Bulunmaması düzenlenmediğini göstermez. */
export function duzenlemeIzi(meta) {
  const metin = [meta.exif, meta.xmp, meta.iptc].filter(Boolean).map((b) => b.toString("latin1").replaceAll("\0", "")).join(" ") + " " + (meta.comments ?? []).map((c) => `${c.keyword} ${c.text}`).join(" ");
  return IZLER.find(([r]) => r.test(metin))?.[1] ?? null;
}

export async function fotoOlc(ham) {
  const ac = () => sharp(ham, { limitInputPixels: PIKSEL_SINIRI, failOn: "error", animated: false });
  const [meta, fark, kucuk] = await Promise.all([
    ac().metadata(),
    ac().rotate().greyscale().resize({ width: 640, height: 640, fit: "inside" }).convolve(LAPLACE).raw().toBuffer(),
    ac().rotate().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer(),
  ]);
  let t = 0;
  let k = 0;
  for (const v of fark) { t += v; k += v * v; }
  let ozet = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) ozet = (ozet << 1n) | (kucuk[y * 9 + x] > kucuk[y * 9 + x + 1] ? 1n : 0n);
  return { sharpness: Math.max(0, k / fark.length - (t / fark.length) ** 2), dhash: ozet.toString(16).padStart(16, "0"), editor: duzenlemeIzi(meta) };
}

export const bulanikMi = (netlik) => netlik < BULANIK_ESIK;
export function benzerMi(a, b) {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let n = 0;
  while (x) { x &= x - 1n; n++; }
  return n <= BENZER_ESIK;
}
