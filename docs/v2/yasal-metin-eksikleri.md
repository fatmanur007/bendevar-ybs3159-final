# Yasal metinler: eksik ve onay bekleyen bilgiler (23.12.2026)

Metinler: `kvkk.html`, `gizlilik.html`, `kosullar.html`. "Taslak" ve ders projesi ifadeleri ekibin isteğiyle sayfalardan kaldırıldı; metinler hukuki kontrolden geçmedi ve **yayından önce bir hukukçu tarafından son kontrolden geçirilmelidir**. Aşağıdakiler kesinleşmeden metinlere kesin hüküm olarak yazılmadı.

## Ekibin karar vermesi gerekenler

| Konu | Bugünkü durum | Gereken |
|---|---|---|
| Veri sorumlusunun hukuki kimliği | Belirlenmedi; metinde açıkça yazıyor | Unvan veya ad soyad, varsa vergi/MERSİS bilgisi |
| Açık adres | Yok; metinde açıkça yazıyor | Tebligata uygun adres |
| Saklama süreleri | Kesin süre yok. Kodda öneri var (`server/db/retention.js`: oturum 30, kod 7, silinen adres 30, denetim kaydı 730, kapanan iletişim mesajı 180 gün); elle çalışır, onaylı değil | Veri türü başına onaylı süre |
| Hesap ve veri silme | Sitede düğme yok; talep formdan alınır | Süreç ve sorumlu kişi |
| Yaş sınırı | Hiçbir kural yok; metne yazılmadı | Üyelik yaşı kararı |

## Hukuki kontrol isteyenler

- **Yurt dışına aktarım (KVKK m. 9):** Gmail, Gemini, OpenStreetMap ve geçici Cloudflare bağlantısı yurt dışı sunucu kullanabilir. Dayanak ve gerekiyorsa sözleşme belirlenmeli.
- **Gemini:** E-posta, telefon, IBAN gibi kalıplar ayıklanır; serbest metindeki her ad veya adres yakalanamaz. Ücretsiz katmandaki içerik Google tarafından ürün geliştirmede kullanılabilir.
- **Hukuki sebep tablosu (KVKK 5. bölüm):** Eşleştirme öneridir; özellikle "meşru menfaat" satırları için denge değerlendirmesi yapılmalı.
- **Kayıttaki onay kutusu:** Aydınlatma metninin okunduğunu gösterir; açık rıza yerine geçmez.
- **Kullanım koşulları:** Sorumluluk sınırları, hasar ve kayıp, askıya alma, itiraz ve uyuşmazlık bölümleri; mesafeli sözleşme ve elektronik ticaret yükümlülükleri.
- **VERBİS** kaydı gerekip gerekmediği.

## Sistemde çalışmayan veya çelişen konular

- Ödeme, depozito, komisyon ve iade yalnız test simülasyonudur; sigorta ve hasar güvencesi yoktur. Koşullarda böyle yazıldı.
- **Hasar bildirimi süresi çelişiyor:** `guven.html` 24 saat ve 300 TL'ye kadar kısmi kesinti kuralını anlatıyor, sunucu 48 saatlik süre uyguluyor. Koşullara süre veya tutar yazılmadı; hangisinin geçerli olduğuna ekip karar vermeli.
- Güvenlik tedbirleri: yalnız kodda gerçekten bulunanlar yazıldı (Argon2id parola özeti, kod ve giriş deneme sınırı, fotoğraftan konum bilgisi silme, rol denetimi, işlem kaydı). Bağımsız güvenlik denetimi yapılmadı.

## Metin değişirse

KVKK metni değiştiğinde `kvkk.html` › `data-surum` ve `server/lib/basvuru.js` › `AYDINLATMA_SURUMU` birlikte artırılır; test bunu denetler.
