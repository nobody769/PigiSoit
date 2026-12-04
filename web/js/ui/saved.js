import { html } from '../html.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { store, open, back, removeSaved, saveTrip, isSaved } from '../store.js';
import { useLocation, useHeading, allowCompass } from '../geo.js';
import { useMap, setData, fc, point, line, useFollow, MapButtons, FONT_BOLD } from '../map.js';
import { clock, decodePolyline, legColor, LIVE_GREEN, WARN, RED, today } from '../util.js';
import { liveDepartures, matchLive, walkRoute } from '../live.js';
import { enrichWalks, estimateVehicle, depAt, arriveAt, leaveAt, walkSec, walkSecRoad, changeWalkSec, spareSec, spareLevel } from '../planner.js';
import { startGuide, stopGuide, relNow, calendarFile } from '../guide.js';
import { Bar, LineBadges, Note, Icon, usePoll, useNow } from './common.js';
import { JourneySteps } from './plan.js';

const WALK_HEX = '#8A8F98', RED_HEX = '#E53935', YELLOW_HEX = '#F2A900', OTHER = '#9AA0A6';

// ---------------------------------------------------------------- Salvestatud tab
export function SavedTab() {
  useNow();
  if (!store.saved.length) return html`<${Note}>${t('no_saved')}<//>`;
  return html`<div class="scroll list">${store.saved.map(s => {
    const j = s.journey, past = relNow(s) > j.arrive, guiding = store.guiding?.id === s.id;
    const tight = j.legs.slice(1).some((l, i) => l.dep - j.legs[i].arr < 240);
    const day = s.date === today() ? '' : s.date.slice(8, 10) + '.' + s.date.slice(5, 7) + '  ';
    return html`<div class=${'row col-row' + (past ? ' passed' : '')} key=${s.id} onClick=${() => open({ type: 'saved', id: s.id })}>
      <div class="row-flex"><b class="grow big">${s.dest.label}</b>${tight && html`<span style=${`color:${WARN}`}>${Icon.warn}</span>`}</div>
      <div style=${guiding ? `color:${LIVE_GREEN}` : ''} class=${guiding ? '' : 'muted'}>${day}${clock(j.legs[0].dep)} → ${clock(j.arrive)}${guiding ? '  ·  ' + t('guiding') : past ? '  ·  ' + t('past') : ''}</div>
      <${LineBadges} lines=${j.legs.map(l => ({ short: l.line, mode: l.mode }))} />
    </div>`;
  })}</div>`;
}

/** Fills in footpath walks a trip is still missing (also trips saved before). */
function useEnriched(trip) {
  const [j, setJ] = useState(trip.journey);
  useEffect(() => {
    setJ(trip.journey);
    let alive = true;
    enrichWalks(store.tt, trip.journey, trip.dest).then(x => { if (alive) setJ(x); }).catch(() => {});
    return () => { alive = false; };
  }, [trip.id, trip.journey]);
  return j;
}

function Legend({ j }) {
  return html`<div class="legend">
    <div class="row-flex"><span class="dot big" style=${`background:${legColor(0)}`}></span><span class="grow small">${t('legend_mine')}</span></div>
    ${j.legs.length > 1 && html`<div class="row-flex small">
      ${[[RED, '≤2'], [WARN, '2–5'], [OTHER, '>5']].map(([c, l]) => html`<span class="bar-swatch" style=${`background:${c}`}></span><span>${l} min</span>`)}
      <span class="muted">${t('legend_walk')}</span></div>`}
  </div>`;
}

// ---------------------------------------------------------------- one saved trip
export function SavedTripScreen({ id }) {
  const trip = store.saved.find(s => s.id === id);
  if (!trip) { setTimeout(back, 0); return null; }
  return html`<${SavedTrip} trip=${trip} />`;
}

function SavedTrip({ trip }) {
  const id = trip.id;
  const j = useEnriched(trip);
  const guiding = store.guiding?.id === id;
  const step = guiding ? store.guiding.step : -1;
  return html`<div class="screen">
    <${Bar} title=${trip.dest.label} onBack=${true}>
      <button class="icon" onClick=${() => { if (guiding) stopGuide(); removeSaved(id); }} aria-label=${t('delete')}>${Icon.trash}</button>
    <//>
    <${TripMap} trip=${trip} j=${j} follow=${guiding} />
    <${Legend} j=${j} />
    <div class="scroll pad">
      ${guiding
        ? html`<button class="btn secondary" onClick=${stopGuide}>${t('stop_trip')}</button>
               <div class="row-flex small muted"><span class="dot" style=${`background:${LIVE_GREEN}`}></span>${t('tracking_on')}</div>`
        : html`<button class="btn" onClick=${() => startGuide(trip)}>▶ ${t('start_trip')}</button>
               <div class="small muted">${t('tracking_hint')}</div>`}
      <a class="btn secondary" href=${calendarFile({ ...trip, journey: j })} download="teekond.ics">📅 ${t('calendar')}</a>
      <div class="small muted">${t('calendar_hint', clock(leaveAt(j) - 300))}</div>
      <h3>${clock(depAt(j, 0))} → ${clock(arriveAt(j))}</h3>
      <${JourneySteps} j=${j} current=${step} />
    </div>
  </div>`;
}

