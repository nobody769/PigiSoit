import { html } from '../html.js';
import { t } from '../i18n.js';
import { store, update } from '../store.js';
import { Bar } from './common.js';
import { reloadData } from '../main.js';

export function SettingsScreen() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return html`<div class="screen">
    <${Bar} title=${t('settings')} onBack=${true} />
    <div class="scroll pad">
      <h3>${t('language')}</h3>
      ${[['et', 'Eesti'], ['en', 'English']].map(([k, l]) => html`<label class="radio"><input type="radio" name="lang" checked=${store.lang === k}
        onChange=${() => { update({ lang: k }); document.documentElement.lang = k; }} /> ${l}</label>`)}
      <h3>${t('walk_speed', store.walkKmh.toFixed(1))}</h3>
      <input type="range" min="3" max="9" step="0.5" value=${store.walkKmh} onInput=${e => update({ walkKmh: +e.target.value })} />
      <div class="small muted">${t('walk_speed_hint')}</div>
      <h3>${t('install')}</h3>
      <div class="small">${ios ? t('install_ios') : t('install_android')}</div>
      <h3>${t('data_from', new Date(store.tt.built).toLocaleDateString(store.lang === 'en' ? 'en-GB' : 'et-EE'))}</h3>
      <button class="btn secondary" onClick=${reloadData}>${t('update_now')}</button>
    </div>
  </div>`;
}
