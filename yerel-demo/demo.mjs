/* BendeVar yerel demo: yalnız örnek verilerle, yalnız bu bilgisayarda çalışır. Ayrıntı: YONERGE.md
   - Veritabanı her açılışta sistemin geçici klasöründe yeniden kurulur; database/data ve .env açılmaz.
   - E-posta kapalı, ödeme ve asistan benzetimdir; sunucunun dışarıya istek atması engellenir.
   - "bagli" yazılırsa (node yerel-demo/demo.mjs 8767 bagli) .env içindeki posta, Gemini, ElevenLabs ve Google ile giriş ayarları kullanılır:
     kodlar GERÇEK e-postayla gider, asistan gerçek modeldir. Veriler yine örnektir, ödeme yine benzetimdir. */
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { baglantiAyarlari, disIstekSuz } from "./baglanti.mjs";
import { ornekFiyatIlanlari } from "./ornek-fiyat.mjs";
import { erisimSayfasi, ornekKiralamalar } from "./ornek-bulusma.mjs";

const PROJE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2] || 8767);
const secenek = process.argv.slice(3);
const bagli = secenek.includes("bagli") ? baglantiAyarlari(PROJE) : null;
const al = (y) => import(pathToFileURL(path.join(PROJE, y)));
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 8765) {
  console.error("Geçersiz port. Örnek: node yerel-demo/demo.mjs 8768");
  process.exit(1);
}
const dolu = await new Promise((r) => { const s = net.connect({ host: "127.0.0.1", port }); s.once("connect", () => { s.destroy(); r(true); }); s.once("error", () => r(false)); });
if (dolu) {
  console.error(port + " portu dolu. Demo zaten açıksa http://localhost:" + port + " adresine git; değilse başka port ver: node yerel-demo/demo.mjs 8768");
  process.exit(1);
}

// Bilgisayardaki gerçek ayarlar bu sürece sızmasın
for (const k of Object.keys(process.env)) if (/SMTP|GOOGLE|GEMINI|SUPPORT_EMAIL|DATABASE|UPLOAD_DIR|PAYMENT|LLM|API_KEY|TOKEN|SECRET/i.test(k)) delete process.env[k];
disIstekSuz(Boolean(bagli));

const klasor = mkdtempSync(path.join(os.tmpdir(), "bendevar-demo-"));
let db = null;
process.on("exit", () => {
  try { if (db) db.close(); } catch { /* zaten kapalı */ }
  try { rmSync(klasor, { recursive: true, force: true }); } catch { /* geçici klasörde kalabilir */ }
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(s, () => process.exit(0));

const { loadConfig } = await al("backend/config.js");
const { openDatabase } = await al("database/database.js");
const { migrateUp } = await al("database/migrate.js");
const { seed } = await al("database/seed.js");
const { kesfet36Ekle } = await al("database/demo-kesfet36.js");
const { demoZenginlestir } = await al("database/demo-zengin.js");
const { demoYorumlariYukle } = await al("database/demo-yorumlar.js");
const { demoTarihleriYay } = await al("database/demo-tarih.js");
const { demoGecmisEkle } = await al("database/demo-gecmis.js");
const { demoAvatarlariEkle } = await al("database/demo-avatar.js");
const { buildApp } = await al("backend/app.js");

const config = loadConfig({
  NODE_ENV: "development", DATABASE_PATH: path.join(klasor, "demo.sqlite"), UPLOAD_DIR: path.join(klasor, "yuklenen"),
  HOST: "127.0.0.1", PORT: String(port), APP_ORIGIN: "http://localhost:" + port,
  EMAIL_PROVIDER: "none", PAYMENT_PROVIDER: "simulation", LLM_PROVIDER: "simulation", LOG_LEVEL: "warn",
  RATE_LIMIT_AUTH_MAX: "1000", RATE_LIMIT_MAX: "100000", EMAIL_RESEND_SECONDS: "0",
  ...(bagli ? { ...bagli, EMAIL_RESEND_SECONDS: "60" } : {}),
});
if (!path.resolve(config.databasePath).startsWith(klasor)) { console.error("Veritabanı geçici klasörde değil, demo açılmadı."); process.exit(1); }

console.log("Örnek veriler hazırlanıyor…");
db = openDatabase(config.databasePath);
migrateUp(db, { environment: config.nodeEnv });
await seed(db, config);
await kesfet36Ekle(db);
demoZenginlestir(db);
demoYorumlariYukle(db, { komisyonBp: 1000 });
demoTarihleriYay(db); // üyelik ve ilan tarihleri aylara yayılır
demoGecmisEkle(db, { komisyonBp: 1000 }); // Keşfet'teki örnek ilanların kiralama ve değerlendirme geçmişi
await demoAvatarlariEkle(db, config.uploadDir);
const { bugunTR, gunEkle } = await al("backend/lib/tarih.js");
const { aciklamaBolumleri } = await al("backend/routes/ilan.js");
const ornek = ornekKiralamalar(db, { yol: config.databasePath, bugun: bugunTR(), gunEkle, aciklamaBolumleri });
if (secenek.includes("fiyat")) console.log(ornekFiyatIlanlari(db, config.databasePath) + " örnek matkap ilanı eklendi (ücret önerisini göstermek için).");
const app = await buildApp({ config, db });
erisimSayfasi(app, ornek);
await app.listen({ host: "127.0.0.1", port });
if (bagli) console.log("Bağlı: e-posta " + config.email.provider + ", asistan " + config.assistant.provider + ", sesli okuma " + (config.speech.enabled ? "ElevenLabs" : "kapalı (anahtar yok)") + ", Google ile giriş " + (config.google.enabled ? "açık" : "kapalı"));
console.log("\nDemo hazır: http://localhost:" + port + "\nÖrnek teslim ve iade: http://localhost:" + port + "/demo-bulusma\nKapatmak için bu pencerede Ctrl+C. Her açılış temiz örnek veriyle başlar.");
