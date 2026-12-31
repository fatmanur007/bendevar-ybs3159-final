/* Herkese açık uçlar: sağlık ve kategoriler */

import { ESKI_KARSILIK } from "../lib/kesfet-kategori.js";
import { bulusmaRoutes } from "./bulusma.js";
import { favoriRoutes } from "./favori.js";

export async function publicRoutes(app, { ctx }) {
  const { db } = ctx;
  const ping = db.prepare("SELECT 1 AS ok");
  const kategoriler = db.prepare(
    "SELECT id, slug, name, parent_id FROM categories WHERE is_active = 1 ORDER BY coalesce(parent_id, id), parent_id IS NOT NULL, sort_order, id",
  );

  await app.register(favoriRoutes, { ctx });
  await app.register(bulusmaRoutes);

  app.get("/health", async () => {
    ping.get();
    return { status: "ok" };
  });

  app.get("/categories", async () => {
    const hepsi = kategoriler.all();
    const kurulu = new Set(hepsi.map((k) => k.slug));
    // previous: yerini Keşfet kategorilerinden biri almış; yeni ilanda seçtirilmez, eski ilanda durur
    return { categories: hepsi.map((k) => ({ id: k.id, slug: k.slug, name: k.name, parentId: k.parent_id, ...(kurulu.has(ESKI_KARSILIK[k.slug]) && { previous: true }) })) };
  });
}
