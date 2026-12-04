// In-app trip guidance (screen kept on), "time to leave" calendar reminder.
import { useEffect } from 'preact/hooks';
import { store, update } from './store.js';
import { t } from './i18n.js';
import { clock, distM, metres, nowSec, today, daysBetween } from './util.js';
import { walkStartSec, walkEndSec, leaveAt } from './planner.js';

export const relNow = trip => nowSec() + daysBetween(trip.date, today()) * 86400;

let audio = null, wake = null;
async function keepAwake() {
  try { if (navigator.wakeLock && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); } catch { wake = null; }
}
document.addEventListener('visibilitychange', () => { if (store.guiding && document.visibilityState === 'visible') keepAwake(); });

/** Starts guidance for a saved trip (call from a tap: asks for notifications, unlocks sound). */
export async function startGuide(trip) {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); await audio.resume(); } catch { audio = null; }
  try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch { /* not supported */ }
  const legs = trip.journey.legs, now = relNow(trip);
  let step = legs.findIndex(l => l.arr + 60 > now);
  if (step < 0) step = legs.length;
  update({ guiding: { id: trip.id, step, alerted: legs.map((_, i) => i < step), alertAt: legs.map(() => 0) }, guideAlert: null });
  keepAwake();
}
export function stopGuide() {
  update({ guiding: null, guideAlert: null });
  try { wake?.release(); } catch { /* already released */ }
  wake = null;
}

function beep() {
  if (!audio) return;
  try {
    for (let k = 0; k < 3; k++) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      const at = audio.currentTime + k * 0.35;
      g.gain.setValueAtTime(0.25, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      o.start(at); o.stop(at + 0.26);
    }
  } catch { /* sound blocked */ }
}

async function notify(title, body) {
  update({ guideAlert: { title, body } });
  try { navigator.vibrate?.([400, 200, 400, 200, 600]); } catch { /* not supported */ }
  beep();
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification(title, { body, tag: 'guide', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', vibrate: [400, 200, 400] });
      else new Notification(title, { body });
    }
  } catch { /* not allowed */ }
}

function alertText(trip, i) {
  const legs = trip.journey.legs, l = legs[i], next = legs[i + 1];
  if (!next) return t('alert_end', metres(trip.journey.walkEnd, !!trip.journey.walkEndGeom));
  let s = t('alert_change', next.line, next.headsign, clock(next.dep), Math.floor((next.dep - l.arr) / 60));
  if (next.from !== l.to) s += ' ' + t('alert_walk', next.from);
  if (next.dep - l.arr < 240) s += ' ' + t('alert_tight');
  return s;
}

/** Runs while guidance is on: alert near the stop where you get off (GPS), else 1 min before by the clock. */
export function useGuideEngine() {
  const g = store.guiding;
  useEffect(() => {
    if (!g) return;
    const tick = () => {
      const cur = store.guiding;
      if (!cur) return;
      const trip = store.saved.find(s => s.id === cur.id);
      if (!trip) { stopGuide(); return; }
      const legs = trip.journey.legs, now = relNow(trip);
      if (now > trip.journey.arrive + 3600) { stopGuide(); return; }
      let { step } = cur;
      const alerted = [...cur.alerted], alertAt = [...cur.alertAt];
      if (step < legs.length) {
        const l = legs[step];
        const loc = store.loc?.live ? store.loc : null;
        const stop = store.tt.stopByGid.get(l.toGid);
        const dist = loc && stop ? distM(loc.lat, loc.lon, stop.lat, stop.lon) : null;
        if (!alerted[step]) {
          if ((dist !== null && dist < 450 && now >= l.dep - 60) || (dist === null && now >= l.arr - 60)) {
            alerted[step] = true; alertAt[step] = now;
            notify(t('alert_title', l.to), alertText(trip, step));
          }
        } else {
          const next = legs[step + 1];
          if ((dist !== null && dist < 40) || now - alertAt[step] >= 180 || (next && now >= next.dep - 30)) step++;
        }
      } else if (now > trip.journey.arrive + 300) { stopGuide(); return; }
      if (step !== cur.step || alerted.join() !== cur.alerted.join()) update({ guiding: { ...cur, step, alerted, alertAt } });
    };
    tick();
    const id = setInterval(tick, 5000);
    return () => clearInterval(id);
  }, [g?.id, store.loc?.lat, store.loc?.lon]);
}

// ---- calendar reminder (.ics with an alarm 5 min before you must leave)
function tallinnToUtc(date, sec) {
  const [y, m, d] = date.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d) + sec * 1000 - 2 * 3600000;
  for (let k = 0; k < 2; k++) {
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess))) p[x.type] = x.value;
    const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    guess += (Date.UTC(y, m - 1, d) + sec * 1000) - local;
  }
  return new Date(guess);
}
const icsTime = dt => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const esc = s => String(s).replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
export function calendarFile(trip) {
  const j = trip.journey, l = j.legs[0];
  const start = tallinnToUtc(trip.date, leaveAt(j)), end = tallinnToUtc(trip.date, j.arrive);
  const title = `${t('leave_home_at', clock(leaveAt(j)))} → ${trip.dest.label}`;
  const desc = j.legs.map(x => `${x.line} ${clock(x.dep)} ${x.from} → ${clock(x.arr)} ${x.to}`).join('\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tallinna soiduajad//EN', 'BEGIN:VEVENT',
    `UID:${trip.id}@tallinna-soiduajad`, `DTSTAMP:${icsTime(new Date())}`, `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(desc)}`, `LOCATION:${esc(l.from)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT5M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
}
export { walkStartSec, walkEndSec };
