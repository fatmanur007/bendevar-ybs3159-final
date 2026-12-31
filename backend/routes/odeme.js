/* =====================================================================
   Ödeme uçları (backend/routes/odeme.js) · P09
   ---------------------------------------------------------------------
   POST /api/payments/webhook                 sağlayıcı olayı (imzalı, ham gövde); oturum/CSRF yok
   GET  /api/sandbox/checkout/:token          TEST ödeme sayfasının bilgisi (yalnız simülasyon)
   POST /api/sandbox/checkout/:token/complete TEST sayfasında senaryo seçimi (yalnız simülasyon)
   GET  /api/admin/payments/reconciliation    mutabakat raporu (admin, ops)

   Kiracı/sahip uçları kiralama bağlamında: backend/routes/rentals.js
   (…/payment/checkout, …/payment/verify, …/deposit-claim, …/deposit-claim/respond).
   ===================================================================== */

import { SaglayiciHatasi } from "../lib/odeme-simulasyon.js";
import { AppError, notFound } from "../lib/util.js";
import { requireRoles } from "../security.js";

const TOKEN = { type: "object", properties: { token: { type: "string", pattern: "^sim_tok_[a-f0-9]{24}$" } }, required: ["token"] };

export async function odemeRoutes(app, { ctx }) {
  const { odeme } = ctx;

  /* ---------- Webhook: imza ham gövde üzerinden doğrulanır ---------- */
  await app.register(async (alt) => {
    alt.removeContentTypeParser(["application/json"]);
    alt.addContentTypeParser("application/json", { parseAs: "string", bodyLimit: 8 * 1024 }, (req, govde, bitti) => bitti(null, govde));
    alt.post(
      "/payments/webhook",
      { config: { rateLimit: { max: 300, timeWindow: 60 * 1000 } } },
      async (req, reply) => {
        const sonuc = await odeme.webhookIsle(req.headers, typeof req.body === "string" ? req.body : "");
        return reply.code(200).send(sonuc);
      },
    );
  });

  /* ---------- Simülasyon sağlayıcısının barındırılan TEST sayfası ---------- */
  if (odeme.saglayici?.ad === "simulation") {
    const sim = odeme.saglayici;
    app.get("/sandbox/checkout/:token", { schema: { params: TOKEN } }, async (req) => {
      const b = sim.oturumBilgisi(req.params.token);
      if (!b) throw notFound("Ödeme oturumu bulunamadı.");
      return { checkout: b };
    });

    app.post(
      "/sandbox/checkout/:token/complete",
      {
        config: { rateLimit: { max: 30, timeWindow: 60 * 1000 } },
        schema: {
          params: TOKEN,
          body: {
            type: "object",
            additionalProperties: false,
            required: ["scenario"],
            properties: { scenario: { type: "string", enum: ["success", "card_declined", "3ds_failed", "deposit_declined", "delayed", "cancel"] } },
          },
        },
      },
      async (req) => {
        try {
          return await sim.tamamla(req.params.token, req.body.scenario);
        } catch (hata) {
          if (hata instanceof SaglayiciHatasi) {
            throw new AppError(hata.kod === "NOT_FOUND" ? 404 : 409, hata.kod, hata.message);
          }
          throw hata;
        }
      },
    );
  }

  /* ---------- Mutabakat (personel) ---------- */
  app.get("/admin/payments/reconciliation", { preHandler: requireRoles("admin") }, async () => {
    await odeme.isleriCalistir();
    return { reconciliation: await odeme.mutabakat() };
  });
}
