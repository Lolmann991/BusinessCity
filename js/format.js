// Zahlenformatierung für sehr große Zahlen (deutsch)

const SUFFIXES = ['', ' Tsd.', ' Mio.', ' Mrd.', ' Bio.', ' Brd.', ' Trio.', ' Trd.', ' Quadr.', ' Qrd.',
  ' Quint.', ' Qnd.', ' Sext.', ' Sxd.', ' Sept.', ' Spd.', ' Okt.', ' Okd.', ' Non.', ' Nnd.', ' Dez.', ' Dzd.'];

export function fmt(n, digits = 2) {
  if (n === undefined || n === null || Number.isNaN(n)) return '–';
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '−∞';
  const neg = n < 0;
  const a = Math.abs(n);
  let s;
  if (a < 1000) {
    s = a < 10 && a % 1 !== 0 ? a.toFixed(1).replace('.', ',') : Math.round(a).toString();
  } else {
    const k = Math.floor(Math.log10(a) / 3);
    if (k < SUFFIXES.length) {
      let m = a / Math.pow(10, k * 3);
      if (m >= 999.995) m = 999.99; // Rundungsrand
      s = m.toLocaleString('de-DE', { maximumFractionDigits: m >= 100 ? 1 : digits }) + SUFFIXES[k];
    } else {
      const e = Math.floor(Math.log10(a));
      const m = a / Math.pow(10, e);
      s = m.toFixed(2).replace('.', ',') + 'e' + e;
    }
  }
  return (neg ? '−' : '') + s;
}

export function money(n) {
  return fmt(n) + ' €';
}

export function pct(x, digits = 0) {
  return (x * 100).toFixed(digits).replace('.', ',') + ' %';
}

export function duration(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}

// Kompakt für kleine Felder: max. 3 signifikante Stellen, kurze Suffixe
const SHORT = ['', 'K', 'Mio', 'Mrd', 'Bio', 'Brd', 'Tri', 'Trd', 'Qa', 'Qad', 'Qi', 'Qid', 'Sx', 'Sxd', 'Sp', 'Spd', 'Ok', 'Okd', 'No', 'Nod', 'De', 'Ded'];

export function short(n) {
  if (!Number.isFinite(n)) return '∞';
  const neg = n < 0;
  const a = Math.abs(n);
  let s;
  if (a < 1000) s = Math.round(a).toString();
  else {
    const k = Math.floor(Math.log10(a) / 3);
    if (k < SHORT.length) {
      const m = a / Math.pow(10, k * 3);
      const d = m >= 100 ? 0 : m >= 10 ? 1 : 2;
      s = m.toFixed(d).replace('.', ',').replace(/,0+$/, '') + SHORT[k];
    } else {
      const e = Math.floor(Math.log10(a));
      s = (a / Math.pow(10, e)).toFixed(1).replace('.', ',') + 'e' + e;
    }
  }
  return (neg ? '−' : '') + s;
}
