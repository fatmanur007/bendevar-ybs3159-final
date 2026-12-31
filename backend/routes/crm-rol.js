/* =====================================================================
   Role göre çalışma alanı özetleri ve uyuşmazlık ön incelemesi (backend/routes/crm-rol.js)
   ---------------------------------------------------------------------
     GET  /crm/workspace/executive        yönetici özeti              admin
     GET  /crm/workspace/marketing        pazarlama özeti             marketing, admin (denetim)
     GET  /crm/workspace/operations       operasyon özeti             ops, admin (denetim)
     GET  /crm/disputes                   açık dosyalar ve aşamaları  ops, admin
     GET  /crm/disputes/:id/review        beyanlar, kanıt, öneri, geçmiş
     GET  /crm/disputes/:id/photos/:anahtar  kanıt fotoğrafı, yalnız uyuşmazlık açıkken   ops, admin
     POST /crm/disputes/:id/proposal      gerekçeli çözüm önerisi     ops, admin
     POST /crm/disputes/:id/return        dosyayı geri gönder         admin
   Nihai karar değişmedi: POST /admin/disputes/:id/decision (yalnız admin).

   Sayılar CRM'nin kendi hesaplarından gelir (crm-metrik.js, crm-veri.js); burada yeni ölçü uydurulmaz.
   Brifing ve öneriler KURALLA üretilir; yapay zekâ çağrısı yoktur, yanıtta basis: "rules" yazar.
   Öneri ve geri gönderme gerekçesi staff_notes'ta, aşaması denetim kaydında (audit_events) durur; yeni tablo yoktur.
   Kanıt fotoğrafları ekibe yalnız uyuşmazlık AÇIKKEN açıktır (kiralama.html kullanıcıya bunu yazar); öncesinde ve karardan sonra
   yalnız sayısı, aşaması ve zamanı döner. Ekibin fotoğrafa bakması denetim kaydına geçer (dispute.photos_viewed).
   ===================================================================== */

import { createReadStream, existsSync } from "node:fs";
import { transaction } from "../../database/database.js";
import { cakismalar } from "../lib/crm-takvim.js";
import { gelistirmeOlculeri, kirilim, kohortHesapla, pasiflesmeSinyali, rfmHesapla, rfmOzeti, zamanSerisi } from "../lib/crm-metrik.js";
import { slaOzeti } from "../lib/crm-sla.js";
import { trGunu } from "../lib/crm-veri.js";
import { ANAHTAR, dosyaYolu, yolAnahtari } from "../lib/gorsel.js";
import { metinTemizle } from "../lib/iletisim.js";
import { SEZONLAR, sezonDurumu } from "../lib/sezon.js";
import { bugunTR, gunEkle, gunFarki } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";

const YONETICI = requireRoles("admin");
const PERSONEL = requireRoles("admin", "ops");
const ANALITIK = requireRoles("admin", "marketing");

const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const DONEM = { querystring: { type: "object", additionalProperties: false, properties: { source: { type: "string", enum: ["web", "synthetic", "all"] }, start: GUN, end: GUN, channel: { type: "string", enum: ["all", "web", "app", "referral"] } } } };
const KIMLIK = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } };
const tl = (k) => `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(Math.round(k / 100))} TL`;
const sayi = (n) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(n);
const KAPALI_TALEP = ["resolved", "closed"];
const KANAL_ADI = { social: "Sosyal medya", search: "Arama", referral: "Tavsiye", direct: "Doğrudan" };

export const DOSYA_ASAMALARI = Object.freeze({
  awaiting_renter: "Kiracı yanıtı bekleniyor", inspection: "Operasyon incelemesi bekliyor", awaiting_decision: "Yönetici kararı bekliyor", returned: "Yönetici geri gönderdi", decided: "Karara bağlandı",
});

