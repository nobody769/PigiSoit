import { html } from '../html.js';
import { useState, useRef } from 'preact/hooks';
import { t } from '../i18n.js';
import { store, open } from '../store.js';
import { useLocation } from '../geo.js';
import { metres } from '../util.js';
import { StopDepartures, useDepartures, useNow, DepartureRow, openTrip, Note } from './common.js';

/** Lemmikud: page 1 = two nearest stops, then one page per favourite stop (swipe sideways). */
export function FavouritesTab() {
  const tt = store.tt;
  const favs = store.favs.map(g => tt.stopByGid.get(g)).filter(Boolean);
  const [page, setPage] = useState(0);
  const ref = useRef();
  const onScroll = e => setPage(Math.round(e.target.scrollLeft / e.target.clientWidth));
  return html`<div class="pages-wrap">
    <div class="pages" ref=${ref} onScroll=${onScroll}>
      <section class="page"><${Nearby} /></section>
      ${favs.map(s => html`<section class="page" key=${s.gid}>${Math.abs(page - 1 - favs.indexOf(s)) <= 1 ? html`<${StopDepartures} stop=${s} header />` : null}</section>`)}
    </div>
    ${favs.length > 0 && html`<div class="dots">${[null, ...favs].map((_, i) => html`<span class=${i === page ? 'on' : ''}></span>`)}</div>`}
    ${!favs.length && html`<${Note}>${t('no_favs')}<//>`}
  </div>`;
}

function Nearby() {
  useLocation(true);
  const tt = store.tt, loc = store.loc;
  const near = loc ? tt.nearest(loc.lat, loc.lon, 2) : [];
  return html`<div class="scroll">
    <div class="section-title">${t('nearby')}</div>
    ${loc && !loc.live && html`<div class="muted small pad-x">${t('last_known')}</div>`}
    ${!loc && html`<${Note}>${store.locDenied ? t('location_denied') : t('locating')}<//>`}
    ${near.map(([s, m]) => html`<${NearStop} key=${s.gid} stop=${s} m=${m} />`)}
  </div>`;
}

function NearStop({ stop, m }) {
  const st = useDepartures(stop);
  const now = useNow();
  const next = st.list.filter(d => d.sec - now > -30).slice(0, 3);
  return html`<div class="near">
    <div class="near-head" onClick=${() => open({ type: 'stop', gid: stop.gid })}>
      <div><h2>${stop.name}</h2>${stop.dir && html`<div class="muted">→ ${stop.dir}</div>`}</div>
      <span class="muted">${metres(m)}</span>
    </div>
    ${next.map(d => html`<${DepartureRow} d=${d} now=${now} onClick=${() => openTrip(stop, d)} />`)}
    ${!st.loading && !next.length && html`<${Note}>${t('no_departures')}<//>`}
  </div>`;
}
