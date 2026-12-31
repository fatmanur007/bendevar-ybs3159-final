/* =====================================================================
   Saklama politikası temizliği (database/retention.js) · P04
   Süreler docs/v2/p04-veri-modeli.md §6'daki öneridir (hukuki onay bekliyor).
   ===================================================================== */

import { transaction } from "./database.js";
import { nowIso } from "../backend/lib/util.js";

const GUN = 24 * 60 * 60 * 1000;
export const SAKLAMA = Object.freeze({ oturumGun: 30, belirtecGun: 7, postaGun: 7, adresGun: 30, denetimGun: 730, iletisimGun: 180 });

export function runRetention(db, simdi = Date.now()) {
  const once = (gun) => nowIso(simdi - gun * GUN);
  return transaction(db, () => {
    const o = once(SAKLAMA.oturumGun);
    const b = once(SAKLAMA.belirtecGun);
    return {
      sessions: Number(
        db.prepare("DELETE FROM sessions WHERE expires_at < ? OR revoked_at < ? OR last_seen_at < ?").run(o, o, o).changes,
      ),
      authTokens: Number(db.prepare("DELETE FROM auth_tokens WHERE expires_at < ? OR used_at < ?").run(b, b).changes),
      devMail: Number(db.prepare("DELETE FROM dev_mail_outbox WHERE created_at < ?").run(once(SAKLAMA.postaGun)).changes),
      privateAddresses: Number(
        db
          .prepare(
            `DELETE FROM private_addresses WHERE deleted_at < ?
               AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.pickup_address_id = private_addresses.id)`,
          )
          .run(once(SAKLAMA.adresGun)).changes,
      ),
      // Yalnız ÇÖZÜLMÜŞ iletişim mesajları; e-posta işi mesajla birlikte silinir (P14)
      contactMessages: Number(db.prepare("DELETE FROM contact_messages WHERE resolved_at < ?").run(once(SAKLAMA.iletisimGun)).changes),
      auditEvents: Number(db.prepare("DELETE FROM audit_events WHERE created_at < ?").run(once(SAKLAMA.denetimGun)).changes),
    };
  });
}
