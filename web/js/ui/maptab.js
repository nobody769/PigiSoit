import { html } from '../html.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { store, update, open } from '../store.js';
import { useLocation, useHeading, allowCompass } from '../geo.js';
import { useMap, setData, fc, point, useFollow, MapButtons, FONT } from '../map.js';

/** Kaart: stops (from zoom 14; tap for departures), your position, follow-me and compass buttons. */
export function MapTab() {
  useLocation(true);
  const ref = useRef();
  const [follow, setFollow] = useState(false);
  const [compass, setCompass] = useState(false);
  const map = useMap(ref, undefined, 11.5, m => {
    m.addSource('stops', { type: 'geojson', data: fc(store.tt.stops.map(s => point(s.lon, s.lat, { gid: s.gid, n: s.name }))) });
    m.addSource('me', { type: 'geojson', data: fc([]) });
    m.addLayer({ id: 'stop-dots', type: 'circle', source: 'stops', minzoom: 14,
      paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#0B5FA8', 'circle-stroke-width': 2 } });
    m.addLayer({ id: 'stop-names', type: 'symbol', source: 'stops', minzoom: 16,
      layout: { 'text-field': ['get', 'n'], 'text-size': 11, 'text-font': FONT, 'text-offset': [0, 1.1], 'text-anchor': 'top' },
      paint: { 'text-color': '#0B3B66', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
    m.addLayer({ id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-radius': 8, 'circle-color': '#2E7DF6', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    m.on('click', e => {
      const box = [[e.point.x - 20, e.point.y - 20], [e.point.x + 20, e.point.y + 20]];
      const f = m.queryRenderedFeatures(box, { layers: ['stop-dots'] })[0];
      if (f) open({ type: 'stop', gid: f.properties.gid });
    });
    m.on('mouseenter', 'stop-dots', () => { m.getCanvas().style.cursor = 'pointer'; });
    m.on('dragstart', () => { setFollow(false); setCompass(false); });
  });
  const loc = store.loc;
  useEffect(() => { if (map && loc) setData(map, 'me', fc([point(loc.lon, loc.lat)])); }, [map, loc?.lat, loc?.lon]);
  const heading = useHeading(compass);
  useFollow(map, loc, follow, compass, heading);
  return html`<div class="map-box full">
    <div class="map" ref=${ref}></div>
    <${MapButtons} follow=${follow} compass=${compass} bearing=${heading || 0}
      onFollow=${() => { setFollow(!follow); if (!follow && map && loc) map.jumpTo({ center: [loc.lon, loc.lat], zoom: Math.max(map.getZoom(), 15) }); }}
      onCompass=${async () => { if (compass) setCompass(false); else if (await allowCompass()) setCompass(true); else alert(t('compass_denied')); }} />
    ${store.mapTip && html`<div class="map-tip"><span>${t('map_tip')}</span><button class="text-btn" onClick=${() => update({ mapTip: false })}>${t('ok')}</button></div>`}
  </div>`;
}