// ---------------------------------------------------------------- "Vaata": a route before saving
export function RouteScreen({ dest, journey, date }) {
  const preview = useMemo(() => ({ id: -1, date, dest, journey }), [journey]);
  const j = useEnriched(preview);
  const saved = isSaved(journey, date);
  return html`<div class="screen">
    <${Bar} title=${dest.label} onBack=${true}>
      <button class="text-btn light" disabled=${saved} onClick=${() => saveTrip(dest, j, date)}>${saved ? '✓ ' + t('saved_done') : t('save')}</button>
    <//>
    <${TripMap} trip=${preview} j=${j} follow=${false} />
    <${Legend} j=${j} />
    <div class="scroll pad">
      <h3>${clock(depAt(j, 0))} → ${clock(arriveAt(j))}</h3>
      <${JourneySteps} j=${j} current=${-1} />
    </div>
  </div>`;
}

// ---------------------------------------------------------------- the map
function buildRoute(tt, trip, j) {
  const feats = [], all = [];
  const toLL = pts => pts.map(p => [p[1], p[0]]);
  const ride = (coords, color) => coords.length >= 2 && feats.push(line(coords, { c: color, w: false }));
  const mark = (lon, lat, color, label) => { feats.push(point(lon, lat, { c: color, n: label })); all.push([lon, lat]); };
  const walk = (coords, sec, color) => {
    if (coords.length < 2) return;
    feats.push(line(coords, { c: color, w: true }));
    const mid = coords[Math.floor(coords.length / 2)];
    feats.push(point(mid[0], mid[1], { t: `${Math.max(1, Math.ceil(sec / 60))} min`, c: color }));
  };
  const sec = (road, m) => road ? walkSecRoad(m) : walkSec(m);
  let prev = j.fromLat ? [j.fromLon, j.fromLat] : null;
  if (prev) all.push(prev);
  j.legs.forEach((leg, i) => {
    const stops = (leg.path?.length ? leg.path : [leg.fromGid, leg.toGid]).map(g => tt.stopByGid.get(g)).filter(Boolean);
    if (!stops.length) return;
    let pts = [];
    if (leg.shape && leg.ai > leg.bi) { const sh = decodePolyline(leg.shape); if (leg.ai < sh.length) pts = toLL(sh.slice(leg.bi, leg.ai + 1)); }
    if (pts.length < 2) pts = stops.map(s => [s.lon, s.lat]);
    if (i === 0) walk(j.walkStartGeom ? toLL(decodePolyline(j.walkStartGeom)) : prev ? [prev, pts[0]] : [], sec(!!j.walkStartGeom, j.walkStart), WALK_HEX);
    else if (j.legs[i - 1].toGid !== leg.fromGid) {
      const g = j.transferGeoms?.[i - 1];
      const level = spareLevel(spareSec(j, i, tt));
      walk(g ? toLL(decodePolyline(g)) : [prev, pts[0]].filter(Boolean), changeWalkSec(j, i, tt), level === 0 ? RED_HEX : level === 1 ? YELLOW_HEX : WALK_HEX);
    }
    ride(pts, legColor(i));
    const a = stops[0], b = stops[stops.length - 1];
    mark(a.lon, a.lat, legColor(i), `${leg.line} · ${a.name}`);
    mark(b.lon, b.lat, legColor(i), b.name);
    stops.forEach(s => all.push([s.lon, s.lat]));
    prev = pts[pts.length - 1];
  });
  const d = [trip.dest.lon, trip.dest.lat];
  walk(j.walkEndGeom ? toLL(decodePolyline(j.walkEndGeom)) : prev ? [prev, d] : [], sec(!!j.walkEndGeom, j.walkEnd), WALK_HEX);
  mark(d[0], d[1], '#D32F2F', trip.dest.label);
  return { features: fc(feats), all };
}

