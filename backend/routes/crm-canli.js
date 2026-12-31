/* =====================================================================
   CRM canlı güncelleme ve ortak göstergeler (backend/routes/crm-canli.js)
   ---------------------------------------------------------------------
     GET /crm/indicators   Modül göstergeleri ve grafik verileri; tek hesap lib/crm-gosterge.js
     GET /crm/stream       Sunucudan gelen olaylar (SSE). Kayıt içeriği taşımaz, yalnız değişen konunun özetini.
     GET /crm/changes      Aynı bilgi tek yanıtta. ?since=<damga>&wait=1 ile değişiklik olana kadar (en çok 25 sn)
                           bekler: SSE'yi biriktiren ara sunucularda (Cloudflare hızlı tüneli) kullanılır.
   Oturum ve rol her bildirimden önce veritabanından yeniden denetlenir; kapanan oturuma bildirim gitmez.
   ===================================================================== */

import { kiradakiIlanlar } from "../lib/crm-esya.js";
import { gostergeler } from "../lib/crm-gosterge.js";
import { RFM_SEGMENTLER } from "../lib/crm-metrik.js";
import { rolVar } from "../lib/crm-yetki.js";
import { bugunTR, gecerliTarih } from "../lib/tarih.js";
import { AppError } from "../lib/util.js";
import { requireRoles } from "../security.js";

const EKIP = requireRoles("admin", "ops", "marketing");
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const MODULLER = ["overview", "customers", "rentals", "items", "listings", "support", "analytics"];
const LISTE_SUZGECI = ["q", "status", "stage", "payment", "dispute", "focus", "valid", "state", "listed", "availability", "priority", "assigned", "sla", "resolution", "kind", "lifecycle", "activity", "segment", "account", "signup", "archived", "r", "f"];
const GORENLER = { overview: ["admin", "ops"], support: ["admin", "ops"], analytics: ["admin", "marketing"] }; // ötekiler üç role açık
const BEKLE_MS = 25_000;
const NABIZ_MS = 15_000;
const OMUR_MS = 5 * 60_000; // bağlantı 5 dakikada bir yenilenir; yeni bağlantı oturum denetiminden baştan geçer
const KISI_BASI = 12;

