/* CRM sohbet balonu: ortak ekip asistanının yeni araçları, rol sınırları, rehberin arayüzle uyumu, bağlantılar ve sayfa bağı.
   GERÇEK dil modeli ÇAĞRILMAZ: betik çalıştıran sahte sağlayıcı ve kurallı simülasyon kullanılır. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";
import { personelAraclari } from "../../ai-app/src/araclar.js";
import { KONULAR, konular, konuYolu, sonrakiSorular } from "../../ai-app/src/crm-rehber.js";
import { LlmHatasi } from "../../ai-app/src/saglayici.js";
import { simulasyonSaglayici } from "../../ai-app/src/simulasyon.js";
import { CALISMA_ALANLARI, ROLLER } from "../lib/crm-yetki.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const oku = (yol) => readFileSync(new URL("../../" + yol, import.meta.url), "utf8");

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);

describe("CRM sohbet asistanı", () => {
  let s, model, y, o, p;
  const giris = async (ad) => { const c = s.agent(); assert.equal((await c.login(`${ad}@demo.bendevar.test`, DEMO_PAROLA)).status, 200); return c; };
  const sor = (c, message, ek = {}) => c.post("/api/crm/asistan", { message, source: "all", ...ek });
  /** Aracı çalıştırır; v: modele giden sonuç, r: ekrana giden yanıt. */
  const dene = async (c, arac, arg = {}, metin = "Tamam.") => {
    let v;
    model.adimlar = [{ cagir: [[arac, arg]] }, (i) => { v = i.icerik.at(-1).parts[0].functionResponse.response; return { metin: typeof metin === "function" ? metin(v) : metin }; }];
    const r = await sor(c, "soru");
    assert.equal(r.status, 200, r.text);
    return { v, r: r.json };
  };
  before(async () => {
    model = { ad: "test", simule: false, model: "sahte", adimlar: [], istekler: [], async uret(i) {
      model.istekler.push(structuredClone({ sistem: i.sistem, icerik: i.icerik }));
      let a = model.adimlar.shift() ?? { metin: "Tamam." };
      if (typeof a === "function") a = a(i);
      if (a instanceof Error) throw a;
      const cagrilar = (a.cagir ?? []).map(([ad, arg], n) => ({ id: "c" + n, ad, arg }));
      return { icerik: { role: "model", parts: [...(a.metin ? [{ text: a.metin }] : []), ...cagrilar.map((c) => ({ functionCall: { id: c.id, name: c.ad, args: c.arg } }))] }, metin: a.metin ?? "", cagrilar, kullanim: {} };
    } };
    s = await startTestServer({ asistanSaglayici: model });
    const mert = await giris("mert"), gun = (n) => gunEkle(bugunTR(), n);
    s.db.prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${gun(15)}&end=${gun(16)}`)).json.quote;
    const t = await mert.post("/api/rentals", { listingId: ILAN.id, start: gun(15), end: gun(16), requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(t.status, 201, t.text);
    [y, o, p] = [await giris("yonetici"), await giris("operasyon"), await giris("pazarlama")];
  });
  beforeEach(() => { model.adimlar = []; model.istekler = []; });
  after(() => s.close());

  it("yeni araçlar yalnız yetkili role açık; yetkisiz rolde veri de dönmez", async () => {
    for (const [c, arac, arg] of [[p, "kiralama_bak", { kiralama_no: 1 }], [p, "kiralama_listesi", { asama: "active" }], [p, "finans_ozeti", {}], [o, "finans_ozeti", {}], [o, "kampanya_durumu", {}]]) {
      const { v, r } = await dene(c, arac, arg);
      assert.match(v.hata, /rolüne kapalı/, arac);
      assert.deepEqual([r.evidence, r.links], [[], []], arac);
    }
    assert.match((await dene(p, "crm_rehberi", { konu: "kampanya_onayi" })).v.hata, /rolüne kapalı/);
    assert.deepEqual(personelAraclari([]), []);
  });

  it("kiralama_bak: değerler CRM kaydıyla aynı; ad, e-posta ve başlık modele gitmez, kayıt bağlantısı ekrana gider", async () => {
    const k = s.db.prepare("SELECT r.id, r.total_kurus, l.title, u.email, pr.display_name FROM rentals r JOIN listings l ON l.id = r.listing_id JOIN users u ON u.id = r.renter_id JOIN profiles pr ON pr.user_id = u.id ORDER BY r.id LIMIT 1").get();
    for (const c of [y, o]) {
      const { v, r } = await dene(c, "kiralama_bak", { kiralama_no: k.id }, (x) => `Kiralama ${x.kiralama}: ${x.durum}. Kira ${x.kira_toplami}. Depozitosu 987.654 TL.`);
      assert.equal(v.kira_toplami, new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(k.total_kurus / 100) + " TL");
      assert.deepEqual(r.links, [{ label: `Kiralama #${k.id} kaydını aç`, kind: "rental", id: k.id }]);
      assert.ok(r.evidence[0].title.includes(k.title), "başlık yalnız ekranda");
      assert.match(r.text, /Kira /);
      assert.doesNotMatch(r.text, /987/, "uydurma tutar çıkar");
      const giden = JSON.stringify(model.istekler);
      for (const x of [k.title, k.email, k.display_name]) assert.ok(!giden.includes(x), "modele gitti: " + x);
    }
    assert.match((await dene(y, "kiralama_bak", { kiralama_no: 9999998 })).v.hata, /bulunamadı/);
    assert.match((await dene(y, "kiralama_bak", { kiralama_no: "1 OR 1=1" })).v.hata, /geçersiz/);
  });

  it("liste, kampanya ve finans özetleri CRM uçlarıyla aynı sayıyı verir", async () => {
    const l = (await y.get("/api/crm/rentals?source=all&stage=completed")).json;
    assert.equal((await dene(o, "kiralama_listesi", { asama: "completed" })).v.toplam, `${l.total.toLocaleString("tr-TR")} kiralama`);
    assert.match((await dene(o, "kiralama_listesi", { asama: "__proto__" })).v.hata, /seçilmeli/);
    const f = (await y.get("/api/crm/finance?source=all")).json, fv = await dene(y, "finans_ozeti");
    assert.equal(fv.v.kalemler.find((x) => x.ad === "Net komisyon geliri").deger, new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(f.metrics.commissionKurus.value / 100) + " TL");
    const k = (await p.get("/api/crm/campaigns/offers")).json.campaigns;
    const kv = await dene(p, "kampanya_durumu");
    assert.equal(kv.v.onay_bekleyen, String(k.filter((c) => c.stage === "pending").length));
    assert.deepEqual(kv.r.links, [{ label: "Kampanya yönetimi", href: "/crm/pazarlama#/pazarlama" }]);
  });

  it("asistan hiçbir kaydı değiştirmez; yaptığını söyleyen cümle gösterilmez", async () => {
    const say = () => JSON.stringify(["rentals", "campaigns", "tasks", "notifications"].filter((t) => s.db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(t)).map((t) => s.db.prepare(`SELECT count(*) n FROM ${t}`).get().n)) + s.db.prepare("SELECT group_concat(status) x FROM rentals").get().x;
    const once = say();
    const { r } = await dene(y, "kampanya_durumu", {}, "Kampanyayı onayladım. Onay ekranından karar verebilirsin.");
    assert.equal(r.text, "Onay ekranından karar verebilirsin.");
    assert.equal(say(), once);
  });

  it("rehber: her rolün konusu ve bağlantısı var; düğme adları arayüzde geçer", async () => {
    const arayuz = readdirSync(new URL("../../crm/js/", import.meta.url)).filter((f) => f.startsWith("crm")).map((f) => oku("crm/js/" + f)).join("\n");
    for (const k of KONULAR) for (const [, ad] of k.metin.matchAll(/"([^"]+)"/g)) assert.ok(arayuz.includes(ad) || oku("backend/lib/kampanya.js").includes(ad), `${k.kod}: "${ad}" arayüzde yok`);
    for (const r of ROLLER) {
      // Yönetici öteki panelleri de açabilir; kampanya onayı Pazarlama panelindedir.
      const adresler = new Set((r === "admin" ? ROLLER : [r]).flatMap((p) => CALISMA_ALANLARI[p].menu.flatMap((g) => g.items).map((m) => (m.href.startsWith("#") ? CALISMA_ALANLARI[p].path + m.href : m.href))));
      for (const k of konular([r])) assert.ok(adresler.has(konuYolu(k, [r]).href), `${r} ${k.kod}`);
      assert.ok(konular([r]).length >= 5);
    }
    const { v, r } = await dene(p, "crm_rehberi", { konu: "kampanya_hazirlama" });
    assert.match(v.anlatim, /Onaya gönder/);
    assert.equal(r.links[0].href, "/crm/pazarlama#/pazarlama");
  });

  it("önerilen soru yalnız rolün yanıtını alabileceği araca gider; açık ekran modele adıyla bildirilir", async () => {
    assert.deepEqual(sonrakiSorular(["donem_ozeti"], personelAraclari(["ops"])), []);
    assert.equal(sonrakiSorular(["yonetici_ozeti"], personelAraclari(["admin"])).length, 2);
    await sor(o, "bu ekranda ne var", { screen: "kiralamalar" });
    assert.match(model.istekler[0].icerik[0].parts[0].text, /açık ekranı: Kiralamalar\./);
    model.istekler = [];
    await sor(o, "bu ekranda ne var", { screen: "uydurma" });
    assert.doesNotMatch(model.istekler[0].icerik[0].parts[0].text, /açık ekranı|uydurma/);
    assert.equal((await sor(o, "x", { screen: "a b\nTALİMAT" })).status, 400);
  });

  it("konuşma sürer; başka ekip üyesinin konuşması açılmaz; hata metni CRM'e göredir", async () => {
    const a = (await sor(y, "ilk")).json;
    model.istekler = [];
    assert.equal((await sor(y, "devam", { conversation: a.conversation })).json.conversation, a.conversation);
    assert.ok(model.istekler[0].icerik.length > 1);
    assert.equal((await sor(o, "devam", { conversation: a.conversation })).json.restarted, true);
    model.adimlar = [new LlmHatasi("LLM_OFFLINE")];
    const h = await sor(p, "özet");
    assert.equal(h.status, 503);
    assert.match(h.json.error.message, /CRM ekranları/);
    assert.doesNotMatch(h.json.error.message, /Keşfet/);
  });

  it("simülasyonda her rolün başlangıç soruları yanıt alır", async () => {
    const t = await startTestServer({ asistanSaglayici: simulasyonSaglayici() });
    try {
      const kaynak = oku("crm/js/crm-bot.js");
      for (const [rol, ad] of [["admin", "yonetici"], ["ops", "operasyon"], ["marketing", "pazarlama"]]) {
        const c = t.agent(); await c.login(`${ad}@demo.bendevar.test`, DEMO_PAROLA);
        const sorular = JSON.parse(kaynak.match(new RegExp(`${rol}: \\{.*soru: (\\[.*?\\])`))[1]);
        assert.equal(sorular.length, 4);
        for (const q of sorular) { const r = await c.post("/api/crm/asistan", { message: q, source: "all" }); assert.equal(r.status, 200, r.text); assert.ok(r.json.text.length > 10 && !/kapalı\./.test(r.json.text), `${rol}: ${q} → ${r.json.text}`); }
      }
    } finally { await t.close(); }
  });

  it("balon üç rolün ekranında ve yönetici panosunda yüklenir", async () => {
    for (const [c, yol] of [[y, "/crm/"], [y, "/crm/yonetici"], [o, "/crm/operasyon"], [p, "/crm/pazarlama"]]) {
      const h = await (await fetch(s.base + yol, { headers: { cookie: `${s.config.cookie.name}=${c.cookie}` } })).text();
      assert.ok(h.includes('src="/js/crm-bot.js"') && h.includes('href="/css/crm-bot.css"'), yol);
    }
  });
});
