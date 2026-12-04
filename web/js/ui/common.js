import { html } from '../html.js';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { store, back, open } from '../store.js';
import { clock, modeColor, nowSec, today, LIVE_GREEN } from '../util.js';
import { liveDepartures } from '../live.js';

export function Bar({ title, onBack, children }) {
  return html`<header class="bar">
    ${onBack && html`<button class="icon" onClick=${onBack === true ? back : onBack} aria-label=${t('back')}>
      <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg></button>`}
    <h1>${title}</h1>
    <div class="bar-actions">${children}</div>
  </header>`;
}

export const Icon = {
  star: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>`,
  search: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M15.5 14h-.79l-.28-.27A6.5 6.5 0 1 0 9.5 16a6.47 6.47 0 0 0 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`,
  route: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"/></svg>`,
  list: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/></svg>`,
  place: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`,
  gear: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.61l-1.92-3.32a.5.5 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.48.48 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/></svg>`,
  bell: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>`,
  trash: html`<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>`,
  warn: html`<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>`,
  change: html`<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>`,
  pin: html`<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.94 3A8.99 8.99 0 0 0 13 3.06V1h-2v2.06A8.99 8.99 0 0 0 3.06 11H1v2h2.06A8.99 8.99 0 0 0 11 20.94V23h2v-2.06A8.99 8.99 0 0 0 20.94 13H23v-2h-2.06z"/></svg>`,
  clear: html`<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`,
};

export function LineBadge({ short, mode, round, color }) {
  const bg = color || modeColor(mode);
  return html`<span class=${round ? 'badge round' + (String(short).length > 2 ? ' small' : '') : 'badge'} style=${`background:${bg}`}>${short}</span>`;
}
export function LineBadges({ lines }) {
  return html`<div class="badges">${lines.map(l => html`<${LineBadge} short=${l.short} mode=${l.mode} />`)}</div>`;
}
export const Note = ({ children }) => html`<p class="note">${children}</p>`;

/** Ticks every 10 s so countdowns move without asking the server again. */
export function useNow() {
  const [n, setN] = useState(nowSec());
  useEffect(() => { const id = setInterval(() => setN(nowSec()), 10000); return () => clearInterval(id); }, []);
  return n;
}

/** Runs [fn] now and every [ms] while the page is visible. */
export function usePoll(fn, ms, deps) {
  useEffect(() => {
    let timer = null, alive = true;
    const run = async () => { if (!alive) return; if (document.visibilityState === 'visible') await fn(); if (alive) timer = setTimeout(run, ms); };
    const vis = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); run(); } };
    run();
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', vis); };
  }, deps);
}

/** Live departures every 20 s, with the stored timetable as fallback. */
export function useDepartures(stop) {
  const [state, setState] = useState({ list: [], loading: true, live: false });
  usePoll(async () => {
    if (!stop) return;
    let live = null;
    if (stop.siri) { try { live = await liveDepartures(stop.siri); } catch { live = null; } }
    if (live && live.length) setState({ list: live, loading: false, live: true });
    else setState({ list: store.tt.scheduled(stop.id, today(), nowSec()), loading: false, live: false });
  }, 20000, [stop?.gid]);
  return state;
}

export function countdown(left) {
  if (left < 45) return t('now');
  if (left < 3600) return `${Math.floor(left / 60)} min`;
  return `${Math.floor(left / 3600)} h ${String(Math.floor(left % 3600 / 60)).padStart(2, '0')} min`;
}

export function DepartureRow({ d, now, onClick }) {
  return html`<div class="dep" onClick=${onClick}>
    <${LineBadge} short=${d.line} mode=${d.mode} round />
    <span class="dep-dest">${d.dest}</span>
    ${d.live && html`<span class="dot" style=${`background:${LIVE_GREEN}`}></span>`}
    <span class="dep-time">${countdown(d.sec - now)} · ${clock(d.sec)}</span>
  </div>`;
}

/** Opens the trip of a departure: where the vehicle has been and where it goes. */
export const openTrip = (stop, d) => open({ type: 'trip', stopGid: stop.gid, line: d.line, mode: d.mode, dest: d.dest, sched: d.sched, delay: d.sec - d.sched });

export function StopDepartures({ stop, header }) {
  const st = useDepartures(stop);
  const now = useNow();
  const up = st.list.filter(d => d.sec - now > -30);
  return html`<div class="scroll">
    ${header && html`<div class="stop-head"><h2>${stop.name}</h2>${stop.dir && html`<div class="muted">→ ${stop.dir}</div>`}</div>`}
    ${!st.loading && !st.live && html`<div class="banner">${t('scheduled_only')}</div>`}
    ${!st.loading && !up.length && html`<${Note}>${t('no_departures')}<//>`}
    ${up.map(d => html`<${DepartureRow} d=${d} now=${now} onClick=${() => openTrip(stop, d)} />`)}
  </div>`;
}

/** Recent TLT notices (last 14 days) that seem to mention one of the lines. */
export function noticesFor(lines) {
  const cutoff = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const norm = x => String(x).replace(/^T/, '');
  return store.notices.filter(n => n.date >= cutoff && lines.some(l => n.lines.some(x => norm(x) === norm(l))));
}
