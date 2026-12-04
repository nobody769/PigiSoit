// Live and online data, all from services that allow browser access (checked):
// Tallinn live departures, OpenStreetMap walking routers, Photon address search, TLT news.
import { MODE, nowSec, encodePolyline, decodePolyline, sameLine } from './util.js';

const DEPARTURES = 'https://transport.tallinn.ee/siri-stop-departures.php?stopid=';

async function getText(url, timeout = 12000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Live departures at a stop. Rows look like `bus,36,38706,38706,Väike-Õismäe,534,Z`:
 * type, line, expected and scheduled time (seconds since midnight), destination.
 */
export async function liveDepartures(siriId) {
  const text = await getText(DEPARTURES + encodeURIComponent(siriId));
  const now = nowSec();
  const out = [];
  for (const line of text.split('\n')) {
    const f = line.split(',');
    if (f.length < 5) continue;
    const expected = parseInt(f[2]);
    if (!Number.isFinite(expected) || f[0] === 'Transport') continue;
    const sched = parseInt(f[3]);
    const shift = expected < now - 12 * 3600 ? 86400 : 0; // just after midnight
    const mode = f[0].startsWith('tram') ? MODE.TRAM : f[0].startsWith('trol') ? MODE.TROLLEY : MODE.BUS;
    out.push({ line: f[1].trim(), mode, dest: f[4].trim(), sec: expected + shift, sched: (Number.isFinite(sched) ? sched : expected) + shift, live: true });
  }
  return out.sort((a, b) => a.sec - b.sec);
}

/** The live entry for a given line and timetable time at a stop, if any. */
export function matchLive(list, line, sched) {
  let best = null, bestD = 121;
  for (const d of list || []) {
    if (!sameLine(d.line, line)) continue;
    const diff = Math.abs(d.sched - sched);
    if (diff < bestD) { bestD = diff; best = d; }
  }
  return best;
}

// ---- address search (Photon, OpenStreetMap data)
export async function geocode(query) {
  const url = 'https://photon.komoot.io/api/?limit=6&lat=59.437&lon=24.754&bbox=24.45,59.30,25.00,59.55&q=' + encodeURIComponent(query);
  const data = JSON.parse(await getText(url));
  const out = [];
  for (const f of data.features || []) {
    const p = f.properties || {};
    const c = f.geometry?.coordinates;
    if (!c) continue;
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const label = p.name || street;
    if (!label) continue;
    const sub = [p.name ? street : '', p.district, p.city].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    if (!out.some(o => o.label === label && o.sub === sub)) out.push({ label, sub, lat: c[1], lon: c[0] });
  }
  return out;
}

// ---- walking routes along footpaths: OSRM first, Valhalla as fallback; requests spaced out
let lastCall = 0;
const walkCache = new Map();
async function pace() {
  const wait = lastCall + 400 - Date.now();
  lastCall = Math.max(Date.now(), lastCall + 400);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
}
async function osrm(a, b) {
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=polyline`;
  const o = JSON.parse(await getText(url));
  const r = o.code === 'Ok' && o.routes?.[0];
  return r ? { metres: Math.round(r.distance), geom: r.geometry } : null;
}
async function valhalla(a, b) {
  const q = { locations: [{ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon }], costing: 'pedestrian', units: 'kilometers' };
  const o = JSON.parse(await getText('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q))));
  const trip = o.trip;
  if (!trip) return null;
  return { metres: Math.round(trip.summary.length * 1000), geom: encodePolyline(decodePolyline(trip.legs[0].shape, 6)) };
}
export async function walkRoute(a, b) {
  const key = [a.lat, a.lon, b.lat, b.lon].map(v => v.toFixed(4)).join(',');
  if (walkCache.has(key)) return walkCache.get(key);
  let w = null;
  try { await pace(); w = await osrm(a, b); } catch { w = null; }
  if (!w) { try { await pace(); w = await valhalla(a, b); } catch { w = null; } }
  if (w) { if (walkCache.size > 300) walkCache.clear(); walkCache.set(key, w); }
  return w;
}

// ---- TLT news (no official disruption feed; line numbers picked out of the text)
const linesAfter = /(?:liin\w*|line\w*|nr\.?|no\.?)\s*((?:\d{1,3}[A-Z]?(?:\s*(?:,|ja|and|&|\/)\s*)?)+)/gi;
function clean(html) {
  return String(html).replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&#8230;|\[&hellip;\]|&hellip;/g, '…')
    .replace(/&#8211;|&ndash;/g, '–').replace(/&amp;/g, '&').replace(/&quot;|&#8221;|&#8220;/g, '"').replace(/&#039;|&#8217;/g, '’')
    .replace(/\s+/g, ' ').trim();
}
export async function fetchNotices(english) {
  const base = english ? 'https://tlt.ee/en' : 'https://tlt.ee';
  const arr = JSON.parse(await getText(`${base}/wp-json/wp/v2/posts?per_page=15&_fields=date,link,title,excerpt`));
  return arr.map(o => {
    const title = clean(o.title?.rendered || ''), text = clean(o.excerpt?.rendered || '');
    const lines = new Set();
    for (const m of `${title}. ${text}`.matchAll(linesAfter)) for (const n of m[1].match(/\b\d{1,3}[A-Z]?\b/g) || []) lines.add(n);
    return { title, text, date: String(o.date || '').slice(0, 10), link: o.link, lines: [...lines] };
  });
}
