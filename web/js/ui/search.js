import { html } from '../html.js';
import { t } from '../i18n.js';
import { store, update, open } from '../store.js';
import { LineBadge, LineBadges, Icon } from './common.js';

/** Otsi: stops and lines, filtered as you type (all in memory). */
export function SearchTab() {
  const tt = store.tt, s = store.search;
  const q = s.query.trim().toLowerCase();
  const stops = q ? tt.stopsSorted.filter(x => x.nameLower.includes(q)) : tt.stopsSorted;
  const routes = q ? tt.routesSorted.filter(r => r.short.toLowerCase().startsWith(q) || r.long.toLowerCase().includes(q)) : tt.routesSorted;
  const set = p => update({ search: { ...s, ...p } });
  return html`<div class="col">
    <label class="field"><span class="field-icon">${Icon.search}</span>
      <input type="search" placeholder=${t('search_hint')} value=${s.query} onInput=${e => set({ query: e.target.value })} /></label>
    <div class="segment">
      <button class=${!s.lines ? 'on' : ''} onClick=${() => set({ lines: false })}>${t('stops')}</button>
      <button class=${s.lines ? 'on' : ''} onClick=${() => set({ lines: true })}>${t('lines')}</button>
    </div>
    <div class="scroll list">
      ${s.lines
        ? routes.map(r => html`<div class="row" key=${r.gid} onClick=${() => open({ type: 'line', gid: r.gid })}>
            <${LineBadge} short=${r.short} mode=${r.mode} round /><span class="grow">${r.long}</span></div>`)
        : stops.slice(0, 300).map(x => html`<div class="row col-row" key=${x.gid} onClick=${() => open({ type: 'stop', gid: x.gid })}>
            <div class="big">${x.name}</div>${x.dir && html`<div class="muted">→ ${x.dir}</div>`}<${LineBadges} lines=${x.lines} /></div>`)}
    </div>
  </div>`;
}
