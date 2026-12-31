# BendeVar CRM: tasarım sistemi

P16, 2026-12-20. Kod: `crm/css/crm.css`, `crm/js/crm-cekirdek.js` (bileşenler), `crm/js/crm-grafik.js` (grafikler). Müşteri sitesinin stil dosyaları CRM'de yüklenmez.

## 1. İlke

CRM bir çalışma aracıdır. Önce yapılacak iş ve sayı okunur, süs yoktur. Yeşil yalnız ana eylem, seçili öğe ve veri için kullanılır. Ayrıntı, listeyi kaybettirmeden yan panelde açılır.

## 2. Renk

| Değişken | Değer | Kullanım |
|---|---|---|
| `--ana` | #08783B | Ana düğme, grafikte birinci seri |
| `--vurgu` | #09AE50 | Seçili simge ve sekme çizgisi |
| `--zemin` / `--yuzey` | #F5F7F5 / #FFFFFF | Arka plan / kart ve tablo |
| `--metin` | #17251C | Ana metin |
| `--ikincil` | #5F6E65 | Yardımcı metin |
| `--mavi` | #4C8FC7 | Grafikte ikinci seri |

**İstenen renkten tek sapma:** yardımcı metin için istenen #65746B, gri zeminde 4,5:1 kontrast sınırına çok yakın kaldığı için bir ton koyulaştırıldı.

Durum etiketleri renkle birlikte her zaman metin taşır. Mor yalnız veri kökenini (Sentetik, Demo, Test) gösterir.

## 3. Yazı ve ölçü

Başlık ve büyük sayı: Plus Jakarta Sans. Metin ve tablo: Inter. İkisi de yereldir. Gövde 14 px, yardımcı metin 13 px, mobil form alanı 16 px. Tablolarda sabit genişlikli rakam kullanılır. Köşe: kart 10 px, alan ve düğme 7 px.

## 4. Yerleşim

| Genişlik | Davranış |
|---|---|
| 1001 px ve üstü | Sabit sol menü, 208–320 px arası sürüklenerek ya da ok tuşlarıyla boyutlanır |
| 1000 px ve altı | Menü düğmeyle açılan çekmece |
| 720 px ve altı | Tablolar etiketli kart listesine döner, filtreler iki sütun olur |
| En geniş içerik | 1640 px |

768 px'de çok sütunlu tablolar kendi kutusu içinde yatay kayar; sayfa kaymaz. Kohort tablosu dar ekranda aynı şekilde kayar.

## 5. Bileşenler

| Bileşen | Kural |
|---|---|
| Gösterge şeridi | Tek kutuda 4–6 sayı. Altında önceki döneme göre değişim ya da açıklama. Tıklanırsa ilgili listeye gider |
| Filtre çubuğu | Değişince hemen uygulanır ve adrese yazılır; bağlantı paylaşılabilir, geri tuşu çalışır |
| Tablo | Başlıktan sıralama, 20'lik sayfalar, ilk sütunda ana bağlantı |
| Yan panel | Kayıt ayrıntısı. İç içe açılırsa "geri" çıkar. Escape kapatır, odak geldiği yere döner |
| Onay penceresi | Geri alınamayan her işlemde. Sonucu açıkça yazar, gerekçe ister |
| Boş, hata, yükleniyor | Neden boş olduğunu ve sonraki adımı yazar. Hatada "Yeniden dene" vardır |
| Bildirim | Sonucu tek cümleyle söyler |

## 6. Grafikler

- Hacim ve komisyon aşağı yukarı on kat farklıdır; **iki eksenli grafik kullanılmaz**, aynı zaman ekseninde alt alta iki bölme çizilir.
- İki serinin renk ayrımı renk körlüğü benzetimiyle denetlendi, geçti.
- Fare, dokunma ve sol/sağ ok tuşu aynı ipucunu açar. Her grafiğin "Değerleri tabloda göster" karşılığı vardır.
- Yarım dönem soluk çizilir ve tabloda yazılır.
- RFM ve kohort tek tonlu yeşil ölçek kullanır; hücrede sayı her zaman yazar.

## 7. Hareket

Yalnız panel, pencere ve bildirim açılırken kısa geçiş vardır. Grafik ve tablo animasyonlu değildir. İşletim sisteminde hareket azaltma açıksa kayma kapanır, yalnız kısa belirme kalır.

## 8. Dil

Türkçe, kısa ve düz cümle. Düğme ne yapacağını söyler ("Kiralamayı iptal et"). Teknik açıklamalar iş ekranlarında değil, Sistem yönetimi › Tanımlar sekmesindedir.

## Açık ve koyu mod, açılır kapanır menü

- `crm/js/crm-tema.js` ve `crm/css/crm-tema.css` bütün CRM sayfalarında ortaktır. İlk açılış açık moddur; seçim `bvcrm.tema`, menünün durumu `bvcrm.menu` adıyla o tarayıcıda saklanır.
- Renkler CSS'te `light-dark(açık, koyu)` olarak durur; mod yalnız `color-scheme` değerini değiştirir. Yeni bir renk eklerken iki değer birlikte yazılır. Üstünde beyaz yazı duran yüzey `--ana` yerine `--ana-dolgu` kullanır.
- Panodaki SVG'lerde yazı, kılavuz çizgi ve beyaz halkalar `temaRengi` ile çevrilir, veri renkleri iki modda aynıdır. Çıktı alınan grafik ve yazdırma her zaman açık moddadır.
- Geri dönüş (kohort) tablosu tek renkte beş basamaktır, açık az, koyu çok demektir (`DONUS`, `crm/js/crm-kartlar.js`).
- Bölümlerin hepsi yan menüdeyse aynı sekmeler sayfanın üstünde yinelenmez (`menuYoksa`, `crm/js/crm-analitik.js`).
