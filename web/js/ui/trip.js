import { html } from '../html.js';
import { useMemo, useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n.js';
import { store, open } from '../store.js';
import { clock, today, modeColor, nowSec } from '../util.js';
import { Bar, Note, useNow } from './common.js';

/** One vehicle's trip: every stop with its time (timetable + current delay); passed stops grey. */
export function TripScreen({ stopGid, line, mode, dest, sched, delay }) {
  const tt = store.tt;
  const from = tt.stopByGid.get(stopGid);
  const trip = useMemo(() => from ? tt.tripStops(from.id, line, sched, today()) : null, [stopGid, line, sched]);
  const now = useNow();
  const ref = useRef();
  useEffect(() => {
    if (!trip || !ref.current) return;
    const next = trip.stops.findIndex(x => x.sec + delay >= nowSec());
    const el = ref.current.children[Math.max(0, next - 1) + 1];
    el?.scrollIntoView({ block: 'start' });
  }, [trip]);
  return html`<div class="screen">
    <${Bar} title=${`${line} → ${dest}`} onBack=${true} />
    ${!trip ? html`<${Note}>${t('trip_unknown')}<//>` : html`<div class="scroll list" ref=${ref}>
      <div class="banner">${t('trip_note')}</div>
      ${trip.stops.map(x => {
        const tm = x.sec + delay, passed = tm < now, mine = x.stop.gid === stopGid;
        return html`<div class=${'row' + (passed ? ' passed' : '')} onClick=${() => open({ type: 'stop', gid: x.stop.gid })}>
          <span class=${'time' + (mine ? ' b' : '')}>${clock(tm)}</span>
          <span class="dot" style=${`width:${mine ? 16 : 12}px;height:${mine ? 16 : 12}px;background:${passed ? 'var(--line)' : modeColor(mode)}`}></span>
          <span class=${'grow big' + (mine ? ' b' : '')}>${x.stop.name}</span>
          ${!passed && tm - now < 3600 && html`<span class="muted">${Math.floor((tm - now) / 60)} min</span>`}
        </div>`;
      })}
    </div>`}
  </div>`;
}
