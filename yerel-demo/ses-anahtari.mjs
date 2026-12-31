/* ElevenLabs anahtarını panodan alıp .env dosyasına yazar: node yerel-demo/ses-anahtari.mjs
   Anahtar ekrana yazılmaz. Dosyadaki öteki satırlar değişmez. Kısa bir "Merhaba" ile çalışan sesi bulur. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { elevenSeslendirici } from "../ai-app/src/seslendirme.js";

const ENV = path.resolve(import.meta.dirname, "..", ".env");
const MODEL = "eleven_v4";
const ps = (k) => execFileSync("powershell.exe", ["-NoProfile", "-Command", k], { encoding: "utf8" }).trim();
const bitir = (m) => { console.error("\n" + m); process.exit(1); };

const anahtar = ps("Get-Clipboard -Raw");
if (!/^[A-Za-z0-9_-]{20,200}$/.test(anahtar)) bitir("Panoda ElevenLabs anahtarı yok. Sitede anahtarın yanındaki kopyala düğmesine bas, sonra bu komutu yeniden çalıştır.");

const ACIKLAMA = {
  SES_ANAHTAR: "ElevenLabs anahtarı kabul etmedi. Anahtarı oluştururken Text to Speech ve Voices (Read) izinlerini aç.",
  SES_KOTA: "Bu ses ücretsiz hesapta kullanılamıyor ya da aylık hakkın bitmiş.",
  SES_BAGLANTI: "ElevenLabs'e ulaşılamadı. İnternet bağlantını denetle.",
};
const e = (sesNo) => elevenSeslendirici({ anahtarAl: () => anahtar, sesNo, model: MODEL });
let sesler;
try { sesler = await e(null).sesleriAl(); } catch (h) { bitir((ACIKLAMA[h.kod] ?? "ElevenLabs yanıt vermedi.") + " [" + h.message + "]"); }
let secilen = null, son = null;
for (const s of sesler.slice(0, 5)) {
  try { await e(s.no).uret("Merhaba."); secilen = s; break; } catch (h) { son = h; if (h.kod === "SES_ANAHTAR" || h.kod === "SES_BAGLANTI") break; }
}
if (!secilen) bitir("Hesabında kullanılabilen bir ses bulunamadı. ElevenLabs'te Voices > Add a new voice > Voice Design ile bir Türkçe ses oluşturup yeniden dene." + (son ? " " + (ACIKLAMA[son.kod] ?? "") + " [" + son.message + "]" : ""));

const yeni = { ELEVENLABS_API_KEY: anahtar, ELEVENLABS_VOICE_ID: secilen.no };
let metin = existsSync(ENV) ? readFileSync(ENV, "utf8") : "";
const nl = metin.includes("\r\n") ? "\r\n" : "\n";
for (const [k, v] of Object.entries(yeni)) {
  const r = new RegExp("^[ \\t]*" + k + "[ \\t]*=.*$", "m");
  metin = r.test(metin) ? metin.replace(r, () => k + "=" + v) : metin + (metin && !metin.endsWith("\n") ? nl : "") + k + "=" + v + nl;
}
writeFileSync(ENV + ".yeni", metin, "utf8");
renameSync(ENV + ".yeni", ENV);
try { ps("Set-Clipboard -Value ' '"); } catch { /* pano temizlenemedi */ }
console.log("\nTamam, ElevenLabs bağlandı. Seçilen ses: " + secilen.ad + (secilen.turkce ? " (Türkçe)" : "") + "\nŞimdi Claude'a \"anahtarı ekledim\" yaz.");
