// Small helpers shared by the app and the build/test scripts (no browser-only code here).

// ---- Tallinn time, whatever time zone the phone is in
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
export function tallinnNow() {
  const p = {};
  for (const x of fmt.formatToParts(new Date())) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, sec: +p.hour * 3600 + +p.minute * 60 + +p.second };
}
export const nowSec = () => tallinnNow().sec;
export const today = () => tallinnNow().date;

/** '2026-12-04' + n days. */
export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export const dateNum = date => +date.replaceAll('-', '');
/** Monday = 0 … Sunday = 6. */
export function weekday(date) {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
export function daysBetween(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

export function clock(sec) {
  const s = ((Math.floor(sec) % 86400) + 86400) % 86400;
  return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0');
}
/** "~" marks an estimate; distances along footpaths are shown without it. */
export function metres(m, exact = false) {
  const p = exact ? '' : '~';
  return m < 1000 ? `${p}${Math.max(10, Math.floor(m / 10) * 10)} m` : `${p}${(m / 1000).toFixed(1)} km`;
}

// ---- geometry
export function distM(lat1, lon1, lat2, lon2) {
  const dy = (lat2 - lat1) * 110540;
  const dx = (lon2 - lon1) * 111320 * Math.cos(lat1 * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy);
}
export function bearing(lat1, lon1, lat2, lon2) {
  const dy = lat2 - lat1, dx = (lon2 - lon1) * Math.cos(lat1 * Math.PI / 180);
  return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
}

// ---- encoded polylines ([lat, lon] lists as short text)
export function encodePolyline(pts, precision = 5) {
  const f = 10 ** precision;
  let out = '', pLat = 0, pLon = 0;
  const enc = v => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    while (x >= 0x20) { out += String.fromCharCode((0x20 | (x & 0x1f)) + 63); x >>>= 5; }
    out += String.fromCharCode(x + 63);
  };
  for (const [la, lo] of pts) {
    const lat = Math.round(la * f), lon = Math.round(lo * f);
    enc(lat - pLat); enc(lon - pLon);
    pLat = lat; pLon = lon;
  }
  return out;
}
export function decodePolyline(s, precision = 5) {
  const f = 10 ** precision;
  const out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < s.length) {
    for (let k = 0; k < 2; k++) {
      let r = 0, sh = 0, b;
      do {
        if (i >= s.length) return out;
        b = s.charCodeAt(i++) - 63;
        r |= (b & 0x1f) << sh;
        sh += 5;
      } while (b >= 0x20);
      const d = (r & 1) ? ~(r >> 1) : (r >> 1);
      if (k === 0) lat += d; else lon += d;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

// ---- colours
export const MODE = { TRAM: 0, TROLLEY: 1, BUS: 2 };
export const modeColor = m => m === MODE.TRAM ? '#F26A1B' : m === MODE.TROLLEY ? '#1E5AC8' : '#00A88F';
const LEG = ['#1E88E5', '#F4511E', '#00A88F', '#8D6E63', '#3949AB', '#C0CA33'];
export const legColor = i => LEG[i % LEG.length];
export const LIVE_GREEN = '#2EB872';
export const WARN = '#E8A317';
export const RED = '#E53935';

/** Trams are "T1" in one feed and "1" in another. */
export const sameLine = (a, b) => String(a).replace(/^T/, '') === String(b).replace(/^T/, '');
