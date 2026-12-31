/* Bilgi dosyası ve istemler (ai-app/src/bilgi.js) · P17
   Sayısal kurallar metne elle yazılmaz: {{…}} alanları kodun kendi sabitlerinden dolar, böylece bilgi ile
   uygulama davranışı ayrışamaz. Bilinmeyen ya da doldurulmamış alan varsa sunucu açılmaz. */

import { readFileSync } from "node:fs";
import { SURELER } from "../../backend/lib/kiralama-akis.js";

const oku = (yol) => readFileSync(new URL(yol, import.meta.url), "utf8").replace(/\r\n/g, "\n");

export function bilgiHazirla({ db, config }) {
  const kategoriler = db.prepare("SELECT name FROM categories WHERE is_active = 1 AND parent_id IS NULL ORDER BY id").all().map((k) => k.name);
  const alanlar = {
    YANIT_SAAT: SURELER.yanitSaat, HOLD_SAAT: SURELER.holdSaat, IPTAL_SAAT: SURELER.ucretsizIptalSaat, KANIT_SAAT: SURELER.kanitSaat,
    KOMISYON: "%" + String(config.commissionRateBp / 100).replace(".", ","), KATEGORILER: kategoriler.join(", ") || "Henüz kategori yok",
  };
  const bilgi = oku("../knowledge/bendevar-bilgi.md").replace(/<!--[\s\S]*?-->\n*/g, "").replace(/\{\{([A-Z_]+)\}\}/g, (t, ad) => {
    if (!(ad in alanlar)) throw new Error(`Bilgi dosyasında bilinmeyen alan: ${t}`);
    return String(alanlar[ad]);
  });
  const istem = { customer: oku("../prompts/musteri.md").trim(), staff: oku("../prompts/yonetici.md").trim(), roller: oku("../prompts/roller.md").trim() };
  /** Ekip istemi: ortak kurallar + yalnız kişinin rollerine ait bölümler. */
  const rolBolumu = Object.fromEntries(istem.roller.split(/^## /m).slice(1).map((x) => { const [ad, ...g] = x.split("\n"); return [ad.trim(), g.join("\n").trim()]; }));
  const personelSistemi = (roller) => `${istem.staff}\n\n# ÇALIŞMA ALANI\n${roller.map((r) => rolBolumu[r]).filter(Boolean).join("\n\n")}`;
  return { bilgi, istem, personelSistemi, sistem: { customer: `${istem.customer}\n\n# BİLGİ\n${bilgi}`, staff: istem.staff } };
}

/** "## Başlık" bölümleri; simülasyon sağlayıcısı süreç sorularını buradan yanıtlar. */
export const bolumler = (bilgi) => bilgi.split(/\n## /).slice(1).map((b) => { const [ad, ...g] = b.split("\n"); return { ad: ad.trim(), metin: g.join("\n").trim() }; });
