// Runs the web app's own timetable + planner code on the real data and prints sample results.
// Fails (exit 1) if basic daytime searches find nothing.
import fs from 'node:fs';
import { Timetable } from '../web/js/data.js';
import { planRaw, dedupe, legsKey } from '../web/js/planner.js';
import { clock, today, addDays, weekday } from '../web/js/util.js';

const tt = new Timetable(JSON.parse(fs.readFileSync(process.argv[2] || 'web/data/tt.json', 'utf8')));
// a weekday at noon, so the test does not depend on when it runs
let date = today();
while (weekday(date) > 4) date = addDays(date, 1);
const NOON = 12 * 3600;
let failed = false;

const cases = [
  ['Mustamäe (Ehitajate tee) → Kristiine keskus', 59.4045, 24.6716, 59.4271, 24.7270],
  ['Väike-Õismäe → Viru keskus', 59.4140, 24.6390, 59.4366, 24.7550],
  ['Kopli → Lennujaam', 59.4590, 24.6720, 59.4165, 24.7990],
  ['TalTech → Balti jaam', 59.3957, 24.6716, 59.4399, 24.7370],
];
for (const [name, a, b, c, d] of cases) {
  const t0 = Date.now();
  const list = dedupe(planRaw(tt, a, b, c, d, NOON, { count: 6, date }));
  console.log(`\n== ${name}: ${list.length} routes (${Date.now() - t0} ms)`);
  for (const j of list.slice(0, 3)) {
    console.log(`  leave walk ${j.walkStart} m, arrive ${clock(j.arrive)} | ` +
      j.legs.map(l => `${l.line} ${clock(l.dep)} ${l.from} → ${clock(l.arr)} ${l.to} (${l.path.length} stops, shape ${l.shape ? 'yes' : 'no'}, bi ${l.bi} ai ${l.ai})`).join(' + '));
  }
  if (!list.length) failed = true;
  const keys = list.map(legsKey);
  if (new Set(keys).size !== keys.length) { console.log('  DUPLICATES!'); failed = true; }
}

// "be there by 12:30": latest departures still arriving in time
{
  const t0 = Date.now();
  const all = planRaw(tt, 59.4045, 24.6716, 59.4271, 24.7270, NOON - 5400, { count: 60, date, until: NOON + 1800 }).filter(j => j.arrive <= NOON + 1800);
  const best = dedupe(all).sort((a, b) => b.legs[0].dep - a.legs[0].dep)[0];
  console.log(`\n== arrive by 12:30: ${all.length} candidates (${Date.now() - t0} ms), latest leaves ${best ? clock(best.legs[0].dep) + ' arrives ' + clock(best.arrive) : 'NONE'}`);
  if (!best || best.arrive > NOON + 1800 || best.legs[0].dep < NOON) failed = true;
}
const s = tt.stops.find(x => x.siri) || tt.stops[0];
const deps = tt.scheduled(s.id, date, NOON);
console.log(`\n== departures at ${s.name} (siri ${s.siri}, dir ${s.dir}, lines ${s.lines.map(l => l.short).join(',')}): ` +
  deps.slice(0, 5).map(x => `${x.line} ${clock(x.sec)} → ${x.dest}`).join('; '));
if (!deps.length) failed = true;
const trip = deps[0] && tt.tripStops(s.id, deps[0].line, deps[0].sched, date);
console.log(`== trip of first departure: ${trip ? trip.stops.length + ' stops, ' + trip.stops[0].stop.name + ' → ' + trip.stops.at(-1).stop.name : 'NOT FOUND'}`);
if (!trip) failed = true;
const r = tt.routesSorted.find(x => x.short === '36') || tt.routesSorted[0];
console.log(`== line ${r.short} directions: ` + tt.lineDirections(r.id).map(d => `${d.headsign} (${d.stops.length} stops)`).join(' | '));
console.log(`== stops with live ids: ${tt.stops.filter(x => x.siri).length}/${tt.stops.length}`);
process.exit(failed ? 1 : 0);
