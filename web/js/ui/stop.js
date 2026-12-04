import { html } from '../html.js';
import { t } from '../i18n.js';
import { store, toggleFav, open } from '../store.js';
import { Bar, LineBadges, StopDepartures, Icon, noticesFor } from './common.js';
import { WARN } from '../util.js';

export function StopScreen({ gid }) {
  const stop = store.tt.stopByGid.get(gid);
  if (!stop) return html`<${Bar} title="?" onBack=${true} />`;
  const fav = store.favs.includes(gid);
  const notes = noticesFor(stop.lines.map(l => l.short)).slice(0, 3);
  return html`<div class="screen">
    <${Bar} title=${stop.name} onBack=${true}>
      <button class="icon" style=${`color:${fav ? '#FFC83D' : 'rgba(255,255,255,.45)'}`} onClick=${() => toggleFav(gid)} aria-label=${t('favourite')}>${Icon.star}</button>
    <//>
    <div class="stop-info">
      ${stop.dir && html`<div class="muted">→ ${stop.dir}</div>`}
      <${LineBadges} lines=${stop.lines} />
      ${notes.map(n => html`<div class="notice-line" style=${`color:${WARN}`} onClick=${() => open({ type: 'notices' })}>⚠ ${n.title}</div>`)}
    </div>
    <${StopDepartures} stop=${stop} />
  </div>`;
}
