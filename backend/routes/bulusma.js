/* =====================================================================
   Buluşma uçları (backend/routes/bulusma.js)
   ---------------------------------------------------------------------
   GET  /api/rentals/:id/bulusma          durum (iki taraf; kod yalnız gösterene)
   POST /api/rentals/:id/bulusma/kod      kod oluştur ya da yenile (gösteren)
   POST /api/rentals/:id/bulusma/esles    kodu gir (öteki taraf)
   POST /api/rentals/:id/bulusma/vazgec   yanlış başlatılan buluşmayı kapat
   POST /api/rentals/:id/bulusma/onay     kontrol listesiyle kendi onayını ver
   POST /api/rentals/:id/bulusma/sorun    eksik ya da hasarı bildir

   Oturum, taraf, aşama ve gün kuralları burada yeniden yazılmaz: her istek
   kişinin kendi çerezi ve CSRF belirteciyle rentals.js'teki uçlara sorulur.
   Onay ve sorun kaydını da o uçlar yazar; bu dosya veri tabanına dokunmaz.
   ===================================================================== */

import { GOSTEREN, bulusmaDefteri } from "../lib/bulusma.js";
import { AppError } from "../lib/util.js";
import { requireUser } from "../security.js";

const PARAMS = { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } }, required: ["id"] };
const ASAMA = { type: "string", enum: ["teslim", "iade"] };
const govde = (ozellik, zorunlu = []) => ({ type: "object", additionalProperties: false, required: ["stage", ...zorunlu], properties: { stage: ASAMA, ...ozellik } });

const KOSULLAR = {
  teslim: [["durum:gorunum", "Kırık, çatlak ya da yırtık yok"], ["durum:calisma", "Çalıştığına birlikte baktık"], ["durum:temizlik", "Temiz ve kullanıma hazır"]],
  iade: [["durum:gorunum", "Teslimdekinden farklı bir hasar yok"], ["durum:calisma", "Çalıştığına birlikte baktık"], ["durum:temizlik", "Temiz geri verildi"]],
};

