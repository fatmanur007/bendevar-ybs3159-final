/* =====================================================================
   BendeVar 2.0 — HTTP uygulaması (backend/app.js) · P04
   ---------------------------------------------------------------------
   buildApp({ config, db }) bir Fastify örneği döner; dinlemeye başlamaz.
   Aynı köken: onaylı statik sayfalar + /api/* uçları.
   ===================================================================== */

import fastifyCookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify, { LogController } from "fastify";
import path from "node:path";
import { adminRoutes } from "./routes/admin.js";
import { sinirRoutes } from "./routes/sinir.js";
import { ekipmanRoutes } from "./routes/ekipman.js";
import { yonetimRoutes } from "./routes/yonetim.js";
import { crmRoutes } from "./routes/crm.js";
import { crmOperasyonRoutes } from "./routes/crm-operasyon.js";
import { crmGorevRoutes } from "./routes/crm-gorev.js";
import { crmPanoRoutes } from "./routes/crm-pano.js";
import { crmBildirimRoutes } from "./routes/crm-bildirim.js";
import { crmCanliRoutes } from "./routes/crm-canli.js";
import { crmKontrolRoutes } from "./routes/crm-kontrol.js";
import { crmRolRoutes } from "./routes/crm-rol.js";
import { asistanRoutes } from "./routes/asistan.js";
import { saglayiciKur } from "../ai-app/src/saglayici.js";
import { seslendiriciKur } from "../ai-app/src/seslendirme.js";
import { crmEsleme } from "./lib/crm-esleme.js";
import { crmVeri } from "./lib/crm-veri.js";
import { crmCanli } from "./lib/crm-canli.js";
import { googleGiris } from "./lib/google-giris.js";
import { authRoutes } from "./routes/auth.js";
import { meRoutes } from "./routes/me.js";
import { meGuvenlikRoutes } from "./routes/me-guvenlik.js";
import { googleBagServisi } from "./lib/google-bag.js";
import { ikiAdimServisi } from "./lib/iki-adim.js";
import { medyaRoutes, ownerRoutes } from "./routes/owner.js";
import { listingRoutes } from "./routes/listings.js";
import { ilanDetayRoutes } from "./routes/ilan.js";
import { vitrinRoutes } from "./routes/vitrin.js";
import { sezonRoutes } from "./routes/sezon.js";
import { rentalRoutes } from "./routes/rentals.js";
import { publicRoutes } from "./routes/public.js";
import { devRoutes } from "./routes/dev.js";
import { createSessionStore, installSecurity, yetkiKaydi, yonetimSayfasi } from "./security.js";
import { CALISMA_ALANLARI, ROLLER, alanSuz, alanaGirer, ekipAdresi, gizliAlanlar, rolVar } from "./lib/crm-yetki.js";
import { AppError, createMailer } from "./lib/util.js";
import { iptalKancasiKaydet, zamanlayiciBaslat } from "./lib/kiralama-akis.js";
import { odemeServisi } from "./lib/odeme.js";
import { kampanyaServisi } from "./lib/kampanya.js";
import { kampanyaRoutes } from "./routes/kampanya.js";
import { simulasyonSaglayici } from "./lib/odeme-simulasyon.js";
import { odemeRoutes } from "./routes/odeme.js";
import { iletisimRoutes } from "./routes/iletisim.js";
import { destekIsleri, destekRoutes } from "./routes/destek.js";
import { bildirimEpostalari, iletisimServisi } from "./lib/iletisim.js";
import { yanitPostasi } from "./lib/yanit-postasi.js";
import { destekKutusuRoutes } from "./routes/destek-kutusu.js";
import { yayinKur } from "./lib/yayin.js";
import { basvuruRoutes } from "./routes/basvuru.js";
import { epostaKuyrugu } from "./lib/basvuru.js";
import { gmailKimlikPostasi, gmailSaglayici } from "./lib/eposta-gmail.js";
import { dogrulamaServisi } from "./lib/dogrulama.js";

