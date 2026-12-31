/* npm run email:check · P15
   Gmail'e bağlanıp giriş yapar, ileti GÖNDERMEZ. Ayar değerlerini ve sunucu yanıtını yazdırmaz. */

import { loadConfig } from "./config.js";
import { gmailSaglayici } from "./lib/eposta-gmail.js";

const ACIKLAMA = {
  EAUTH: "Gmail girişi reddetti. SMTP_USER ve SMTP_APP_PASSWORD alanlarını denetle; hesap parolası değil, 16 harfli uygulama şifresi gerekir.",
  EDNS: "smtp.gmail.com bulunamadı. İnternet bağlantını denetle.",
  ETLS: "Güvenli bağlantı kurulamadı. Antivirüs ya da ağ bağlantının arasına giriyor olabilir.",
  ETIMEDOUT: "Bağlantı zaman aşımına uğradı. Ağ 465 numaralı portu engelliyor olabilir.",
  ESOCKET: "Bağlantı kurulamadı. Ağ 465 numaralı portu engelliyor olabilir.",
};

try {
  const { email } = loadConfig();
  if (email.provider !== "gmail") {
    console.log("EMAIL_PROVIDER gmail değil: e-posta gönderimi kapalı. Denetlenecek bağlantı yok.");
  } else {
    await gmailSaglayici({ kullanici: email.user, parola: email.parolaAl(), alici: email.supportTo }).denetle();
    console.log("Gmail bağlantısı ve giriş başarılı. Hiçbir e-posta gönderilmedi.");
  }
} catch (hata) {
  console.error(`Denetim başarısız: ${hata.code ? ACIKLAMA[hata.code] ?? `hata kodu ${hata.code}` : hata.message}`);
  process.exitCode = 1;
}
