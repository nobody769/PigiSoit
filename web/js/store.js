// App state in one object; screens re-render when it changes. User data is kept in localStorage.
import { useEffect, useReducer } from 'preact/hooks';

const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem('tsa.' + k)); return v ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem('tsa.' + k, JSON.stringify(v)); } catch { /* private mode */ } };
const PERSIST = ['lang', 'walkKmh', 'safe', 'favs', 'saved', 'places', 'recents', 'guiding', 'lastLoc', 'mapTip'];

const last = load('lastLoc', null);
export const store = {
  tt: null, loading: true, error: null,
  lang: load('lang', 'et'),
  walkKmh: load('walkKmh', 7),
  safe: load('safe', false),
  favs: load('favs', []),
  saved: load('saved', []),
  places: load('places', []),
  recents: load('recents', []),
  guiding: load('guiding', null),     // { id, step, alerted: [], alertAt: [] }
  lastLoc: last,
  mapTip: load('mapTip', true),
  loc: last ? { ...last, live: false } : null,
  locDenied: false,
  notices: [],
  guideAlert: null,
  tab: 0,
  stack: [],
  plan: { query: '', fromQuery: '', editingFrom: false, places: [], dest: null, from: null, mode: 'now', timeSec: -1, result: null, loading: false },
  search: { query: '', lines: false },
};

const subs = new Set();
let queued = false;
export function update(patch) {
  const p = typeof patch === 'function' ? patch(store) : patch;
  Object.assign(store, p);
  for (const k of Object.keys(p)) if (PERSIST.includes(k)) keep(k, store[k]);
  if (!queued) { queued = true; queueMicrotask(() => { queued = false; subs.forEach(f => f()); }); }
}
export function updatePlan(patch) { update({ plan: { ...store.plan, ...patch } }); }

export function useStore() {
  const [, force] = useReducer(x => x + 1, 0);
  useEffect(() => { subs.add(force); return () => subs.delete(force); }, []);
  return store;
}

// ---- navigation: screens stack on top of the tabs; the phone's back gesture pops them
export function open(screen) {
  update({ stack: [...store.stack, screen] });
  history.pushState({ depth: store.stack.length }, '');
}
export function back() { if (store.stack.length) history.back(); }
addEventListener('popstate', () => { if (store.stack.length) update({ stack: store.stack.slice(0, -1) }); });

// ---- user data actions
export function toggleFav(gid) {
  update({ favs: store.favs.includes(gid) ? store.favs.filter(x => x !== gid) : [...store.favs, gid] });
}
export function addPlace(p) { update({ places: [...store.places.filter(x => x.label !== p.label), p] }); }
export function removePlace(p) { update({ places: store.places.filter(x => !(x.label === p.label && x.lat === p.lat)) }); }
export function addRecent(p) {
  update({ recents: [p, ...store.recents.filter(x => !(x.label === p.label && x.sub === p.sub))].slice(0, 6) });
}

// ---- saved trips
const legsKeyOf = j => j.legs.map(l => `${l.line}|${l.headsign}|${l.fromGid}|${l.dep}|${l.toGid}|${l.arr}`).join(';');
export const isSaved = (j, date) => store.saved.some(s => s.date === date && legsKeyOf(s.journey) === legsKeyOf(j));
export function saveTrip(dest, j, date) {
  if (isSaved(j, date)) return;
  const journey = { ...j, liveDep: [], liveArr: [] };
  const list = [...store.saved, { id: Date.now(), date, dest, journey }]
    .sort((a, b) => a.date.localeCompare(b.date) || a.journey.legs[0].dep - b.journey.legs[0].dep);
  update({ saved: list });
}
export function removeSaved(id) {
  update({ saved: store.saved.filter(s => s.id !== id), guiding: store.guiding?.id === id ? null : store.guiding });
}
