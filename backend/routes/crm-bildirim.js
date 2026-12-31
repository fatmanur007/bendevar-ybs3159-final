/* =====================================================================
   CRM bildirimleri (backend/routes/crm-bildirim.js) — sağ üstteki zil
   ---------------------------------------------------------------------
     GET  /crm/notifications        kişinin birimini ilgilendiren olaylar ve okunmamış sayısı
     POST /crm/notifications/read   görülen olayları okundu sayar

   Olaylar ayrıca kaydedilmez, var olan kayıtlardan çıkarılır; bu yüzden siteden, CRM'den ya da zamanlanmış
   işten gelen her değişiklik listeye girer. İş isteyen olay (onay bekleyen ilan, açık talep) iş bitince listeden düşer.
     yönetici    yeni üye, onay bekleyen kampanya, karar bekleyen uyuşmazlık
     operasyon   yeni üye, ilan onayı, kiralama talebi, destek, şikâyet, geciken iade, inceleme bekleyen uyuşmazlık, kendisine atanan işler
     pazarlama   yeni üye, adsız (müşteri kayıtları bu role kapalıdır) ve kampanyalarına verilen karar
   Okundu bilgisi kişi başına app_meta tablosunda, yalnız hâlâ listede olan olayların anahtarlarıyla durur.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { rolVar } from "../lib/crm-yetki.js";
import { requireRoles } from "../security.js";

const EKIP = requireRoles("admin", "ops", "marketing");
const UYE_GUN = 14; // yeni üye haberi iş istemez, iki hafta sonra düşer
const EN_COK = 200;

export async function crmBildirimRoutes(app, { ctx }) {
  const { db } = ctx;
  const kur = () => ({
    uyeler: db.prepare(`SELECT u.id, k.id AS customer_id, p.display_name AS name, u.signup_method, u.created_at
                          FROM users u LEFT JOIN profiles p ON p.user_id = u.id LEFT JOIN crm_customers k ON k.user_id = u.id
                         WHERE u.status <> 'deleted' AND u.created_at >= ? AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'ops', 'marketing'))`),
    ilanlar: db.prepare(`SELECT l.id, l.title, p.display_name AS owner, coalesce(l.submitted_at, l.updated_at) AS at FROM listings l LEFT JOIN profiles p ON p.user_id = l.owner_id
                          WHERE l.status = 'pending_review' AND l.deleted_at IS NULL`),
    kiralar: db.prepare(`SELECT r.id, l.title, p.display_name AS renter, r.created_at FROM rentals r JOIN listings l ON l.id = r.listing_id LEFT JOIN profiles p ON p.user_id = r.renter_id WHERE r.status = 'pending'`),
    talepler: db.prepare(`SELECT id, subject, assigned_to, first_response_at, coalesce(awaiting_reply_at, created_at) AS at, awaiting_reply_at FROM support_tickets WHERE status = 'open'`),
    mesajlar: db.prepare("SELECT id, reference_code, name, assigned_to, created_at FROM contact_messages WHERE status = 'new'"),
    mesaj: db.prepare("SELECT id, reference_code, name FROM contact_messages WHERE id = ? AND status <> 'resolved' AND assigned_to = ?"),
    sikayetler: db.prepare(`SELECT 'uye' AS tur, id, created_at FROM reports WHERE status = 'open'
                            UNION ALL SELECT 'ilan', id, created_at FROM listing_reports WHERE status = 'open'`),
    atamalar: db.prepare(`SELECT e.id, e.target_type, e.target_id, e.actor_user_id, e.metadata_json, e.created_at, p.display_name AS actor
                            FROM audit_events e LEFT JOIN profiles p ON p.user_id = e.actor_user_id
                           WHERE e.id IN (SELECT max(id) FROM audit_events
                                           WHERE action IN ('support.assigned', 'task.assigned', 'contact.assigned') OR (action IN ('crm.work_created', 'crm.work_updated') AND metadata_json LIKE '%"assignedTo"%')
                                           GROUP BY target_type, target_id)`),
    is: db.prepare("SELECT id, title, due_date FROM crm_work_items WHERE id = ? AND done_at IS NULL AND assignee_id = ?"),
    oku: db.prepare("SELECT value FROM app_meta WHERE key = ?"),
    yaz: db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value"),
  });
  let st = null; // ilk istekte hazırlanır: göçü eksik veritabanında sunucu yine açılır
  const anahtar = (id) => "crm_bildirim:" + id;
  app.addHook("preHandler", async () => { st ??= kur(); });
  const okunan = (id) => { try { return new Set(JSON.parse(st.oku.get(anahtar(id))?.value ?? "[]")); } catch { return new Set(); } };

  function olaylar({ id: ben, roles }) {
    const yonetici = rolVar(roles, ["admin"]);
    const operasyon = rolVar(roles, ["ops"]);
    const personel = yonetici || operasyon;
    const l = [];
    const ekle = (key, type, title, detail, at, target) => l.push({ key, type, title, detail, at, target });

    const sinir = new Date(Date.now() - UYE_GUN * 86400000).toISOString();
    for (const u of st.uyeler.all(sinir)) {
      const yontem = u.signup_method === "google" ? "Google ile kayıt oldu" : "Siteden kayıt oldu";
      ekle(`uye:${u.id}`, "member", "Yeni üye", personel ? `${u.name ?? "Adsız hesap"}, ${yontem.toLocaleLowerCase("tr").replace("google", "Google")}` : yontem, u.created_at,
        personel && u.customer_id ? { kind: "customer", id: u.customer_id } : { kind: "segments" });
    }
    if (yonetici) for (const u of ctx.uyusmazlikDosyalari?.() ?? []) if (u.state === "awaiting_decision") {
      const at = u.steps.at(-1)?.createdAt ?? u.openedAt;
      ekle(`dosya:${u.rentalId}:${u.state}:${at}`, "dispute", "Uyuşmazlık kararını bekliyor", u.title, at, { kind: "dispute", id: u.rentalId });
    }
    const kampanyaci = rolVar(roles, ["marketing"]);
    if (yonetici) for (const c of ctx.kampanya?.bekleyenler() ?? []) ekle(`kampanya:${c.campaign_id}:${c.submitted_at}`, "campaign", "Kampanya onay bekliyor", c.name, c.submitted_at, { kind: "campaign", id: c.campaign_id });
    if (kampanyaci) for (const c of ctx.kampanya?.sonKararlar() ?? []) {
      const at = c.stage === "rejected" ? c.updated_at : c.approved_at;
      if (at >= sinir) ekle(`kampanya-karar:${c.campaign_id}:${at}`, "campaign", c.stage === "rejected" ? "Kampanya reddedildi" : "Kampanya onaylandı", c.name, at, { kind: "campaign", id: c.campaign_id });
    }
    if (!operasyon) return l; // ilan onayı, destek, şikâyet ve teslim işleri yalnız operasyonundur

    // Kişiye atanan işler; kendi kendine atama haber verilmez
    const gorev = new Map(ctx.crmGorevler().map((g) => [`${g.type}:${g.id}`, g]));
    const atandi = new Set();
    for (const a of st.atamalar.all()) {
      const m = a.metadata_json ? JSON.parse(a.metadata_json) : {};
      if ((m.to ?? m.assignedTo) !== ben || a.actor_user_id === ben) continue;
      let ad, hedef;
      if (a.target_type === "contact_message") {
        const x = st.mesaj.get(a.target_id, ben);
        if (x) [ad, hedef] = [`İletişim mesajı, ${x.name}`, { kind: "message", id: x.id, ref: x.reference_code }];
      } else if (a.target_type === "crm_work_item") {
        const x = st.is.get(a.target_id, ben);
        if (x) [ad, hedef] = [x.title, { kind: "work", id: x.id }];
      } else {
        const tur = { support_ticket: "ticket", rental: "overdue_return", listing: "listing_review" }[a.target_type];
        const g = gorev.get(`${tur}:${a.target_id}`);
        if (g?.assignee?.id === ben) [ad, hedef] = [g.title, { kind: { ticket: "ticket", overdue_return: "rental", listing_review: "listing" }[tur], id: g.id, ref: g.reference }];
      }
      if (!hedef) continue;
      atandi.add(`${hedef.kind}:${hedef.id}`);
      ekle(`atama:${a.id}`, "assigned", "Sana görev atandı", `${ad}${a.actor ? `. Atayan: ${a.actor}` : ""}`, a.created_at, hedef);
    }
    const ekip = (key, type, title, detail, at, target) => { if (!atandi.has(`${target.kind}:${target.id}`)) ekle(key, type, title, detail, at, target); };

    for (const x of st.ilanlar.all()) ekip(`ilan:${x.id}:${x.at}`, "listing", "İlan onay bekliyor", [x.title ?? "Başlıksız ilan", x.owner].filter(Boolean).join(", "), x.at, { kind: "listing", id: x.id });
    for (const x of st.kiralar.all()) ekip(`kira:${x.id}`, "rental", "Yeni kiralama talebi", [x.title, x.renter].filter(Boolean).join(", "), x.created_at, { kind: "rental", id: x.id });
    for (const x of st.talepler.all()) ekip(`talep:${x.id}:${x.at}`, "support", x.awaiting_reply_at || x.first_response_at ? "Müşteri yanıt bekliyor" : "Yeni destek talebi", x.subject, x.at, { kind: "ticket", id: x.id, ref: `Talep #${x.id}` });
    for (const x of st.mesajlar.all()) ekip(`mesaj:${x.id}`, "support", "Yeni iletişim mesajı", `${x.name}, ${x.reference_code}`, x.created_at, { kind: "message", id: x.id, ref: x.reference_code });
    for (const x of st.sikayetler.all()) ekip(`sikayet:${x.tur}:${x.id}`, "report", "Yeni şikâyet", x.tur === "ilan" ? "Bir ilan bildirildi" : "Bir üye ya da içerik bildirildi", x.created_at, { kind: "report", id: `${x.tur}-${x.id}` });
    for (const g of gorev.values()) if (g.type === "overdue_return") ekip(`iade:${g.id}:${g.detail.end}`, "overdue", "İade gecikti", `${g.title}, ${g.detail.daysLate} gün`, g.since + "T00:00:00.000Z", { kind: "rental", id: g.id });
    for (const u of ctx.uyusmazlikDosyalari?.() ?? []) {
      const at = u.steps.at(-1)?.createdAt ?? u.openedAt;
      if (operasyon && ["inspection", "returned"].includes(u.state)) ekip(`dosya:${u.rentalId}:${u.state}:${at}`, "dispute", u.state === "returned" ? "Uyuşmazlık geri gönderildi" : "Uyuşmazlık inceleme bekliyor", u.title, at, { kind: "dispute", id: u.rentalId });
    }
    return l;
  }
  function yanit(kisi) {
    const oku = okunan(kisi.id);
    const l = olaylar(kisi).map((o) => ({ ...o, read: oku.has(o.key) })).sort((a, b) => a.read - b.read || b.at.localeCompare(a.at));
    return { unread: l.filter((o) => !o.read).length, total: l.length, items: l.slice(0, EN_COK) };
  }

  app.get("/crm/notifications", { preHandler: EKIP }, async (req) => yanit(req.user));

  app.post("/crm/notifications/read", {
    preHandler: EKIP,
    schema: { body: { type: "object", additionalProperties: false, required: ["keys"], properties: { keys: { type: "array", minItems: 1, maxItems: EN_COK, items: { type: "string", minLength: 3, maxLength: 100 } } } } },
  }, async (req) => transaction(db, () => {
    const yeni = new Set([...okunan(req.user.id), ...req.body.keys]);
    st.yaz.run(anahtar(req.user.id), JSON.stringify(olaylar(req.user).map((o) => o.key).filter((k) => yeni.has(k))));
    return yanit(req.user);
  }));
}
