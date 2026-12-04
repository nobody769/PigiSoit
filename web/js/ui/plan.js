import { html } from '../html.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { store, updatePlan, update, open, addPlace, removePlace, addRecent, saveTrip, isSaved } from '../store.js';
import { useLocation } from '../geo.js';
import { clock, metres, nowSec, today, addDays, daysBetween, distM, legColor, LIVE_GREEN, WARN, RED } from '../util.js';
import { geocode, walkRoute } from '../live.js';
import { plan, settings, depAt, arrAt, hasLive, arriveAt, leaveAt, walkSec, walkSecRoad, changeWalkSec, spareLevel } from '../planner.js';
import { LineBadge, Note, Icon, useNow, countdown, noticesFor } from './common.js';

/** A clock time earlier than now (minus a few minutes) means tomorrow. */
const planDate = (mode, sec) => (mode !== 'now' && sec < nowSec() - 300) ? addDays(today(), 1) : today();
const toInput = sec => sec < 0 ? '' : clock(sec);
const fromInput = v => { const [h, m] = v.split(':').map(Number); return h * 3600 + m * 60; };

function useLongPress(onLong, onTap) {
  const timer = useRef(null), fired = useRef(false);
  return {
    onPointerDown: () => { fired.current = false; timer.current = setTimeout(() => { fired.current = true; onLong(); }, 600); },
    onPointerUp: () => { clearTimeout(timer.current); if (!fired.current) onTap(); },
    onPointerLeave: () => clearTimeout(timer.current),
    onContextMenu: e => e.preventDefault(),
  };
}

function Chip({ p, onChoose }) {
  const press = useLongPress(() => { if (confirm(`${t('delete')}: ${p.label}?`)) removePlace(p); }, () => onChoose(p));
  return html`<button class="chip on" ...${press}>${p.label}</button>`;
}

