/* =====================================================================
   BendeVar 2.0 — Yerel QR kod (qr.js) · A03
   ---------------------------------------------------------------------
   İki adımlı doğrulama kurulumunda kullanılır. Metin hiçbir yere gönderilmez,
   saklanmaz ve günlüğe yazılmaz: çizim tarayıcının içinde yapılır.
   ISO/IEC 18004: bayt kipi, hata düzeltme düzeyi M, sürüm 1–20 (en çok 666 bayt).
   BVQr.matris(metin) → satırlar (true: koyu) ya da sığmazsa null
   BVQr.svg(metin, ad) → erişilebilir adı olan SVG metni ya da null
   ===================================================================== */
(function (kap) {
  "use strict";
  const DUZELTME = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26]; // blok başına düzeltme baytı (M)
  const BLOK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16]; // blok sayısı (M)

  /* GF(256), indirgeme çokterimlisi 0x11D */
  const carp = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
  function bolen(derece) {
    const s = new Array(derece).fill(0); s[derece - 1] = 1;
    for (let i = 0, kok = 1; i < derece; i++, kok = carp(kok, 2)) for (let j = 0; j < derece; j++) { s[j] = carp(s[j], kok); if (j + 1 < derece) s[j] ^= s[j + 1]; }
    return s;
  }
  function kalan(veri, b) { const s = new Array(b.length).fill(0); for (const v of veri) { const k = v ^ s.shift(); s.push(0); b.forEach((x, i) => { s[i] ^= carp(x, k); }); } return s; }

  function hamModul(v) { let n = (16 * v + 128) * v + 64; if (v >= 2) { const h = Math.floor(v / 7) + 2; n -= (25 * h - 10) * h - 55; if (v >= 7) n -= 36; } return n; }
  const veriBayti = (v) => Math.floor(hamModul(v) / 8) - DUZELTME[v] * BLOK[v];
  function hizalar(v) { if (v === 1) return []; const h = Math.floor(v / 7) + 2, adim = Math.ceil((v * 4 + 4) / (h * 2 - 2)) * 2, s = [6]; for (let y = v * 4 + 10; s.length < h; y -= adim) s.splice(1, 0, y); return s; }

  const MASKE = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

  function kodla(baytlar, v) {
    const bit = [], ekle = (d, n) => { for (let i = n - 1; i >= 0; i--) bit.push((d >>> i) & 1); };
    ekle(4, 4); ekle(baytlar.length, v < 10 ? 8 : 16); for (const b of baytlar) ekle(b, 8);
    const sinir = veriBayti(v) * 8;
    ekle(0, Math.min(4, sinir - bit.length)); ekle(0, (8 - (bit.length % 8)) % 8);
    for (let d = 0xec; bit.length < sinir; d ^= 0xec ^ 0x11) ekle(d, 8);
    const veri = []; for (let i = 0; i < bit.length; i += 8) veri.push(parseInt(bit.slice(i, i + 8).join(""), 2));
    const toplam = Math.floor(hamModul(v) / 8), n = BLOK[v], kisaSay = n - (toplam % n), kisa = Math.floor(toplam / n) - DUZELTME[v], b = bolen(DUZELTME[v]), bloklar = [];
    for (let i = 0, k = 0; i < n; i++) { const d = veri.slice(k, k + kisa + (i < kisaSay ? 0 : 1)); k += d.length; bloklar.push([d, kalan(d, b)]); }
    const son = [];
    for (let i = 0; i <= kisa; i++) bloklar.forEach(([d]) => { if (i < d.length) son.push(d[i]); });
    for (let i = 0; i < DUZELTME[v]; i++) bloklar.forEach(([, e]) => son.push(e[i]));
    return son;
  }

  function ciz(kod, v, maske) {
    const N = v * 4 + 17, m = Array.from({ length: N }, () => new Array(N).fill(false)), sabit = Array.from({ length: N }, () => new Array(N).fill(false));
    const koy = (x, y, d) => { if (x >= 0 && y >= 0 && x < N && y < N) { m[y][x] = Boolean(d); sabit[y][x] = true; } };
    for (let i = 0; i < N; i++) { koy(6, i, i % 2 === 0); koy(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [N - 4, 3], [3, N - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const u = Math.max(Math.abs(dx), Math.abs(dy)); koy(cx + dx, cy + dy, u !== 2 && u !== 4); }
    const h = hizalar(v), son = h.length - 1;
    h.forEach((cx, i) => h.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === son) || (i === son && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) koy(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    let r = maske; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); // düzey M'nin biçim değeri 0
    const bicim = ((maske << 10) | r) ^ 0x5412, b = (i) => (bicim >>> i) & 1;
    for (let i = 0; i <= 5; i++) koy(8, i, b(i));
    koy(8, 7, b(6)); koy(8, 8, b(7)); koy(7, 8, b(8)); for (let i = 9; i < 15; i++) koy(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) koy(N - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) koy(8, N - 15 + i, b(i));
    koy(8, N - 8, true);
    if (v >= 7) { let q = v; for (let i = 0; i < 12; i++) q = (q << 1) ^ ((q >>> 11) * 0x1f25); const s = (v << 12) | q; for (let i = 0; i < 18; i++) { const x = N - 11 + (i % 3), y = Math.floor(i / 3); koy(x, y, (s >>> i) & 1); koy(y, x, (s >>> i) & 1); } }
    let i = 0;
    for (let sag = N - 1; sag >= 1; sag -= 2) { if (sag === 6) sag = 5; for (let d = 0; d < N; d++) for (let j = 0; j < 2; j++) { const x = sag - j, y = ((sag + 1) & 2) === 0 ? N - 1 - d : d; if (sabit[y][x]) continue; const k = i < kod.length * 8 ? (kod[i >>> 3] >>> (7 - (i & 7))) & 1 : 0; i++; m[y][x] = Boolean(k) !== (MASKE[maske](x, y) === 0); } }
    return m;
  }

  /** Okunabilirlik cezası (standardın dört kuralı): en düşük puanlı maske seçilir. */
  function ceza(m) {
    const N = m.length; let p = 0, koyu = 0;
    for (const yatay of [true, false]) for (let a = 0; a < N; a++) {
      let dizi = "", ard = 0, once = null;
      for (let c = 0; c < N; c++) { const d = yatay ? m[a][c] : m[c][a]; dizi += d ? 1 : 0; if (d === once) { ard++; if (ard === 5) p += 3; else if (ard > 5) p++; } else { once = d; ard = 1; } }
      for (const k of ["10111010000", "00001011101"]) for (let c = dizi.indexOf(k); c >= 0; c = dizi.indexOf(k, c + 1)) p += 40;
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (m[y][x]) koyu++; if (x + 1 < N && y + 1 < N && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3; }
    return p + Math.floor(Math.abs((koyu * 20) / (N * N) - 10)) * 10;
  }

  function matris(metin, maske) {
    const b = [...new TextEncoder().encode(metin)];
    let v = 1; while (v <= 20 && b.length * 8 + 4 + (v < 10 ? 8 : 16) > veriBayti(v) * 8) v++;
    if (v > 20) return null;
    const kod = kodla(b, v);
    if (maske !== undefined) return ciz(kod, v, maske);
    return MASKE.map((_, i) => ciz(kod, v, i)).reduce((iyi, m) => { const p = ceza(m); return !iyi || p < iyi.p ? { m, p } : iyi; }, null).m;
  }

  /** Çevresinde standardın istediği 4 modül boşlukla; zemin her temada beyaz, kod koyu kalır. */
  function svg(metin, ad) {
    const m = matris(metin); if (!m) return null;
    const N = m.length + 8; let yol = "";
    m.forEach((s, y) => { for (let x = 0; x < s.length; x++) if (s[x]) { let n = 1; while (s[x + n]) n++; yol += "M" + (x + 4) + " " + (y + 4) + "h" + n + "v1h-" + n + "z"; x += n; } });
    return '<svg class="ay-qr" viewBox="0 0 ' + N + " " + N + '" role="img" aria-label="' + ad + '" shape-rendering="crispEdges"><path fill="#FFFFFF" d="M0 0h' + N + "v" + N + 'H0z"/><path fill="#17251C" d="' + yol + '"/></svg>';
  }
  kap.BVQr = { matris: matris, svg: svg };
})(typeof window === "undefined" ? globalThis : window);