export async function bulusmaRoutes(app) {
  const defter = bulusmaDefteri();

  /** Mevcut kiralama uçlarına kişinin kendi kimliğiyle gider; ret olduğu gibi döner. */
  async function sor(req, method, yol, body) {
    const headers = { "x-ic-istek": "bulusma" };
    for (const h of ["cookie", "x-csrf-token", "origin", "host", "sec-fetch-site", "user-agent"]) if (req.headers[h]) headers[h] = req.headers[h];
    const y = await app.inject({ method, url: `/api/rentals/${req.params.id}${yol}`, headers, remoteAddress: req.ip, ...(body ? { payload: body } : {}) });
    const v = y.json();
    if (y.statusCode >= 400) throw new AppError(y.statusCode, v.error?.code ?? "ERROR", v.error?.message ?? "İşlem tamamlanamadı.", v.error?.fields);
    return v.rental;
  }
  const onayi = (r, asama, rol) => (asama === "teslim" ? r.handover : r.return)[rol === "owner" ? "ownerConfirmedAt" : "renterConfirmedAt"];
  const karsi = (rol) => (rol === "owner" ? "renter" : "owner");

  /** Şu an hangi buluşma açık? Mevcut "actions" kuralından çıkar. */
  function asamaBul(r) {
    if (r.status === "confirmed") return r.actions.includes("confirmHandover") || onayi(r, "teslim", r.role) ? "teslim" : null;
    return r.status === "in_progress" ? "iade" : null;
  }
  const acikSorunlar = (r, asama) => r.damageReports.filter((d) => d.status === "open" && (asama === "teslim" ? d.stage === "handover" : d.stage !== "handover"));
  const listeYap = (r, asama) => [
    { id: "esya", group: "parca", label: r.listing?.title ?? "Eşya" },
    ...(r.listing?.contents ?? []).map((p, i) => ({ id: `parca:${i + 1}`, group: "parca", label: p })),
    ...KOSULLAR[asama].map(([id, label]) => ({ id, group: "durum", label })),
  ];

  function yanit(r) {
    const asama = asamaBul(r);
    const ortak = {
      boot: defter.acilis, stage: asama, role: r.role,
      // İstemci kiralamayı yalnız bu değişince yeniden yükler
      version: [r.status, r.handover.ownerConfirmedAt, r.handover.renterConfirmedAt, r.return.ownerConfirmedAt, r.return.renterConfirmedAt, r.damageReports.map((d) => d.id + d.status)].join("|"),
    };
    if (!asama) return { meeting: ortak };
    return {
      meeting: {
        ...ortak,
        shows: GOSTEREN[asama] === r.role,
        ...defter.durum(r.id, asama, r.role),
        checklist: defter.liste(r.id, asama),
        myApprovalAt: onayi(r, asama, r.role),
        theirApprovalAt: onayi(r, asama, karsi(r.role)),
        openReports: acikSorunlar(r, asama).map((d) => ({ id: d.id, mine: d.mine, description: d.description })),
      },
    };
  }
  /** Kiralamayı okur ve ekrandaki aşamanın hâlâ geçerli olduğunu doğrular. */
  async function hazirla(req) {
    const r = await sor(req, "GET", "");
    if (asamaBul(r) !== req.body.stage) {
      throw new AppError(409, "STAGE_CHANGED", asamaBul(r) ? "Kiralama başka bir adıma geçti. Ekran güncelleniyor." : "Bu kiralamada şu an teslim ya da iade yapılamaz.");
    }
    return r;
  }
  function eslesmisOlmali(r, asama) {
    const liste = defter.liste(r.id, asama);
    if (!liste) throw new AppError(409, "NOT_MATCHED", "Önce buluşma koduyla eşleşin.");
    return liste;
  }

  app.get("/rentals/:id/bulusma", { preHandler: requireUser, schema: { params: PARAMS } }, async (req) => yanit(await sor(req, "GET", "")));

  app.post("/rentals/:id/bulusma/kod", { preHandler: requireUser, schema: { params: PARAMS, body: govde({ renew: { type: "boolean" } }) } }, async (req) => {
    const r = await hazirla(req);
    if (GOSTEREN[req.body.stage] !== r.role) throw new AppError(403, "FORBIDDEN", req.body.stage === "teslim" ? "Teslim kodunu eşya sahibi gösterir." : "İade kodunu kiracı gösterir.");
    defter.kodAc(r.id, req.body.stage, { yenile: req.body.renew === true });
    return yanit(r);
  });

  app.post(
    "/rentals/:id/bulusma/esles",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 20, timeWindow: 60 * 1000, keyGenerator: (req) => `bulusma:${req.user?.id ?? req.ip}` } },
      schema: { params: PARAMS, body: govde({ code: { type: "string", pattern: "^[0-9]{6}$" } }, ["code"]) },
    },
    async (req) => {
      const r = await hazirla(req);
      if (GOSTEREN[req.body.stage] === r.role) throw new AppError(403, "FORBIDDEN", "Kodu karşı taraf kendi ekranında girer.");
      const s = defter.esles(r.id, req.body.stage, req.body.code, () => listeYap(r, req.body.stage));
      return { ...yanit(r), replay: s.replay };
    },
  );

  app.post("/rentals/:id/bulusma/vazgec", { preHandler: requireUser, schema: { params: PARAMS, body: govde({}) } }, async (req) => {
    const r = await hazirla(req);
    defter.vazgec(r.id, req.body.stage);
    return yanit(r);
  });

  const KALEMLER = { type: "array", maxItems: 100, items: { type: "string", maxLength: 40 } };
  app.post("/rentals/:id/bulusma/onay", { preHandler: requireUser, schema: { params: PARAMS, body: govde({ checked: KALEMLER, withIssue: { type: "boolean" } }, ["checked"]) } }, async (req) => {
    const asama = req.body.stage;
    const once = await sor(req, "GET", "");
    if (onayi(once, asama, once.role)) return { ...yanit(once), replay: true }; // çift tıklama
    const r = await hazirla(req);
    const liste = eslesmisOlmali(r, asama);
    const sorun = acikSorunlar(r, asama).length > 0;
    if (sorun && asama === "teslim") throw new AppError(409, "ISSUE_OPEN", "Açık bir eksik ya da hasar bildirimi var. Çözülüp geri çekilmeden teslim onaylanmaz.");
    if (sorun !== (req.body.withIssue === true)) {
      throw new AppError(409, sorun ? "ISSUE_OPEN" : "NO_ISSUE", sorun ? "Açık bir sorun bildirimi var; iade sorunsuz diye onaylanmaz." : "Açık bir sorun bildirimi yok. Listeyi kontrol edip onayla.");
    }
    if (!sorun && !liste.every((m) => req.body.checked.includes(m.id))) {
      throw new AppError(400, "CHECKLIST_INCOMPLETE", "Listedeki her maddeyi kontrol et. Eksik ya da hasar varsa sorunu bildir.");
    }
    return { ...yanit(await sor(req, "POST", asama === "teslim" ? "/handover" : "/return", {})), replay: false };
  });

  app.post(
    "/rentals/:id/bulusma/sorun",
    { preHandler: requireUser, schema: { params: PARAMS, body: govde({ description: { type: "string", maxLength: 2000 } }, ["description"]) } },
    async (req) => {
      const r = await hazirla(req);
      eslesmisOlmali(r, req.body.stage);
      const metin = req.body.description.trim();
      const ayni = acikSorunlar(r, req.body.stage).some((d) => d.mine && d.description === metin);
      if (ayni) return { ...yanit(r), replay: true }; // çift tıklama
      // İadede eşya sahibinin bildirimi mevcut "hasarlı teslim aldım" adımıdır; öteki durumlarda ayrı bildirim açılır
      const sahipIade = req.body.stage === "iade" && r.role === "owner" && !r.return.ownerConfirmedAt;
      const yeni = sahipIade
        ? await sor(req, "POST", "/return", { condition: "damaged", note: metin })
        : await sor(req, "POST", "/damage", { description: metin });
      return { ...yanit(yeni), replay: false };
    },
  );
}
