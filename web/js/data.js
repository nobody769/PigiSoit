// The timetable in memory: stops, lines, trips, and queries on them. Works in the browser and in Node.
import { dateNum, weekday, addDays, distM, decodePolyline } from './util.js';

export class Timetable {
  constructor(raw) {
    this.built = raw.built;
    this.headsigns = raw.headsigns;
    this.shapes = raw.shapes;
    this.patterns = raw.patterns;
    this.profiles = raw.profiles;
    this.services = raw.services;
    this.exceptions = raw.exceptions;
    const T = raw.trips;
    this.tRoute = Int32Array.from(T.route);
    this.tService = Int32Array.from(T.service);
    this.tHead = Int32Array.from(T.head);
    this.tDir = Int32Array.from(T.dir);
    this.tShape = Int32Array.from(T.shape);
    this.tPattern = Int32Array.from(T.pattern);
    this.tProfile = Int32Array.from(T.profile);
    this.tStart = Int32Array.from(T.start);
    this.tripCount = T.start.length;

    this.routes = raw.routes.map(([gid, short, long, mode], id) => ({ id, gid, short, long, mode }));
    this.stops = raw.stops.map(([gid, name, lat, lon, siri, dir], id) => ({
      id, gid, name, lat, lon, siri, dir, nameLower: name.toLowerCase(), lines: [],
    }));
    this.stopByGid = new Map(this.stops.map(s => [s.gid, s]));
    this.routeByGid = new Map(this.routes.map(r => [r.gid, r]));

    // trips per pattern; patterns through each stop (with position); lines per stop
    this.tripsByPattern = this.patterns.map(() => []);
    for (let t = 0; t < this.tripCount; t++) this.tripsByPattern[this.tPattern[t]].push(t);
    this.patternsAtStop = this.stops.map(() => []);
    const lineSets = this.stops.map(() => new Set());
    this.patterns.forEach((pat, p) => {
      pat.forEach((s, pos) => this.patternsAtStop[s].push([p, pos]));
      const routesOfPat = new Set(this.tripsByPattern[p].map(t => this.tRoute[t]));
      for (const s of pat) for (const r of routesOfPat) lineSets[s].add(r);
    });
    const sortKey = r => r.mode * 1e6 + (parseInt(r.short) || 9999) * 10;
    this.stops.forEach((s, i) => {
      s.lines = [...lineSets[i]].map(r => this.routes[r]).sort((a, b) => sortKey(a) - sortKey(b) || a.short.localeCompare(b.short))
        .map(r => ({ short: r.short, mode: r.mode }));
    });
    const coll = new Intl.Collator('et');
    this.stopsSorted = [...this.stops].sort((a, b) => coll.compare(a.name, b.name) || coll.compare(a.dir, b.dir));
    this.routesSorted = [...this.routes].sort((a, b) => sortKey(a) - sortKey(b) || a.short.localeCompare(b.short));
    this.serviceCache = new Map();
    this.shapeCache = new Map();
  }

  /** Flags (1/0) per service: does it run on this date? */
  active(date) {
    if (this.serviceCache.has(date)) return this.serviceCache.get(date);
    const d = dateNum(date), bit = 1 << weekday(date);
    const on = new Uint8Array(this.services.length);
    this.services.forEach(([mask, from, to], i) => { if (from <= d && d <= to && (mask & bit)) on[i] = 1; });
    for (const [s, day, type] of this.exceptions) if (day === d) on[s] = type === 1 ? 1 : 0;
    this.serviceCache.set(date, on);
    return on;
  }

  shapePoints(i) {
    if (i < 0) return [];
    if (!this.shapeCache.has(i)) this.shapeCache.set(i, decodePolyline(this.shapes[i]));
    return this.shapeCache.get(i);
  }

  /** Departure time of trip t at position pos of its pattern. */
  timeAt(t, pos) { return this.tStart[t] + this.profiles[this.tProfile[t]][pos]; }

  /** The [n] closest stops with distance in metres. */
  nearest(lat, lon, n) {
    return this.stops.map(s => [s, Math.round(distM(lat, lon, s.lat, s.lon))]).sort((a, b) => a[1] - b[1]).slice(0, n);
  }

  /** Timetable departures from a stop in the next [window] seconds (trips from yesterday past midnight too). */
  scheduled(stopId, date, now, window = 4 * 3600, limit = 30) {
    const out = [];
    for (const [day, shift] of [[date, 0], [addDays(date, -1), 86400]]) {
      const on = this.active(day);
      const from = now + shift, to = now + shift + window;
      for (const [p, pos] of this.patternsAtStop[stopId]) {
        if (pos === this.patterns[p].length - 1) continue; // last stop: nobody departs
        for (const t of this.tripsByPattern[p]) {
          if (!on[this.tService[t]]) continue;
          const sec = this.timeAt(t, pos);
          if (sec < from || sec >= to) continue;
          const r = this.routes[this.tRoute[t]];
          out.push({ line: r.short, mode: r.mode, dest: this.headsigns[this.tHead[t]], sec: sec - shift, sched: sec - shift, live: false, trip: t });
        }
      }
    }
    out.sort((a, b) => a.sec - b.sec);
    return out.slice(0, limit);
  }

  /** Stops of a line, one list per direction (the longest trip of each). */
  lineDirections(routeId) {
    const best = new Map();
    for (let t = 0; t < this.tripCount; t++) {
      if (this.tRoute[t] !== routeId) continue;
      const pat = this.patterns[this.tPattern[t]];
      const key = this.tDir[t];
      if (!best.has(key) || best.get(key).pat.length < pat.length) best.set(key, { pat, head: this.headsigns[this.tHead[t]] });
    }
    return [...best.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ headsign: v.head, stops: v.pat }));
  }

  /** Finds the trip of [line] leaving [stopId] closest to [sched] and returns its stops with times. */
  tripStops(stopId, line, sched, date) {
    let best = null, bestD = 901;
    for (const [day, shift] of [[date, 0], [addDays(date, -1), 86400]]) {
      const on = this.active(day);
      const target = (sched % 86400) + shift;
      for (const [p, pos] of this.patternsAtStop[stopId]) {
        for (const t of this.tripsByPattern[p]) {
          if (!on[this.tService[t]] || this.routes[this.tRoute[t]].short !== line) continue;
          const d = Math.abs(this.timeAt(t, pos) - target);
          if (d < bestD) { bestD = d; best = { t, shift }; }
        }
      }
      if (best) break;
    }
    if (!best) return null;
    const { t, shift } = best;
    const pat = this.patterns[this.tPattern[t]];
    return { trip: t, stops: pat.map((s, pos) => ({ stop: this.stops[s], sec: this.timeAt(t, pos) - shift })) };
  }

  /** Trips of the given line numbers passing a stop between [from] and [to] today. */
  tripsAt(stopId, shorts, date, from, to) {
    const on = this.active(date);
    const out = [];
    for (const [p, pos] of this.patternsAtStop[stopId]) {
      for (const t of this.tripsByPattern[p]) {
        const r = this.routes[this.tRoute[t]];
        if (!on[this.tService[t]] || !shorts.includes(r.short)) continue;
        const sec = this.timeAt(t, pos);
        if (sec >= from && sec <= to) out.push({ t, pos, sec, route: r, head: this.headsigns[this.tHead[t]], next: this.patterns[p][pos + 1] });
      }
    }
    return out;
  }
}
