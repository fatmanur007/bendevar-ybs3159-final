/* =====================================================================
   İlan fotoğrafı işleme ve saklama (backend/lib/gorsel.js) · P07
   ---------------------------------------------------------------------
   Yükleme zinciri (her adım sunucuda):
   1. Boyut: @fastify/multipart dosyayı en çok MAKS_BAYT okur; aşarsa 413.
   2. Gerçek dosya imzası: ilk baytlar JPEG, PNG ya da WebP olmalı. Dosya adı,
      uzantı ve tarayıcının bildirdiği tür YALNIZ BAŞINA güvenilmez. SVG, GIF,
      HEIC, PDF, ZIP ve çalıştırılabilir dosyalar (MZ, ELF, #!) reddedilir.
   3. Kod çözme: sharp (libvips) görüntüyü piksel sınırıyla açar
      (sıkıştırma bombasına karşı); bozuk dosya 415 olur.
   4. Yeniden kodlama: EXIF yönü uygulanır, sonra görüntü WebP olarak SIFIRDAN
      yazılır. sharp çıktısına meta veri eklenmez: EXIF, GPS konumu, cihaz
      modeli, XMP, IPTC ve gömülü küçük resimler çıktıda yoktur.
   5. Saklama: rastgele 128 bit adla, statik kökün DIŞINDA (config.uploadDir).
      Kullanıcının verdiği dosya adı hiçbir yerde kullanılmaz.
   6. Erişim: /api/images/:anahtar ilanın durumuna bakar. Yayındaki ilanın
      fotoğrafı herkese, diğerleri yalnız sahibine açıktır.
   ===================================================================== */

import { randomBytes } from "node:crypto";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

sharp.cache(false); // işlenen görüntüler bellekte birikmesin
sharp.concurrency(2);

export const MAKS_BAYT = 10 * 1024 * 1024; // 10 MB
export const ILAN_BASINA_GORSEL = 8;
export const EN_KUCUK_KENAR = 320; // piksel
const PIKSEL_SINIRI = 50_000_000; // ~50 MP
const BUYUK = 1600;
const KUCUK = 640;

export const ANAHTAR = /^[a-f0-9]{32}$/;
const YOL_ONEKI = "yukleme/";

/** İlk baytlara bakarak gerçek türü bulur; izinli değilse null. */
export function dosyaImzasi(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export class GorselHatasi extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Ham dosyayı doğrular ve meta verisiz iki WebP boyutu üretir. */
export async function gorseliIsle(ham) {
  const tur = dosyaImzasi(ham);
  if (!tur) {
    throw new GorselHatasi(415, "UNSUPPORTED_IMAGE", "Yalnız JPEG, PNG ya da WebP fotoğraf yükleyebilirsin.");
  }
  const ac = () => sharp(ham, { limitInputPixels: PIKSEL_SINIRI, failOn: "error", animated: false });
  let meta;
  try {
    meta = await ac().metadata();
  } catch {
    throw new GorselHatasi(415, "IMAGE_UNREADABLE", "Bu dosya açılamadı. Bozuk olabilir; başka bir fotoğraf dene.");
  }
  if (meta.format !== tur) {
    throw new GorselHatasi(415, "IMAGE_MISMATCH", "Dosyanın içeriği türüyle uyuşmuyor. Başka bir fotoğraf dene.");
  }
  // Kısa kenar yön (EXIF orientation) değişse de aynıdır
  if (!(Math.min(meta.width, meta.height) >= EN_KUCUK_KENAR)) {
    throw new GorselHatasi(422, "IMAGE_TOO_SMALL", `Fotoğrafın kısa kenarı en az ${EN_KUCUK_KENAR} piksel olmalı.`);
  }
  try {
    const buyuk = await ac().rotate().resize({ width: BUYUK, height: BUYUK, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    const kucuk = await ac().rotate().resize({ width: KUCUK, height: KUCUK, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 76 }).toBuffer();
    return { buyuk: buyuk.data, kucuk, width: buyuk.info.width, height: buyuk.info.height };
  } catch {
    throw new GorselHatasi(415, "IMAGE_UNREADABLE", "Bu dosya işlenemedi. Başka bir fotoğraf dene.");
  }
}

/** İşlenmiş dosyaları yazar; veri tabanına yazılacak yolu döner. */
export function gorseliSakla(dizin, islenmis) {
  mkdirSync(dizin, { recursive: true });
  const anahtar = randomBytes(16).toString("hex");
  writeFileSync(path.join(dizin, `${anahtar}.webp`), islenmis.buyuk, { flag: "wx", mode: 0o600 });
  writeFileSync(path.join(dizin, `${anahtar}-${KUCUK}.webp`), islenmis.kucuk, { flag: "wx", mode: 0o600 });
  return `${YOL_ONEKI}${anahtar}.webp`;
}

/** Yüklenmiş fotoğrafın anahtarı (demo görseller için null). */
export function yolAnahtari(yol) {
  if (typeof yol !== "string" || !yol.startsWith(YOL_ONEKI)) return null;
  const a = yol.slice(YOL_ONEKI.length, -".webp".length);
  return ANAHTAR.test(a) ? a : null;
}

export function dosyaYolu(dizin, anahtar, kucuk = false) {
  if (!ANAHTAR.test(anahtar)) throw new Error("geçersiz anahtar");
  return path.join(dizin, kucuk ? `${anahtar}-${KUCUK}.webp` : `${anahtar}.webp`);
}

export function gorselDosyalariniSil(dizin, yol) {
  const a = yolAnahtari(yol);
  if (!a) return;
  for (const k of [false, true]) {
    try {
      unlinkSync(dosyaYolu(dizin, a, k));
    } catch {}
  }
}

/** Tarayıcıya verilen adres. Demo görseller statik dosyadır; yüklenenler erişim denetimli uçtan gelir. */
export function gorselSrc(yol, { kucuk = false } = {}) {
  const a = yolAnahtari(yol);
  if (!a) return yol;
  return `/api/images/${a}${kucuk ? "?boyut=kucuk" : ""}`;
}
