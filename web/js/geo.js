// Position (while some screen needs it) and compass heading.
import { useEffect, useState, useRef } from 'preact/hooks';
import { store, update } from './store.js';

let watchId = null, users = 0;
function startWatch() {
  if (watchId !== null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(p => {
    const loc = { lat: p.coords.latitude, lon: p.coords.longitude, live: true, acc: p.coords.accuracy };
    update({ loc, locDenied: false, lastLoc: { lat: loc.lat, lon: loc.lon } });
  }, e => {
    if (e.code === 1) update({ locDenied: true });
    if (store.loc?.live) update({ loc: { ...store.loc, live: false } }); // keep the last known place
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function stopWatch() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}
/** Keeps GPS on while the calling screen is shown. */
export function useLocation(active = true) {
  useEffect(() => {
    if (!active) return;
    users++; startWatch();
    return () => { users--; if (!users) stopWatch(); };
  }, [active]);
}

/** iPhone asks permission for the compass; must be called from a tap. */
export async function allowCompass() {
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    try { return (await D.requestPermission()) === 'granted'; } catch { return false; }
  }
  return true;
}

/** Which way the top of the phone points (degrees from north) while enabled. */
export function useHeading(enabled) {
  const [h, setH] = useState(null);
  const last = useRef({ t: 0, v: null });
  useEffect(() => {
    if (!enabled) { setH(null); last.current.v = null; return; }
    const absolute = 'ondeviceorientationabsolute' in window;
    const ev = absolute ? 'deviceorientationabsolute' : 'deviceorientation';
    const on = e => {
      let deg;
      if (typeof e.webkitCompassHeading === 'number') deg = e.webkitCompassHeading; // iPhone
      else if (e.alpha !== null && (absolute || e.absolute)) deg = 360 - e.alpha;   // Android
      else return;
      deg = (deg + (screen.orientation?.angle || 0) + 360) % 360;
      const now = performance.now();
      if (now - last.current.t < 100) return;
      last.current.t = now;
      const prev = last.current.v;
      const v = prev === null ? deg : (prev + ((((deg - prev) + 540) % 360) - 180) * 0.35 + 360) % 360;
      last.current.v = v;
      setH(v);
    };
    addEventListener(ev, on);
    return () => removeEventListener(ev, on);
  }, [enabled]);
  return h;
}
