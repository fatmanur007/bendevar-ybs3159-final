/* =====================================================================
   Operasyon ekranları: parça kontrolü, talep analizi, iade işlemleri, müşteri grupları (backend/routes/crm-kontrol.js)
   ---------------------------------------------------------------------
     GET  /crm/inspections               kontrol kuyruğu, bekleyen ilan parçaları, geçmiş   ops, admin (görür)
     GET  /crm/inspections/:id           kiralamanın kontrol listesi, fotoğraf kanıtı, geçmiş
     POST /crm/inspections/:id           teslim öncesi ya da iade sonrası kontrol sonucu    yalnız ops
     GET  /crm/demand                    talep analizi (tutar içermez)
     GET  /crm/refunds                   para iadeleri
     GET  /crm/customers/operations      müşteriler, operasyon ihtiyacına göre gruplu
     POST /crm/service/auto-assign       sorumlusu olmayan açık talepleri dağıtır            yalnız ops

   Kontrol sonucu denetim kaydında (audit_events, değiştirilemez) durur; yeni tablo yoktur. Kiralamanın durumunu, depozitoyu
   ya da ödemeyi DEĞİŞTİRMEZ: onlar iki tarafın onayına ve uyuşmazlık kararına bağlıdır.
   Tarafların kanıt fotoğrafı ekibe yalnız uyuşmazlık açıkken görünür (crm-rol.js); burada sayısı ve yüklendiği aşama yazar.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { grup, kategoriUyar } from "../lib/crm-esya.js";
import { egilim } from "../lib/crm-gosterge.js";
import { trGunu } from "../lib/crm-veri.js";
import { sorumluSec } from "../lib/destek-yonlendir.js";
import { ekipmanServisi } from "../lib/ekipman.js";
import { metinTemizle } from "../lib/iletisim.js";
import { DURUM_ADLARI } from "../lib/kiralama-akis.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";

const PERSONEL = requireRoles("admin", "ops");
const OPERASYON = requireRoles("ops");
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const secim = (...d) => ({ type: "string", enum: d });
const metin = (n) => ({ type: "string", maxLength: n });
const sorgu = (properties) => ({ querystring: { type: "object", additionalProperties: false, properties } });
const KIMLIK = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } };
const SAYFA_NO = { type: "string", pattern: "^[1-9][0-9]{0,5}$" };
const SAYFA = 20;
const IADE_SONRASI_GUN = 30; // iade edilen kiralama bu süre içinde kontrol kuyruğunda kalır
const OLAY = "rental.inspected";

export const DURUM_KALEMLERI = Object.freeze([["durum:dis", "Dış yüzey ve gövde"], ["durum:calisma", "Çalışıyor mu?"], ["durum:temizlik", "Temizlik"]]);
export const KONTROL_ASAMA = Object.freeze({ pre: "Teslim öncesi", post: "İade sonrası" });
const SONUC = ["ok", "missing", "damaged", "na"];

export async function crmKontrolRoutes(app, { ctx }) {
  const { db, crm } = ctx;
  const ekipman = ekipmanServisi(db);
  const st = {
    kiralar: db.prepare(`SELECT r.id, r.listing_id, r.status, r.start_date, r.end_date, r.return_actual_at, r.dispute_status, l.title, rp.display_name AS kiraci, op.display_name AS sahip,
                                (SELECT count(*) FROM damage_reports d WHERE d.rental_id = r.id AND d.status = 'open') AS hasar,
                                (SELECT count(*) FROM rental_evidence e WHERE e.rental_id = r.id AND e.stage = 'handover') AS teslim_foto,
                                (SELECT count(*) FROM rental_evidence e WHERE e.rental_id = r.id AND e.stage = 'return') AS iade_foto
                           FROM rentals r JOIN listings l ON l.id = r.listing_id LEFT JOIN profiles rp ON rp.user_id = r.renter_id LEFT JOIN profiles op ON op.user_id = r.owner_id
                          WHERE r.status IN ('confirmed', 'in_progress') OR (r.status = 'completed' AND r.return_actual_at >= ?)`),
    kira: db.prepare(`SELECT r.*, l.title, rp.display_name AS kiraci, op.display_name AS sahip FROM rentals r JOIN listings l ON l.id = r.listing_id
                        LEFT JOIN profiles rp ON rp.user_id = r.renter_id LEFT JOIN profiles op ON op.user_id = r.owner_id WHERE r.id = ?`),
    ilan: db.prepare("SELECT * FROM listings WHERE id = ?"),
    kanit: db.prepare(`SELECT e.stage, CASE WHEN e.uploader_id = r.renter_id THEN 'renter' ELSE 'owner' END AS uploader, count(*) AS photos, max(e.created_at) AS last_at
                         FROM rental_evidence e JOIN rentals r ON r.id = e.rental_id WHERE e.rental_id = ? GROUP BY 1, 2 ORDER BY 1, 2`),
    hasarlar: db.prepare("SELECT id, reporter_role, stage, description, status, created_at FROM damage_reports WHERE rental_id = ? ORDER BY id DESC"),
    gecmis: db.prepare(`SELECT e.id, e.target_id, e.metadata_json, e.created_at, e.actor_user_id, p.display_name AS actor, l.title FROM audit_events e
                          LEFT JOIN profiles p ON p.user_id = e.actor_user_id JOIN rentals r ON r.id = e.target_id JOIN listings l ON l.id = r.listing_id
                         WHERE e.action = '${OLAY}' AND e.target_type = 'rental' AND (?1 IS NULL OR e.target_id = ?1) ORDER BY e.id DESC LIMIT ?2`),
    talepler: db.prepare("SELECT id, subject, status FROM support_tickets WHERE rental_id = ? ORDER BY id DESC LIMIT 10"),
    iadeler: db.prepare(`SELECT f.id, f.amount_kurus, f.reason, f.status, f.attempts, f.created_at, f.completed_at, p.rental_id, l.title, rp.display_name AS kiraci
                           FROM refunds f JOIN payments p ON p.id = f.payment_id JOIN rentals r ON r.id = p.rental_id JOIN listings l ON l.id = r.listing_id LEFT JOIN profiles rp ON rp.user_id = r.renter_id ORDER BY f.id DESC`),
    sahipsizTalep: db.prepare(`SELECT id, user_id FROM support_tickets WHERE assigned_to IS NULL AND status NOT IN ('resolved', 'closed')
                                ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, created_at, id`),
    ata: db.prepare("UPDATE support_tickets SET assigned_to = ?, updated_at = ? WHERE id = ?"),
    kiraUyusmazlik: db.prepare("SELECT id FROM rentals WHERE dispute_status = 'open'"),
  };
  const donem = (q) => {
    for (const g of [q.start, q.end]) if (g && !gecerliTarih(g)) throw new AppError(400, "VALIDATION", "Geçerli bir tarih seç.");
    if (q.start && q.end && q.start > q.end) throw new AppError(400, "VALIDATION", "Başlangıç günü bitişten sonra olamaz.");
    return (iso) => { const g = iso && trGunu(iso); return Boolean(g) && (!q.start || g >= q.start) && (!q.end || g <= q.end); };
  };

  /* =========================== Parça kontrolü =========================== */
  const kontrolDis = (e) => {
    const m = JSON.parse(e.metadata_json);
    return { id: e.id, rentalId: e.target_id, title: e.title, stage: m.stage, stageLabel: KONTROL_ASAMA[m.stage], decision: m.decision, items: m.items, note: m.note ?? null, by: e.actor, at: e.created_at,
      missing: m.items.filter((x) => x.result === "missing").length, damaged: m.items.filter((x) => x.result === "damaged").length };
  };
  /** Kiralama → aşama → son kontrol */
  function sonKontroller() {
    const m = new Map();
    for (const k of st.gecmis.all(null, 5000).map(kontrolDis)) if (!m.has(`${k.rentalId}:${k.stage}`)) m.set(`${k.rentalId}:${k.stage}`, k);
    return m;
  }
  const asamasi = (r) => (r.status === "confirmed" ? "pre" : "post");
  function kuyruk() {
    const bugun = bugunTR();
    const son = sonKontroller();
    return st.kiralar.all(`${gunEkle(bugun, -IADE_SONRASI_GUN)}T00:00:00.000Z`).map((r) => {
      const stage = asamasi(r);
      const k = son.get(`${r.id}:${stage}`) ?? null;
      const day = r.status === "completed" ? trGunu(r.return_actual_at) : stage === "pre" ? r.start_date : r.end_date;
      const ready = stage === "pre" || r.status === "completed"; // eşya dönmeden iade sonrası kontrol yapılamaz
      return {
        id: r.id, title: r.title, renter: r.kiraci, owner: r.sahip, status: r.status, statusLabel: DURUM_ADLARI[r.status], stage, stageLabel: KONTROL_ASAMA[stage], day, late: r.status !== "completed" && day < bugun, ready,
        dispute: r.dispute_status === "open", damageReports: r.hasar, photos: stage === "pre" ? r.teslim_foto : r.iade_foto,
        state: k ? k.decision : ready ? "waiting" : "not_ready", last: k,
      };
    }).sort((a, b) => (a.state === "approved") - (b.state === "approved") || b.damageReports - a.damageReports || b.ready - a.ready || a.day.localeCompare(b.day));
  }
  ctx.kontrolSayilari = () => { const l = kuyruk(); return { waiting: l.filter((x) => x.state === "waiting").length, problems: l.filter((x) => x.state === "rejected" || x.damageReports > 0).length }; };
  app.get("/crm/inspections", { preHandler: PERSONEL }, async () => {
    const l = kuyruk();
    const parca = ctx.parcaBekleyen?.() ?? [];
    const gecmis = st.gecmis.all(null, 100).map(kontrolDis);
    const n = (f) => l.filter(f).length;
    return {
      rentals: l, listings: parca, history: gecmis,
      counts: { pre: n((x) => x.stage === "pre" && x.state === "waiting"), post: n((x) => x.stage === "post" && x.state === "waiting"), problems: n((x) => x.state === "rejected" || x.damageReports > 0), approved: n((x) => x.state === "approved"),
        parts: parca.reduce((t, x) => t + x.waiting, 0), listings: parca.length },
    };
  });

  function kontrolAyrinti(id, ben) {
    const r = st.kira.get(id);
    if (!r) throw notFound("Kiralama bulunamadı.");
    const ilan = st.ilan.get(r.listing_id);
    const parca = ekipman ? ekipman.durum(ilan).items.filter((x) => x.declared) : [];
    const gorsel = ekipman ? ekipman.fotolar(ilan.id) : [];
    const stage = asamasi(r);
    const taraf = [r.renter_id, r.owner_id].includes(ben.id);
    const hazir = r.status === "confirmed" || r.status === "completed";
    return {
      rental: { id, title: r.title, listingId: r.listing_id, renter: r.kiraci, owner: r.sahip, start: r.start_date, end: r.end_date, status: r.status, statusLabel: DURUM_ADLARI[r.status], returnedAt: r.return_actual_at, dispute: r.dispute_status, renterId: r.renter_id },
      stage, stageLabel: KONTROL_ASAMA[stage], results: SONUC,
      checklist: [...parca.map((x) => ({ key: `parca:${x.key}`, label: x.label, kind: "part", mandatory: x.mandatory, listingStatus: x.statusLabel, imageId: x.imageId })), ...DURUM_KALEMLERI.map(([key, label]) => ({ key, label, kind: "condition", mandatory: true, listingStatus: null, imageId: null }))],
      listingPhotos: gorsel.map((g) => ({ id: g.id, src: g.src, full: g.full, alt: g.alt })),
      evidence: st.kanit.all(id).map((x) => ({ stage: x.stage, uploader: x.uploader, photos: x.photos, lastAt: x.last_at })),
      damageReports: st.hasarlar.all(id).map((h) => ({ id: h.id, by: h.reporter_role, stage: h.stage, description: h.description, status: h.status, createdAt: h.created_at })),
      history: st.gecmis.all(id, 50).map(kontrolDis), tickets: st.talepler.all(id),
      blocked: taraf ? "Tarafı olduğun kiralamayı kontrol edemezsin; başka bir çalışan bakmalı." : !hazir ? (r.status === "in_progress" ? "Eşya kiracıda. İade tamamlanınca kontrol açılır." : "Kontrol, ödemesi alınmış ya da iade edilmiş kiralamada yapılır.") : null,
      can: { inspect: !taraf && hazir && ben.roles.includes("ops") },
    };
  }
  app.get("/crm/inspections/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => kontrolAyrinti(Number(req.params.id), req.user));

  app.post("/crm/inspections/:id", {
    preHandler: OPERASYON,
    schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, required: ["stage", "decision", "items"], properties: {
      stage: secim("pre", "post"), decision: secim("approved", "rejected"), note: metin(1000),
      items: { type: "array", minItems: 1, maxItems: 60, items: { type: "object", additionalProperties: false, required: ["key", "result"], properties: { key: metin(100), result: secim(...SONUC) } } } } } },
  }, async (req, reply) => transaction(db, () => {
    const id = Number(req.params.id);
    const v = kontrolAyrinti(id, req.user);
    if (!v.can.inspect) throw new AppError(409, "NOT_READY", v.blocked ?? "Bu kiralama şu an kontrol edilemez.");
    const { stage, decision, items } = req.body;
    if (stage !== v.stage) throw new AppError(409, "STALE", "Kiralamanın aşaması değişti. Pencereyi yeniden aç.");
    const gelen = new Map(items.map((x) => [x.key, x.result]));
    if (gelen.size !== v.checklist.length || v.checklist.some((x) => !gelen.has(x.key))) throw new AppError(400, "VALIDATION", "Listedeki her satırı işaretle.", { items: "Eksik satır var." });
    const sonuc = v.checklist.map((x) => ({ key: x.key, label: x.label, result: gelen.get(x.key) }));
    const sorunlu = sonuc.filter((x) => x.result === "missing" || x.result === "damaged");
    const note = metinTemizle(req.body.note ?? "").trim();
    if (decision === "approved" && sorunlu.length) throw new AppError(400, "VALIDATION", "Eksik ya da hasarlı satır varken kontrol onaylanamaz.", { decision: "Sorunları çöz ya da reddet." });
    if (decision === "rejected" && (note.length < 10 || note.length > 500)) throw new AppError(400, "VALIDATION", "Ret nedenini 10–500 karakterle yaz.", { note: "10–500 karakter." });
    if (note.length > 500) throw new AppError(400, "VALIDATION", "Not en çok 500 karakter olabilir.", { note: "En çok 500 karakter." });
    audit(db, { actorUserId: req.user.id, action: OLAY, targetType: "rental", targetId: id, metadata: { stage, decision, items: sonuc, ...(note ? { note } : {}) } });
    return reply.code(201).send(kontrolAyrinti(id, req.user));
  }));

  /* =========================== Talep analizi =========================== */
  app.get("/crm/demand", { preHandler: PERSONEL, schema: sorgu({ source: secim("web", "synthetic", "all"), start: GUN, end: GUN, category: metin(60), channel: secim("web", "app", "referral") }) }, async (req) => {
    const q = req.query;
    const ic = donem(q);
    const k = crm.kaynakAl(q.source ?? "all");
    const bugun = bugunTR();
    const uyar = (r) => ic(r.createdAt) && (!q.channel || r.channel === q.channel);
    const kesit = k.veri.rentals.filter(uyar);
    const l = kesit.filter((r) => !q.category || r.items.some((i) => kategoriUyar(i.category, q.category)));
    const ilanlar = ctx.crmIlanlar(k.ad).filter((x) => x.status === "published");
    const say = (a, ...d) => a.filter((r) => d.includes(r.status)).length;
    const oran = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : null);
    const ozet = (a) => {
      const lost = say(a, "rejected", "expired");
      return { requests: a.length, completed: say(a, "completed"), ongoing: say(a, "pending", "approved", "confirmed", "in_progress"), cancelled: say(a, "cancelled"), rejected: say(a, "rejected"), expired: say(a, "expired"), lossRate: oran(lost, a.length) };
    };
    const kume = (a, al) => { const m = new Map(); for (const r of a) for (const x of new Set(al(r))) m.set(x, [...(m.get(x) ?? []), r]); return m; };
    const kategoriler = [...kume(kesit, (r) => r.items.map((i) => grup(i.category)))].map(([name, a]) => {
      const supply = ilanlar.filter((x) => grup(x.category) === name).length;
      return { name, ...ozet(a), supply, perListing: supply ? Math.round((a.length * 10) / supply) / 10 : null };
    }).sort((a, b) => b.requests - a.requests);
    const kayip = [...kume(l, (r) => r.items.map((i) => i.listingId))].map(([id, a]) => ({ id, title: a[0].items.find((i) => i.listingId === id).title, category: a[0].items.find((i) => i.listingId === id).category, ...ozet(a) }));
    const haftaGunu = Array.from({ length: 7 }, (_, g) => ({ day: g, requests: l.filter((r) => (new Date(trGunu(r.createdAt) + "T00:00:00Z").getUTCDay() + 6) % 7 === g).length }));
    return {
      source: k.ad, today: bugun, period: q.start || q.end ? { start: q.start ?? null, end: q.end ?? null } : null, totals: ozet(l), categories: kategoriler, categoryNames: kategoriler.map((x) => x.name),
      listings: kayip.filter((x) => x.rejected + x.expired > 0).sort((a, b) => b.rejected + b.expired - a.rejected - a.expired || b.lossRate - a.lossRate || a.id - b.id).slice(0, 10), weekdays: haftaGunu,
      trend: egilim({ created: l.map((r) => trGunu(r.createdAt)), lost: l.filter((r) => ["rejected", "expired"].includes(r.status)).map((r) => trGunu(r.createdAt)) }, { ilk: k.kapsam.bas, bas: q.start ?? null, bit: q.end ?? bugun }),
    };
  });

  /* =========================== İade işlemleri =========================== */
  app.get("/crm/refunds", { preHandler: PERSONEL, schema: sorgu({ status: secim("pending", "succeeded", "failed"), start: GUN, end: GUN, page: SAYFA_NO }) }, async (req) => {
    const ic = donem(req.query);
    const hepsi = st.iadeler.all().filter((x) => ic(x.created_at));
    const l = hepsi.filter((x) => !req.query.status || x.status === req.query.status);
    const kova = (s) => { const a = hepsi.filter((x) => x.status === s); return { count: a.length, amountKurus: a.reduce((t, x) => t + x.amount_kurus, 0) }; };
    const sayfa = Number(req.query.page ?? 1);
    return {
      isTest: true, total: l.length, page: sayfa, pageCount: Math.max(1, Math.ceil(l.length / SAYFA)), counts: { all: hepsi.length, pending: kova("pending"), succeeded: kova("succeeded"), failed: kova("failed") },
      rows: l.slice((sayfa - 1) * SAYFA, sayfa * SAYFA).map((x) => ({ id: x.id, rentalId: x.rental_id, title: x.title, renter: x.kiraci, amountKurus: x.amount_kurus, reason: x.reason, status: x.status, attempts: x.attempts, createdAt: x.created_at, completedAt: x.completed_at })),
    };
  });

  /* =========================== Müşteriler, operasyon ihtiyacına göre =========================== */
  const TEKRAR_GUN = 180;
  app.get("/crm/customers/operations", { preHandler: PERSONEL, schema: sorgu({ group: secim("active", "tickets", "disputes", "recurring"), q: metin(100), page: SAYFA_NO }) }, async (req) => {
    const { veri } = crm.kaynakAl("all");
    const bugun = bugunTR();
    const sinir = gunEkle(bugun, -TEKRAR_GUN);
    const kisi = new Map();
    const al = (id) => { if (id === null || id === undefined) return null; if (!kisi.has(id)) kisi.set(id, { active: [], late: 0, tickets: [], recent: 0, cancelled: 0, disputes: [] }); return kisi.get(id); };
    const uyusmazlik = new Set(st.kiraUyusmazlik.all().map((r) => r.id));
    for (const r of veri.rentals) for (const [id, rol] of [[r.renterId, "renter"], [r.ownerId, "owner"]]) {
      const k = al(id);
      if (!k) continue;
      if (["confirmed", "in_progress"].includes(r.status)) { k.active.push({ id: r.id, reference: r.reference, title: r.title, end: r.end, role: rol }); if (rol === "renter" && r.status === "in_progress" && r.end < bugun) k.late += 1; }
      if (uyusmazlik.has(r.id)) k.disputes.push({ id: r.id, title: r.title, role: rol });
    }
    for (const t of veri.tickets) {
      const k = al(t.customerId);
      if (!k) continue;
      if (!["resolved", "closed"].includes(t.status)) k.tickets.push({ id: t.id, subject: t.subject, priority: t.priority });
      if (trGunu(t.createdAt) >= sinir) k.recent += 1;
    }
    const uye = { active: (k) => k.active.length > 0, tickets: (k) => k.tickets.length > 0, disputes: (k) => k.disputes.length > 0, recurring: (k) => k.recent >= 2 || k.late >= 2 };
    const ara = (req.query.q ?? "").toLocaleLowerCase("tr").trim();
    const l = crm.musteriler().filter((m) => !m.archived && kisi.has(m.id)).map((m) => ({ m, k: kisi.get(m.id) })).filter((x) => Object.values(uye).some((f) => f(x.k)));
    const secili = l.filter((x) => (!req.query.group || uye[req.query.group](x.k)) && (!ara || [x.m.name, x.m.email, x.m.code].some((v) => v && v.toLocaleLowerCase("tr").includes(ara))));
    const puan = ({ k }) => k.disputes.length * 1000 + k.late * 500 + k.tickets.reduce((t, x) => t + ({ urgent: 200, high: 100 }[x.priority] ?? 40), 0) + k.recent * 5 + k.active.length;
    secili.sort((a, b) => puan(b) - puan(a) || a.m.id - b.m.id);
    const sayfa = Number(req.query.page ?? 1);
    return {
      recurringDays: TEKRAR_GUN, counts: { all: l.length, ...Object.fromEntries(Object.entries(uye).map(([ad, f]) => [ad, l.filter((x) => f(x.k)).length])) },
      total: secili.length, page: sayfa, pageCount: Math.max(1, Math.ceil(secili.length / SAYFA)),
      customers: secili.slice((sayfa - 1) * SAYFA, sayfa * SAYFA).map(({ m, k }) => ({
        id: m.id, code: m.code, name: m.name, activeRentals: k.active.length, nextEnd: k.active.map((x) => x.end).sort()[0] ?? null, lateReturns: k.late, daysLate: k.late ? gunFarki(k.active.filter((x) => x.end < bugun).map((x) => x.end).sort()[0], bugun) : 0,
        openTickets: k.tickets.length, topTicket: k.tickets[0] ?? null, disputes: k.disputes, recentTickets: k.recent, groups: Object.keys(uye).filter((g) => uye[g](k)),
      })),
    };
  });

  /* =========================== Talep dağıtımı =========================== */
  app.post("/crm/service/auto-assign", { preHandler: OPERASYON }, async (req) => transaction(db, () => {
    let n = 0;
    for (const t of st.sahipsizTalep.all()) {
      const s = sorumluSec(db, t.user_id);
      if (!s) continue;
      st.ata.run(s.id, nowIso(), t.id);
      audit(db, { actorUserId: req.user.id, action: "support.assigned", targetType: "support_ticket", targetId: t.id, metadata: { from: null, to: s.id, toName: s.name ?? `#${s.id}`, auto: true } });
      n += 1;
    }
    return { assigned: n };
  }));
}
