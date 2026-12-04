// Route planner (same method as the Android app): one pass over all departures of the coming hours
// in time order ("connection scan"), keeping the earliest way to reach each stop.
import { addDays, distM, decodePolyline, nowSec, today, sameLine } from './util.js';
import { walkRoute, liveDepartures, matchLive } from './live.js';

export const settings = { walkKmh: 7 };
const CHANGE = 60;     // seconds to change at the same stop
const CROSS = 120;     // seconds to the same-named stop across the street
const MAX_WALK = 1000; // metres to/from a stop
const INF = 1e9;

/** Seconds to walk a straight-line distance (× 1.3 for real streets). */
export const walkSec = m => Math.round(m * 1.3 / (settings.walkKmh / 3.6));
/** Seconds to walk a distance measured along footpaths. */
export const walkSecRoad = m => Math.round(m / (settings.walkKmh / 3.6));

// ---- journey helpers (live times when known)
export const depAt = (j, i) => (j.liveDep?.[i] ?? -1) >= 0 ? j.liveDep[i] : j.legs[i].dep;
export const arrAt = (j, i) => (j.liveArr?.[i] ?? -1) >= 0 ? j.liveArr[i] : j.legs[i].arr;
export const hasLive = (j, i) => (j.liveDep?.[i] ?? -1) >= 0;
export const arriveAt = j => j.arrive - j.legs[j.legs.length - 1].arr + arrAt(j, j.legs.length - 1);
export const walkStartSec = j => j.walkStartGeom ? walkSecRoad(j.walkStart) : walkSec(j.walkStart);
export const walkEndSec = j => j.walkEndGeom ? walkSecRoad(j.walkEnd) : walkSec(j.walkEnd);
export const leaveAt = j => depAt(j, 0) - walkStartSec(j);
export const legsKey = j => j.legs.map(l => `${l.line}|${l.headsign}|${l.fromGid}|${l.dep}|${l.toGid}|${l.arr}`).join(';');

/** Seconds to walk between the stop where leg i-1 ends and where leg i starts (0 = same stop). */
export function changeWalkSec(j, i, tt) {
  const prev = j.legs[i - 1], next = j.legs[i];
  if (prev.toGid === next.fromGid) return 0;
  const m = j.transferMetres?.[i - 1] ?? -1;
  if (m >= 0) return walkSecRoad(m);
  const a = tt.stopByGid.get(prev.toGid), b = tt.stopByGid.get(next.fromGid);
  if (!a || !b) return 60;
  return walkSec(distM(a.lat, a.lon, b.lat, b.lon));
}
export const spareSec = (j, i, tt) => depAt(j, i) - arrAt(j, i - 1) - changeWalkSec(j, i, tt);
/** 0 = red (2 min or less to spare), 1 = yellow (2–5 min), 2 = fine. */
export const spareLevel = s => s <= 120 ? 0 : s <= 300 ? 1 : 2;

// ---- connections of a time window
function buildConnections(tt, date, from, to) {
  const dep = [], arr = [], fromS = [], toS = [], trip = [], pos = [];
  const days = [[date, 0]];
  if (from < 5 * 3600) days.push([addDays(date, -1), 86400]); // trips from yesterday still running after midnight
  for (const [day, shift] of days) {
    const on = tt.active(day);
    for (let t = 0; t < tt.tripCount; t++) {
      if (!on[tt.tService[t]]) continue;
      const prof = tt.profiles[tt.tProfile[t]];
      const start = tt.tStart[t] - shift;
      if (start > to || start + prof[prof.length - 1] < from) continue;
      const pat = tt.patterns[tt.tPattern[t]];
      const key = shift ? t + tt.tripCount : t;
      for (let k = 0; k < pat.length - 1; k++) {
        const d = start + prof[k];
        if (d < from || d > to) continue;
        const a = start + prof[k + 1];
        if (a < d) continue;
        dep.push(d); arr.push(a); fromS.push(pat[k]); toS.push(pat[k + 1]); trip.push(key); pos.push(k);
      }
    }
  }
  const order = Array.from(dep.keys()).sort((x, y) => dep[x] - dep[y]);
  const pick = a => Int32Array.from(order, i => a[i]);
  return { dep: pick(dep), arr: pick(arr), from: pick(fromS), to: pick(toS), trip: pick(trip), pos: pick(pos), n: order.length };
}

