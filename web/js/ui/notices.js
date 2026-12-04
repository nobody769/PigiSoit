import { html } from '../html.js';
import { useEffect } from 'preact/hooks';
import { t } from '../i18n.js';
import { store } from '../store.js';
import { WARN } from '../util.js';
import { Bar, Note } from './common.js';
import { refreshNotices } from '../main.js';

export function NoticesScreen() {
  useEffect(() => { refreshNotices(true); }, []);
  return html`<div class="screen">
    <${Bar} title=${t('notices')} onBack=${true} />
    <div class="scroll list">
      <${Note}>${t('notices_hint')}<//>
      ${!store.notices.length && html`<${Note}>${t('notices_none')}<//>`}
      ${store.notices.map(n => html`<a class="row col-row" href=${n.link} target="_blank" rel="noopener">
        <div class="muted small">${n.date}</div><b>${n.title}</b>
        ${n.lines.length > 0 && html`<div class="small" style=${`color:${WARN}`}>${t('notices_lines', [...n.lines].sort().join(', '))}</div>`}
        ${n.text && html`<div class="small clamp">${n.text}</div>`}
      </a>`)}
    </div>
  </div>`;
}
