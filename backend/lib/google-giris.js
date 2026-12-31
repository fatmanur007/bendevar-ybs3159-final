/* =====================================================================
   Gmail (Google) ile giriş (backend/lib/google-giris.js)
   ---------------------------------------------------------------------
   OpenID Connect yetkilendirme kodu akışı, PKCE (S256), state ve nonce ile.
   - Kimlik belirteci yalnız Google'ın belirteç ucundan, sunucudan sunucuya TLS ile
     alınır; tarayıcıdan gelen hiçbir belirteç kabul edilmez. iss, aud, exp ve nonce denetlenir.
   - Yalnız Google'ın sahipliğini kesin bildiği adresler kabul edilir: @gmail.com ya da
     Google Workspace alan adı (hd). Başka sağlayıcının adresi e-posta koduyla doğrulanır.
   - state tarayıcıya çerezle bağlanır: başkasının başlattığı giriş tamamlanamaz.
   - Bekleyen işler bellekte 10 dakika durur; sunucu yeniden başlarsa giriş baştan denenir.
   ===================================================================== */

import { createHash } from "node:crypto";
import { newToken, normalizeEmail, safeEqual } from "./util.js";

const YETKI = "https://accounts.google.com/o/oauth2/v2/auth";
const BELIRTEC = "https://oauth2.googleapis.com/token";
const YAYINCI = new Set(["https://accounts.google.com", "accounts.google.com"]);
export const GOOGLE_SURE_MS = 10 * 60 * 1000;

/** Süresi dolanı kendiliğinden unutan küçük bellek deposu; en çok 2000 kayıt. */
function gecici() {
  const m = new Map();
  return {
    koy(anahtar, deger) {
      const simdi = Date.now();
      for (const [k, v] of m) if (v.bitis <= simdi) m.delete(k);
      if (m.size >= 2000) m.delete(m.keys().next().value);
      m.set(anahtar, { ...deger, bitis: simdi + GOOGLE_SURE_MS });
    },
    oku(anahtar) {
      const v = m.get(anahtar);
      return v && v.bitis > Date.now() ? v : null;
    },
    sil: (anahtar) => m.delete(anahtar),
  };
}

/** Girişten sonra dönülecek adres: yalnız site içi bir sayfa (js/giris.js › donusAdresi ile aynı kural). */
export function donusTemizle(ham) {
  const d = typeof ham === "string" ? ham : "";
  if (/^\/crm\/(?:yonetim)?(?:#\/[a-z0-9/-]{0,80})?$/.test(d)) return d;
  if (d.length > 300 || !/^[a-z0-9-]+\.html(?:\?[^#\s\\]*)?(?:#[A-Za-z0-9_/-]*)?$/.test(d) || /^(giris|kayit|sifre)\.html/.test(d)) return "/urunler.html";
  return "/" + d;
}

export function googleGiris({ ayar, kok, getir }) {
  const bekleyen = gecici();
  const kayitlar = gecici();
  const donusUcu = `${kok}/api/auth/google/callback`;

  return {
    /** Google'a gidilecek adres ve tarayıcıya yazılacak state. ek.bagla: hesabını bağlayan oturumun kullanıcısı (A02). */
    baslat(donus, ek = {}) {
      const state = newToken();
      const nonce = newToken();
      const dogrulayici = newToken();
      bekleyen.koy(state, { nonce, dogrulayici, donus: donusTemizle(donus), ...ek });
      const u = new URL(YETKI);
      u.search = new URLSearchParams({
        client_id: ayar.clientId,
        redirect_uri: donusUcu,
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: createHash("sha256").update(dogrulayici).digest("base64url"),
        code_challenge_method: "S256",
        prompt: "select_account",
      }).toString();
      return { adres: u.href, state };
    },

    /** state tek kullanımlıktır ve çerezle aynı olmalıdır. */
    bekleyenAl(state, cerez) {
      if (!state || !safeEqual(state, cerez)) return null;
      const b = bekleyen.oku(state);
      bekleyen.sil(state);
      return b;
    },

    /** Kodu kimliğe çevirir: { email, ad, sub } ya da { hata }. */
    async kimlik(kod, b) {
      const yanit = await getir(BELIRTEC, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({
          code: kod,
          client_id: ayar.clientId,
          client_secret: ayar.gizliAl(),
          redirect_uri: donusUcu,
          grant_type: "authorization_code",
          code_verifier: b.dogrulayici,
        }).toString(),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!yanit.ok) return { hata: "hata" };
      const { id_token: belirtec } = await yanit.json();
      let k;
      try {
        k = JSON.parse(Buffer.from(String(belirtec).split(".")[1], "base64url").toString("utf8"));
      } catch {
        return { hata: "hata" };
      }
      const gecerli = YAYINCI.has(k.iss) && k.aud === ayar.clientId && Number(k.exp) * 1000 > Date.now() && safeEqual(k.nonce, b.nonce);
      if (!gecerli) return { hata: "hata" };
      const email = normalizeEmail(k.email);
      if (!email || k.email_verified !== true || !(email.endsWith("@gmail.com") || k.hd)) return { hata: "adres" };
      return { email, sub: typeof k.sub === "string" && k.sub.length <= 255 ? k.sub : null, ad: String(k.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60) };
    },

    /** Hesabı olmayan kişi: KVKK metnini okuyana kadar hesap açılmaz. */
    kayitBeklet(kisi) {
      const anahtar = newToken();
      kayitlar.koy(anahtar, kisi);
      return anahtar;
    },
    kayitOku: (anahtar) => (typeof anahtar === "string" ? kayitlar.oku(anahtar) : null),
    kayitSil: (anahtar) => kayitlar.sil(anahtar),
  };
}
