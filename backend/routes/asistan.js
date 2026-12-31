/* =====================================================================
   Asistan uçları (backend/routes/asistan.js) · P17 — docs/v2/p17-ai-entegrasyonu.md
   ---------------------------------------------------------------------
   GET  /api/asistan/durum        asistan açık mı, simülasyon mu
   POST /api/asistan/mesaj        ziyaretçi ve müşteri (giriş isteğe bağlı)
                                  Accept: application/x-ndjson ise adımlar canlı akar, son satır yanıttır
   GET  /api/asistan/ses/:no      verilmiş bir yanıtın sesi (mp3). Metin istemciden ALINMAZ: yalnız asistanın kendi yanıtı okunur
   POST /api/asistan/taslak       karttaki "Talep özeti" düğmesi: modelsiz, aynı kurallar (giriş gerekli)
   POST /api/crm/asistan          yönetici kipi (yalnız ekip rolleri; her araç rolü ayrıca denetler)
   Kiralama BURADA oluşmaz: kullanıcı özeti onaylayınca tarayıcı var olan POST /api/rentals ucunu çağırır.
   ===================================================================== */

import { PassThrough } from "node:stream";
import { asistanKur } from "../../ai-app/src/asistan.js";
import { kisiselGizle } from "../../ai-app/src/koruma.js";
import { bilgiHazirla } from "../../ai-app/src/bilgi.js";
import { SesHatasi, sesMetni } from "../../ai-app/src/seslendirme.js";
import { LlmHatasi } from "../../ai-app/src/saglayici.js";
import { bolgeBul, bolgeEslestir } from "../lib/bolgeler.js";
import { MODUL_ROLLERI } from "../lib/crm-yetki.js";
import { bugunTR, gecerliTarih } from "../lib/tarih.js";
import { AppError, newToken, nowIso, sha256Hex } from "../lib/util.js";
import { requireRoles, requireUser } from "../security.js";

const TASLAK_OMRU = 15 * 60 * 1000;
const KONUSMA = { type: "string", pattern: "^[A-Za-z0-9_-]{32}$" };
const MESAJ = { type: "string", minLength: 1, maxLength: 1200 };
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const KOSUL = { type: "object", additionalProperties: false, properties: { start: GUN, end: GUN, budgetTl: { type: "integer", minimum: 1, maximum: 1000000 } } };
const EN_UZUN = 600;
const SES_OMRU = 10 * 60 * 1000;

const HATA = {
  LLM_OFFLINE: "Yapay zekâ hizmetine ulaşılamadı. Biraz sonra yeniden dene; bu arada Keşfet sayfasından arama yapabilirsin.",
  LLM_TIMEOUT: "Yanıt çok uzun sürdü. Yeniden dene ya da soruyu kısalt.",
  LLM_QUOTA: "Asistanın kullanım sınırı doldu. Bir süre sonra yeniden dene; Keşfet sayfası çalışmaya devam ediyor.",
  LLM_BUSY: "Yapay zekâ hizmeti şu an yoğun. Biraz sonra yeniden dene.",
  LLM_REFUSED: "Bu isteğe yanıt veremiyorum. Soruyu kiralama ihtiyacınla ilgili olarak yeniden yaz.",
};
const YEDEK = { customer: "Keşfet sayfasından arama yapabilirsin.", staff: "CRM ekranları çalışmaya devam ediyor." };
const EKIP_HATA = {
  ...HATA,
  LLM_OFFLINE: "Yapay zekâ hizmetine ulaşılamadı. Biraz sonra yeniden dene; CRM ekranları çalışmaya devam ediyor.",
  LLM_QUOTA: "Asistanın kullanım sınırı doldu. Bir süre sonra yeniden dene; CRM ekranları çalışmaya devam ediyor.",
  LLM_REFUSED: "Bu isteğe yanıt veremiyorum. Soruyu CRM'deki işinle ilgili olarak yeniden yaz.",
};
const EKRAN_ADI = new Map([...MODUL_ROLLERI.map((m) => [m.code, m.label]), ["firsatlar", "Talep analizi"]]);
/** Yanıtın altındaki ekran bağlantıları: yinelenen çıkar, en çok üç. */
const tekil = (l) => [...new Map(l.map((x) => [x.href ?? x.kind + x.id, x])).values()].slice(0, 3);
// Denetim karakterleri, sıfır genişlikli ve yön değiştiren karakterler: gizli talimat taşımakta kullanılır
const GORUNMEZ = /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/gu;