export async function crmRolRoutes(app, { ctx }) {
  const { db, crm, config } = ctx;
  const st = {
    acik: db.prepare(`SELECT r.id, l.title, r.renter_id, r.owner_id, r.updated_at,
                             (SELECT min(created_at) FROM damage_reports d WHERE d.rental_id = r.id AND d.status = 'open') AS opened_at
                        FROM rentals r JOIN listings l ON l.id = r.listing_id WHERE r.dispute_status = 'open' ORDER BY opened_at, r.id`),
    kira: db.prepare("SELECT id, renter_id, owner_id, dispute_status FROM rentals WHERE id = ?"),
    kesinti: db.prepare("SELECT status, amount_kurus, responded_at, created_at FROM deposit_claims WHERE rental_id = ?"),
    karar: db.prepare("SELECT 1 FROM dispute_decisions WHERE rental_id = ?"),
    adimlar: db.prepare(`SELECT e.id, e.action, e.metadata_json, e.created_at, p.display_name AS actor FROM audit_events e LEFT JOIN profiles p ON p.user_id = e.actor_user_id
                          WHERE e.target_type = 'rental' AND e.target_id = ? AND e.action IN ('dispute.proposed', 'dispute.returned') ORDER BY e.id`),
    not: db.prepare("SELECT body FROM staff_notes WHERE id = ? AND target_type = 'rental' AND target_id = ?"),
    notEkle: db.prepare("INSERT INTO staff_notes (target_type, target_id, author_id, body, created_at) VALUES ('rental', ?, ?, ?, ?)"),
    kanit: db.prepare(`SELECT e.stage, CASE WHEN e.uploader_id = r.renter_id THEN 'renter' ELSE 'owner' END AS uploader, count(*) AS n, min(e.created_at) AS first_at, max(e.created_at) AS last_at
                         FROM rental_evidence e JOIN rentals r ON r.id = e.rental_id WHERE e.rental_id = ? GROUP BY 1, 2 ORDER BY first_at`),
    kanitlar: db.prepare(`SELECT e.stage, CASE WHEN e.uploader_id = r.renter_id THEN 'renter' ELSE 'owner' END AS uploader, e.path, e.created_at
                            FROM rental_evidence e JOIN rentals r ON r.id = e.rental_id WHERE e.rental_id = ? ORDER BY e.id`),
    kanitBul: db.prepare("SELECT 1 FROM rental_evidence e JOIN rentals r ON r.id = e.rental_id WHERE e.rental_id = ? AND e.path = ? AND r.dispute_status = 'open'"),
    bakildi: db.prepare("SELECT 1 FROM audit_events WHERE action = 'dispute.photos_viewed' AND target_type = 'rental' AND target_id = ? AND actor_user_id = ? AND created_at >= ?"),
    basarisizIade: db.prepare("SELECT count(*) AS n FROM refunds WHERE status = 'failed'"),
    bekleyenHakEdis: db.prepare("SELECT count(*) AS n, coalesce(sum(amount_kurus), 0) AS t FROM payouts WHERE status = 'on_hold'"),
    ilanBekleyen: db.prepare("SELECT count(*) AS n FROM listings WHERE status = 'pending_review' AND deleted_at IS NULL"),
    sikayet: db.prepare("SELECT (SELECT count(*) FROM reports WHERE status IN ('open','reviewing')) + (SELECT count(*) FROM listing_reports WHERE status IN ('open','reviewing')) AS n"),
    mesaj: db.prepare("SELECT count(*) AS n FROM contact_messages WHERE status <> 'resolved'"),
    yanitSon: db.prepare("SELECT id, response_due_at FROM rentals WHERE status = 'pending'"),
    sezonVar: db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'seasonal_campaigns'"),
  };
  const O = () => ctx.crmOlcu;

  /* =========================== Uyuşmazlık dosyası =========================== */

  /** Öneri ancak kesinti teklifinin son hâlini görerek hazırlanmışsa geçerlidir; sonradan gelen teklif dosyayı incelemeye döndürür. */
  function dosyaDurumu(id) {
    const r = st.kira.get(id);
    const k = st.kesinti.get(id);
    const adimlar = st.adimlar.all(id).map((a) => {
      const m = a.metadata_json ? JSON.parse(a.metadata_json) : {};
      return { kind: a.action === "dispute.proposed" ? "proposal" : "return", reason: m.noteId ? st.not.get(m.noteId, id)?.body ?? null : null, recommendedKurus: m.recommendedKurus ?? null, author: a.actor, createdAt: a.created_at };
    });
    const son = adimlar.at(-1) ?? null;
    const taze = son && (!k || son.createdAt >= (k.responded_at ?? k.created_at));
    const state = r.dispute_status !== "open" || st.karar.get(id) ? "decided" : k?.status === "proposed" ? "awaiting_renter" : !taze ? "inspection" : son.kind === "proposal" ? "awaiting_decision" : "returned";
    return { state, stateLabel: DOSYA_ASAMALARI[state], proposal: adimlar.filter((a) => a.kind === "proposal").at(-1) ?? null, returned: state === "returned" ? son : null, steps: adimlar, claimKurus: k?.amount_kurus ?? null };
  }
  const dosyalar = () => st.acik.all().map((r) => ({ rentalId: r.id, title: r.title, openedAt: r.opened_at ?? r.updated_at, ...dosyaDurumu(r.id) }));
  ctx.uyusmazlikDosyalari = dosyalar; // görev listesi inceleme bekleyenleri buradan alır

  function inceleme(id, kullanici) {
    const d = ctx.kiralamaDis(id); // yoksa 404
    if (d.rental.dispute === "none") throw notFound("Bu kiralamada uyuşmazlık yok.");
    const taraf = [d.rental.renter.id, d.rental.owner.id].includes(kullanici.id);
    const yonetici = kullanici.roles.includes("admin");
    const { steps, ...durum } = dosyaDurumu(id);
    return {
      rental: { id, title: d.rental.listing.title, listingId: d.rental.listing.id, renter: d.rental.renter, owner: d.rental.owner, start: d.rental.start, end: d.rental.end, statusLabel: d.rental.statusLabel, returnedAt: d.rental.times.returnActualAt, dispute: d.rental.dispute },
      ...durum, steps,
      statements: d.damageReports, claim: d.claim, deposit: d.deposit, limitKurus: d.decisionLimitKurus, tickets: d.tickets, decision: d.decision,
      evidence: st.kanit.all(id).map((x) => ({ stage: x.stage, uploader: x.uploader, photos: x.n, firstAt: x.first_at, lastAt: x.last_at })),
      photos: d.rental.dispute !== "open" ? [] : st.kanitlar.all(id).map((x) => {
        const src = `/api/crm/disputes/${id}/photos/${yolAnahtari(x.path)}`;
        return { stage: x.stage, uploader: x.uploader, createdAt: x.created_at, src, thumb: src + "?boyut=kucuk" };
      }),
      evidenceNote: d.rental.dispute === "open" ? "Fotoğraflar uyuşmazlık kapanana kadar ekibe açıktır. Bakan kişi denetim kaydına geçer." : "Uyuşmazlık kapandığı için fotoğraflar ekibe kapalı; yalnız sayısı ve yüklenme zamanı yazar.",
      // Kararın para tarafı yalnız yöneticiye: kira tutarı, platform payı, sahibin payı, iadeler
      finance: yonetici ? { totalKurus: d.rental.price.totalKurus, commissionKurus: d.rental.price.commissionKurus, ownerEarningKurus: d.rental.price.ownerEarningKurus, payout: d.payout, refunds: d.refunds, paymentLabel: d.rental.paymentLabel } : null,
      can: { propose: !taraf && ["inspection", "returned"].includes(durum.state), sendBack: yonetici && !taraf && durum.state === "awaiting_decision", decide: yonetici && !taraf && d.rental.dispute === "open" && durum.state !== "awaiting_renter" },
    };
  }

  app.get("/crm/disputes", { preHandler: PERSONEL }, async () => ({ disputes: dosyalar().map(({ steps, ...x }) => ({ ...x, returns: steps.filter((s) => s.kind === "return").length })) }));
  app.get("/crm/disputes/:id/review", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => inceleme(Number(req.params.id), req.user));
  app.get("/crm/disputes/:id/photos/:anahtar", {
    preHandler: PERSONEL,
    schema: {
      params: { type: "object", required: ["id", "anahtar"], properties: { id: KIMLIK.properties.id, anahtar: { type: "string", maxLength: 64 } } }, // biçimi yetkiden sonra denetlenir
      querystring: { type: "object", additionalProperties: false, properties: { boyut: { type: "string", enum: ["kucuk"] } } },
    },
  }, async (req, reply) => {
    const id = Number(req.params.id);
    const { anahtar } = req.params;
    const dosya = ANAHTAR.test(anahtar) && st.kanitBul.get(id, `yukleme/${anahtar}.webp`) && dosyaYolu(config.uploadDir, anahtar, req.query.boyut === "kucuk");
    if (!dosya || !existsSync(dosya)) throw notFound("Fotoğraf bulunamadı.");
    // Kişi ve dosya başına günde bir kayıt yeter
    if (!st.bakildi.get(id, req.user.id, new Date(Date.now() - 864e5).toISOString())) audit(db, { actorUserId: req.user.id, action: "dispute.photos_viewed", targetType: "rental", targetId: id });
    reply.header("Cache-Control", "private, no-store");
    reply.header("Content-Disposition", "inline");
    return reply.type("image/webp").send(createReadStream(dosya));
  });

  const gerekce = (ham) => {
    const t = metinTemizle(ham ?? "").trim();
    if (t.length < 20 || t.length > 900) throw new AppError(400, "VALIDATION", "Gerekçeyi 20–900 karakterle yaz.", { reason: "20–900 karakter." });
    return t;
  };
  const adimYaz = (req, islem, beklenen, meta) => transaction(db, () => {
    const id = Number(req.params.id);
    const neden = gerekce(req.body.reason);
    const once = inceleme(id, req.user);
    if ([once.rental.renter.id, once.rental.owner.id].includes(req.user.id)) throw new AppError(403, "OWN_RECORD", "Tarafı olduğun kiralamada işlem yapamazsın.");
    if (!beklenen.includes(once.state)) throw new AppError(409, "INVALID_STATE", `Dosyanın aşaması: ${once.stateLabel}. Sayfayı yenile.`);
    const ek = meta(once);
    const simdi = nowIso();
    const noteId = Number(st.notEkle.run(id, req.user.id, neden, simdi).lastInsertRowid);
    audit(db, { actorUserId: req.user.id, action: islem, targetType: "rental", targetId: id, metadata: { ...ek, noteId } });
    return inceleme(id, req.user);
  });
  app.post("/crm/disputes/:id/proposal", {
    preHandler: PERSONEL,
    schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, required: ["recommendedKurus", "reason"], properties: { recommendedKurus: { type: "integer", minimum: 0, maximum: 100000000 }, reason: { type: "string", maxLength: 2000 } } } },
  }, async (req) => adimYaz(req, "dispute.proposed", ["inspection", "returned"], (d) => {
    if (req.body.recommendedKurus > (d.limitKurus ?? 0)) throw new AppError(400, "VALIDATION", `Önerilen kesinti en çok ${tl(d.limitKurus ?? 0)} olabilir.`, { recommendedKurus: "Sınırı aşıyor." });
    return { recommendedKurus: req.body.recommendedKurus };
  }));
  app.post("/crm/disputes/:id/return", {
    preHandler: YONETICI, schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, required: ["reason"], properties: { reason: { type: "string", maxLength: 2000 } } } },
  }, async (req) => adimYaz(req, "dispute.returned", ["awaiting_decision"], () => ({})));

  /* =========================== Ortak ölçümler =========================== */

  function islerDurumu(k) {
    const bugun = bugunTR();
    const simdi = nowIso();
    const R = k.veri.rentals;
    const acik = k.veri.tickets.filter((t) => !KAPALI_TALEP.includes(t.status)).map((t) => {
      const s = slaOzeti(t, simdi);
      const hedef = [s.firstResponse, s.resolution].filter((x) => ["approaching", "breached"].includes(x.state));
      const enKotu = hedef.find((x) => x.state === "breached") ?? hedef[0] ?? null;
      return { id: t.id, reference: t.reference, subject: t.subject, priority: t.priority, assignee: t.assignee, createdAt: t.createdAt, slaState: enKotu?.state ?? "within", slaKind: enKotu ? (enKotu === s.firstResponse ? "firstResponse" : "resolution") : null, dueAt: enKotu?.dueAt ?? null };
    });
    return {
      bugun, R, acik,
      geciken: R.filter((r) => r.status === "in_progress" && r.end < bugun).sort((a, b) => a.end.localeCompare(b.end)),
      teslim: R.filter((r) => r.status === "confirmed" && r.start === bugun), iade: R.filter((r) => r.status === "in_progress" && r.end === bugun),
      gecTeslim: R.filter((r) => r.status === "confirmed" && r.start < bugun), bekleyen: R.filter((r) => r.status === "pending"),
      cakisan: cakismalar(R), ihlal: acik.filter((t) => t.slaState === "breached"), yaklasan: acik.filter((t) => t.slaState === "approaching"),
    };
  }
  const donemde = (k, d) => (iso) => { const g = iso ? trGunu(iso) : null; return Boolean(g) && g >= d.bas && g <= d.bit; };
  function hizmetHedefi(k, d) {
    const ic = donemde(k, d);
    const s = { met: 0, missed: 0, overdue: 0 };
    for (const t of k.veri.tickets) if (ic(t.createdAt)) { const x = O().slaDurumu(t); if (x in s) s[x] += 1; }
    const n = s.met + s.missed + s.overdue;
    return { measured: n, rate: n ? Math.round((s.met * 1000) / n) / 10 : null };
  }
  const kampanyaOzeti = () => {
    const l = crm.sentetikVar() ? ctx.crmPerformans().campaigns : [];
    const a = ctx.kampanya?.adetler() ?? {}; // kuponlu kampanyalar: kampanya ekranındaki aşamalarla aynı sayı
    return { drafts: a.draft ?? 0, active: a.active ?? 0, ended: a.completed ?? 0, pendingApproval: ctx.kampanya?.bekleyenler().length ?? 0, recorded: l };
  };

  /* =========================== Yönetici özeti =========================== */

  app.get("/crm/workspace/executive", { preHandler: YONETICI, schema: DONEM }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "all");
    const d = O().donemAl(req.query, k);
    const v = O().olculer(k, d, ["netVolumeKurus", "commissionKurus", "validRentals", "activeRenters", "newRenters", "activeOwners", "avgRentalKurus", "repeatRate", "avgResolutionHours"]);
    const m = v.metrics;
    const is = islerDurumu(k);
    const dosya = dosyalar();
    const karar = dosya.filter((x) => x.state === "awaiting_decision");
    const mut = O().mutabakat(crm.kaynakAl("web"));
    const hatali = st.basarisizIade.get().n;
    const tutulan = st.bekleyenHakEdis.get();
    const hedef = hizmetHedefi(k, d);
    const kamp = kampanyaOzeti();
    const sonKamp = [...kamp.recorded].sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;

    const uyarilar = [
      hatali && { tone: "critical", area: "Finans", text: `${hatali} iade tamamlanamadı`, href: "/crm/operasyon#/iadeler?status=failed" },
      !mut.matched && { tone: "critical", area: "Finans", text: `Ödeme defteriyle ${mut.differenceTotal} fark var`, href: "#/finans" },
      is.cakisan.length && { tone: "critical", area: "Operasyon", text: `${is.cakisan.length} tarih çakışması var`, href: "/crm/operasyon#/takvim" },
      is.geciken.length && { tone: "critical", area: "Operasyon", text: `${is.geciken.length} iade gecikti, en eskisi ${gunFarki(is.geciken[0].end, is.bugun)} gündür bekliyor`, href: "/crm/operasyon#/kiralamalar?focus=overdue" },
      is.ihlal.length && { tone: "warning", area: "Destek", text: `${is.ihlal.length} talepte yanıt ya da çözüm hedefi aşıldı`, href: "/crm/operasyon#/hizmet/talepler?status=unresolved" },
      dosya.length > karar.length && { tone: "warning", area: "Uyuşmazlık", text: `${dosya.length - karar.length} dosya inceleme ya da kiracı yanıtı bekliyor`, href: "/crm/operasyon#/hizmet/uyusmazliklar" },
      kamp.pendingApproval && { tone: "warning", area: "Pazarlama", text: `${kamp.pendingApproval} kampanya onayını bekliyor`, href: "/crm/pazarlama#/pazarlama/onaylar" },
      tutulan.n && { tone: "info", area: "Finans", text: `${tutulan.n} hak ediş tutuluyor (${tl(tutulan.t)})`, href: "#/finans" },
    ].filter(Boolean);

    const yon = (o, ad, bicim) => (o.value === null ? null : o.changePct === null ? `${ad} ${bicim(o.value)}; önceki dönemle karşılaştırılamıyor.` : o.changePct === 0 ? `${ad} ${bicim(o.value)}, önceki dönemle aynı.` : `${ad} ${bicim(o.value)}, önceki döneme göre %${sayi(Math.abs(o.changePct))} ${o.changePct > 0 ? "arttı" : "azaldı"}.`);
    const brifing = [
      { topic: "Gelir", text: yon(m.commissionKurus, "Net komisyon", tl), href: "#/finans" },
      { topic: "Hacim", text: yon(m.netVolumeKurus, "Net kiralama hacmi", tl), href: "#/finans" },
      { topic: "Müşteri", text: m.repeatRate.value === null ? null : `${m.activeRenters.value} aktif kiralayanın ${m.newRenters.value} tanesi yeni; tekrar kiralama oranı %${sayi(m.repeatRate.value)}.`, href: "/crm/#/musteriler" },
      { topic: "Operasyon", text: is.geciken.length || is.ihlal.length ? `${is.geciken.length} geciken iade ve ${is.ihlal.length} hedefi aşan destek talebi var.` : "Geciken iade ya da hedefi aşan destek talebi yok.", href: "#/denetim/operasyon" },
      { topic: "Karar", text: karar.length ? `${karar.length} uyuşmazlık dosyası kararını bekliyor.` : "Karar bekleyen uyuşmazlık dosyası yok.", href: "/crm/operasyon#/hizmet/uyusmazliklar" },
    ].filter((x) => x.text);

    return {
      ...O().kapsamDis(k), ...v, series: zamanSerisi(k.veri, d),
      decisions: karar.map((x) => ({ rentalId: x.rentalId, title: x.title, claimKurus: x.claimKurus, recommendedKurus: x.proposal.recommendedKurus, reason: x.proposal.reason, author: x.proposal.author, since: x.proposal.createdAt })),
      disputes: { open: dosya.length, byState: Object.fromEntries(Object.keys(DOSYA_ASAMALARI).map((s) => [s, dosya.filter((x) => x.state === s).length])) },
      reconciliation: { matched: mut.matched, samplesWithoutPayment: mut.samplesWithoutPayment, differences: mut.differenceTotal, failedRefunds: hatali, heldPayouts: tutulan.n, heldPayoutKurus: tutulan.t },
      departments: {
        operations: { overdueReturns: is.geciken.length, openTickets: is.acik.length, slaBreached: is.ihlal.length, firstResponse: hedef, resolutionHours: m.avgResolutionHours },
        marketing: { newRenters: m.newRenters, repeatRate: m.repeatRate, activeCampaigns: kamp.active, draftCampaigns: kamp.drafts, lastRecorded: sonKamp ? { name: sonKamp.name, conversionRate: sonKamp.conversionRate, reach: sonKamp.reach } : null },
        finance: { commission: m.commissionKurus, matched: mut.matched, failedRefunds: hatali },
      },
      alerts: uyarilar, briefing: { basis: "rules", asOf: nowIso(), items: brifing },
    };
  });

  /* =========================== Pazarlama özeti =========================== */

  app.get("/crm/workspace/marketing", { preHandler: ANALITIK, schema: DONEM }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "all");
    const d = O().donemAl(req.query, k);
    const bugun = bugunTR();
    const ref = k.kapsam.bit;
    const rfm = rfmOzeti(rfmHesapla(k.veri.rentals, ref), crm.musteriler().filter((m) => k.ad === "all" || (k.ad === "synthetic") === (m.source === "synthetic")).length);
    const pasif = pasiflesmeSinyali(k.veri.rentals, ref);
    const rfmKisi = rfmHesapla(k.veri.rentals, ref);
    const kohort = kohortHesapla(k.veri.rentals, k.kapsam);
    const kit = (rfmSegment, channel = "email") => ctx.crmKitle({ source: "all", segment: "all", rfmSegment, channel });
    const segmentler = rfm.segments.map((s) => ({
      code: s.code, label: s.label, customers: s.customers, share: s.share, goal: s.goal, strategy: s.strategy, avgRecencyDays: s.avgRecencyDays, avgFrequency: s.avgFrequency, avgMonetaryKurus: s.avgMonetaryKurus,
      signal: pasif.customers.filter((c) => c.state === "signal" && rfmKisi.get(c.customerId)?.segment === s.code).length, audience: kit(s.code),
    }));
    // Kazanım kanalı yalnız kayıtlı olan kişilerde: site üyesine kanal sorulmaz, bilinmeyen ayrı yazılır
    const ic = donemde(k, d);
    const kanal = new Map();
    for (const m of crm.musteriler()) if (ic(m.createdAt)) kanal.set(m.acquisitionChannel ?? "unknown", (kanal.get(m.acquisitionChannel ?? "unknown") ?? 0) + 1);
    const m1 = kohort.cohorts.filter((c) => c.size && !c.partial && c.cells[1] && !c.cells[1].partial).map((c) => ({ month: c.month, size: c.size, rate: c.cells[1].rate, returned: c.cells[1].customers }));
    const kamp = kampanyaOzeti();
    const sezon = st.sezonVar.get() ? db.prepare("SELECT * FROM seasonal_campaigns ORDER BY start_date").all().map((r) => ({ slug: r.slug, title: SEZONLAR[r.slug].title, start: r.start_date, end: r.end_date, status: sezonDurumu(r, bugun) })) : [];
    const buyume = gelistirmeOlculeri(k.veri, d, k.ad);

    const bul = (kod) => segmentler.find((s) => s.code === kod);
    const oneri = [];
    const sinyal = [...segmentler].filter((s) => s.signal && s.audience.reachable).sort((a, b) => b.signal - a.signal)[0];
    if (sinyal) oneri.push({ kind: "retention", title: `${sinyal.label}: geri kazanım`, text: `${sinyal.signal} kişide pasifleşme sinyali var. E-posta izni olan ve teması uygun ${sinyal.audience.reachable} kişiye hatırlatma planlanabilir.`, rfmSegment: sinyal.code, channel: "email", href: "#/segmentler/risk" });
    const risk = bul("at_risk");
    if (risk?.audience.reachable && risk.code !== sinyal?.code) oneri.push({ kind: "retention", title: `${risk.label}: yeniden harekete geçir`, text: `${risk.customers} kişi; ${risk.audience.reachable} kişinin e-posta izni var. Yaklaşım: ${risk.strategy}`, rfmSegment: risk.code, channel: "email", href: "#/segmentler" });
    const sampiyon = bul("champions");
    if (sampiyon?.audience.reachable) oneri.push({ kind: "loyalty", title: `${sampiyon.label}: bağlılık`, text: `${sampiyon.customers} kişi; ${sampiyon.audience.reachable} kişiye ulaşılabilir. Yaklaşım: ${sampiyon.strategy}`, rfmSegment: sampiyon.code, channel: "email", href: "#/segmentler" });
    const yakin = sezon.filter((s) => s.status === "active" || (s.status === "upcoming" && gunFarki(bugun, s.start) <= 45))[0];
    if (yakin) oneri.push({ kind: "season", title: yakin.title, text: yakin.status === "active" ? `Seçki yayında, ${gunFarki(bugun, yakin.end)} gün sonra bitiyor.` : `Seçki ${gunFarki(bugun, yakin.start)} gün sonra başlıyor.`, href: "#/pazarlama/takvim" });
    if (kamp.drafts) oneri.push({ kind: "campaign", title: "Taslak kampanyalar", text: `${kamp.drafts} taslak kampanya tamamlanmayı bekliyor.`, href: "#/pazarlama?stage=draft" });

    return {
      ...O().kapsamDis(k), ...O().olculer(k, d, ["newRenters", "activeRenters", "repeatRate", "netVolumeKurus", "validRentals", "avgRentalKurus"]), series: zamanSerisi(k.veri, d),
      segments: segmentler, neverRented: rfm.neverRented, churn: { asOf: ref, ...pasif.summary },
      cohort: { months: m1.slice(-6), average: m1.length ? Math.round((m1.reduce((t, c) => t + c.returned, 0) * 1000) / m1.reduce((t, c) => t + c.size, 0)) / 10 : null },
      channels: [...kanal].map(([code, customers]) => ({ code, label: KANAL_ADI[code] ?? "Kaynağı kayıtlı değil", customers })).sort((a, b) => b.customers - a.customers),
      rentalChannels: kirilim(k.veri, d).channels.map((x) => ({ code: x.key, netVolumeKurus: x.netVolumeKurus, rentals: x.rentals })),
      campaigns: { pending: kamp.pendingApproval, drafts: kamp.drafts, active: kamp.active, ended: kamp.ended, recorded: [...kamp.recorded].sort((a, b) => (b.conversionRate ?? -1) - (a.conversionRate ?? -1)).slice(0, 5).map((c) => ({ id: c.id, name: c.name, channel: c.channel, start: c.start, end: c.end, reach: c.reach, engagementRate: c.engagementRate, conversionRate: c.conversionRate, conversions: c.conversions })) },
      seasons: sezon, complement: buyume.complement, multiItem: buyume.multiItem,
      contactPolicy: { suppressed: ctx.crmKitle({ source: "all", segment: "all", rfmSegment: null, channel: "in_app" }).suppressed, reason: "Açık uyuşmazlığı, yanıt bekleyen kesinti teklifi ya da çözülmemiş hasar talebi olan müşteriler" },
      sending: "none", suggestions: { basis: "rules", asOf: nowIso(), items: oneri },
    };
  });

  /* =========================== Operasyon özeti =========================== */

  app.get("/crm/workspace/operations", { preHandler: PERSONEL, schema: { querystring: { type: "object", additionalProperties: false, properties: { source: DONEM.querystring.properties.source } } } }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "all");
    const is = islerDurumu(k);
    const kisi = O().kisiler();
    const dis = (r) => ({ id: r.id, reference: r.reference, title: r.title, renter: O().kisiDis(kisi.get(r.renterId)), start: r.start, end: r.end, status: r.status });
    const liste = (l, n = 6) => ({ total: l.length, rows: l.slice(0, n).map(dis) });
    const gorev = ctx.crmGorevler();
    const say = (f) => gorev.filter(f).length;
    const dosya = dosyalar();
    const parca = ctx.parcaBekleyen?.() ?? [];
    const sonYanit = new Map(st.yanitSon.all().map((r) => [r.id, r.response_due_at]));
    const ilanlar = gorev.filter((g) => g.type === "listing_review");
    const onem = { urgent: 0, high: 1, normal: 2, low: 3 };
    const talepSirasi = [...is.ihlal, ...is.yaklasan].sort((a, b) => (a.slaState === b.slaState ? 0 : a.slaState === "breached" ? -1 : 1) || onem[a.priority] - onem[b.priority] || (a.dueAt ?? "").localeCompare(b.dueAt ?? ""));
    const gunler = Array.from({ length: 7 }, (_, i) => gunEkle(is.bugun, i)).map((g) => ({ day: g, pickups: is.R.filter((r) => r.status === "confirmed" && r.start === g).length, returns: is.R.filter((r) => r.status === "in_progress" && r.end === g).length }));
    const incele = dosya.filter((x) => ["inspection", "returned"].includes(x.state));

    // Öncelik sırası sabit kuraldır: önce eşyanın elde olmadığı ve süresi geçen işler
    const oncelik = [
      is.cakisan.length && { tone: "critical", title: "Tarih çakışmasını çöz", text: `Aynı eşyada ${is.cakisan.length} kesişen kiralama var.`, href: "#/takvim" },
      is.geciken.length && { tone: "critical", title: "Geciken iadeleri ara", text: `${is.geciken.length} eşya geri gelmedi; en eskisi ${gunFarki(is.geciken[0].end, is.bugun)} gün gecikti: ${is.geciken[0].title}.`, href: "#/kiralamalar?focus=overdue" },
      incele.length && { tone: "critical", title: "Uyuşmazlık dosyasını incele", text: `${incele.length} dosyada çözüm önerisi hazırlanmadı${incele.some((x) => x.state === "returned") ? "; yöneticinin geri gönderdiği dosya var" : ""}.`, href: "#/hizmet/uyusmazliklar" },
      is.ihlal.length && { tone: "critical", title: "Hedefi aşan talepleri yanıtla", text: `${is.ihlal.length} talepte süre doldu.`, href: "#/hizmet/talepler?status=unresolved" },
      is.yaklasan.length && { tone: "warning", title: "Süresi dolmak üzere olan talepler", text: `${is.yaklasan.length} talebin hedefi yaklaşıyor.`, href: "#/hizmet/talepler?status=unresolved" },
      is.teslim.length + is.iade.length && { tone: "info", title: "Bugünün teslim ve iadeleri", text: `${is.teslim.length} teslim, ${is.iade.length} iade planlı.`, href: "#/takvim" },
      ilanlar.length && { tone: "warning", title: "İlanları incele", text: `${ilanlar.length} ilan karar bekliyor.`, href: "#/ilanlar?status=pending_review" },
      parca.length && { tone: "info", title: "Parça fotoğraflarını doğrula", text: `${parca.reduce((t, x) => t + x.waiting, 0)} parça, ${parca.length} ilanda kontrol bekliyor.`, href: "#/parcalar" },
    ].filter(Boolean).slice(0, 5);

    return {
      source: k.ad, today: is.bugun,
      todayPickups: liste(is.teslim), todayReturns: liste(is.iade), overdue: { ...liste(is.geciken), rows: is.geciken.slice(0, 6).map((r) => ({ ...dis(r), daysLate: gunFarki(r.end, is.bugun) })) }, latePickups: liste(is.gecTeslim),
      week: gunler, pending: { total: is.bekleyen.length, rows: is.bekleyen.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 6).map((r) => ({ ...dis(r), createdAt: r.createdAt, responseDueAt: sonYanit.get(r.id) ?? null })) },
      conflicts: is.cakisan.slice(0, 10).map((c) => ({ rentals: c.rentals, title: is.R.find((r) => r.id === c.rentals[0])?.title ?? "—" })),
      listings: { pendingReview: st.ilanBekleyen.get().n, tasks: ilanlar.length },
      parts: { listings: parca.length, items: parca.reduce((t, x) => t + x.waiting, 0) },
      tasks: { mine: say((g) => g.assignee?.id === req.user.id), unassigned: say((g) => g.assignable && !g.assignee), assigned: say((g) => Boolean(g.assignee)), shared: say((g) => !g.assignable), all: gorev.length },
      tickets: { open: is.acik.length, breached: is.ihlal.length, approaching: is.yaklasan.length, unassigned: is.acik.filter((t) => !t.assignee).length, rows: talepSirasi.slice(0, 7) },
      inspections: ctx.kontrolSayilari?.() ?? { waiting: 0, problems: 0 },
      complaints: st.sikayet.get().n, contactMessages: st.mesaj.get().n,
      disputes: dosya.map((x) => ({ rentalId: x.rentalId, title: x.title, state: x.state, stateLabel: x.stateLabel, openedAt: x.openedAt })),
      priorities: { basis: "rules", asOf: nowIso(), items: oncelik },
    };
  });
}