function addLayers(m) {
  const isLine = ['==', ['geometry-type'], 'LineString'], isPoint = ['==', ['geometry-type'], 'Point'];
  m.addSource('route', { type: 'geojson', data: fc([]) });
  m.addSource('approach', { type: 'geojson', data: fc([]) });
  m.addSource('veh', { type: 'geojson', data: fc([]) });
  m.addSource('me', { type: 'geojson', data: fc([]) });
  m.addLayer({ id: 'walk', type: 'line', source: 'route', filter: ['all', isLine, ['==', ['get', 'w'], true]],
    paint: { 'line-color': ['get', 'c'], 'line-width': 5, 'line-dasharray': [1.2, 1.2] } });
  m.addLayer({ id: 'ride', type: 'line', source: 'route', filter: ['all', isLine, ['==', ['get', 'w'], false]],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 6 } });
  m.addLayer({ id: 'approach', type: 'line', source: 'approach', layout: { 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'c'], 'line-width': 5, 'line-dasharray': [1.5, 1], 'line-opacity': 0.85 } });
  m.addLayer({ id: 'marks', type: 'circle', source: 'route', filter: ['all', isPoint, ['!', ['has', 't']]],
    paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 3 } });
  m.addLayer({ id: 'mark-labels', type: 'symbol', source: 'route', filter: ['all', isPoint, ['!', ['has', 't']]],
    layout: { 'text-field': ['get', 'n'], 'text-size': 12, 'text-font': FONT_BOLD, 'text-anchor': 'top', 'text-offset': [0, 1.1] },
    paint: { 'text-color': '#1B1F24', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
  m.addLayer({ id: 'walk-labels', type: 'symbol', source: 'route', filter: ['has', 't'],
    layout: { 'text-field': ['get', 't'], 'text-size': 12, 'text-font': FONT_BOLD, 'text-allow-overlap': true },
    paint: { 'text-color': '#fff', 'text-halo-color': ['get', 'c'], 'text-halo-width': 3 } });
  m.addLayer({ id: 'veh-dots', type: 'circle', source: 'veh',
    paint: { 'circle-radius': 14, 'circle-color': ['get', 'c'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  m.addLayer({ id: 'veh-labels', type: 'symbol', source: 'veh',
    layout: { 'text-field': ['get', 'l'], 'text-size': 11, 'text-font': FONT_BOLD, 'text-allow-overlap': true },
    paint: { 'text-color': '#fff' } });
  m.addLayer({ id: 'me', type: 'circle', source: 'me',
    paint: { 'circle-radius': 8, 'circle-color': '#2E7DF6', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
}

/**
 * The whole trip: a coloured road line per ride, dashed walks with minutes (change walks red/yellow/grey
 * by time to spare), your position, and the estimated position of each vehicle you will ride
 * (timetable + its live delay) with a dashed line along its way to your stop.
 */
export function TripMap({ trip, j, follow }) {
  const tt = store.tt;
  useLocation(true);
  const ref = useRef();
  const fitted = useRef(false);
  const [followOn, setFollow] = useState(follow);
  const [compass, setCompass] = useState(false);
  const map = useMap(ref, undefined, 13, m => {
    addLayers(m);
    m.on('dragstart', () => { setFollow(false); setCompass(false); });
  });
  useEffect(() => setFollow(follow), [follow]);
  const route = useMemo(() => buildRoute(tt, trip, j), [trip.id, j]);
  useEffect(() => {
    if (!map) return;
    setData(map, 'route', route.features);
    if (!fitted.current && route.all.length >= 2) {
      fitted.current = true;
      const b = route.all.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(route.all[0], route.all[0]));
      map.fitBounds(b, { padding: 50, duration: 0 });
    }
  }, [map, route]);

  // estimated vehicles: delay from the live feed at the stop where you board (or get off)
  usePoll(async () => {
    if (!map) return;
    const now = relNow(trip);
    const dots = [], ways = [];
    for (const [i, leg] of j.legs.entries()) {
      if (now > leg.arr + 120 || leg.dep - now > 90 * 60) continue;
      const atBoard = now < leg.dep + 120;
      const s = tt.stopByGid.get(atBoard ? leg.fromGid : leg.toGid);
      let delay = 0;
      if (s?.siri && trip.date === today()) {
        try { const m = matchLive(await liveDepartures(s.siri), leg.line, atBoard ? leg.dep : leg.arr); if (m) delay = m.sec - m.sched; } catch { /* timetable only */ }
      }
      const v = estimateVehicle(tt, leg, delay, now);
      if (!v?.started) continue;
      dots.push(point(v.lon, v.lat, { c: legColor(i), l: leg.line }));
      if (v.beforeBoarding) ways.push(line([[v.lon, v.lat], ...v.pts.slice(v.idx + 1, leg.bi + 1).map(p => [p[1], p[0]])], { c: legColor(i) }));
    }
    setData(map, 'veh', fc(dots));
    setData(map, 'approach', fc(ways));
  }, 20000, [map, j]);

  const loc = store.loc;
  useEffect(() => { if (map && loc) setData(map, 'me', fc([point(loc.lon, loc.lat)])); }, [map, loc?.lat, loc?.lon]);
  const heading = useHeading(compass);
  useFollow(map, loc, followOn, compass, heading);
  return html`<div class="map-box">
    <div class="map" ref=${ref}></div>
    <${MapButtons} follow=${followOn} compass=${compass} bearing=${heading || 0}
      onFollow=${() => { setFollow(!followOn); if (!followOn && map && loc) map.jumpTo({ center: [loc.lon, loc.lat], zoom: Math.max(map.getZoom(), 15) }); }}
      onCompass=${async () => { if (compass) setCompass(false); else if (await allowCompass()) setCompass(true); else alert(t('compass_denied')); }} />
  </div>`;
}