export async function crmCanliRoutes(app, { ctx }) {
  const { db, crm, canli } = ctx;
  const oturum = db.prepare("SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'");
  const roller = db.prepare("SELECT role FROM user_roles WHERE user_id = ?");
  const acik = new Map(); // kişi → açık bağlantı sayısı
  const bitir = new Set();

  /** Oturum hâlâ geçerliyse güncel roller, değilse null. */
  const guncelRoller = (req) => {
    if (!oturum.get(req.session.id, new Date().toISOString())) return null;
    const l = roller.all(req.user.id).map((r) => r.role);
    return rolVar(l, ["admin", "ops", "marketing"]) ? l : null;
  };
  const yerAc = (req) => {
    const n = acik.get(req.user.id) ?? 0;
    if (n >= KISI_BASI) throw new AppError(429, "TOO_MANY_STREAMS", "Çok fazla CRM ekranı açık. Kullanmadıklarını kapat.");
    acik.set(req.user.id, n + 1);
    return () => { const k = acik.get(req.user.id) - 1; if (k > 0) acik.set(req.user.id, k); else acik.delete(req.user.id); };
  };

  app.addHook("preClose", async () => { for (const f of [...bitir]) f(); });

  app.get("/crm/changes", {
    preHandler: EKIP,
    schema: { querystring: { type: "object", additionalProperties: false, properties: { since: { type: "string", maxLength: 64 }, wait: { type: "string", enum: ["1"] } } } },
  }, async (req, reply) => {
    const simdi = canli.durum(req.user.roles);
    if (!req.query.wait || !req.query.since || req.query.since !== simdi.stamp) return simdi;
    const birak = yerAc(req);
    await new Promise((tamam) => {
      const son = () => { clearTimeout(sure); kes(); bitir.delete(son); reply.raw.off("close", son); tamam(); };
      const sure = setTimeout(son, BEKLE_MS);
      const kes = canli.dinle(() => { if (canli.durum(req.user.roles).stamp !== simdi.stamp) son(); });
      bitir.add(son);
      reply.raw.on("close", son);
    });
    birak();
    const r = guncelRoller(req);
    if (!r) throw new AppError(401, "AUTH_REQUIRED", "Oturumun kapandı. Yeniden giriş yap.");
    return canli.durum(r);
  });

  app.get("/crm/stream", { preHandler: EKIP }, async (req, reply) => {
    if (!String(req.headers.accept ?? "").includes("text/event-stream")) return canli.durum(req.user.roles);
    const birak = yerAc(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { ...reply.getHeaders(), "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no", connection: "keep-alive" });
    let bitti = false;
    const kapat = () => {
      if (bitti) return;
      bitti = true;
      clearInterval(nabiz); clearTimeout(omur); kes(); bitir.delete(kapat); birak();
      res.end();
    };
    let sonDamga = null;
    const yolla = () => {
      const r = guncelRoller(req);
      if (!r) return kapat();
      const d = canli.durum(r);
      if (d.stamp === sonDamga) return;
      sonDamga = d.stamp;
      res.write(`event: durum\ndata: ${JSON.stringify(d)}\n\n`);
    };
    const kes = canli.dinle(yolla);
    const nabiz = setInterval(() => { if (guncelRoller(req)) res.write("event: nabiz\ndata: 1\n\n"); else kapat(); }, NABIZ_MS);
    const omur = setTimeout(kapat, OMUR_MS);
    bitir.add(kapat);
    res.on("close", kapat);
    res.on("error", kapat);
    res.write("retry: 1500\n\n");
    yolla();
  });

  app.get("/crm/indicators", {
    preHandler: EKIP,
    schema: { querystring: { type: "object", additionalProperties: false, properties: {
      module: { type: "string", enum: MODULLER }, source: { type: "string", enum: ["web", "synthetic", "all"] }, start: GUN, end: GUN, category: { type: "string", maxLength: 60 },
      channel: { type: "string", enum: ["web", "app", "referral"] }, dateField: { type: "string", enum: ["created", "start", "end", "completed"] }, scope: { type: "string", enum: ["site", "crm"] },
      ...Object.fromEntries(LISTE_SUZGECI.map((a) => [a, { type: "string", minLength: 1, maxLength: 100 }])) } } }, // liste ekranının kendi süzgeci: kart, grafik ve liste aynı kayıtları anlatır
  }, async (req) => {
    const { module: modul = "customers", start, end, category, channel, dateField, scope } = req.query;
    if (!rolVar(req.user.roles, GORENLER[modul] ?? ["admin", "ops", "marketing"])) throw new AppError(403, "FORBIDDEN", "Bu göstergeler rolüne açık değil.");
    for (const g of [start, end]) if (g && !gecerliTarih(g)) throw new AppError(400, "VALIDATION", "Geçerli bir tarih seç.");
    if (start && end && start > end) throw new AppError(400, "VALIDATION", "Başlangıç günü bitişten sonra olamaz.");
    const k = crm.kaynakAl(req.query.source ?? "all");
    const bugun = bugunTR();
    const ilanlar = ctx.crmIlanlar(k.ad);
    const girdi = {
      veri: k.veri, musteriler: crm.musteriler().filter((m) => k.ad === "all" || (m.source === "synthetic") === (k.ad === "synthetic")).filter((m) => !scope || (m.source !== "synthetic" && (m.userId !== null) === (scope === "site"))), ilanlar,
      segmentler: RFM_SEGMENTLER, esyaListesi: ctx.crmEsyalar(k.ad, ilanlar), kirada: kiradakiIlanlar(k.veri.rentals, bugun), bugun, ilkGun: k.kapsam.bas,
    };
    const suz = Object.fromEntries(LISTE_SUZGECI.filter((a) => req.query[a]).map((a) => [a, req.query[a]]));
    if (Object.keys(suz).length) {
      const kisili = rolVar(req.user.roles, ["admin", "ops"]);
      const f = ctx.crmSuzgec;
      if (modul === "rentals") girdi.veri = { ...k.veri, rentals: k.veri.rentals.filter(f.rentals(suz, k, kisili)) };
      if (modul === "support") girdi.veri = { ...k.veri, tickets: k.veri.tickets.filter(f.tickets(suz, k, req.user.id)) };
      if (modul === "items") girdi.esyaListesi = girdi.esyaListesi.filter(f.items(suz, kisili));
      if (modul === "listings") girdi.ilanlar = ilanlar.filter(f.listings(suz, kisili));
      if (modul === "customers" && kisili) { const s = f.customers(suz); girdi.musteriler = girdi.musteriler.filter((m) => s.has(m.id)); girdi.veri = { ...k.veri, rentals: k.veri.rentals.filter((r) => s.has(r.renterId)) }; }
    }
    const g = gostergeler({ ...girdi, bas: start ?? null, bit: end ?? null, kategori: modul === "support" ? null : category || null, konu: modul === "support" ? category || null : null, kanal: channel ?? null, tarihAlani: dateField ?? "created" });
    const ortak = { source: k.ad, today: bugun, at: new Date().toISOString(), period: start || end ? { start: start ?? null, end: end ?? null } : null, category: category || null };
    if (modul === "analytics") {
      const { support, ...data } = g.analytics(); // destek sayıları pazarlamaya kapalıdır
      return { ...ortak, module: modul, data: rolVar(req.user.roles, ["admin"]) ? { ...data, support } : data };
    }
    if (modul !== "overview") return { ...ortak, module: modul, data: g[modul]() };
    // Genel bakış: büyük sayılar modül ekranlarının dönemsiz sayılarıyla aynı hesaptır (kategori ve kanal ikisine de uygulanır); dönem alt satırda ayrı durur
    const t = gostergeler({ ...girdi, kategori: category || null, kanal: channel ?? null });
    const sade = ({ trend, categories, segments, top, ...x }) => x;
    return { ...ortak, module: modul, data: Object.fromEntries(["customers", "rentals", "items", "listings", "support"].map((m) => [m, sade(t[m]())])), flows: g.flows() };
  });
}
