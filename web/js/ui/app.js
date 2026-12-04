import { html } from '../html.js';
import { t } from '../i18n.js';
import { useStore, update, open } from '../store.js';
import { settings } from '../planner.js';
import { useGuideEngine } from '../guide.js';
import { loadData } from '../main.js';
import { Bar, Icon } from './common.js';
import { FavouritesTab } from './favs.js';
import { SearchTab } from './search.js';
import { PlannerTab } from './plan.js';
import { SavedTab, SavedTripScreen, RouteScreen } from './saved.js';
import { MapTab } from './maptab.js';
import { StopScreen } from './stop.js';
import { LineScreen } from './line.js';
import { TripScreen } from './trip.js';
import { WalkScreen } from './walk.js';
import { SettingsScreen } from './settings.js';
import { NoticesScreen } from './notices.js';

const SCREENS = {
  stop: StopScreen, line: LineScreen, trip: TripScreen, walk: WalkScreen, saved: SavedTripScreen,
  route: RouteScreen, settings: SettingsScreen, notices: NoticesScreen,
};
const TABS = [
  ['tab_fav', Icon.star, FavouritesTab], ['tab_search', Icon.search, SearchTab], ['tab_plan', Icon.route, PlannerTab],
  ['tab_saved', Icon.list, SavedTab], ['tab_map', Icon.place, MapTab],
];

export function App() {
  const s = useStore();
  settings.walkKmh = s.walkKmh;
  useGuideEngine();
  if (!s.tt) {
    return html`<div class="center">
      ${s.error ? html`<p>${t('load_failed')}</p><p class="muted small">${s.error}</p><button class="btn" onClick=${() => loadData()}>${t('retry')}</button>`
        : html`<h3>${t('loading')}</h3><div class="spinner"></div><p class="muted small">${t('loading_hint')}</p>`}
    </div>`;
  }
  const top = s.stack[s.stack.length - 1];
  const Tab = TABS[s.tab][2];
  return html`
    ${top ? html`<${SCREENS[top.type]} ...${top} key=${s.stack.length} />` : html`<div class="screen">
      <${Bar} title=${s.tab === 0 ? t('app_name') : t(TABS[s.tab][0])}>
        ${s.tab === 0 && html`
          <button class="icon" onClick=${() => open({ type: 'notices' })} aria-label=${t('notices')}>${Icon.bell}</button>
          <button class="icon" onClick=${() => open({ type: 'settings' })} aria-label=${t('settings')}>${Icon.gear}</button>`}
      <//>
      <main class="tab"><${Tab} /></main>
      <nav class="tabs">${TABS.map(([k, icon], i) => html`
        <button class=${i === s.tab ? 'on' : ''} onClick=${() => update({ tab: i })}><span class="pill">${icon}</span><span>${t(k)}</span></button>`)}
      </nav>
    </div>`}
    ${s.guideAlert && html`<div class="alert" onClick=${() => update({ guideAlert: null })}>
      <b>${s.guideAlert.title}</b><div>${s.guideAlert.body}</div></div>`}`;
}
