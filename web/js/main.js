import { render } from 'preact';
import { html } from './html.js';
import { store, update } from './store.js';
import { Timetable } from './data.js';
import { fetchNotices } from './live.js';
import { App } from './ui/app.js';

/** Loads the timetable (from the offline copy when there is one). */
export async function loadData(fresh = false) {
  update({ error: null });
  try {
    const r = await fetch('data/tt.json', fresh ? { cache: 'reload' } : {});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    update({ tt: new Timetable(await r.json()) });
    refreshNotices();
  } catch (e) {
    update({ error: String(e.message || e) });
  }
}
export async function reloadData() {
  try { const c = await caches.open('tsa-data'); await c.delete('data/tt.json'); } catch { /* no cache */ }
  update({ tt: null });
  loadData(true);
}

let noticesAt = 0;
export async function refreshNotices(force = false) {
  if (!force && Date.now() - noticesAt < 30 * 60000) return;
  noticesAt = Date.now();
  try { update({ notices: await fetchNotices(store.lang === 'en') }); } catch { noticesAt = 0; }
}

document.documentElement.lang = store.lang;
render(html`<${App} />`, document.getElementById('app'));
loadData();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
