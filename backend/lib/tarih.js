/* Takvim günü yardımcıları. Günler "YYYY-MM-DD" (Türkiye takvim günü); aralıklar yarı açık [başlangıç, bitiş). */

/** Türkiye takvim günü (YYYY-MM-DD). */
export function bugunTR(simdi = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(simdi);
}

export function gecerliTarih(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function gunFarki(bas, bit) {
  return Math.round((Date.parse(`${bit}T00:00:00Z`) - Date.parse(`${bas}T00:00:00Z`)) / 86400000);
}

export function gunEkle(s, n) {
  return new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
