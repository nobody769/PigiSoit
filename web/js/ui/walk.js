import { html } from '../html.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { store } from '../store.js';
import { useLocation, useHeading, allowCompass } from '../geo.js';
import { useMap, setData, fc, point, line, useFollow, MapButtons } from '../map.js';
import { clock, metres, nowSec, decodePolyline, WARN } from '../util.js';
import { walkRoute } from '../live.js';
import { walkSecRoad } from '../planner.js';
import { Bar } from './common.js';

/** The on-foot option on a map: footpath route from the start to the destination. */
export function WalkScreen({ from, to }) {
  useLocation(true);
  const [walk, setWalk] = useState(undefined);
  useEffect(() => { let alive = true; walkRoute(from, to).then(w => { if (alive) setWalk(w); }); return () => { alive = false; }; }, []);
  const ref = useRef();
  const [follow, setFollow] = useState(false);
  const [compass, setCompass] = useState(false);
  const map = useMap(ref, [from.lon, from.lat], 14, m => {
    m.addSource('walk', { type: 'geojson', data: fc([]) });
    m.addSource('me', { type: 'geojson', data: fc([]) });
    m.addLayer({ id: 'walk-line', type: 'line', source: 'walk', filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2EB872', 'line-width': 6 } });
    m.addLayer({ id: 'walk-ends', type: 'circle', source: 'walk', filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 3 } });
    m.addLayer({ id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-radius': 8, 'circle-color': '#2E7DF6', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    m.on('dragstart', () => { setFollow(false); setCompass(false); });
  });
  useEffect(() => {
    if (!map || walk === undefined) return;
    const pts = walk?.geom ? decodePolyline(walk.geom).map(p => [p[1], p[0]]) : [[from.lon, from.lat], [to.lon, to.lat]];
    setData(map, 'walk', fc([line(pts), point(pts[0][0], pts[0][1], { c: '#2E7DF6' }), point(pts.at(-1)[0], pts.at(-1)[1], { c: '#D32F2F' })]));
    const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    map.fitBounds(b, { padding: 60, duration: 0 });
  }, [map, walk]);
  const loc = store.loc;
  useEffect(() => { if (map && loc) setData(map, 'me', fc([point(loc.lon, loc.lat)])); }, [map, loc?.lat, loc?.lon]);
  const heading = useHeading(compass);
  useFollow(map, loc, follow, compass, heading);
  const sec = walk ? walkSecRoad(walk.metres) : 0;
  return html`<div class="screen">
    <${Bar} title=${to.label} onBack=${true} />
    <div class="pad">
      ${walk === undefined ? html`<div class="muted">${t('walk_loading')}</div>`
        : walk ? html`<b class="big">${t('walk_title', Math.max(1, Math.ceil(sec / 60)), metres(walk.metres, true))}</b>
            <div class="muted">${t('arrives', clock(nowSec() + sec))} · ${store.walkKmh.toFixed(1)} km/h</div>`
        : html`<div style=${`color:${WARN}`}>${t('walk_failed')}</div>`}
    </div>
    <div class="map-box"><div class="map" ref=${ref}></div>
      <${MapButtons} follow=${follow} compass=${compass} bearing=${heading || 0}
        onFollow=${() => { setFollow(!follow); if (!follow && map && loc) map.jumpTo({ center: [loc.lon, loc.lat], zoom: Math.max(map.getZoom(), 15) }); }}
        onCompass=${async () => { if (compass) setCompass(false); else if (await allowCompass()) setCompass(true); else alert(t('compass_denied')); }} /></div>
  </div>`;
}