export function PlannerTab() {
  const st = store.plan, tt = store.tt;
  useLocation(true);
  const loc = store.loc;
  const typed = st.editingFrom ? st.fromQuery : st.query;

  // Suggestions for the field being typed in: saved places and stops at once, addresses after a pause.
  useEffect(() => {
    const chosen = st.editingFrom ? st.from : st.dest;
    if (chosen && chosen.label === typed) { if (st.places.length) updatePlan({ places: [] }); return; }
    if (chosen) updatePlan(st.editingFrom ? { from: null } : { dest: null, result: null });
    const q = typed.trim().toLowerCase();
    if (q.length < 2) { updatePlan({ places: [] }); return; }
    const mine = store.places.filter(p => p.label.toLowerCase().includes(q));
    const seen = new Set();
    const stops = tt.stopsSorted.filter(s => s.nameLower.includes(q) && !seen.has(s.name) && seen.add(s.name)).slice(0, 3)
      .map(s => ({ label: s.name, sub: t('stop_word'), lat: s.lat, lon: s.lon }));
    updatePlan({ places: [...mine, ...stops] });
    if (q.length < 3) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try { const g = await geocode(q); if (alive) updatePlan({ places: [...mine, ...stops, ...g] }); } catch { /* offline */ }
    }, 450);
    return () => { alive = false; clearTimeout(timer); };
  }, [typed, st.editingFrom]);

  const choose = p => {
    if (st.editingFrom) updatePlan({ from: p, fromQuery: p.label, places: [], editingFrom: false });
    else { updatePlan({ dest: p, query: p.label, places: [], editingFrom: false }); addRecent(p); }
    document.activeElement?.blur();
  };

  // Plan when there is a destination; in "now" mode refresh once a minute.
  const haveStart = !!(st.from || loc);
  const locKey = loc ? `${loc.lat.toFixed(3)},${loc.lon.toFixed(3)}` : '';
  useEffect(() => {
    if (!st.dest || !haveStart) return;
    settings.walkKmh = store.walkKmh;
    let alive = true, timer = null;
    const run = async () => {
      updatePlan({ loading: true });
      const sec = st.mode === 'now' ? nowSec() : st.timeSec;
      const date = planDate(st.mode, sec);
      const res = await plan(tt, { from: store.plan.from, dest: store.plan.dest, mode: st.mode, date, sec }, { loc: store.loc, safe: store.safe });
      if (!alive) return;
      updatePlan({ result: res, loading: false });
      if (st.mode === 'now') timer = setTimeout(run, 60000);
    };
    run();
    return () => { alive = false; clearTimeout(timer); };
  }, [st.dest, st.from, haveStart, store.safe, store.walkKmh, st.mode, st.timeSec, st.from ? '' : locKey]);

  const setMode = m => {
    if (m === 'now') updatePlan({ mode: m });
    else updatePlan({ mode: m, timeSec: st.timeSec >= 0 ? st.timeSec : (Math.floor(nowSec() / 300) + 3) * 300 });
  };
  const result = st.result;
  const showList = st.places.length > 0 || !st.dest;
  const list = st.places.length ? st.places : (!typed.trim() && !st.editingFrom ? store.recents : []);
  const d = st.dest;

  return html`<div class="col">
    <label class="field"><span class="field-icon">${Icon.pin}</span>
      <input placeholder=${t('from_here')} value=${st.fromQuery}
        onFocus=${() => updatePlan({ editingFrom: true })} onInput=${e => updatePlan({ fromQuery: e.target.value, editingFrom: true })} />
      ${st.fromQuery && html`<button class="icon small" onClick=${() => updatePlan({ fromQuery: '', from: null })}>${Icon.clear}</button>`}
    </label>
    <label class="field"><span class="field-icon">${Icon.search}</span>
      <input placeholder=${t('plan_hint')} value=${st.query}
        onFocus=${() => updatePlan({ editingFrom: false })} onInput=${e => updatePlan({ query: e.target.value, editingFrom: false })} />
      ${st.query && html`<button class="icon small" onClick=${() => updatePlan({ query: '', dest: null, result: null })}>${Icon.clear}</button>`}
    </label>
    ${(store.places.length > 0 || d) && html`<div class="chips">
      ${store.places.map(p => html`<${Chip} p=${p} onChoose=${choose} />`)}
      ${d && !store.places.some(p => p.lat === d.lat && p.lon === d.lon) && html`<button class="chip" onClick=${() => {
        const name = prompt(t('place_name'));
        if (name && name.trim()) addPlace({ ...d, label: name.trim(), sub: d.label });
      }}>+ ${t('place_save')}</button>`}
    </div>`}
    <div class="chips">
      ${[['now', 'time_now'], ['depart', 'time_depart'], ['arrive', 'time_arrive']].map(([m, k]) => html`
        <button class=${'chip' + (st.mode === m ? ' on' : '')} onClick=${() => setMode(m)}>${t(k)}</button>`)}
      ${st.mode !== 'now' && html`<input class="time-input" type="time" value=${toInput(st.timeSec)} onChange=${e => e.target.value && updatePlan({ timeSec: fromInput(e.target.value) })} />`}
      ${st.mode !== 'now' && planDate(st.mode, st.timeSec) !== today() && html`<span class="muted small">${t('tomorrow')}</span>`}
    </div>
    <label class="switch-row"><span>${t('safe_transfers')}</span>
      <input type="checkbox" class="switch" checked=${store.safe} onChange=${e => update({ safe: e.target.checked })} /></label>
    ${!haveStart && html`<${Note}>${store.locDenied ? t('location_denied') : t('plan_no_location')}<//>`}
    <div class="scroll">
      ${showList ? html`
        ${!st.places.length && list.length > 0 && html`<div class="section-title">${t('recent')}</div>`}
        ${list.map(p => html`<div class="row col-row" onClick=${() => choose(p)}><div class="big">${p.label}</div>${p.sub && html`<div class="muted">${p.sub}</div>`}</div>`)}
      ` : !haveStart ? null : (!result || (st.loading && !result.journeys.length)) ? html`<${Note}>${t('planning')}<//>` : html`<${Results} result=${result} />`}
    </div>
  </div>`;
}

function Results({ result }) {
  const st = store.plan;
  const now = useNow();
  const start = st.from || store.loc;
  const d = st.dest;
  const [walk, setWalk] = useState(null);
  const key = start && d ? [start.lat.toFixed(3), start.lon.toFixed(3), d.lat, d.lon].join() : '';
  useEffect(() => {
    setWalk(null);
    if (!start || !d) return;
    let alive = true;
    walkRoute(start, d).then(w => { if (alive) setWalk(w); });
    return () => { alive = false; };
  }, [key]);
  const straight = start && d ? distM(start.lat, start.lon, d.lat, d.lon) : 0;
  const dayShift = daysBetween(today(), result.date) * 86400;
  const best = result.journeys.length ? Math.min(...result.journeys.map(j => arriveAt(j) - leaveAt(j))) : null;
  return html`
    ${start && d && html`<${WalkCard} walk=${walk} straight=${straight} best=${best}
      base=${st.mode === 'now' ? now : st.timeSec} leave=${st.mode === 'arrive'}
      onClick=${() => open({ type: 'walk', from: { lat: start.lat, lon: start.lon }, to: d })} />`}
    ${!result.journeys.length && html`<${Note}>${t('no_route')}<//>`}
    ${result.journeys.map(j => html`<${JourneyCard} j=${j} now=${now - dayShift} tomorrow=${dayShift > 0}
      saved=${isSaved(j, result.date)} onSave=${() => saveTrip(d, j, result.date)}
      onView=${() => open({ type: 'route', dest: d, journey: j, date: result.date })} />`)}
    <${Note}>${t(result.date === today() ? 'plan_note_live' : 'plan_note')}<//>`;
}

