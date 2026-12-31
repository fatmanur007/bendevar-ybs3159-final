/* =====================================================================
   Yayın katmanı (backend/lib/yayin.js) · P13
   ---------------------------------------------------------------------
   - Arama motoru kuralları: site VARSAYILAN olarak dizine kapalıdır (demo veri).
     Yalnız üretimde SITE_INDEXABLE=true verilirse açılır.
   - /robots.txt, /sitemap.xml, canonical (HTTP Link başlığı)
   - 404 ve 500 sayfaları
   Kişisel ekranlar, ödeme ve yönetim her durumda noindex'tir; demo ilanlar haritaya girmez.
   ===================================================================== */

import { readFileSync } from "node:fs";
import path from "node:path";

/** Dizine girebilecek sayfalar; listede olmayan her HTML noindex alır. */
export const ACIK_SAYFALAR = Object.freeze(["index.html", "urunler.html", "galeri.html", "kampanyalar.html", "hakkimizda.html", "iletisim.html", "guven.html", "kvkk.html", "cerezler.html", "gizlilik.html", "kosullar.html"]);

export function yayinKur(app, { config, db }) {
  const oku = (ad) => readFileSync(path.join(config.webRoot, ad), "utf8");
  const sayfalar = { 404: oku("404.html"), 500: oku("500.html") };
  const gercekIlanlar = db.prepare(
    "SELECT id, updated_at FROM listings WHERE status = 'published' AND is_demo = 0 AND deleted_at IS NULL ORDER BY id LIMIT 45000",
  );
  const gercekIlan = db.prepare("SELECT 1 FROM listings WHERE id = ? AND status = 'published' AND is_demo = 0 AND deleted_at IS NULL");
  const sayfaAdresi = (ad) => config.appOrigin + (ad === "index.html" ? "/" : "/" + ad);

  /** İsteğin dizine açık adresi; açık değilse null. */
  function kanonik(url) {
    if (!config.siteIndexable) return null;
    const [yol, sorgu] = url.split("?");
    const ad = yol === "/" ? "index.html" : yol.slice(1);
    if (ACIK_SAYFALAR.includes(ad)) return sayfaAdresi(ad);
    const id = new URLSearchParams(sorgu ?? "").get("id") ?? "";
    if (ad === "ilan.html" && /^[1-9]\d{0,14}$/.test(id) && gercekIlan.get(Number(id))) return `${config.appOrigin}/ilan.html?id=${id}`;
    return null;
  }

  app.addHook("onSend", async (req, reply, payload) => {
    const html = String(reply.getHeader("content-type") ?? "").startsWith("text/html");
    if (!html && !req.url.startsWith("/api/")) return payload;
    const adres = html && [200, 304].includes(reply.statusCode) ? kanonik(req.url) : null;
    if (adres) reply.header("Link", `<${adres}>; rel="canonical"`);
    else reply.header("X-Robots-Tag", "noindex, nofollow");
    return payload;
  });

  // Sayfalar taranabilir kalır ki noindex okunabilsin; yalnız API kapalıdır.
  app.get("/robots.txt", async (req, reply) => {
    reply.type("text/plain; charset=utf-8");
    return ["User-agent: *", "Disallow: /api/", ...(config.siteIndexable ? [`Sitemap: ${config.appOrigin}/sitemap.xml`] : []), ""].join("\n");
  });

  app.get("/sitemap.xml", (req, reply) => {
    if (!config.siteIndexable) return reply.callNotFound();
    const satirlar = [
      ...ACIK_SAYFALAR.map((ad) => `  <url><loc>${sayfaAdresi(ad)}</loc></url>`),
      ...gercekIlanlar.all().map((l) => `  <url><loc>${config.appOrigin}/ilan.html?id=${l.id}</loc><lastmod>${l.updated_at}</lastmod></url>`),
    ];
    return reply
      .type("application/xml; charset=utf-8")
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${satirlar.join("\n")}\n</urlset>\n`);
  });

  return {
    /** Tarayıcı gezinmesi mi? (görsel, betik ve fetch istekleri kısa metin alır) */
    sayfaIstegi: (req) => !req.url.startsWith("/api/") && String(req.headers.accept ?? "").includes("text/html"),
    hataSayfasi: (reply, durum) =>
      reply.code(durum).header("Cache-Control", "no-store").type("text/html; charset=utf-8").send(sayfalar[durum >= 500 ? 500 : 404]),
  };
}
