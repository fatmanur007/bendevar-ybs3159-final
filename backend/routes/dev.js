/* Yalnız development/test: yerel posta kutusu. Üretimde bu dosya hiç kaydedilmez (app.js). */

import { AppError, normalizeEmail } from "../lib/util.js";

const YEREL = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export async function devRoutes(app, { ctx }) {
  const { db } = ctx;
  const postalar = db.prepare(
    "SELECT id, to_email, subject, body, created_at FROM dev_mail_outbox WHERE to_email = ? ORDER BY id DESC LIMIT 20",
  );

  app.get(
    "/mailbox",
    { schema: { querystring: { type: "object", required: ["to"], properties: { to: { type: "string", maxLength: 320 } } } } },
    async (req) => {
      if (!YEREL.has(req.ip)) throw new AppError(404, "NOT_FOUND", "Bu adreste bir API ucu yok.");
      return {
        notice: "Yerel geliştirme posta kutusu. Bu iletiler gerçek bir adrese gönderilmedi.",
        messages: postalar.all(normalizeEmail(req.query.to)).map((m) => ({
          id: m.id,
          to: m.to_email,
          subject: m.subject,
          body: m.body,
          createdAt: m.created_at,
        })),
      };
    },
  );
}
