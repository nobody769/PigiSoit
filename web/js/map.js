// MapLibre helpers: create a map in a div, GeoJSON shortcuts, follow-me + compass buttons.
import { html } from './html.js';
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n.js';

export const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const FONT_BOLD = ['Noto Sans Bold'];
export const FONT = ['Noto Sans Regular'];

export const fc = features => ({ type: 'FeatureCollection', features });
export const point = (lon, lat, properties = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties });
export const line = (coords, properties = {}) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties });

/** Creates the map once the div exists; returns it after the style has loaded. */
export function useMap(ref, center = [24.7536, 59.437], zoom = 11.5, onCreate) {
  const [map, setMap] = useState(null);
  useEffect(() => {
    const m = new maplibregl.Map({
      container: ref.current, style: STYLE, center, zoom,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true },
    });
    m.touchZoomRotate.disableRotation();
    m.on('load', () => { onCreate?.(m); setMap(m); });
    return () => m.remove();
  }, []);
  return map;
}

export function setData(map, id, data) {
  const s = map?.getSource(id);
  if (s) s.setData(data);
}

/** Keeps the camera on you (follow) and turns the map with the phone (compass). */
export function useFollow(map, loc, follow, compass, heading) {
  useEffect(() => {
    if (!map) return;
    const o = {};
    if (compass && heading !== null) o.bearing = heading;
    else if (!compass && map.getBearing() !== 0) o.bearing = 0;
    if ((follow || compass) && loc) o.center = [loc.lon, loc.lat];
    if (Object.keys(o).length) map.jumpTo(o);
  }, [map, heading, loc?.lat, loc?.lon, follow, compass]);
}

/** Two round buttons: go to / follow my position, compass (map turns with the phone). */
export function MapButtons({ follow, compass, bearing, onFollow, onCompass }) {
  return html`<div class="map-buttons">
    <button class=${'fab' + (follow ? ' on' : '')} onClick=${onFollow} aria-label=${t('my_location')}>
      <svg viewBox="0 0 24 24" width="22" height="22"><path fill="#2E7DF6" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.94 3A8.99 8.99 0 0 0 13 3.06V1h-2v2.06A8.99 8.99 0 0 0 3.06 11H1v2h2.06A8.99 8.99 0 0 0 11 20.94V23h2v-2.06A8.99 8.99 0 0 0 20.94 13H23v-2h-2.06zM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"/></svg>
    </button>
    <button class=${'fab' + (compass ? ' on' : '')} onClick=${onCompass} aria-label=${t('compass')}>
      <svg viewBox="0 0 24 24" width="22" height="22" style=${`transform:rotate(${-(bearing || 0)}deg)`}>
        <path fill="#E53935" d="M12 2l4 10H8z"/><path fill="#9AA0A6" d="M12 22l-4-10h8z"/></svg>
    </button>
  </div>`;
}