function nearestIdx(shape, lat, lon, start) {
  let best = start, bestD = Infinity;
  for (let i = start; i < shape.length; i++) {
    const d = distM(lat, lon, shape[i][0], shape[i][1]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function scan(tt, C, siblings, origins, dests, now, earliest, fLat, fLon, minChange) {
  const n = tt.stops.length;
  const arr = new Int32Array(n).fill(INF), ready = new Int32Array(n).fill(INF);
  const enter = new Int32Array(n).fill(-1), exit = new Int32Array(n).fill(-1), foot = new Int32Array(n).fill(-1);
  const originWalk = new Map();
  for (const [s, m] of origins) {
    const t = Math.max(now + walkSec(m), earliest);
    arr[s.id] = t; ready[s.id] = t; originWalk.set(s.id, m);
  }
  const boarded = new Map();
  for (let i = 0; i < C.n; i++) {
    const tr = C.trip[i];
    let e = boarded.get(tr);
    if (e === undefined && ready[C.from[i]] <= C.dep[i]) { e = i; boarded.set(tr, i); }
    if (e === undefined || C.arr[i] >= arr[C.to[i]]) continue;
    const to = C.to[i];
    arr[to] = C.arr[i];
    ready[to] = Math.min(ready[to], C.arr[i] + minChange);
    enter[to] = e; exit[to] = i; foot[to] = -1;
    const sib = siblings[to];
    if (!sib) continue;
    for (const o of sib) {
      if (o !== to && C.arr[i] + CROSS < arr[o]) {
        arr[o] = C.arr[i] + CROSS; ready[o] = Math.min(ready[o], C.arr[i] + Math.max(CROSS, minChange));
        foot[o] = to; enter[o] = -1; exit[o] = -1;
      }
    }
  }
  let best = null, bestT = INF;
  for (const d of dests) {
    const t = arr[d[0].id] + walkSec(d[1]);
    if (arr[d[0].id] < INF && t < bestT) { bestT = t; best = d; }
  }
  if (!best) return null;

  const legs = [];
  let s = best[0].id, guard = 0;
  while (guard++ < 30) {
    if (foot[s] >= 0) { s = foot[s]; continue; }
    if (enter[s] < 0) break;
    const on = enter[s], off = exit[s];
    const key = C.trip[on];
    const t = key % tt.tripCount;
    const shift = key >= tt.tripCount ? 86400 : 0;
    const r = tt.routes[tt.tRoute[t]];
    const pat = tt.patterns[tt.tPattern[t]];
    const from = tt.stops[C.from[on]], to = tt.stops[C.to[off]];
    const shapeIdx = tt.tShape[t];
    const shape = tt.shapePoints(shapeIdx);
    let bi = 0, ai = 0;
    if (shape.length >= 2) { bi = nearestIdx(shape, from.lat, from.lon, 0); ai = nearestIdx(shape, to.lat, to.lon, bi); }
    legs.unshift({
      line: r.short, mode: r.mode, headsign: tt.headsigns[tt.tHead[t]],
      from: from.name, fromGid: from.gid, dep: C.dep[on],
      to: to.name, toGid: to.gid, arr: C.arr[off],
      path: pat.slice(C.pos[on], C.pos[off] + 2).map(x => tt.stops[x].gid),
      full: pat.map((x, k) => [tt.stops[x].gid, tt.timeAt(t, k) - shift]),
      shape: ai > bi ? tt.shapes[shapeIdx] : '', bi, ai,
    });
    s = C.from[on];
  }
  if (!legs.length) return null; // close enough to walk
  return {
    walkStart: originWalk.get(s) ?? 0, legs, walkEnd: best[1], arrive: bestT,
    fromLat: fLat, fromLon: fLon, walkStartGeom: '', walkEndGeom: '', road: false,
    transferMetres: [], transferGeoms: [], liveDep: [], liveArr: [],
  };
}

/** Raw route search from coordinates (no walks along footpaths, no live data). */
export function planRaw(tt, fLat, fLon, tLat, tLon, now, { minChange = CHANGE, count = 3, date = today(), window = 3 * 3600, until = 0 } = {}) {
  const near = (lat, lon) => { const all = tt.nearest(lat, lon, 8); const f = all.filter(x => x[1] <= MAX_WALK); return f.length ? f : all.slice(0, 2); };
  const origins = near(fLat, fLon), dests = near(tLat, tLon);
  const C = buildConnections(tt, date, now, now + window);
  if (!C.n) return [];
  if (!tt.siblings) {
    tt.siblings = new Array(tt.stops.length);
    const groups = new Map();
    for (const st of tt.stops) { if (!groups.has(st.name)) groups.set(st.name, []); groups.get(st.name).push(st.id); }
    for (const ids of groups.values()) if (ids.length > 1) for (const id of ids) tt.siblings[id] = ids;
  }
  const out = [];
  let earliest = now;
  for (let k = 0; k < count; k++) {
    const j = scan(tt, C, tt.siblings, origins, dests, now, earliest, fLat, fLon, minChange);
    if (!j) break;
    if (!out.some(o => legsKey(o) === legsKey(j))) out.push(j);
    if (until && j.arrive > until) break; // "be there by": later ones arrive too late
    earliest = j.legs[0].dep + 60; // next option must leave later
  }
  return out;
}

/**
 * One result per actual ride: routes ending on the same vehicle (same last ride) count once.
 * The one that lets you leave latest wins, but each extra change must save at least 3 minutes.
 */
export function dedupe(list) {
  const groups = new Map();
  const score = j => leaveAt(j) - 180 * j.legs.length;
  for (const j of list) {
    const l = j.legs[j.legs.length - 1];
    const k = `${l.line}>${l.headsign}@${l.arr}`;
    const cur = groups.get(k);
    if (!cur || score(j) > score(cur) || (score(j) === score(cur) && j.walkStart < cur.walkStart)) groups.set(k, j);
  }
  return [...groups.values()];
}

/** Real footpath walks to the first stop, between stops when changing, and to the destination. */
export async function enrichWalks(tt, j, dest) {
  const a = tt.stopByGid.get(j.legs[0].fromGid), b = tt.stopByGid.get(j.legs[j.legs.length - 1].toGid);
  const startW = (!j.walkStartGeom && a && j.fromLat) ? walkRoute({ lat: j.fromLat, lon: j.fromLon }, a) : null;
  const endW = (!j.walkEndGeom && b) ? walkRoute(b, dest) : null;
  const changes = (j.transferGeoms?.length !== j.legs.length - 1) ? j.legs.slice(1).map((leg, i) => {
    const p = tt.stopByGid.get(j.legs[i].toGid), n = tt.stopByGid.get(leg.fromGid);
    return (!p || !n || p.gid === n.gid) ? null : walkRoute(p, n);
  }) : null;
  const [w1, w2, ...ws] = await Promise.all([startW, endW, ...(changes || [])]);
  const out = { ...j };
  if (w1) { out.walkStart = w1.metres; out.walkStartGeom = w1.geom; }
  if (w2) { out.walkEnd = w2.metres; out.walkEndGeom = w2.geom; out.arrive = out.legs[out.legs.length - 1].arr + walkSecRoad(w2.metres); }
  if (changes) { out.transferMetres = ws.map(w => w ? w.metres : -1); out.transferGeoms = ws.map(w => w ? w.geom : ''); }
  out.road = !!(out.walkStartGeom && out.walkEndGeom);
  return out;
}

/** Live expected times at the stops where you get on and off (rides in the next 90 minutes). */
export async function addLive(tt, list) {
  const now = nowSec();
  const wanted = new Set();
  for (const j of list) for (const l of j.legs) {
    if (l.dep - now > 90 * 60 || l.arr < now - 60) continue;
    wanted.add(l.fromGid); wanted.add(l.toGid);
  }
  const live = new Map();
  await Promise.all([...wanted].map(async gid => {
    const s = tt.stopByGid.get(gid);
    if (!s?.siri) return;
    try { live.set(gid, await liveDepartures(s.siri)); } catch { /* offline: timetable only */ }
  }));
  const find = (gid, line, sched) => matchLive(live.get(gid), line, sched)?.sec ?? -1;
  return list.map(j => ({
    ...j,
    liveDep: j.legs.map(l => find(l.fromGid, l.line, l.dep)),
    liveArr: j.legs.map(l => find(l.toGid, l.line, l.arr)),
  }));
}

/**
 * Route search. mode 'now' / 'depart' look forward from the start time; 'arrive' finds the latest
 * departures that still get you there by req.sec.
 * req = { from: place|null, dest, mode, date, sec }, ctx = { loc, safe }
 */
export async function plan(tt, req, ctx) {
  const origin = req.from || ctx.loc;
  if (!origin) return { journeys: [], date: req.date, needsLocation: true };
  const start = req.mode === 'now' ? nowSec() : req.sec;
  const search = minChange => req.mode === 'arrive'
    ? planRaw(tt, origin.lat, origin.lon, req.dest.lat, req.dest.lon, Math.max(0, start - 90 * 60), { minChange, count: 60, date: req.date, until: start })
      .filter(j => j.arrive <= start)
    : planRaw(tt, origin.lat, origin.lon, req.dest.lat, req.dest.lon, start, { minChange, count: 6, date: req.date });
  let found = search(CHANGE);
  if (ctx.safe) { const keys = new Set(found.map(legsKey)); found = found.concat(search(300).filter(j => !keys.has(legsKey(j)))); }
  const real = await Promise.all(dedupe(found).map(j => enrichWalks(tt, j, req.dest)));
  let list = dedupe(real);
  if (req.mode !== 'arrive') {
    const ok = list.filter(j => start + walkStartSec(j) <= j.legs[0].dep + 60);
    if (ok.length) list = ok;
  }
  const take = ctx.safe ? 5 : 3;
  list = req.mode === 'arrive'
    ? list.sort((a, b) => leaveAt(b) - leaveAt(a)).slice(0, take)
    : list.sort((a, b) => a.legs[0].dep - b.legs[0].dep || a.arrive - b.arrive).slice(0, take);
  if (req.date === today()) list = await addLive(tt, list);
  return { journeys: list, date: req.date };
}

// ---- where a vehicle is expected to be, from the timetable and its current delay
/** Distances (m) along a decoded shape. */
export function cumulative(pts) {
  const c = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) c[i] = c[i - 1] + distM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  return c;
}

/**
 * Estimated position of the vehicle doing [leg]'s trip, given its delay in seconds.
 * Returns { lat, lon, idx (shape index), beforeBoarding, started } or null.
 */
export function estimateVehicle(tt, leg, delay, now) {
  if (!leg.shape || !leg.full?.length) return null;
  const pts = decodePolyline(leg.shape);
  if (pts.length < 2) return null;
  const t = now - delay; // timetable time the vehicle is at now
  const full = leg.full;
  if (t < full[0][1] - 60) return { started: false };
  if (t > full[full.length - 1][1] + 60) return null;
  // shape index of each stop, in order
  const idx = [];
  let from = 0;
  for (const [gid] of full) {
    const s = tt.stopByGid.get(gid);
    from = s ? nearestIdx(pts, s.lat, s.lon, from) : from;
    idx.push(from);
  }
  let k = 0;
  while (k < full.length - 2 && full[k + 1][1] <= t) k++;
  const span = Math.max(1, full[k + 1][1] - full[k][1]);
  const f = Math.min(1, Math.max(0, (t - full[k][1]) / span));
  const cum = cumulative(pts);
  const target = cum[idx[k]] + f * (cum[idx[k + 1]] - cum[idx[k]]);
  let i = idx[k];
  while (i < pts.length - 1 && cum[i + 1] <= target) i++;
  const seg = cum[i + 1] - cum[i] || 1;
  const g = Math.min(1, Math.max(0, (target - cum[i]) / seg));
  const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)];
  return { started: true, lat: p[0] + (q[0] - p[0]) * g, lon: p[1] + (q[1] - p[1]) * g, idx: i, beforeBoarding: i < leg.bi, pts };
}

export { sameLine };
