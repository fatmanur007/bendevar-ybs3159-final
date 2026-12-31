/* =====================================================================
   BendeVar 2.0 — sunucu girişi (backend/index.js) · P04
   npm start  →  http://127.0.0.1:8765
   ===================================================================== */

import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { getMeta, openDatabase } from "../database/database.js";
import { migrationStatus } from "../database/migrate.js";

function dur(mesaj) {
  console.error(`Sunucu başlatılmadı: ${mesaj}`);
  process.exit(1);
}

let config;
try {
  config = loadConfig();
} catch (hata) {
  dur(hata.message);
}

const db = openDatabase(config.databasePath);
const durum = migrationStatus(db);
if (durum.changed.length) dur(`uygulanmış göç dosyası değişmiş (${durum.changed.map((g) => g.version).join(", ")}).`);
if (durum.pending.length) dur(`bekleyen göç var (${durum.pending.map((g) => g.version).join(", ")}). Önce: npm run db:migrate`);
const ortam = getMeta(db, "environment");
if (ortam !== config.nodeEnv) dur(`veri tabanı "${ortam}" ortamına ait, sunucu "${config.nodeEnv}" ortamında.`);

const app = await buildApp({ config, db });
await app.listen({ host: config.host, port: config.port });
const { port } = app.server.address();
console.log(`BendeVar sunucusu hazır (${config.nodeEnv}): http://${config.host}:${port}/`);

let kapaniyor = false;
async function kapat(sinyal) {
  if (kapaniyor) return;
  kapaniyor = true;
  console.log(`${sinyal} alındı, sunucu kapanıyor…`);
  await app.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", () => kapat("SIGINT"));
process.on("SIGTERM", () => kapat("SIGTERM"));