function WalkCard({ walk, straight, best, base, leave, onClick }) {
  const m = walk ? walk.metres : Math.round(straight * 1.3);
  const sec = walk ? walkSecRoad(walk.metres) : walkSec(straight);
  const faster = best === null || sec <= best;
  const min = Math.max(1, Math.floor(sec / 60));
  return html`<div class="card walk" style=${faster ? `background:${LIVE_GREEN}26` : ''} onClick=${onClick}>
    <div class="row-flex"><b class="grow">${leave ? t('walk_option_leave', min, clock(base - sec)) : t('walk_option', min, clock(base + sec))}</b>
      ${faster && html`<b style=${`color:${LIVE_GREEN}`}>${t('walk_faster')}</b>`}</div>
    <div class="muted small">${t(walk ? 'walk_dist' : 'walk_dist_est', metres(m, !!walk), store.walkKmh.toFixed(1))} · ${t('walk_show_map')}</div>
  </div>`;
}

export function JourneyCard({ j, now, tomorrow, saved, onSave, onView }) {
  const dep = depAt(j, 0);
  const notes = noticesFor(j.legs.map(l => l.line)).slice(0, 2);
  return html`<div class="card">
    <div class="row-flex"><b class="grow big">${t('leaves')} ${tomorrow ? t('tomorrow') : countdown(dep - now)} · ${clock(dep)}</b>
      <span class="muted">${t('arrives', clock(arriveAt(j)))}</span></div>
    <div class="leave">${t('leave_home_at', clock(leaveAt(j)))}</div>
    ${notes.map(n => html`<div class="notice-line" style=${`color:${WARN}`}>ⓘ ${n.title}</div>`)}
    <${JourneySteps} j=${j} current=${-1} />
    <div class="card-actions">
      <button class="text-btn" onClick=${onView}>${t('view')}</button>
      <button class="text-btn" disabled=${saved} onClick=${onSave}>${saved ? '✓ ' + t('saved_done') : '+ ' + t('save')}</button>
    </div>
  </div>`;
}

const walkMin = (road, m) => Math.max(1, Math.ceil((road ? walkSecRoad(m) : walkSec(m)) / 60));

/** Walk → ride → change → ride → walk; changes coloured by the time left over. */
export function JourneySteps({ j, current }) {
  return html`<div class="steps">
    <div class="muted small">${t('walk_to', metres(j.walkStart, !!j.walkStartGeom), j.legs[0].from, walkMin(!!j.walkStartGeom, j.walkStart))}</div>
    ${j.legs.map((leg, i) => html`
      ${i > 0 && html`<${TransferRow} j=${j} i=${i} />`}
      <div class=${'leg' + (i === current ? ' current' : '')} onClick=${() => open({ type: 'stop', gid: leg.fromGid })}>
        <${LineBadge} short=${leg.line} mode=${leg.mode} round color=${legColor(i)} />
        <div class="grow">
          <div class="b">${clock(leg.dep)}  ${leg.from} <${LiveMark} known=${hasLive(j, i)} delay=${depAt(j, i) - leg.dep} /></div>
          <div>${clock(leg.arr)}  ${leg.to}</div>
          ${leg.headsign && html`<div class="muted small">→ ${leg.headsign}</div>`}
        </div>
      </div>`)}
    <div class="muted small">${t('walk_end', metres(j.walkEnd, !!j.walkEndGeom), walkMin(!!j.walkEndGeom, j.walkEnd))}</div>
  </div>`;
}

function LiveMark({ known, delay }) {
  if (!known) return null;
  const min = Math.round(delay / 60);
  if (min >= 1) return html`<span class="b" style=${`color:${RED}`}> +${min} min</span>`;
  if (min <= -1) return html`<span class="b" style=${`color:${WARN}`}> ${min} min</span>`;
  return html`<span class="dot" style=${`background:${LIVE_GREEN}`}></span>`;
}

function TransferRow({ j, i }) {
  const prev = j.legs[i - 1], next = j.legs[i];
  const gap = depAt(j, i) - arrAt(j, i - 1);
  const walk = changeWalkSec(j, i, store.tt);
  const level = spareLevel(gap - walk);
  const color = level === 0 ? RED : level === 1 ? WARN : 'var(--muted)';
  const parts = [t(level === 0 ? 'transfer_tight' : 'transfer', Math.floor(gap / 60))];
  if (prev.toGid !== next.fromGid) parts.push(t('transfer_walk', Math.max(1, Math.ceil(walk / 60)), next.from));
  return html`<div class="transfer" style=${`color:${color};font-weight:${level < 2 ? 700 : 400}`}>${level < 2 ? Icon.warn : Icon.change} ${parts.join(' · ')}</div>`;
}