// Sunulan statik adresler: website/ sayfaları ile css, js, assets ve CRM sayfaları. Başka her şey 404.
const IZINLI_YOL = /^\/(?:[a-z0-9-]+\.html|crm\/(?:index|pano|yetki|alan)\.html|css\/[a-z0-9._-]+\.css|js\/[a-z0-9._-]+\.js|assets\/[a-z0-9._/-]+\.(?:webp|png|jpe?g|svg|ico|woff2?|mp4|webm))$/i;
export function isAllowedStaticPath(yol) {
  const y = yol.startsWith("/") ? yol : "/" + yol; // sendFile("index.html") yolu öneksiz verir
  return IZINLI_YOL.test(y) && !y.includes("..") && !y.includes("//");
}

const LEAFLET_YOLU = /^\/(?:leaflet\.js|leaflet\.css|images\/[a-z0-9-]+\.png)$/;

const GENEL_MESAJ = {
  400: "İstek geçersiz.",
  404: "Bulunamadı.",
  405: "Bu yöntem desteklenmiyor.",
  413: "İstek gövdesi çok büyük.",
  415: "Bu içerik türü desteklenmiyor.",
};
const GENEL_KOD = { 400: "BAD_REQUEST", 404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED", 413: "PAYLOAD_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE" };

// epostaSaglayici (P15): destek kutusu bildirimi. Verilmezse yapılandırmadan kurulur; testler sahtesini verir.
// kimlikPostasi: hesap sahibine doğrulama ve parola sıfırlama kodu. Verilmezse yapılandırmadan kurulur; testler sahtesini verir.
// asistanSaglayici (P17): dil modeli bağlantısı. Testler sahtesini verir; gerçek model testte hiç çağrılmaz.
export async function buildApp({ config, db, epostaSaglayici = null, kimlikPostasi = null, googleGetir = null, asistanSaglayici = null, seslendirici = null }) {
  const app = Fastify({
    logger:
      config.logLevel === "silent"
        ? false
        : {
            level: config.logLevel,
            // Çerez, CSRF belirteci, gövde ve sorgu dizgisi günlüğe girmez.
            serializers: {
              req: (r) => ({ method: r.method, url: r.url.split("?")[0] }),
              res: (r) => ({ statusCode: r.statusCode }),
            },
          },
    logController: new LogController({ disableRequestLogging: true }), // yalnız /api satırları (aşağıda)
    bodyLimit: 16 * 1024,
    trustProxy: false,
    ajv: { customOptions: { removeAdditional: true, coerceTypes: false, allErrors: true } },
  });

  // Yalnız JSON gövde: text/plain gibi "basit" içerik türleri (çapraz site formları) reddedilir.
  app.removeContentTypeParser("text/plain");

  const yayin = yayinKur(app, { config, db }); // robots, sitemap, canonical, 404/500 sayfaları (P13)

  /* ---------- Hata ve bulunamadı ----------
     Rotalardan ÖNCE tanımlanır: alt bağlamlar (register) işleyiciyi kayıt anında devralır. */
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith("/api/")) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Bu adreste bir API ucu yok." } });
    }
    if (yayin.sayfaIstegi(req)) return yayin.hataSayfasi(reply, 404);
    return reply.code(404).type("text/plain; charset=utf-8").send("Sayfa bulunamadı.");
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } });
    }
    if (err.validation) {
      const fields = {};
      for (const v of err.validation) {
        const alan = (v.instancePath || "").replace(/^\//, "") || v.params?.missingProperty || "body";
        fields[alan] ??= "Bu alan eksik ya da biçimi hatalı.";
      }
      return reply.code(400).send({ error: { code: "VALIDATION", message: "Bazı alanlar eksik ya da hatalı.", fields } });
    }
    const durum = err.statusCode;
    if (durum >= 400 && durum < 500 && yayin.sayfaIstegi(req)) return yayin.hataSayfasi(reply, durum);
    if (durum && durum >= 400 && durum < 500) {
      return reply.code(durum).send({ error: { code: GENEL_KOD[durum] ?? "BAD_REQUEST", message: GENEL_MESAJ[durum] ?? "İstek geçersiz." } });
    }
    req.log.error({ err: { message: err.message, code: err.code, stack: err.stack } }, "beklenmeyen hata");
    if (yayin.sayfaIstegi(req)) return yayin.hataSayfasi(reply, 500);
    return reply.code(500).send({ error: { code: "INTERNAL", message: "Beklenmeyen bir hata oldu. Biraz sonra yeniden dene." } });
  });

  app.addHook("onResponse", async (req, reply) => {
    if (req.url.startsWith("/api/")) {
      req.log.info({ method: req.method, path: req.url.split("?")[0], status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, "api");
    }
  });

  await app.register(fastifyCookie);
  await installSecurity(app, { config, db });
  const yetkiKurallari = yetkiKaydi(app); // P18-F2: rol korumalı uçlar, rotalar kaydolurken dolar
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new AppError(429, "RATE_LIMITED", "Çok fazla deneme yapıldı. Biraz bekleyip yeniden dene."),
  });

  const ctx = {
    config,
    db,
    sessions: createSessionStore({ config, db }),
    mailer: createMailer(db, config, app.log),
    yetkiKurallari,
  };

  /* ---------- Ödeme (P09): yalnız TEST etiketli simülasyon; üretimde kapalı ---------- */
  const saglayici =
    config.payments.provider === "simulation"
      ? simulasyonSaglayici({
          db,
          gizli: config.payments.webhookSecret,
          ucretBp: config.payments.simFeeBp,
          ucretSabit: config.payments.simFeeFixedKurus,
          // Webhook, sağlayıcıdan geliyormuş gibi uygulamanın kendi ucuna imzalı olarak teslim edilir.
          gonder: (basliklar, govde) => app.inject({ method: "POST", url: "/api/payments/webhook", headers: basliklar, payload: govde }),
          otomatikWebhook: config.nodeEnv !== "test", // testler olayları elle (tekrar, sıra dışı) gönderir
          log: app.log,
        })
      : null;
  ctx.kampanya = kampanyaServisi(db, ctx, { log: app.log }); // 0047 yoksa null: kupon özelliği kapalı
  app.decorate("kampanya", ctx.kampanya); // testler işi ileri bir zamanla çalıştırabilir
  ctx.odeme = odemeServisi({
    db,
    kampanya: ctx.kampanya,
    saglayici,
    ayarlar: { commissionVatBp: config.payments.commissionVatBp },
    log: app.log,
  });
  iptalKancasiKaydet(db, (r, o) => ctx.odeme.iptalOdemesi(r, o));
  app.decorate("odeme", ctx.odeme); // testler işi ileri bir zamanla çalıştırabilir

  /* ---------- İletişim (P10): konuşma/değerlendirme özeti, e-posta kopyası, destek işi ---------- */
  ctx.iletisim = iletisimServisi(db);

  /* ---------- İletişim formu (P14) ve destek bildirimi (P15): sağlayıcı yokken iş bekler ----------
     Doğrulama ve parola sıfırlama kodları da aynı Gmail hesabından gider (ctx.dogrulama). */
  if (!kimlikPostasi && config.email.provider === "gmail") {
    kimlikPostasi = gmailKimlikPostasi({ kullanici: config.email.user, parola: config.email.parolaAl() });
  }
  const epostaIsi = bildirimEpostalari(db, { saglayici: kimlikPostasi, mailer: ctx.mailer, config, site: config.appOrigin, log: app.log });
  const iletisimIsleri = (simdiMs = Date.now()) => ({ eposta: epostaIsi.calistir(simdiMs), destekKapanan: destekIsleri(db, simdiMs) });
  app.decorate("iletisimIsleri", iletisimIsleri); // testler doğrudan çağırır
  app.decorate("bildirimPostasi", epostaIsi);
  ctx.dogrulama = dogrulamaServisi({ db, config, mailer: ctx.mailer, saglayici: kimlikPostasi, log: app.log });
  if (!epostaSaglayici && config.email.provider === "gmail") {
    epostaSaglayici = gmailSaglayici({ kullanici: config.email.user, parola: config.email.parolaAl(), alici: config.email.supportTo });
  }
  ctx.epostaKuyrugu = epostaKuyrugu(db, { saglayici: epostaSaglayici, log: app.log });
  app.decorate("epostaKuyrugu", ctx.epostaKuyrugu); // testler doğrudan çağırır
  // Ekibin destek yanıtı: kullanıcıya bilgi e-postası (0045), kodlarla aynı hesaptan
  ctx.yanitPostasi = yanitPostasi(db, { saglayici: kimlikPostasi, mailer: ctx.mailer, config, site: config.appOrigin, log: app.log });
  app.decorate("yanitPostasi", ctx.yanitPostasi); // testler doğrudan çağırır

  // Hassas alanlar rolü yetmeyen ekip üyesinin yanıtına hiç yazılmaz (arayüzde gizlemek yetmez)
  app.addHook("preSerialization", async (req, reply, veri) =>
    req.user && /^\/api\/(?:crm|admin)\//.test(req.routeOptions?.url ?? "") ? alanSuz(veri, gizliAlanlar(req.user.roles)) : veri);

  await app.register(publicRoutes, { prefix: "/api", ctx });
  await app.register(listingRoutes, { prefix: "/api", ctx });
  await app.register(ilanDetayRoutes, { prefix: "/api", ctx });
  await app.register(vitrinRoutes, { prefix: "/api", ctx });
  await app.register(sezonRoutes, { prefix: "/api", ctx });
  await app.register(rentalRoutes, { prefix: "/api", ctx });
  await app.register(odemeRoutes, { prefix: "/api", ctx });
  await app.register(iletisimRoutes, { prefix: "/api", ctx });
  await app.register(destekRoutes, { prefix: "/api", ctx });
  await app.register(basvuruRoutes, { prefix: "/api", ctx });
  await app.register(destekKutusuRoutes, { prefix: "/api", ctx }); // CRM Destek: talepler ve iletişim mesajları tek listede
  // Gmail ile giriş: yalnız iki ortam değişkeni de verilmişse açıktır. Testler Google'a bağlanmaz, istek işlevini kendileri verir.
  if (config.google.enabled) {
    if (config.nodeEnv === "test" && !googleGetir) throw new Error("Test ortamında gerçek Google isteği yapılamaz.");
    ctx.google = googleGiris({ ayar: config.google, kok: config.appOrigin, getir: googleGetir ?? fetch });
  }
  // A02 · 0040 göçü yoksa ikisi de kendini kapalı bildirir; giriş eskisi gibi çalışır
  ctx.googleBag = googleBagServisi(db, { acik: config.google.linking }); // Google ile giriş açık olsa da bağlama ayrıca açılır
  ctx.ikiAdim = ikiAdimServisi({ db, anahtarAl: config.twoFactor.enabled ? config.twoFactor.anahtarAl : null });
  await app.register(authRoutes, { prefix: "/api/auth", ctx });
  await app.register(meRoutes, { prefix: "/api/me", ctx });
  await app.register(meGuvenlikRoutes, { prefix: "/api/me", ctx }); // A02: oturumlar, veri kopyası, Google bağlantısı, iki adım
  await app.register(ownerRoutes, { prefix: "/api/owner", ctx });
  await app.register(medyaRoutes, { prefix: "/api", ctx });
  await app.register(adminRoutes, { prefix: "/api", ctx });
  const esleme = crmEsleme(db, { log: app.log }); // eksik müşteri kaydı kiralamayı CRM'de gizlemesin
  app.decorate("crmEsleme", esleme); // testler doğrudan çağırır
  esleme.calistir();
  ctx.crm = crmVeri(db, config); // P16: web ve sentetik olgular tek erişim katmanından
  ctx.canli = crmCanli(db, { ilerle: ctx.crm.ilerle, log: app.log });
  // Kayıt yazabilen her istekten sonra açık CRM ekranları için değişiklik denetlenir (site ve CRM uçları birlikte)
  app.addHook("onResponse", async (req) => { if (req.method !== "GET" && req.method !== "HEAD") ctx.canli.tetikle(); });
  app.addHook("onClose", async () => ctx.canli.kapat());
  await app.register(crmRoutes, { prefix: "/api", ctx });
  await app.register(crmOperasyonRoutes, { prefix: "/api", ctx }); // P18-D: takvim, teslim türü, destek yönetimi ve hedefleri
  await app.register(crmGorevRoutes, { prefix: "/api", ctx }); // P18-F: görev listesi ve rol/erişim matrisi
  await app.register(crmPanoRoutes, { prefix: "/api", ctx }); // CRM panosu: veri ucu ve ortak iş listesi
  await app.register(crmCanliRoutes, { prefix: "/api", ctx }); // ortak göstergeler, canlı akış, değişiklik damgası
  await app.register(yonetimRoutes, { prefix: "/api", ctx });
  await app.register(kampanyaRoutes, { prefix: "/api", ctx }); // segment kampanyaları: hazırlama, onay, sonuç, kupon inceleme
  await app.register(sinirRoutes, { prefix: "/api", ctx }); // kiralama sınırları: kurallar ve inceleme kuyrukları
  await app.register(crmBildirimRoutes, { prefix: "/api", ctx }); // CRM zili: birime düşen olaylar
  ctx.asistanSaglayici = asistanSaglayici ?? saglayiciKur(config.assistant);
  ctx.seslendirici = seslendirici ?? seslendiriciKur(config.speech); // ElevenLabs; testler sahtesini verir
  await app.register(ekipmanRoutes, { prefix: "/api", ctx }); // fotoğraf ve parça doğrulama kararları
  await app.register(crmKontrolRoutes, { prefix: "/api", ctx }); // parça kontrolü, talep analizi, iade işlemleri, müşteri grupları
  await app.register(crmRolRoutes, { prefix: "/api", ctx }); // üç çalışma alanının özetleri ve uyuşmazlık ön incelemesi
  await app.register(asistanRoutes, { prefix: "/api", ctx });
  if (config.devMailbox) await app.register(devRoutes, { prefix: "/api/dev", ctx });

  /* ---------- Statik sayfalar ---------- */
  /* CRM (P16): veri her istekte /api/crm ve /api/admin uçlarında yetkilendirilir. Sayfanın kendisi de yalnız
     ekip rolü olan oturuma açılır; rol her istekte veri tabanından okunur (backend/security.js). */
  app.addHook("onRequest", async (req, reply) => {
    if (!yonetimSayfasi(req.url)) return;
    reply.header("x-robots-tag", "noindex, nofollow");
    if (!req.user) {
      const eski = /yonetim\.html/i.test(req.url), ayrinti = /^\/crm\/(yonetim|yonetici|pazarlama|operasyon)(?=$|[?/])/i.exec(req.url)?.[1].toLowerCase();
      return reply.redirect("/giris.html?donus=" + encodeURIComponent(eski ? "yonetim.html" : "/crm/" + (ayrinti ?? "")));
    }
    if (!rolVar(req.user.roles, ROLLER)) return reply.code(403).sendFile("yetki.html", config.crmRoot);
    // Dosya adıyla da açılamaz: pano ve ortak sayfa aşağıdaki adreslerden, rol denetiminden geçerek sunulur
    let yol = req.url.split("?")[0];
    try { yol = decodeURIComponent(yol); } catch { /* bozuk adres sunulmaz */ }
    if (/^\/+crm\/+(?:pano|index)\.html$/i.test(yol)) return reply.redirect(rolVar(req.user.roles, ["admin"]) && /pano/i.test(yol) ? "/crm/" : ekipAdresi(req.user.roles));
    if (/^\/+yonetim\.html$/i.test(yol) && !rolVar(req.user.roles, ["admin"])) // klasik yönetim ekranı gelir ve hesap işlemi içerir
      return reply.redirect(ekipAdresi(req.user.roles));
  });
  await app.register(fastifyStatic, {
    root: config.webRoot,
    index: false,
    dotfiles: "deny",
    allowedPath: (yol) => isAllowedStaticPath(yol),
  });
  // CRM dosyaları crm/ klasöründe durur; adresleri değişmez: /crm/pano.html, /css/crm.css, /js/crm.js.
  for (const [prefix, root] of [
    ["/crm/", config.crmRoot],
    ["/css/", [path.join(config.webRoot, "css"), path.join(config.crmRoot, "css")]],
    ["/js/", [path.join(config.webRoot, "js"), path.join(config.crmRoot, "js")]],
  ]) {
    await app.register(fastifyStatic, {
      root,
      prefix,
      decorateReply: false,
      index: false,
      dotfiles: "deny",
      allowedPath: (yol) => isAllowedStaticPath(prefix + yol.replace(/^\//, "")),
    });
  }
  app.get("/", (req, reply) => reply.sendFile("index.html"));
  app.get("/crm", (req, reply) => reply.redirect("/crm/"));
  // Pano bütün kayıtları ve geliri gösterir: yalnız yönetici. Öteki roller kendi çalışma alanına gider.
  app.get("/crm/", (req, reply) => (rolVar(req.user.roles, ["admin"]) ? reply.sendFile("pano.html", config.crmRoot) : reply.redirect(ekipAdresi(req.user.roles))));
  app.get("/crm/yonetim", (req, reply) => reply.redirect(ekipAdresi(req.user.roles))); // eski adres; tarayıcı #/ bölümünü korur
  for (const alan of Object.values(CALISMA_ALANLARI)) {
    app.get(alan.path, (req, reply) => (alanaGirer(req.user.roles, alan) ? reply.sendFile("index.html", config.crmRoot) : reply.code(403).sendFile("alan.html", config.crmRoot)));
  }

  /* ---------- Harita kütüphanesi (P05) ----------
     Leaflet 1.9.4 (BSD-2-Clause) node_modules'tan, yalnız bu üç dosya türüyle sunulur.
     Harita karoları tarayıcıdan doğrudan tile.openstreetmap.org'dan gelir (CSP img-src). */
  await app.register(fastifyStatic, {
    root: path.join(config.projectRoot, "node_modules", "leaflet", "dist"),
    prefix: "/vendor/leaflet/",
    decorateReply: false,
    index: false,
    dotfiles: "deny",
    allowedPath: (yol) => LEAFLET_YOLU.test(yol.startsWith("/") ? yol : "/" + yol),
  });

  /* ---------- Kiralama zaman aşımları (P08): her dakika; testler işi doğrudan çağırır ---------- */
  if (config.nodeEnv !== "test") {
    const durdur = zamanlayiciBaslat(db, app.log);
    // Ödeme işi: geç sonuçlar, iadeler, depozito, hak ediş, mutabakat (tekrar güvenli)
    const odemeIsi = setInterval(() => ctx.odeme.isleriCalistir().catch(() => {}), 60 * 1000);
    odemeIsi.unref();
    // İletişim işi: bildirimlerin e-posta kopyası, çözülmüş destek taleplerinin kapanması
    const iletisimIsi = setInterval(() => {
      try {
        iletisimIsleri();
      } catch (hata) {
        app.log.error({ err: hata }, "iletişim işi başarısız");
      }
      try {
        esleme.calistir();
      } catch (hata) {
        app.log.error({ err: hata }, "CRM eşleme denetimi başarısız");
      }
      try {
        ctx.kampanya?.calistir();
      } catch { /* servis kendi günlüğüne yazar; sonraki dakikada yeniden denenir */ }
      ctx.epostaKuyrugu.calistir().catch((hata) => app.log.error({ err: hata }, "e-posta kuyruğu başarısız"));
      ctx.yanitPostasi.calistir().catch((hata) => app.log.error({ err: hata }, "destek yanıtı e-postası başarısız"));
    }, 60 * 1000);
    iletisimIsi.unref();
    app.addHook("onClose", async () => {
      durdur();
      clearInterval(odemeIsi);
      clearInterval(iletisimIsi);
      await ctx.epostaKuyrugu.bitir();
      await ctx.yanitPostasi.bitir();
      await epostaIsi.bitir();
    });
  }

  return app;
}
