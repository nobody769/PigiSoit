import { html } from '../html.js';
import { useState, useMemo } from 'preact/hooks';
import { store, open } from '../store.js';
import { modeColor } from '../util.js';
import { Bar } from './common.js';

export function LineScreen({ gid }) {
  const tt = store.tt;
  const r = tt.routeByGid.get(gid);
  const dirs = useMemo(() => r ? tt.lineDirections(r.id) : [], [gid]);
  const [sel, setSel] = useState(0);
  if (!r) return html`<${Bar} title="?" onBack=${true} />`;
  const d = dirs[sel];
  return html`<div class="screen">
    <${Bar} title=${`${r.short}  ${r.long}`} onBack=${true} />
    ${dirs.length > 1 && html`<div class="segment">${dirs.map((x, i) => html`<button class=${i === sel ? 'on' : ''} onClick=${() => setSel(i)}>→ ${x.headsign}</button>`)}</div>`}
    <div class="scroll list">
      ${d && d.stops.map(id => { const s = tt.stops[id]; return html`<div class="row" onClick=${() => open({ type: 'stop', gid: s.gid })}>
        <span class="dot big" style=${`background:${modeColor(r.mode)}`}></span><span class="big">${s.name}</span></div>`; })}
    </div>
  </div>`;
}