export async function asistanRoutes(app, { ctx }) {
  const { db, config, asistanSaglayici: saglayici, seslendirici } = ctx;
  const bilgi = bilgiHazirla({ db, config });
  const asistan = saglayici ? asistanKur({ saglayici, bilgi }) : null;
  const st = {
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    calisma: db.prepare(`INSERT INTO assistant_runs (mode, client, provider, model, outcome, error_code, tools, removed, input_tokens, output_tokens, duration_ms, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    bugunku: db.prepare("SELECT count(*) AS n FROM assistant_runs WHERE created_at >= ? AND outcome <> 'blocked'"),
    taslakEkle: db.prepare(`INSERT INTO assistant_drafts (token_hash, user_id, listing_id, start_date, end_date, total_kurus, client, origin, created_at, expires_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    eskiTaslak: db.prepare("DELETE FROM assistant_drafts WHERE rental_id IS NULL AND expires_at < ?"),
  };
  // Masaüstü uygulaması kendini tarayıcı kimliğinde tanıtır. Yalnız izleme etiketidir, yetki vermez.
  const istemciAl = (req) => (/\bBendeVarAsistan\/\d/.test(req.headers["user-agent"] ?? "") ? "desktop" : "web");

  /* ---------- Sesli okuma ----------
     Yanıtın metni kısa süre bellekte durur; tarayıcı yalnız numarasını gönderir. Böylece uç, dışarıdan
     verilen metni okutmaya yaramaz. Ses, kişi sesli okumayı açtıysa ve ilk istendiğinde üretilir. */
  const sesler = new Map();
  let sesGunu = "", sesKarakter = 0, sesMolasi = 0;
  const sesAcik = () => Boolean(seslendirici) && Date.now() >= sesMolasi;
  function sesAyir(req, metin) {
    if (!sesAcik()) return null;
    const m = sesMetni(kisiselGizle(metin, req.user ? { displayName: st.ad.get(req.user.id)?.display_name } : null));
    if (!m) return null;
    for (const [k, s] of sesler) if (s.son < Date.now() || sesler.size >= 200) sesler.delete(k); else break;
    const no = newToken();
    sesler.set(no, { metin: m, kisi: req.user?.id ?? null, son: Date.now() + SES_OMRU, is: null });
    return no;
  }
  function sesUret(s) {
    const gun = bugunTR();
    if (gun !== sesGunu) { sesGunu = gun; sesKarakter = 0; }
    if (sesKarakter + s.metin.length > (config.speech.dailyChars ?? 3000)) throw new SesHatasi("SES_GUNLUK");
    sesKarakter += s.metin.length;
    return seslendirici.uret(s.metin);
  }

  /** Sitenin kendi ucunu, isteği yapan kişinin oturumu ve adresiyle çağırır. Yalnız GET: araçlar hiçbir şey yazamaz. */
  const okuyucu = (req) => async (yol) => {
    const r = await app.inject({ method: "GET", url: yol, remoteAddress: req.ip, headers: { accept: "application/json", host: req.headers.host, ...(req.headers.cookie ? { cookie: req.headers.cookie } : {}) } });
    let veri = null;
    try { veri = r.json(); } catch { /* gövde JSON değil */ }
    return { durum: r.statusCode, veri };
  };

  /** Yayındaki başlıklar: modelin var olan ürünlere göre arama sözcüğü seçmesi için. Herkese açık veri, 5 dakika bellekte. */
  let katalog = { son: 0, liste: [] };
  async function katalogAl(al) {
    if (Date.now() - katalog.son > 5 * 60 * 1000) {
      const ilk = await al("/api/listings");
      const sayfalar = ilk.durum === 200 ? [ilk, ...(await Promise.all([2, 3, 4, 5].filter((n) => n <= ilk.veri.pageCount).map((n) => al(`/api/listings?page=${n}`))))] : [];
      katalog = { son: Date.now(), liste: [...new Set(sayfalar.flatMap((s) => s.veri?.items ?? []).map((l) => kisiselGizle(l.title).replace(/\s+/g, " ").slice(0, 60)))] };
    }
    return katalog.liste;
  }

  /** İşlem özeti: müsaitlik ve fiyat sitenin kendi uçlarından. Anahtarın yalnız karması saklanır. */
  async function taslakAc(req, ilanId, bas, bit, kaynak) {
    if (!req.user) return { giris: true };
    const al = okuyucu(req);
    const i = await al(`/api/listings/${ilanId}`);
    if (i.durum !== 200) return { hata: i.veri?.error?.message ?? "İlan bulunamadı." };
    if (i.veri.viewer?.isOwner) return { hata: "Bu senin ilanın; kendi ilanını kiralayamazsın." };
    if (i.veri.viewer?.requests?.some((r) => r.start < bit && bas < r.end)) return { hata: "Bu ilan için bu günlerle çakışan bir talebin zaten var." };
    const q = await al(`/api/listings/${ilanId}/quote?start=${bas}&end=${bit}`);
    if (q.durum !== 200) return { hata: Object.values(q.veri?.error?.fields ?? {})[0] ?? q.veri?.error?.message ?? "Fiyat alınamadı." };
    const anahtar = newToken();
    const simdi = Date.now();
    const son = nowIso(simdi + TASLAK_OMRU);
    st.eskiTaslak.run(nowIso(simdi - 24 * 3600 * 1000));
    st.taslakEkle.run(sha256Hex(anahtar), req.user.id, ilanId, bas, bit, q.veri.quote.totalKurus, istemciAl(req), kaynak, nowIso(simdi), son);
    const l = i.veri.listing;
    return { taslak: { token: anahtar, expiresAt: son, listingId: ilanId, title: l.title, area: l.area.label, start: bas, end: bit, quote: q.veri.quote } };
  }

  async function calistir(req, mod, bildir) {
    if (!asistan) throw new AppError(503, "ASSISTANT_OFF", `Asistan şu an kapalı. ${YEDEK[mod]}`);
    const mesaj = req.body.message.replace(GORUNMEZ, " ").replace(/\s+/g, " ").trim();
    if (!mesaj) throw new AppError(400, "VALIDATION", "Mesaj boş olamaz.", { message: mod === "staff" ? "Sorunu yaz." : "Ne aradığını yaz." });
    if (mesaj.length > EN_UZUN) throw new AppError(400, "VALIDATION", "Mesaj çok uzun.", { message: `En çok ${EN_UZUN} karakter yazabilirsin.` });
    const simdi = Date.now();
    const gunBasi = new Date(`${bugunTR()}T00:00:00+03:00`).toISOString();
    if (st.bugunku.get(gunBasi).n >= config.assistant.dailyMax) throw new AppError(429, "ASSISTANT_DAILY_LIMIT", `Asistanın bugünkü kullanım sınırı doldu. ${YEDEK[mod]}`);
    const semt = mod === "customer" && req.body.area ? (bolgeBul(req.body.area) ?? bolgeEslestir(req.body.area)) : null;
    const yaz = (sonuc, kod, o) =>
      st.calisma.run(mod, istemciAl(req), saglayici.ad, saglayici.model ?? null, sonuc, kod, (o?.araclar ?? []).join(",").slice(0, 300), o?.cikarilan ?? 0, o?.giren || null, o?.cikan || null, Date.now() - simdi, nowIso());
    const al = okuyucu(req);
    const tercih = tercihOku(req.body);
    const [basliklar, bakilan] = mod === "customer" ? await Promise.all([req.body.conversation ? [] : katalogAl(al), req.body.listing ? al(`/api/listings/${req.body.listing}`) : null]) : [[], null];
    try {
      const r = await asistan.yanitla({
        mesaj, kimlik: req.body.conversation ?? null, mod, kullanici: req.user, ad: req.user ? st.ad.get(req.user.id)?.display_name : null,
        bugun: bugunTR(), kaynak: req.body.source ?? "web", seciliSemt: semt?.slug ?? null, semtAdi: semt?.etiket ?? null,
        ekranAdi: mod === "staff" ? EKRAN_ADI.get(req.body.screen) ?? null : null,
        tercih, katalog: basliklar, ilan: bakilan?.durum === 200 ? { id: bakilan.veri.listing.id, title: kisiselGizle(bakilan.veri.listing.title).slice(0, 80) } : null, bildir,
        al, taslakAc: (id, bas, bit) => taslakAc(req, id, bas, bit, "chat"),
      });
      yaz(r.olcu.engellendi ? "blocked" : "ok", null, r.olcu);
      return {
        conversation: r.kimlik, restarted: r.yeni && Boolean(req.body.conversation), full: Boolean(r.dolu), text: r.metin, speech: mod === "customer" ? sesAyir(req, r.metin) : null, redacted: r.gizlendi, simulated: saglayici.simule, steps: r.ekran.adimlar, suggestions: r.oneri,
        ...(mod === "customer"
          ? {
              groups: r.ekran.gruplar, plan: r.ekran.plan, draft: r.ekran.taslaklar[0] ?? null, drafts: r.ekran.taslaklar, needLogin: r.ekran.giris,
              compare: r.ekran.karsilastirma, windows: r.ekran.bosGunler, account: r.ekran.hesap, priceGuide: r.ekran.fiyat,
              context: { start: r.tercih.start ?? null, end: r.tercih.end ?? null, budgetTl: r.tercih.budgetTl ?? null },
            }
          : { evidence: r.ekran.kanit, campaign: r.ekran.kampanya, links: tekil(r.ekran.baglar), source: req.body.source ?? "web" }),
      };
    } catch (h) {
      if (!(h instanceof LlmHatasi)) throw h;
      if (h.kod === "BUSY_CONVERSATION") throw new AppError(409, h.kod, "Önceki mesajın yanıtlanıyor. Bitince yeniden yaz.");
      yaz("failed", h.kod, null);
      req.log.warn({ kod: h.message }, "asistan modeli yanıt vermedi"); // kod ve HTTP durumu; mesaj metni ve anahtar yok
      throw new AppError(503, h.kod, (mod === "staff" ? EKIP_HATA : HATA)[h.kod] ?? `Asistan şu an yanıt veremiyor. ${YEDEK[mod]}`);
    }
  }

  /** Ekrandaki koşul düğmeleri. Geçersiz ya da geçmiş gün sessizce yok sayılır: yalnız varsayılan değerdir. */
  function tercihOku(g) {
    const c = g.context ?? {};
    return {
      ...(gecerliTarih(c.start) && gecerliTarih(c.end) && c.start < c.end && c.start >= bugunTR() ? { start: c.start, end: c.end } : {}),
      ...(c.budgetTl ? { budgetTl: c.budgetTl } : {}),
    };
  }

  /** İstemci isterse adımlar oldukça satır satır akar; istemezse tek JSON döner. Yetki ve biçim hataları akıştan önce gelir. */
  async function yanitVer(req, reply, mod) {
    if (!/application\/x-ndjson/.test(req.headers.accept ?? "")) return calistir(req, mod);
    const akis = new PassThrough();
    const yaz = (o) => { if (!akis.destroyed) akis.write(JSON.stringify(o) + "\n"); };
    calistir(req, mod, (step) => yaz({ step })).then(
      (result) => yaz({ result }),
      (h) => {
        const bilinen = h instanceof AppError;
        if (!bilinen) req.log.error({ kod: h?.code ?? h?.name }, "asistan akışı durdu");
        yaz({ error: { status: bilinen ? h.status : 500, code: bilinen ? h.code : "INTERNAL", message: bilinen ? h.message : "Beklenmeyen bir hata oldu. Yeniden dene.", ...(bilinen && h.fields ? { fields: h.fields } : {}) } });
      },
    ).finally(() => akis.end());
    return reply.header("cache-control", "no-store").header("x-accel-buffering", "no").type("application/x-ndjson; charset=utf-8").send(akis);
  }

  const sinir = (ad, max) => ({ rateLimit: { max, timeWindow: 60 * 1000, keyGenerator: (req) => `${ad}:${req.user?.id ?? req.ip}` } });
  const govde = (zorunlu, alanlar) => ({ body: { type: "object", additionalProperties: false, required: zorunlu, properties: alanlar } });

  app.get("/asistan/durum", async () => ({ available: Boolean(saglayici), simulated: Boolean(saglayici?.simule), maxLength: EN_UZUN, service: saglayici?.ad === "gemini" ? "Google Gemini" : null, speech: sesAcik() ? seslendirici.ad : null }));

  app.get("/asistan/ses/:no", { config: sinir("asistan-ses", 20), schema: { params: { type: "object", required: ["no"], properties: { no: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" } } } } }, async (req, reply) => {
    const s = sesler.get(req.params.no);
    if (!s || s.son < Date.now() || s.kisi !== (req.user?.id ?? null)) throw new AppError(404, "NOT_FOUND", "Bu yanıtın sesi artık yok.");
    if (!sesAcik()) throw new AppError(503, "SPEECH_OFF", "Sesli okuma şu an kapalı.");
    try {
      s.is ??= Promise.resolve().then(() => sesUret(s)); // aynı yanıt ikinci kez üretilmez
      const ses = await s.is;
      reply.header("cache-control", "private, no-store").header("accept-ranges", "bytes").type("audio/mpeg");
      const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ""); // Safari ses için parça ister
      if (!r) return reply.send(ses);
      const bas = Number(r[1]), son = Math.min(r[2] ? Number(r[2]) : ses.length - 1, ses.length - 1);
      if (bas > son) return reply.code(416).header("content-range", `bytes */${ses.length}`).send();
      return reply.code(206).header("content-range", `bytes ${bas}-${son}/${ses.length}`).send(ses.subarray(bas, son + 1));
    } catch (h) {
      s.is = null;
      if (!(h instanceof SesHatasi)) throw h;
      if (["SES_KOTA", "SES_ANAHTAR", "SES_BULUNAMADI", "SES_GUNLUK"].includes(h.kod)) sesMolasi = Date.now() + SES_OMRU; // boşuna denenmez; tarayıcı kendi sesine döner
      req.log.warn({ kod: h.message }, "sesli okuma yapılamadı"); // kod ve HTTP durumu; metin ve anahtar yok
      throw new AppError(503, h.kod, "Sesli okuma şu an yapılamıyor.");
    }
  });

  app.post(
    "/asistan/mesaj",
    {
      // Giriş yapılmışsa CSRF belirteci de istenir; girişsiz istekte köken denetimi yeterlidir (kişiye bağlı işlem yok)
      preHandler: async (req) => { if (req.user) await requireUser(req); },
      config: sinir("asistan", 12),
      schema: govde(["message"], { message: MESAJ, conversation: KONUSMA, area: { type: "string", maxLength: 80 }, listing: { type: "integer", minimum: 1 }, context: KOSUL }),
    },
    async (req, reply) => yanitVer(req, reply, "customer"),
  );

  app.post(
    "/asistan/taslak",
    { preHandler: requireUser, config: sinir("asistan-taslak", 30), schema: govde(["listingId", "start", "end"], { listingId: { type: "integer", minimum: 1 }, start: GUN, end: GUN }) },
    async (req, reply) => {
      const s = await taslakAc(req, req.body.listingId, req.body.start, req.body.end, "card");
      if (s.hata) throw new AppError(409, "DRAFT_UNAVAILABLE", s.hata);
      return reply.code(201).send({ draft: s.taslak });
    },
  );

  app.post(
    "/crm/asistan",
    {
      preHandler: requireRoles("admin", "ops", "marketing"), config: sinir("asistan-crm", 12),
      schema: govde(["message"], { message: MESAJ, conversation: KONUSMA, source: { type: "string", enum: ["web", "synthetic", "all"] }, screen: { type: "string", pattern: "^[a-z]{2,20}$" } }),
    },
    async (req, reply) => yanitVer(req, reply, "staff"),
  );
}
