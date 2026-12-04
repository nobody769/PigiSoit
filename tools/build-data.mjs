// Turns Tallinn's GTFS timetable into one compact JSON file for the web app.
// Usage: node tools/build-data.mjs <gtfs dir> <tallinn stops.txt> <out.json>
// Trips that visit the same stops in the same order share a "pattern"; trips of a pattern
// that keep the same spacing between stops share a "profile" – so 485 000 stop times become small.
import fs from 'node:fs';
import path from 'node:path';
import { encodePolyline } from '../web/js/util.js';

const [gtfsDir, stopsFile, outFile] = process.argv.slice(2);

function parseCsv(text, sep = ',') {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const read = (name, sep) => {
  const p = path.join(gtfsDir, name);
  return fs.existsSync(p) ? parseCsv(fs.readFileSync(p, 'utf8'), sep) : [];
};
const time = s => {
  const m = /^(\d+):(\d\d):(\d\d)$/.exec(s);
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : -1;
};

// --- routes
const MODE = { TRAM: 0, TROLLEY: 1, BUS: 2 };
const routes = [], routeIdx = new Map();
for (const r of read('routes.txt')) {
  const t = +r.route_type;
  const mode = (t === 0 || t === 900) ? MODE.TRAM : (t === 11 || t === 800) ? MODE.TROLLEY : MODE.BUS;
  routeIdx.set(r.route_id, routes.length);
  routes.push([r.route_id, r.route_short_name, r.route_long_name, mode]);
}

// --- services
const services = [], svcIdx = new Map();
const svc = id => { if (!svcIdx.has(id)) { svcIdx.set(id, services.length); services.push([0, 0, 99999999]); } return svcIdx.get(id); };
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
for (const c of read('calendar.txt')) {
  let mask = 0;
  DAYS.forEach((d, i) => { if (c[d] === '1') mask |= 1 << i; });
  services[svc(c.service_id)] = [mask, +c.start_date, +c.end_date];
}
const exceptions = read('calendar_dates.txt').map(c => [svc(c.service_id), +c.date, +c.exception_type]);

// --- shapes
const shapePts = new Map();
for (const p of read('shapes.txt')) {
  if (!shapePts.has(p.shape_id)) shapePts.set(p.shape_id, []);
  shapePts.get(p.shape_id).push([+p.shape_pt_sequence, +p.shape_pt_lat, +p.shape_pt_lon]);
}
const shapes = [], shapeIdx = new Map();
const shape = id => {
  if (!id || !shapePts.has(id)) return -1;
  if (!shapeIdx.has(id)) {
    shapeIdx.set(id, shapes.length);
    shapes.push(encodePolyline(shapePts.get(id).sort((a, b) => a[0] - b[0]).map(p => [p[1], p[2]])));
  }
  return shapeIdx.get(id);
};

// --- trips
const tripInfo = new Map();
const headsigns = [], headIdx = new Map();
const head = h => { if (!headIdx.has(h)) { headIdx.set(h, headsigns.length); headsigns.push(h); } return headIdx.get(h); };
for (const t of read('trips.txt')) {
  const r = routeIdx.get(t.route_id);
  if (r === undefined) continue;
  let h = t.trip_headsign || routes[r][2].split(' - ').pop();
  tripInfo.set(t.trip_id, { route: r, service: svc(t.service_id), head: head(h), dir: +t.direction_id || 0, shape: shape(t.shape_id), times: [] });
}

// --- stops (GTFS) + live-service ids from Tallinn's own stop list
const gstops = read('stops.txt').filter(s => !s.location_type || s.location_type === '0');
const siriById = new Map();
if (stopsFile && fs.existsSync(stopsFile)) {
  for (const s of parseCsv(fs.readFileSync(stopsFile, 'utf8'), ';')) if (s.ID && s.SiriID) siriById.set(s.ID, s.SiriID);
}
const gstopIdx = new Map(gstops.map((s, i) => [s.stop_id, i]));

// --- stop times → patterns + profiles
for (const st of read('stop_times.txt')) {
  const t = tripInfo.get(st.trip_id);
  const s = gstopIdx.get(st.stop_id);
  if (!t || s === undefined) continue;
  let sec = time(st.departure_time);
  if (sec < 0) sec = time(st.arrival_time);
  if (sec < 0) continue;
  t.times.push([+st.stop_sequence, s, sec]);
}
const used = new Set();
for (const t of tripInfo.values()) { t.times.sort((a, b) => a[0] - b[0]); t.times.forEach(x => used.add(x[1])); }
const stopMap = new Map(); // gtfs index -> output index
const stops = [];
gstops.forEach((s, i) => {
  if (!used.has(i)) return;
  stopMap.set(i, stops.length);
  const siri = siriById.get(s.stop_code) || siriById.get(s.stop_id) || (/^\d+$/.test(s.stop_id) ? s.stop_id : '');
  stops.push([s.stop_id, s.stop_name, +(+s.stop_lat).toFixed(6), +(+s.stop_lon).toFixed(6), siri, '']);
});

const patterns = [], patIdx = new Map();
const profiles = [], profIdx = new Map();
const T = { route: [], service: [], head: [], dir: [], shape: [], pattern: [], profile: [], start: [] };
const headCount = stops.map(() => new Map());
for (const t of tripInfo.values()) {
  if (t.times.length < 2) continue;
  const pat = t.times.map(x => stopMap.get(x[1]));
  const pk = pat.join(',');
  if (!patIdx.has(pk)) { patIdx.set(pk, patterns.length); patterns.push(pat); }
  const start = t.times[0][2];
  const prof = t.times.map(x => x[2] - start);
  const fk = prof.join(',');
  if (!profIdx.has(fk)) { profIdx.set(fk, profiles.length); profiles.push(prof); }
  T.route.push(t.route); T.service.push(t.service); T.head.push(t.head); T.dir.push(t.dir);
  T.shape.push(t.shape); T.pattern.push(patIdx.get(pk)); T.profile.push(profIdx.get(fk)); T.start.push(start);
  for (const s of pat) {
    const h = headsigns[t.head];
    if (h === stops[s][1]) continue;
    headCount[s].set(h, (headCount[s].get(h) || 0) + 1);
  }
}
stops.forEach((s, i) => {
  let best = '', n = 0;
  for (const [h, c] of headCount[i]) if (c > n) { best = h; n = c; }
  s[5] = best;
});

const out = {
  version: 1,
  built: new Date().toISOString(),
  stops, routes, services, exceptions, headsigns, shapes, patterns, profiles, trips: T,
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out));
const withSiri = stops.filter(s => s[4]).length;
console.log(`stops ${stops.length} (live ids ${withSiri}), routes ${routes.length}, trips ${T.start.length}, ` +
  `patterns ${patterns.length}, profiles ${profiles.length}, shapes ${shapes.length}, size ${(fs.statSync(outFile).size / 1024).toFixed(0)} KB`);
