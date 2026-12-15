/* Swole Cat (formerly Gym Log) — a no-build PWA. All data lives in localStorage on each device. */
(() => {
'use strict';

// ---------------------------------------------------------------- utilities
const KEY = 'gymlog.v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = (o) => JSON.parse(JSON.stringify(o));
const toNum = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const pad = (n) => String(n).padStart(2, '0');
const localISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 14l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 10l6 6 6-6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.01"/></svg>',
};

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
function fmtSecs(v) {
  const s = toNum(v);
  if (s == null) return esc(v);
  return s >= 60 ? `${Math.floor(s / 60)}:${pad(Math.round(s % 60))}` : `${s}s`;
}
function fmtDur(ms) {
  if (!ms) return '';
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
}
function fmtDate(iso, long = false) {
  const d = new Date(iso);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (long || d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}
function shortDate(t) { return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
function relDays(iso) {
  const n = Math.round((dayStart(new Date()) - dayStart(new Date(iso))) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
const unit = () => db.settings.unit;
function fmtW(w) {
  if (w === '' || w == null) return '—';
  return toNum(w) != null && /^[\d.,\s]+$/.test(String(w)) ? `${w} ${unit()}` : esc(w);
}
const wMode = (v) => (v === '' || v == null || toNum(v) != null) && !/[a-z]/i.test(String(v ?? '')) ? 'decimal' : 'text';

/** "16 kg × 15 · 4 sets" or "16×15, 18×12" when sets differ. */
function summarize(sets, timed) {
  if (!sets.length) return '—';
  const rep = (r) => (timed ? fmtSecs(r) : esc(r));
  const same = sets.every((s) => s.w === sets[0].w && s.r === sets[0].r);
  if (same) {
    const w = sets[0].w === 'BW' || sets[0].w === '' ? '' : `${fmtW(sets[0].w)} × `;
    return `${w}${rep(sets[0].r)} · ${sets.length} set${sets.length > 1 ? 's' : ''}`;
  }
  return sets.map((s) => `${s.w === 'BW' ? 'BW' : esc(s.w)}×${rep(s.r)}`).join(', ');
}

// ---------------------------------------------------------------- storage
// Weekly targets + body goal. Calories/protein are reminders only (not tracked).
const GOAL_DEFAULTS = { sessions: 3, pt: 2, jogMin: 180, kcal: 2150, protein: 100, scanDays: 30 };
function defaults() {
  const seed = window.SEED || { routine: [], sessions: [] };
  return {
    version: 1,
    plan: seed.plan || 1,
    settings: { name: '', unit: 'kg', defaultRest: 60, sound: true, vibrate: true, keepAwake: true, theme: 'auto' },
    goals: { ...GOAL_DEFAULTS },
    routine: clone(seed.routine),
    sessions: clone(seed.sessions),
    scans: [],
    moods: {},
    moodTags: [],
    treasures: [],
    active: null,
    rest: null,
  };
}
/** One-time switch to a newer training plan from seed.js; the old routine is kept so it can be restored. */
function migrate(d) {
  const seed = window.SEED || {};
  if (seed.plan && (d.plan || 1) < seed.plan) {
    if (d.routine && d.routine.length) d.prevRoutine = d.routine;
    d.routine = clone(seed.routine); d.plan = seed.plan; d.planNotice = true;
  }
  if (!Array.isArray(d.scans)) d.scans = [];
  if (!d.moods || typeof d.moods !== 'object' || Array.isArray(d.moods)) d.moods = {};
  if (!Array.isArray(d.moodTags)) d.moodTags = [];
  if (!Array.isArray(d.treasures)) d.treasures = [];
  d.moodTags = d.moodTags.map((x) => (typeof x === 'string' ? { t: x, g: 'day' } : x)).filter((x) => x && x.t);
  d.goals = { ...GOAL_DEFAULTS, ...(d.goals || {}) };
  if ((d.goalsV || 1) < 2) { d.goals.sessions = 3; d.goals.scanDays = 30; d.goalsV = 2; } // 3 lifting sessions/week, monthly scans
  // days are no longer split into PT / own — you say whether your PT was there when you finish
  if ((d.daysV || 1) < 2) {
    (d.routine || []).forEach((r) => { if (r.kind === 'pt' || r.kind === 'self') delete r.kind; r.name = String(r.name || '').replace(/^\s*(PT\s*\d*|Self)\s*:\s*/i, ''); });
    d.daysV = 2;
  }
  return d;
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw), base = defaults();
      return migrate({ ...base, ...d, plan: d.plan || 1, settings: { ...base.settings, ...(d.settings || {}) } });
    }
  } catch (e) { /* fall through to defaults */ }
  return defaults();
}
let saveWarned = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { if (!saveWarned) { toast('Could not save — browser storage is unavailable'); saveWarned = true; } }
}

let db = load();
save();
const ui = { tab: 'train', openDays: new Set(), progressEx: null, metric: null, editing: null, modalActs: {}, chart: null, histMode: 'list', bodyMetric: 'smm', moodMonth: 0 };
if (location.hash === '#mood') { ui.tab = 'mood'; history.replaceState(null, '', location.pathname + location.search); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------------------------------------------------------------- feedback
let actx = null;
function unlockAudio() {
  try {
    if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); }
    if (actx && actx.state === 'suspended') actx.resume();
  } catch (e) { /* ignore */ }
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });
function tone(freq, at, len = 0.16, vol = 0.35) {
  if (!db.settings.sound || !actx) return;
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at;
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + len + 0.02);
}
const blip = () => tone(660, 0, 0.09, 0.2);
function alarm() { tone(880, 0); tone(880, 0.22); tone(1320, 0.44, 0.35); buzz([180, 90, 180, 90, 300]); }
function buzz(p) { if (db.settings.vibrate && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* ignore */ } } }

let wakeLock = null;
async function acquireWakeLock() {
  if (!db.settings.keepAwake || !db.active || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
  catch (e) { wakeLock = null; }
}
function releaseWakeLock() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2400);
}

// ---------------------------------------------------------------- modal
function openModal(html, acts = {}) {
  ui.modalActs = acts;
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  m.hidden = false;
  const f = m.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 60);
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; ui.modalActs = {}; ui.editing = null; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
function confirmBox({ title, body = '', ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    openModal(`<h3>${esc(title)}</h3><div class="muted">${body}</div>
      <div class="actions"><button class="btn" data-act="m:no">Cancel</button>
      <button class="btn ${danger ? 'danger fill' : 'primary'}" data-act="m:yes">${esc(ok)}</button></div>`,
    { yes: () => { closeModal(); resolve(true); }, no: () => { closeModal(); resolve(false); } });
  });
}

// ---------------------------------------------------------------- domain helpers
const sortedSessions = () => [...db.sessions].sort((a, b) => (a.date < b.date ? 1 : -1));
const norm = (s) => String(s || '').trim().toLowerCase();
function lastEntry(name, excludeId) {
  for (const s of sortedSessions()) {
    if (s.id === excludeId) continue;
    const e = s.entries.find((x) => norm(x.name) === norm(name));
    if (e && e.sets.length) return { session: s, entry: e };
  }
  return null;
}
// ---- weekly goals: what kind of session was it, and how many jogging minutes?
const JOG_RE = /\b(jog|jogging|run|running|treadmill)\b/i;
const CARDIO_RE = /\b(jog|jogging|run|running|treadmill|walk|walking|hiit|cardio)\b/i;
const KINDS = { pt: 'With PT', self: 'On your own', class: 'Class', cardio: 'Cardio' };
const DAY_KINDS = { gym: 'Weights', cardio: 'Cardio' };
const isGym = (k) => k === 'pt' || k === 'self' || k === 'class';
/** Routine days are just 'gym' or 'cardio' — whether your PT was there is recorded on the session. */
function dayKind(d) {
  if (d.kind === 'cardio') return 'cardio';
  return d.exercises.length && d.exercises.every((x) => CARDIO_RE.test(x.name)) ? 'cardio' : 'gym';
}
function kindOf(s) {
  if (s.kind) return s.kind;
  const d = db.routine.find((x) => x.id === s.dayId);
  if (d && dayKind(d) === 'cardio') return 'cardio';
  return s.entries.length && s.entries.every((e) => CARDIO_RE.test(e.name)) ? 'cardio' : 'self';
}
function jogSecs(s) {
  return s.entries.filter((e) => JOG_RE.test(e.name)).reduce((t, e) => t + e.sets
    .filter((x) => x.done !== false).reduce((a, x) => a + (e.timed ? toNum(x.r) || 0 : 0), 0), 0);
}
const weekStartOf = (d) => dayStart(d) - ((d.getDay() + 6) % 7) * 864e5; // Monday 00:00
function weekStats(ws) {
  const we = ws + 7 * 864e5, r = { gym: 0, pt: 0, jogMin: 0, days: [], classes: 0 }; // gym = weight-lifting sessions (PT + own)
  db.sessions.forEach((s) => {
    const t = new Date(s.date).getTime(); if (t < ws || t >= we) return;
    const k = kindOf(s);
    if (k === 'pt' || k === 'self') { r.gym += 1; r.days.push(k); }
    if (k === 'class') r.classes += 1;
    if (k === 'pt') r.pt += 1;
    r.jogMin += jogSecs(s) / 60;
  });
  r.jogMin = Math.round(r.jogMin);
  return r;
}
/** Up next = the first gym day not done yet this week; once all are done, keep rotating. */
function nextDay() {
  const gym = db.routine.filter((d) => dayKind(d) !== 'cardio');
  const pool = gym.length ? gym : db.routine;
  if (!pool.length) return null;
  const ws = weekStartOf(new Date());
  const doneThisWeek = new Set(db.sessions.filter((s) => new Date(s.date).getTime() >= ws).map((s) => s.dayId));
  const open = pool.find((d) => !doneThisWeek.has(d.id));
  if (open) return open;
  const last = sortedSessions().find((s) => pool.some((d) => d.id === s.dayId));
  if (!last) return pool[0];
  return pool[(pool.findIndex((d) => d.id === last.dayId) + 1) % pool.length];
}
function lastDoneOf(dayId) { return sortedSessions().find((s) => s.dayId === dayId); }
function knownNames() {
  const set = new Map();
  db.routine.forEach((d) => d.exercises.forEach((x) => set.set(norm(x.name), x.name)));
  db.sessions.forEach((s) => s.entries.forEach((e) => { if (!set.has(norm(e.name))) set.set(norm(e.name), e.name); }));
  return [...set.values()];
}
function volumeOf(entries) {
  let v = 0;
  entries.forEach((e) => e.sets.forEach((s) => { if (s.done !== false && !e.timed) { const w = toNum(s.w), r = toNum(s.r); if (w != null && r != null) v += w * r; } }));
  return Math.round(v);
}
function entryFrom(ex) {
  const n = Math.max(1, parseInt(ex.sets, 10) || 1);
  return {
    id: uid(), exId: ex.id, name: ex.name, timed: !!ex.timed, rest: toNum(ex.rest) ?? db.settings.defaultRest, notes: ex.notes || '',
    sets: Array.from({ length: n }, () => ({ w: ex.weight ?? '', r: ex.reps ?? '', done: false })),
  };
}
const elapsed = (a) => { const now = Date.now(); return now - a.startedAt - a.pausedMs - (a.pausedAt ? now - a.pausedAt : 0); };

// ---------------------------------------------------------------- workout actions
function startWorkout(dayId) {
  if (db.active) { go('train'); return; }
  const day = db.routine.find((d) => d.id === dayId);
  db.active = {
    id: uid(), dayId: day ? day.id : null, dayName: day ? day.name : 'Workout', kind: day && dayKind(day) === 'cardio' ? 'cardio' : 'self',
    startedAt: Date.now(), pausedAt: null, pausedMs: 0, setTimer: null,
    entries: day ? day.exercises.map(entryFrom) : [],
  };
  save(); unlockAudio(); acquireWakeLock(); window.scrollTo(0, 0); go('train');
}
function startRest(sec, label) {
  if (!sec || sec <= 0) return;
  db.rest = { endsAt: Date.now() + sec * 1000, total: sec, label: label || 'Rest', fired: false };
  save(); renderRest();
}
function finishFlow() {
  const a = db.active;
  const done = a.entries.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length);
  const nSets = done.reduce((n, e) => n + e.sets.length, 0);
  const vol = volumeOf(done);
  const canUpdate = !!a.dayId && db.routine.some((d) => d.id === a.dayId);
  openModal(`
    <h3>Finish workout?</h3>
    <div class="muted">${esc(a.dayName)}</div>
    <div class="stats" style="margin-top:14px">
      <div class="stat"><div class="v num">${fmtClock(elapsed(a))}</div><div class="k">Duration</div></div>
      <div class="stat"><div class="v num">${nSets}</div><div class="k">Sets done</div></div>
      <div class="stat"><div class="v num">${vol ? vol.toLocaleString() : '—'}</div><div class="k">Volume ${vol ? unit() : ''}</div></div>
    </div>
    ${nSets ? '' : '<p class="muted small" style="margin-top:14px">No sets are checked off, so nothing will be saved to history.</p>'}
    ${nSets && a.kind !== 'cardio' ? (() => { const mi = memInfo(); return `<div class="card flush" style="margin-top:14px"><label class="setting">
      <div class="grow"><div>Did you train with your PT?</div><div class="small muted">Counts as a PT session${mi && mi.ptTotal ? ` · ${mi.ptLeft} left in your pack` : ''}</div></div>
      <span class="switch"><input type="checkbox" id="with-pt" ${a.kind === 'pt' ? 'checked' : ''}><span></span></span></label></div>`; })() : ''}
    ${canUpdate && nSets ? `<div class="card flush" style="margin-top:14px"><label class="setting">
      <div class="grow"><div>Update routine targets</div><div class="small muted">Use today's weight, reps and sets as next time's plan</div></div>
      <span class="switch"><input type="checkbox" id="upd-routine" checked><span></span></span></label></div>` : ''}
    <div class="actions"><button class="btn" data-act="m:cancel">Keep going</button>
      <button class="btn primary" data-act="m:finish">${nSets ? 'Save workout' : 'End workout'}</button></div>`,
  {
    cancel: closeModal,
    finish: () => {
      const upd = $('#upd-routine') && $('#upd-routine').checked;
      const before = questSnap();
      if ($('#with-pt')) a.kind = $('#with-pt').checked ? 'pt' : 'self';
      if (nSets) {
        db.sessions.push({
          id: a.id, dayId: a.dayId, dayName: a.dayName, kind: a.kind || 'self', date: localISO(new Date(a.startedAt)), duration: elapsed(a), ...(a.watch ? { watch: a.watch } : {}),
          entries: done.map((e) => ({ name: e.name, timed: e.timed, sets: e.sets.map((s) => ({ w: s.w, r: s.r, done: true })) })),
        });
        if (upd) updateRoutineFrom(a.dayId, done);
      }
      db.active = null; db.rest = null; save(); releaseWakeLock(); closeModal();
      if (!nSets) toast('Workout ended');
      // surprise first: it records this week's stars so the Train card doesn't celebrate the same thing twice
      if (nSets) surpriseAfterLog(before, a.kind === 'pt' ? 'pt' : a.kind === 'cardio' ? 'jog' : 'lift');
      go('train'); window.scrollTo(0, 0);
    },
  });
}
function updateRoutineFrom(dayId, entries) {
  const day = db.routine.find((d) => d.id === dayId); if (!day) return;
  entries.forEach((e) => {
    const last = e.sets[e.sets.length - 1];
    let ex = day.exercises.find((x) => x.id === e.exId) || day.exercises.find((x) => norm(x.name) === norm(e.name));
    if (!ex) { ex = { id: uid(), name: e.name, timed: e.timed, rest: e.rest, notes: '' }; day.exercises.push(ex); }
    // Never shrink the planned set count just because a session was cut short.
    ex.weight = last.w; ex.reps = last.r; ex.sets = Math.max(parseInt(ex.sets, 10) || 0, e.sets.length); ex.rest = e.rest;
  });
}
function completeSetTimer(withAlert) {
  const a = db.active, st = a && a.setTimer; if (!st) return;
  const e = a.entries[st.ei], s = e && e.sets[st.si];
  a.setTimer = null;
  if (s) { s.r = String(st.target); s.done = true; }
  save();
  if (withAlert) alarm();
  if (e && e.rest) startRest(e.rest, `${e.name} · set ${st.si + 1}`);
  renderView();
}

// ---------------------------------------------------------------- exercise guides & animations
function guideKey(name) {
  const G = window.GUIDES || {}, A = window.GUIDE_ALIASES || {};
  let k = norm(name);
  if (!G[k] && A[k]) k = A[k];
  if (!G[k]) k = norm(k.replace(/\s*\(.*\)\s*$/, '')); // "Push-up (knee)" -> "push-up"
  if (!G[k] && A[k]) k = A[k];
  if (G[k] && G[k].alias) k = G[k].alias;
  return G[k] ? k : null;
}
function openGuide(name) {
  const key = guideKey(name);
  const g = key ? window.GUIDES[key] : null;
  const list = (arr, tag) => (arr && arr.length ? `<${tag} class="guide-list">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</${tag}>` : '');
  const hasImg = !!(g && g.img && g.img.length);
  const hasAnim = hasImg || (key && window.ExAnim && window.ExAnim.has(key));
  openModal(`
    <div class="row"><div class="grow"><h3>${esc(name)}</h3>${g && g.zh ? `<div class="small muted">${esc(g.zh)}</div>` : ''}</div>
      <button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    ${g ? `<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:10px">${g.muscles.map((m) => `<span class="pill accent">${esc(m)}</span>`).join('')}</div>` : ''}
    ${hasAnim ? '<div class="anim" id="m-anim" style="margin-top:14px"></div>' : ''}
    ${g ? `
      ${g.assumed ? `<p class="small muted guide-note">${esc(g.assumed)}</p>` : ''}
      <div class="section-title">How to do it</div>${list(g.steps, 'ol')}
      <div class="section-title">Form cues</div>${list(g.cues, 'ul')}
      <div class="section-title">Common mistakes</div>${list(g.mistakes, 'ul')}`
    : '<p class="muted" style="margin-top:14px">No guide for this exercise yet. Add your own cues in the exercise notes (Routine tab).</p>'}`,
  { close: closeModal });
  if (hasImg) mountImages($('#m-anim'), g);
  else if (hasAnim) window.ExAnim.mount($('#m-anim'), key);
}

const imgSrc = (f) => `exercise-img/${encodeURIComponent(f)}`;
const REPDB_CREDIT = 'Exercise data by <a href="https://repdb.co" target="_blank" rel="noopener nofollow">RepDB (repdb.co)</a>';

/** Big start/peak illustrations in the guide sheet, cross-fading like a two-frame flip-book. */
function mountImages(el, g) {
  const frames = g.img;
  el.innerHTML = `<div class="photo-stage">${frames.map((f, i) => `<img src="${imgSrc(f)}" alt="position ${i + 1}" class="${i ? '' : 'on'}" decoding="async">`).join('')}</div>
    <div class="anim-bar"><span class="anim-label"></span>${frames.length > 1 ? '<button type="button" class="anim-toggle"></button>' : ''}</div>
    <div class="photo-credit">${REPDB_CREDIT}</div>`;
  const imgs = [...el.querySelectorAll('img')], lab = el.querySelector('.anim-label'), btn = el.querySelector('.anim-toggle');
  const labels = frames.length > 1 ? ['Start', 'Peak'] : ['Position'];
  let i = 0, timer = 0;
  let playing = frames.length > 1 && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const show = (n) => { i = n; imgs.forEach((im, k) => im.classList.toggle('on', k === i)); lab.textContent = labels[i]; };
  const loop = () => {
    clearTimeout(timer);
    if (!playing || !el.isConnected) return;
    timer = setTimeout(() => { if (!el.isConnected) return; show((i + 1) % imgs.length); loop(); }, i === 0 ? 1300 : 1700);
  };
  const setBtn = () => { if (btn) btn.textContent = playing ? 'Pause' : 'Play'; };
  if (btn) btn.addEventListener('click', () => { playing = !playing; setBtn(); loop(); });
  // tapping the picture while paused flips to the other position
  el.querySelector('.photo-stage').addEventListener('click', () => { if (!playing && imgs.length > 1) show((i + 1) % imgs.length); });
  show(0); setBtn(); loop();
}

/** Inline exercise picture (tap = open the guide). Loops start <-> peak with CSS only, so many can run at once. */
function thumb(name, size = 'md') {
  const key = guideKey(name);
  const g = key ? window.GUIDES[key] : null;
  const open = `data-act="guide" data-name="${esc(name)}" aria-label="How to do ${esc(name)}"`;
  if (g && g.img && g.img.length) {
    return `<button type="button" class="thumb ${size}" ${open}><img src="${imgSrc(g.img[0])}" alt="" loading="lazy" decoding="async">${g.img[1] ? `<img class="b" src="${imgSrc(g.img[1])}" alt="" loading="lazy" decoding="async">` : ''}</button>`;
  }
  if (key && window.ExAnim && window.ExAnim.has(key)) return `<button type="button" class="thumb ${size} anim" ${open}>${window.ExAnim.still(key)}</button>`;
  return '';
}

// ---------------------------------------------------------------- body scans
const fmt1 = (v) => (v == null || v === '' ? '—' : (+v).toFixed(1));
const avg2 = (a, b) => { const x = toNum(a), y = toNum(b); return x != null && y != null ? (x + y) / 2 : x ?? y; };
const sortedScans = () => [...db.scans].sort((a, b) => (a.date < b.date ? -1 : 1));
// [key, chip label, long label, unit ('w' = weight unit)]
const BODY = [
  ['smm', 'Muscle', 'Skeletal muscle', 'w'], ['weight', 'Weight', 'Weight', 'w'], ['fat', 'Fat %', 'Body fat', '%'],
  ['lbm', 'Lean', 'Lean body mass', 'w'], ['arms', 'Arms', 'Arm lean mass (avg L/R)', 'w'], ['legs', 'Legs', 'Leg lean mass (avg L/R)', 'w'],
  ['bwi', 'BWI', 'BWI score', '/10'],
];
// [key, label, unit ('w' = weight unit), form group, direction]
// direction — how to judge it against its range: up = below is the problem, down = above is the problem,
// mid = both sides matter, info = no judgement, plus special scales (vfl, bwi, bioAge, abd).
const SCAN_FIELDS = [
  ['weight', 'Weight', 'w', 'main', 'info'], ['height', 'Height', 'cm', 'main', 'info'], ['smm', 'Skeletal muscle', 'w', 'main', 'up'], ['fat', 'Body fat', '%', 'main', 'mid'],
  ['lbm', 'Lean body mass', 'w', 'main', 'up'], ['fatMass', 'Body fat mass', 'w', 'main', 'down'],
  ['armL', 'Left arm lean', 'w', 'seg', 'up'], ['armR', 'Right arm lean', 'w', 'seg', 'up'],
  ['legL', 'Left leg lean', 'w', 'seg', 'up'], ['legR', 'Right leg lean', 'w', 'seg', 'up'], ['torso', 'Torso lean', 'w', 'seg', 'up'],
  ['armLF', 'Left arm fat', 'w', 'seg', 'down'], ['armRF', 'Right arm fat', 'w', 'seg', 'down'],
  ['legLF', 'Left leg fat', 'w', 'seg', 'down'], ['legRF', 'Right leg fat', 'w', 'seg', 'down'], ['torsoF', 'Torso fat', 'w', 'seg', 'down'],
  ['protein', 'Protein', 'w', 'health', 'up'], ['mineral', 'Mineral', 'w', 'health', 'up'], ['water', 'Total body water', 'w', 'health', 'up'],
  ['vfl', 'Visceral fat level', '', 'health', 'vfl'], ['vfa', 'Visceral fat area', 'cm²', 'health', 'down'],
  ['bwi', 'BWI score', '/10', 'health', 'bwi'], ['bioAge', 'Bio age', 'yrs', 'health', 'bioAge'], ['age', 'Your age', 'yrs', 'health', 'info'],
  ['whr', 'Waist-to-hip ratio', '', 'health', 'down'], ['abd', 'Abdominal circumference', 'cm', 'health', 'abd'],
  ['bmr', 'BMR', 'kcal', 'health', 'info'], ['tee', 'Total energy use (TEE)', 'kcal', 'health', 'info'],
  ['icf', 'Intracellular fluid', 'w', 'health', 'info'], ['ecf', 'Extracellular fluid', 'w', 'health', 'info'],
  ['subFat', 'Subcutaneous fat mass', 'w', 'health', 'info'], ['visFat', 'Visceral fat mass', 'w', 'health', 'info'],
];
const FIELD = Object.fromEntries(SCAN_FIELDS.map((f) => [f[0], f]));
const HAS_RANGE = (k) => !['weight', 'height', 'vfl', 'bwi', 'bioAge', 'age', 'abd', 'bmr', 'tee', 'icf', 'ecf', 'subFat', 'visFat'].includes(k);
const fmtRange = (r) => (r ? `${r[0]}–${r[1]}` : '');
function parseRange(v) {
  const m = String(v || '').replace(/,/g, '.').match(/(\d+(?:\.\d+)?)\s*[-–—to]+\s*(\d+(?:\.\d+)?)/);
  return m && +m[1] < +m[2] ? [+m[1], +m[2]] : null;
}
/** The healthy range for a measure: from this scan, else the most recent earlier scan that has one. */
function rangeFor(k, upTo) {
  const sc = sortedScans().filter((s) => !upTo || s.date <= upTo.date).reverse();
  for (const s of sc) if (s.ranges && s.ranges[k]) return s.ranges[k];
  return null;
}
/** Height rarely changes — use this scan's, else the most recent earlier one. */
function lastHeight(upTo) {
  const sc = sortedScans().filter((x) => !upTo || x.date <= upTo.date).reverse();
  for (const x of sc) if (toNum(x.height)) return toNum(x.height);
  return null;
}
function bodyVal(s, k) {
  if (k === 'arms') return avg2(s.armL, s.armR);
  if (k === 'legs') return avg2(s.legL, s.legR);
  return toNum(s[k]);
}
function nextScanText(latest) {
  const due = new Date(latest.date).getTime() + (toNum(db.goals.scanDays) || 30) * 864e5; // monthly by default
  return due > Date.now() ? `due ${shortDate(due)}` : 'due now';
}

// ---------------------------------------------------------------- read a scan sheet from a photo (on-device OCR)
// Tesseract.js (Apache-2.0) is bundled in vendor/tesseract and only loaded when you upload a scan.
// The image never leaves the device.
let ocrWorker = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
async function getOcr(onProgress) {
  if (ocrWorker) return ocrWorker;
  const base = new URL('vendor/tesseract/', location.href).href;
  if (!window.Tesseract) await loadScript(base + 'tesseract.min.js');
  ocrWorker = await window.Tesseract.createWorker('eng', 1, {
    workerPath: base + 'worker.min.js', corePath: base, langPath: base, workerBlobURL: false,
    logger: (m) => { if (onProgress && m.status === 'recognizing text') onProgress(m.progress); },
  });
  return ocrWorker;
}
function fileImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = () => rej(new Error('Not an image'));
    img.src = url;
  });
}
/** Scale to ~1800px wide and threshold: white text on the coloured sheet becomes dark on light. */
function prepImage(img) {
  const sc = Math.min(3, 1800 / img.naturalWidth);
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height);
    return [c, g];
  };
  const [plain] = mk(), [inv, g] = mk();
  const d = g.getImageData(0, 0, inv.width, inv.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const y = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; const v = y > 200 ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; }
  g.putImageData(d, 0, 0);
  return { plain, inv };
}
// field → label pattern on the sheet (Evolt 360; similar wording on InBody), plausible range
// field → [label on the sheet, plausible min, max, whole numbers allowed]
const SCAN_LABELS = {
  weight: [/\bWEIGHT\b/i, 25, 250], lbm: [/LEAN\s*BODY\s*MASS/i, 15, 120], smm: [/SKELETAL\s*MUSCLE/i, 8, 80],
  fat: [/BODY\s*FAT\s*(PERCENT|%)|PERCENT\s*BODY\s*FAT|PBF/i, 3, 70], fatMass: [/BODY\s*FAT\s*MASS/i, 1, 120],
  armL: [/LEFT\s*ARM/i, 0.3, 8], armR: [/RIGHT\s*ARM/i, 0.3, 8], legL: [/LEFT\s*LEG/i, 1.5, 25], legR: [/RIGHT\s*LEG/i, 1.5, 25],
  torso: [/\bTORSO\b/i, 5, 60],
  protein: [/\bPROTEIN\b/i, 2, 30], mineral: [/\bMINERAL\b/i, 0.8, 10], water: [/TOTAL\s*BODY\s*WATER/i, 10, 90],
  vfl: [/VISCERAL\s*FAT\s*LEVEL/i, 1, 30, true], vfa: [/VISCERAL\s*FAT\s*AREA/i, 5, 400, true],
  bmr: [/\bBMR\b/i, 600, 4000, true], bioAge: [/BIO\s*AGE/i, 10, 100, true], bwi: [/\bBWI/i, 0, 10],
  whr: [/WAIST\s*TO\s*HIP/i, 0.4, 1.5], abd: [/ABDOMINAL/i, 40, 200], age: [/\bAGE\b/i, 12, 100, true],
};
// Evolt app list screens: label and value on one row, verdict in brackets. Most specific labels first.
const LIST_LABELS = [
  ['armLF', /LEFT\s*ARM\s*FAT/i], ['armRF', /RIGHT\s*ARM\s*FAT/i], ['legLF', /LEFT\s*LEG\s*FAT/i], ['legRF', /RIGHT\s*LEG\s*FAT/i], ['torsoF', /TORSO\s*FAT/i],
  ['armL', /LEFT\s*ARM\s*LEAN/i], ['armR', /RIGHT\s*ARM\s*LEAN/i], ['legL', /LEFT\s*LEG\s*LEAN/i], ['legR', /RIGHT\s*LEG\s*LEAN/i], ['torso', /TORSO\s*LEAN/i],
  ['visFat', /VISCERAL\s*FAT\s*MASS/i], ['subFat', /SUBCUTANEOUS/i], ['vfl', /VISCERAL\s*FAT\s*LEVEL/i], ['vfa', /VISCERAL\s*FAT\s*AREA/i],
  ['fat', /BODY\s*FAT\s*PERCENT|FAT\s*PERCENTAGE|PBF/i], ['fatMass', /BODY\s*FAT\s*MASS|TOTAL\s*FAT\s*MASS|^\s*FAT\s*MASS/i], ['lbm', /LEAN\s*BODY\s*MASS/i],
  ['smm', /SKELETAL\s*MUSCLE/i], ['water', /TOTAL\s*BODY\s*WATER/i], ['icf', /INTRA\s*CELLULAR/i], ['ecf', /EXTRA\s*CELLULAR/i],
  ['tee', /TOTAL\s*ENERGY|\(TEE\)/i], ['bmr', /BASAL\s*METABOLIC|\bBMR\b/i], ['protein', /\bPROTEIN\b/i], ['mineral', /\bMINERAL/i],
  ['whr', /WAIST\s*TO\s*HIP/i], ['bwi', /\bBWI\b|WELLNESS\s*INDEX/i], ['bioAge', /BIO\s*AGE/i], ['weight', /^\s*(TOTAL\s*)?(BODY\s*)?WEIGHT\b/i],
];
const LIST_LIMITS = { tee: [800, 6000], icf: [5, 60], ecf: [2, 40], subFat: [0.5, 100], visFat: [0.05, 20] };
const VERDICT = { optimal: 'optimal', normal: 'optimal', under: 'under', low: 'under', below: 'under', high: 'high', over: 'high', above: 'high' };
function parseListLines(lines) {
  const out = {}, status = {};
  for (const ln of lines) {
    const hit = LIST_LABELS.find(([, re]) => re.test(ln.text));
    if (!hit) continue;
    const [k, re] = hit;
    if (out[k] != null) continue;
    const rest = ln.text.slice(ln.text.search(re)).replace(re, '').replace(/,/g, '.');
    const m = rest.match(/(\d+(?:\.\d+)?)\s*(?:kg|%|cm2|cm²|kcal|lbs?|yrs?)?\s*(?:[(\[{]\s*([A-Za-z]+))?/i);
    if (!m) continue;
    const [lo, hi] = LIST_LIMITS[k] || (SCAN_LABELS[k] ? SCAN_LABELS[k].slice(1, 3) : [0, 1e5]);
    let v = +m[1];
    for (const f of [1, 0.1, 0.01]) { if (v * f >= lo && v * f <= hi) { v = +(v * f).toFixed(2); break; } }
    if (v < lo || v > hi) continue;
    out[k] = v;
    const verdict = m[2] && VERDICT[m[2].toLowerCase()];
    if (verdict) status[k] = verdict;
  }
  return { fields: out, status };
}
/** words: [{t, x, y}] with x/y as fractions of image width. Returns {fields, date}. */
function parseScanWords(words, lines, valueWords = []) {
  const out = {}, ranges = {};
  const leftPanel = (k) => /^(armL|legL|torso)$/.test(k); // these labels sit right of their value on the sheet
  // reference range printed after a value, e.g. "[36.6 - 44.8]" — OCR often drops dots, so rescale and sanity-check
  const rangeAfter = (pick, maxRatio = 1.7) => {
    const fitR = (x) => { for (const f of [1, 0.1, 0.01]) { if (x * f >= pick.v * 0.4 && x * f <= pick.v * 2.5) return +(x * f).toFixed(2); } return null; };
    for (const src of [valueWords, words]) {
      const txt = src.filter((w) => Math.abs(w.y - pick.y) < 0.012 && w.x > pick.x + 0.01 && w.x < pick.x + 0.24)
        .sort((p, q) => p.x - q.x).map((w) => w.t).join(' ').replace(/,/g, '.');
      for (const m of txt.matchAll(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/g)) {
        const lo = fitR(+m[1]), hi = fitR(+m[2]);
        const dp = pick.dp || 1, rd = (x) => +x.toFixed(dp);
        if (lo && hi && hi / lo > 1.05 && hi / lo < maxRatio) return [rd(lo), rd(hi)];
      }
    }
    return null;
  };
  const toNums = (ws) => ws.map((w) => {
    const m = w.t.replace(',', '.').match(/^(\d{1,4}(?:\.\d{1,2})?)%?\/?$/); // ranges like [36.6 or (1.98 don't match
    return m ? { v: +m[1], dp: (m[1].split('.')[1] || '').length, int: !m[1].includes('.') && +m[1] < 100, x: w.x, y: w.y } : null;
  }).filter(Boolean);
  const primary = toNums(valueWords);
  const nums = primary.concat(toNums(words).filter((n) => !primary.some((q) => Math.abs(q.x - n.x) < 0.02 && Math.abs(q.y - n.y) < 0.01)));
  const fit = (v, lo, hi) => { for (const f of [1, 0.1, 0.01]) { if (v * f >= lo && v * f <= hi) return +(v * f).toFixed(2); } return null; };
  Object.entries(SCAN_LABELS).forEach(([k, [re, lo, hi, intOk]]) => {
    const pool = intOk ? nums : nums.filter((n) => !n.int); // most values have decimals (or lost their dot → ≥100)
    const reach = k === 'bioAge' ? 0.08 : 0.06;
    for (const ln of lines) {
      const m = ln.text.match(re); if (!m) continue;
      // which word does the match start in?
      let pos = 0, lw = ln.words[0];
      for (const w of ln.words) { if (pos + w.t.length >= m.index) { lw = w; break; } pos += w.t.length + 1; }
      const below = pool.filter((n) => n.y > lw.y + 0.004 && n.y < lw.y + reach);
      let cand;
      if (leftPanel(k)) cand = below.filter((n) => n.x < lw.x).sort((a, b) => a.y - b.y || a.x - b.x);
      else cand = below.filter((n) => n.x > lw.x - 0.09 && n.x < lw.x + 0.12).sort((a, b) => a.y - b.y || a.x - b.x);
      if (cand.length) {
        const rowY = cand[0].y, row = cand.filter((n) => Math.abs(n.y - rowY) < 0.012);
        const pick = leftPanel(k) ? row.sort((a, b) => a.x - b.x)[0] : row.sort((a, b) => Math.abs(a.x - lw.x) - Math.abs(b.x - lw.x))[0];
        const v = fit(pick.v, lo, hi);
        if (v != null) {
          out[k] = v; const r = rangeAfter({ ...pick, v }, k === 'vfa' || k === 'fat' ? 2.2 : 1.7); if (r) ranges[k] = r;
          // segmental panels: the fat-mass box sits in the same row (left panels: 2nd from left; right panels: right of the range)
          if (/^(armL|armR|legL|legR|torso)$/.test(k)) {
            const rowN = nums.filter((n) => !n.int && Math.abs(n.y - pick.y) < 0.012 && n !== pick);
            const fp = leftPanel(k) ? rowN.filter((n) => n.x > pick.x && n.x < lw.x).sort((p, q) => p.x - q.x)[0]
              : rowN.filter((n) => n.x > pick.x + 0.12 && n.x < pick.x + 0.4).sort((p, q) => p.x - q.x)[0];
            const fv = fp && fit(fp.v, 0.05, 30);
            if (fv != null) { out[`${k}F`] = fv; const fr = rangeAfter({ ...fp, v: fv }); if (fr) ranges[`${k}F`] = fr; }
          }
          break;
        }
      }
    }
  });
  // date like 09-11-2026 or 11/9/2026 — day first unless the phone is set to US format
  let date = null;
  const dm = lines.map((l) => l.text).join(' ').match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (dm) {
    let [a, b] = [+dm[1], +dm[2]];
    const us = /^en-US/i.test(navigator.language || '');
    let day = us ? b : a, mon = us ? a : b;
    if (mon > 12 && day <= 12) [day, mon] = [mon, day];
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) date = `${dm[3]}-${pad(mon)}-${pad(day)}`;
  }
  // left and right share one range on the sheet: keep whichever reading sits closest to both values
  [['armL', 'armR'], ['legL', 'legR'], ['armLF', 'armRF'], ['legLF', 'legRF']].forEach(([l, r]) => {
    const cands = [ranges[l], ranges[r]].filter(Boolean);
    if (!cands.length) return;
    const vals = [out[l], out[r]].filter((v) => v != null);
    const dist = (rg) => vals.reduce((t, v) => t + (v < rg[0] ? rg[0] - v : v > rg[1] ? v - rg[1] : 0), 0);
    const best = cands.sort((p, q) => dist(p) - dist(q))[0];
    ranges[l] = best; ranges[r] = best;
  });
  const all = lines.map((l) => l.text).join(' ');
  const sex = /\bFEMALE\b/i.test(all) ? 'F' : /\bMALE\b/i.test(all) ? 'M' : null;
  return { fields: out, ranges, date, sex };
}
async function readScanFile(file, onProgress) {
  const img = await fileImage(file);
  const { plain, inv } = prepImage(img);
  let half = 0;
  const w = await getOcr((p) => onProgress && onProgress(half + p / 2));
  const run = async (canvas) => {
    const r = await w.recognize(canvas, {}, { blocks: true });
    const W = canvas.width, words = [], lines = [];
    (r.data.blocks || []).forEach((b) => b.paragraphs.forEach((p) => p.lines.forEach((l) => {
      const lw = l.words.map((x) => ({ t: x.text, x: x.bbox.x0 / W, y: x.bbox.y0 / W }));
      words.push(...lw); lines.push({ text: lw.map((x) => x.t).join(' '), words: lw });
    })));
    return { words, lines };
  };
  const a = await run(inv); // labels (white on colour) + most values
  half = 0.5;
  const b = await run(plain); // values in white boxes, read more accurately
  const res = parseScanWords(a.words, a.lines.concat(b.lines), b.words);
  // the Evolt app's list screens put label and value on one row — when that layout is found, trust it
  const list = parseListLines(b.lines.concat(a.lines));
  if (Object.keys(list.fields).length >= 3) { res.fields = list.fields; res.ranges = {}; res.list = true; }
  res.status = list.status;
  return res;
}
/** Several screenshots of one scan (result sheet + app list screens): merge into one reading.
 *  List screens (label and value on one row) read most reliably, so they win; the sheet adds ranges, date and anything else. */
async function readScanFiles(files, onProgress) {
  const merged = { fields: {}, ranges: {}, status: {}, date: null, sex: null, list: false, read: 0, failed: 0 };
  const results = [];
  for (let i = 0; i < files.length; i++) {
    try { results.push(await readScanFile(files[i], (p) => onProgress && onProgress((i + p) / files.length, i))); merged.read++; }
    catch (e) { merged.failed++; }
  }
  results.sort((a, b) => (a.list ? 1 : 0) - (b.list ? 1 : 0)); // sheets first, list screens last (override)
  for (const r of results) {
    Object.assign(merged.fields, r.fields); Object.assign(merged.ranges, r.ranges || {}); Object.assign(merged.status, r.status || {});
    merged.date = merged.date || r.date; merged.sex = merged.sex || r.sex;
  }
  merged.list = results.length > 0 && results.every((r) => r.list);
  if (!merged.read) throw new Error('none read');
  return merged;
}
async function onScanUpload(files) {
  const st = $('#sc-status');
  const say = (h) => { if (st) { st.hidden = false; st.innerHTML = h; } };
  const many = files.length > 1;
  say(`Reading ${many ? `${files.length} images` : 'your scan'}… <span class="num" id="sc-pct">0%</span> <span class="faint">(first time downloads the reader, ~10 MB)</span>`);
  try {
    const res = await readScanFiles(files, (p) => { const e = $('#sc-pct'); if (e) e.textContent = `${Math.round(p * 100)}%`; });
    if (!$('#sc-date')) return; // modal closed meanwhile
    const got = Object.keys(res.fields);
    document.querySelectorAll('.scan-grid .field.filled, #sc-date.filled').forEach((e) => e.classList.remove('filled'));
    got.forEach((k) => { const e = $(`#sc-${k}`); if (e) { e.value = res.fields[k]; e.classList.add('filled'); const g = e.closest('details'); if (g) g.open = true; } });
    if (res.date) { $('#sc-date').value = res.date; $('#sc-date').classList.add('filled'); }
    if (res.sex && $('#sc-sex')) { $('#sc-sex').value = res.sex; $('#sc-sex').classList.add('filled'); }
    ui.ocrStatus = { ...(ui.ocrStatus || {}), ...(res.status || {}) };
    Object.entries(res.status || {}).forEach(([k, v]) => { const e = $(`#sr-${k}`); if (e && !e.value) e.placeholder = `Evolt says ${v} — range optional`; });
    Object.entries(res.ranges || {}).forEach(([k, r]) => { const e = $(`#sr-${k}`); if (e && !e.value) { e.value = fmtRange(r); e.classList.add('filled'); } });
    const missing = SCAN_FIELDS.filter(([k]) => !got.includes(k)).map(([, l]) => l);
    say(got.length
      ? `<b>Read ${got.length} value${got.length === 1 ? '' : 's'}</b>${many ? ` from ${res.read} image${res.read === 1 ? '' : 's'}` : ''} (highlighted).${res.failed ? ` <span class="faint">${res.failed} image${res.failed === 1 ? '' : 's'} couldn’t be read.</span>` : ''} Check them — and the date — against your sheet before saving.${res.list ? '<br><span class="faint">This screen shows part of your results — anything not on it is left as it was. Evolt’s Optimal / Under / High verdicts colour your visuals.</span>' : missing.length ? `<br><span class="faint">Not found: ${missing.join(', ')}.</span>` : ''}`
      : 'Couldn’t find scan values in that image. Try a sharper screenshot of the result sheet, or type the numbers in.');
  } catch (e) {
    say('Couldn’t read that file. Use a photo or screenshot (JPG/PNG/HEIC), or type the numbers in.');
  }
}

function scanModal(scan) {
  const isNew = !scan;
  const now = new Date(); now.setHours(8, 0, 0, 0);
  const s = scan ? clone(scan) : { id: uid(), date: localISO(now) };
  const d = new Date(s.date);
  const u = (x) => (x === 'w' ? unit() : x);
  const rng = (k) => (s.ranges && s.ranges[k]) || (isNew ? rangeFor(k) : null);
  ui.ocrStatus = null;
  openModal(`
    <div class="row"><h3 class="grow">${isNew ? 'Add body scan' : 'Edit body scan'}</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <label class="btn soft big upload" style="margin-top:6px">📷 Upload scan photos or screenshots
      <input type="file" accept="image/*" multiple id="sc-file" style="position:absolute;inset:0;opacity:0"></label>
    <p class="small muted" id="sc-status" style="margin-top:8px">Pick one or several — e.g. the result sheet plus the Summary and Segmental screens. Read on your phone; nothing is uploaded. Or type the numbers in below.</p>
    <div style="margin-top:10px"><label class="lbl">Date</label><input type="date" class="field" id="sc-date" value="${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}"></div>
    ${[['main', ''], ['seg', 'Body parts (segmental lean & fat)'], ['health', 'Health markers']].map(([grp, title]) => {
      const grid = `<div class="scan-grid">${SCAN_FIELDS.filter((f) => f[3] === grp).map(([k, l, un]) => `<div><label class="lbl">${l} <span class="faint">${u(un)}</span></label>
        <input class="field" id="sc-${k}" value="${esc(s[k] ?? (isNew && k === 'height' ? lastHeight() ?? '' : ''))}" inputmode="decimal">
        ${HAS_RANGE(k) ? `<input class="field range" id="sr-${k}" value="${esc(fmtRange(rng(k)))}" placeholder="Range, e.g. 20.3–24.8" aria-label="${l} healthy range">` : ''}</div>`).join('')}</div>`;
      const extra = grp === 'health' ? `<div style="margin-top:10px"><label class="lbl">Sex <span class="faint">for the WHO body-fat table</span></label>
        <select class="field" id="sc-sex"><option value="F" ${s.sex !== 'M' ? 'selected' : ''}>Female</option><option value="M" ${s.sex === 'M' ? 'selected' : ''}>Male</option></select></div>` : '';
      return title ? `<details class="scan-grp" ${SCAN_FIELDS.some((f) => f[3] === grp && s[f[0]] != null) ? 'open' : ''}><summary>${title}</summary>${grid}${extra}</details>` : grid;
    }).join('')}
    <p class="small faint" style="margin-top:6px">Healthy ranges are the numbers in [brackets] on your sheet — they’re carried over from your last scan.</p>
    <div style="margin-top:10px"><label class="lbl">Notes</label><input class="field" id="sc-notes" value="${esc(s.notes || '')}" placeholder="e.g. Evolt 360, morning, before eating"></div>
    <div class="actions">${isNew ? '<button class="btn" data-act="m:close">Cancel</button>' : '<button class="btn danger" data-act="m:del">Delete</button>'}
      <button class="btn primary" data-act="m:save">Save</button></div>`,
  {
    close: closeModal,
    del: async () => {
      if (await confirmBox({ title: 'Delete this scan?', ok: 'Delete', danger: true })) { db.scans = db.scans.filter((x) => x.id !== s.id); save(); renderView(); }
    },
    save: () => {
      const dv = $('#sc-date').value;
      if (dv) { const [y, m, dd] = dv.split('-').map(Number); s.date = localISO(new Date(y, m - 1, dd, 8)); }
      SCAN_FIELDS.forEach(([k]) => { const v = toNum($(`#sc-${k}`).value); if (v == null) delete s[k]; else s[k] = v; });
      s.ranges = {};
      SCAN_FIELDS.forEach(([k]) => { const e = $(`#sr-${k}`), r = e && parseRange(e.value); if (r) s.ranges[k] = r; });
      s.notes = $('#sc-notes').value.trim();
      if ($('#sc-sex')) s.sex = $('#sc-sex').value;
      if (ui.ocrStatus) s.status = { ...(s.status || {}), ...ui.ocrStatus };
      if (s.status) Object.keys(s.status).forEach((k) => { if (s[k] == null) delete s.status[k]; });
      if (s.weight == null && s.smm == null) { toast('Enter at least weight or skeletal muscle'); return; }
      const i = db.scans.findIndex((x) => x.id === s.id);
      if (i >= 0) db.scans[i] = s; else db.scans.push(s);
      save(); closeModal(); toast('Scan saved'); ui.tab = 'body'; render();
    },
  });
}

// ---------------------------------------------------------------- quick log: jog / class
function quickLogModal(kind) {
  const isJog = kind === 'jog';
  const today = new Date();
  const dv = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  openModal(`
    <div class="row"><h3 class="grow">${isJog ? 'Log a jog' : 'Log a class'}</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <div class="seg full" style="margin-top:10px"><button class="${isJog ? 'on' : ''}" data-act="m:jog">Jog</button><button class="${isJog ? '' : 'on'}" data-act="m:cls">Class</button></div>
    ${isJog ? '' : `<div style="margin-top:12px"><label class="lbl">Class</label><input class="field" id="ql-name" placeholder="e.g. Pilates, Body Pump, Spin"></div>`}
    <div class="lbl" style="margin-top:14px">Tap to log ${isJog ? 'a jog' : 'it'} today</div>
    <div class="qmin">${[20, 30, 45, 60, 90].map((m) => `<button class="btn soft" data-act="m:quick" data-m="${m}">${m}<small> min</small></button>`).join('')}</div>
    <div class="lbl" style="margin-top:14px">Or fill in the details</div>
    <div class="row" style="margin-top:4px">
      <div class="grow"><label class="lbl">Date</label><input type="date" class="field" id="ql-date" value="${dv}" max="${dv}"></div>
      <div style="width:96px"><label class="lbl">Minutes</label><input class="field" id="ql-min" inputmode="numeric" value="45"></div>
      ${isJog ? '<div style="width:96px"><label class="lbl">km <span class="faint">optional</span></label><input class="field" id="ql-km" inputmode="decimal"></div>' : ''}
    </div>
    <p class="small muted" style="margin-top:10px">${isJog ? `Counts toward your ${db.goals.jogMin} min jogging target. Tip: you can also start the <b>Jog</b> day to use a timer.` : 'Saved as a class — extra to your weight-lifting target.'}</p>
    <div class="actions"><button class="btn" data-act="m:close">Cancel</button><button class="btn primary" data-act="m:save">Save</button></div>`,
  {
    close: closeModal,
    jog: () => quickLogModal('jog'),
    cls: () => quickLogModal('class'),
    quick: (el) => { $('#ql-min').value = el.dataset.m; $('#ql-date').value = dv; ui.modalActs.save(); },
    save: () => {
      const min = toNum($('#ql-min').value);
      if (!min || min <= 0) { toast('Enter the minutes'); $('#ql-min').focus(); return; }
      const [y, m, d] = ($('#ql-date').value || dv).split('-').map(Number);
      const isToday = y === today.getFullYear() && m === today.getMonth() + 1 && d === today.getDate();
      const when = isToday ? new Date(Date.now() - min * 60000) : new Date(y, m - 1, d, 12);
      const name = isJog ? 'Jog' : (($('#ql-name') && $('#ql-name').value.trim()) || 'Class');
      const before = questSnap();
      const km = isJog ? toNum($('#ql-km').value) : null;
      const s = {
        id: uid(), dayId: null, dayName: name, kind: isJog ? 'cardio' : 'class', date: localISO(when), duration: Math.round(min * 60000),
        entries: [{ name, timed: true, sets: [{ w: 'BW', r: String(Math.round(min * 60)), done: true }] }],
      };
      if (km) s.distance = km;
      db.sessions.push(s); save(); closeModal(); surpriseAfterLog(before, isJog ? 'jog' : 'class'); renderView();
    },
  });
}
// ---------------------------------------------------------------- quick log: PT session (PT picks the exercises, so just note the focus)
const PT_FOCUS = ['Upper body', 'Lower body', 'Chest', 'Back', 'Shoulders', 'Arms', 'Glutes & legs', 'Core', 'Full body', 'Cardio / HIIT'];
function ptLogModal() {
  const today = new Date();
  const dv = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const picked = new Set();
  const mi = memInfo();
  openModal(`
    <div class="row"><h3 class="grow">Log a PT session</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <p class="small muted">What did you work on? Pick one or more.</p>
    <div class="fchips" role="group" aria-label="Workout focus">${PT_FOCUS.map((f) => `<button class="fchip" data-act="m:pick" data-f="${esc(f)}" aria-pressed="false">${esc(f)}</button>`).join('')}</div>
    <div class="row" style="margin-top:14px">
      <div class="grow"><label class="lbl">Date</label><input type="date" class="field" id="pt-date" value="${dv}" max="${dv}"></div>
      <div style="width:110px"><label class="lbl">Minutes</label><input class="field" id="pt-min" inputmode="numeric" value="60"></div>
    </div>
    <p class="small muted" style="margin-top:10px">Counts as a weight-lifting session${mi && mi.ptTotal ? ` and uses 1 from your PT pack (${mi.ptLeft} left)` : ''}.</p>
    <div class="actions"><button class="btn" data-act="m:close">Cancel</button><button class="btn primary" data-act="m:save">Log PT session</button></div>`,
  {
    close: closeModal,
    pick: (el) => { const f = el.dataset.f; if (picked.has(f)) picked.delete(f); else picked.add(f); el.setAttribute('aria-pressed', String(picked.has(f))); },
    save: () => {
      if (!picked.size) { toast('Pick what you worked on'); return; }
      const min = toNum($('#pt-min').value) || 60;
      const [y, m, d] = ($('#pt-date').value || dv).split('-').map(Number);
      const isToday = y === today.getFullYear() && m === today.getMonth() + 1 && d === today.getDate();
      const when = isToday ? new Date(Date.now() - min * 60000) : new Date(y, m - 1, d, 12);
      const focus = PT_FOCUS.filter((f) => picked.has(f));
      const before = questSnap();
      db.sessions.push({ id: uid(), dayId: null, dayName: `PT · ${focus.join(', ')}`, focus, kind: 'pt', date: localISO(when), duration: Math.round(min * 60000), entries: [] });
      save(); closeModal(); surpriseAfterLog(before, 'pt'); renderView();
    },
  });
}

// ---------------------------------------------------------------- Apple Watch (via an Apple Shortcuts automation + clipboard)
// A Shortcut runs when a watch workout ends and copies text like:
//   GYMLOG / type: Running / start: 2026-11-13T07:05:00+08:00 / end: … / duration: 50 min / distance: 6.2 km / energy: 410 kcal / heart rate: 148
// Web apps can't read Apple Health directly, so the user taps "Paste from Watch" and confirms.
function parseWhen(v) {
  if (!v) return null;
  let t = Date.parse(v);
  if (Number.isNaN(t)) t = Date.parse(v.replace(/\s+at\s+/i, ' ').replace(/(\d)(am|pm)\b/i, '$1 $2'));
  return Number.isNaN(t) ? null : t;
}
function parseDur(v) {
  if (!v) return null;
  const s = String(v).toLowerCase().replace(',', '.');
  if (/^\s*\d+:\d{2}(:\d{2})?\s*$/.test(s)) { const p = s.trim().split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; }
  let secs = 0, hit = false;
  s.replace(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g, (_, n, u) => {
    hit = true; secs += +n * (u[0] === 'h' ? 3600 : u[0] === 'm' ? 60 : 1); return '';
  });
  if (hit) return Math.round(secs);
  const n = toNum(s);
  return n == null ? null : Math.round(n > 600 ? n : n * 60); // bare number: seconds if large, else minutes
}
function parseDist(v) {
  if (!v) return null;
  const s = String(v).toLowerCase().replace(',', '.'), n = toNum(s);
  if (n == null || n <= 0) return null;
  if (/\bmi\b|mile/.test(s)) return +(n * 1.609).toFixed(2);
  if (/\bkm\b|kilomet/.test(s)) return +n.toFixed(2);
  if (/\bm\b|met(er|re)/.test(s) || n > 100) return +(n / 1000).toFixed(2);
  return +n.toFixed(2);
}
function parseWatch(text) {
  if (!text || !/gymlog/i.test(text)) return null;
  const get = (...keys) => {
    for (const k of keys) { const m = text.match(new RegExp(`^[\\s•-]*${k}\\s*[:=]\\s*(.+)$`, 'im')); if (m && m[1].trim()) return m[1].trim(); }
    return '';
  };
  const start = parseWhen(get('start', 'start date')), end = parseWhen(get('end', 'end date'));
  let secs = parseDur(get('duration', 'time'));
  if (!secs && start && end && end > start) secs = Math.round((end - start) / 1000);
  const kcal = toNum(get('energy', 'active energy', 'calories', 'kcal'));
  const hr = toNum(get('heart rate', 'avg heart rate', 'hr'));
  return {
    type: get('type', 'workout', 'activity') || 'Workout',
    start: start || (end && secs ? end - secs * 1000 : Date.now() - (secs || 0) * 1000),
    secs: secs || 0, km: parseDist(get('distance')),
    kcal: kcal ? Math.round(kcal) : null, hr: hr ? Math.round(hr) : null,
  };
}
function watchKind(type) {
  const t = type.toLowerCase();
  if (/run|jog/.test(t)) return 'jog';
  if (/strength|core|weight/.test(t)) return 'gym';
  if (/walk|hik/.test(t)) return 'walk';
  return 'class';
}
const watchPill = (w) => (w ? [w.kcal ? `${w.kcal} kcal` : '', w.hr ? `${w.hr} bpm` : ''].filter(Boolean).join(' · ') : '');

async function pasteFromWatch() {
  let text = '';
  try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch (e) { /* denied → manual paste */ }
  const w = parseWatch(text);
  if (w) watchConfirm(w);
  else watchPasteBox(text ? 'Your clipboard doesn’t hold a workout from the Shortcut.' : '');
}
function watchPasteBox(msg) {
  openModal(`<div class="row"><h3 class="grow">Paste from Watch</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    ${msg ? `<p class="small muted">${msg}</p>` : ''}
    <p class="small muted">Run the <b>Swole Cat workout</b> Shortcut (it runs by itself when an Apple Watch workout ends), then paste here.</p>
    <textarea class="field" id="w-text" rows="6" style="height:auto;padding:10px" placeholder="GYMLOG&#10;type: Running&#10;duration: 50 min&#10;distance: 6.2 km"></textarea>
    <div class="actions"><button class="btn" data-act="m:help">Set up</button><button class="btn primary" data-act="m:go">Continue</button></div>`,
  {
    close: closeModal, help: watchSetup,
    go: () => { const w = parseWatch($('#w-text').value); if (w) watchConfirm(w); else toast('Couldn’t read that — it should start with GYMLOG'); },
  });
}
/** Review screen: choose how the watch workout counts, then save (or attach to a gym session). */
function watchConfirm(w, as) {
  const dup = db.sessions.find((s) => s.watch && Math.abs(s.watch.start - w.start) < 60000);
  const k = as || watchKind(w.type);
  const day = dayStart(new Date(w.start));
  const gymToday = db.sessions.filter((s) => isGym(kindOf(s)) && kindOf(s) !== 'class' && dayStart(new Date(s.date)) === day && !s.watch)
    .sort((a, b) => Math.abs(new Date(a.date) - w.start) - Math.abs(new Date(b.date) - w.start));
  const target = k === 'gym' ? (db.active ? 'active' : gymToday[0] ? gymToday[0].id : 'new') : null;
  const min = Math.round(w.secs / 60);
  const opt = (v, l) => `<button class="${k === v ? 'on' : ''}" data-act="m:as" data-k="${v}">${l}</button>`;
  openModal(`<div class="row"><h3 class="grow">Apple Watch workout</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <div class="small muted">${esc(w.type)} · ${fmtDate(localISO(new Date(w.start)))} ${new Date(w.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
    <div class="stats" style="margin-top:12px">
      <div class="stat"><div class="v num">${min || '—'}</div><div class="k">Minutes</div></div>
      <div class="stat"><div class="v num">${w.km ?? '—'}</div><div class="k">km</div></div>
      <div class="stat"><div class="v num">${w.kcal ?? '—'}</div><div class="k">kcal${w.hr ? ` · ${w.hr} bpm` : ''}</div></div>
    </div>
    ${dup ? '<p class="small" style="color:var(--warn);margin-top:12px">This workout looks already imported.</p>' : ''}
    <label class="lbl" style="margin-top:14px">Count it as</label>
    <div class="seg full">${opt('jog', 'Jog')}${opt('class', 'Class')}${opt('gym', 'Gym')}${opt('walk', 'Other')}</div>
    <p class="small muted" style="margin-top:8px">${k === 'jog' ? `Adds ${min} min to your jogging target.`
      : k === 'class' ? 'Saved as a class — extra to your weight-lifting target.'
      : k === 'walk' ? 'Saved to History; doesn’t count toward your targets.'
      : target === 'active' ? 'Adds time, calories and heart rate to the workout you’re logging now.'
      : target !== 'new' ? `Adds time, calories and heart rate to <b>${esc(gymToday[0].dayName)}</b> from the same day.`
      : 'No Swole Cat session that day, so it’s saved as a new gym session (no sets).'}</p>
    ${k === 'class' ? `<div style="margin-top:10px"><label class="lbl">Class name</label><input class="field" id="w-name" value="${esc(/other|mixed|cross/i.test(w.type) ? 'Class' : w.type)}"></div>` : ''}
    <div class="row" style="margin-top:10px">
      <div class="grow"><label class="lbl">Minutes</label><input class="field" id="w-min" inputmode="numeric" value="${min || ''}"></div>
      ${k === 'jog' || k === 'walk' ? `<div class="grow"><label class="lbl">km</label><input class="field" id="w-km" inputmode="decimal" value="${w.km ?? ''}"></div>` : ''}
    </div>
    <div class="actions"><button class="btn" data-act="m:close">Cancel</button><button class="btn primary" data-act="m:save">Save</button></div>`,
  {
    close: closeModal,
    as: (el) => watchConfirm(w, el.dataset.k),
    save: () => {
      const m = toNum($('#w-min').value) || min;
      if (!m) { toast('Enter the minutes'); return; }
      const secs = Math.round(m * 60);
      const km = $('#w-km') ? toNum($('#w-km').value) : w.km;
      const watch = { type: w.type, start: w.start, secs, km: km || null, kcal: w.kcal, hr: w.hr };
      const before = questSnap();
      if (k === 'gym' && target === 'active') { db.active.watch = watch; }
      else if (k === 'gym' && target !== 'new') {
        const s = db.sessions.find((x) => x.id === target); s.watch = watch; if (!s.duration) s.duration = secs * 1000;
      } else {
        const name = k === 'jog' ? 'Jog' : k === 'class' ? (($('#w-name') && $('#w-name').value.trim()) || 'Class') : k === 'walk' ? w.type : `${w.type} (Apple Watch)`;
        const s = {
          id: uid(), dayId: null, dayName: name, kind: k === 'jog' || k === 'walk' ? 'cardio' : k === 'class' ? 'class' : 'self',
          date: localISO(new Date(w.start)), duration: secs * 1000, watch,
          entries: k === 'gym' ? [] : [{ name, timed: true, sets: [{ w: 'BW', r: String(secs), done: true }] }],
        };
        if (km && (k === 'jog' || k === 'walk')) s.distance = km;
        db.sessions.push(s);
      }
      save(); closeModal();
      if (k === 'gym' && target === 'active') toast('Apple Watch data attached ⌚'); else surpriseAfterLog(before, k === 'jog' || k === 'walk' ? 'jog' : k === 'class' ? 'class' : 'lift');
      renderView();
    },
  });
}
function watchSetup() {
  const step = (n, t) => `<li>${t}</li>`;
  openModal(`<div class="row"><h3 class="grow">Connect Apple Watch</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <p class="small muted">Web apps can’t read Apple Health directly, so a free Shortcut copies each finished watch workout and you paste it here with one tap. Do this once on your iPhone.</p>
    <div class="section-title">1 · Build the Shortcut</div>
    <ol class="guide-list">
      ${step(1, 'Open <b>Shortcuts</b> → <b>+</b>. Name it <b>Swole Cat workout</b>.')}
      ${step(2, 'Add <b>Find Health Samples</b>. Set: Type is <b>Workouts</b> · Sort by <b>Start Date</b> · Order <b>Latest First</b> · Limit <b>1</b>.')}
      ${step(3, 'Add <b>Text</b> and type the lines below. For each <i>[ ]</i>, tap <b>Health Samples</b> from the variable bar, tap it again, and pick that detail. For Start/End Date, also set Date Format to <b>ISO 8601</b> with time.')}
    </ol>
    <pre class="code">GYMLOG
type: [Type]
start: [Start Date]
end: [End Date]
duration: [Duration]</pre>
    <ol class="guide-list" start="4">
      ${step(4, 'Add <b>Copy to Clipboard</b>, then <b>Show Notification</b> “Workout ready — open Swole Cat and tap Paste from Watch”.')}
      ${step(5, 'Tap ▶︎ once to test and tap <b>Allow</b> for Health access.')}
    </ol>
    <div class="section-title">2 · Run it automatically</div>
    <ol class="guide-list">
      ${step(1, 'Shortcuts → <b>Automation</b> → <b>+</b> → <b>Apple Watch Workout</b>.')}
      ${step(2, 'Workout Type: <b>Any</b> · When Workout: <b>Ends</b> → <b>Run Immediately</b>.')}
      ${step(3, 'Next → choose <b>Swole Cat workout</b>.')}
    </ol>
    <div class="section-title">3 · After each workout</div>
    <p class="small muted">Open Swole Cat → tap the <b>+</b> button → <b>From Watch</b> (or <b>Paste from Watch</b> while logging a workout) → check it → <b>Save</b>. Runs add to your jogging stars, classes are logged as a bonus class, and strength workouts attach calories and heart rate to that day’s Swole Cat session.</p>
    <p class="small muted"><b>Optional extras:</b> add more lines such as <i>distance: …</i>, <i>energy: …</i> or <i>heart rate: …</i> if you can pick them in your iOS version. If “Workouts” isn’t in the Type list, use <i>type: Running</i> and <i>duration: [Ask for Input]</i> instead.</p>
    <div class="actions"><button class="btn primary" data-act="m:close">Done</button></div>`,
  { close: closeModal });
}

const pace = (s) => {
  const secs = jogSecs(s) || (s.duration || 0) / 1000;
  if (!s.distance || !secs) return '';
  const p = Math.round(secs / s.distance);
  return `${Math.floor(p / 60)}:${pad(p % 60)}/km`;
};

// ---------------------------------------------------------------- views
const views = {};

views.train = () => (db.active ? activeView() : idleView());

const meter = (v, max) => `<div class="meter" role="presentation"><span style="width:${Math.max(0, Math.min(100, max ? (v / max) * 100 : 0))}%"></span></div>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const KIND_TAG = { pt: 'PT', self: 'Own', class: 'Class' };

// ---------------------------------------------------------------- weekly quest (gamified goals)
// Stars: one per lifting session (up to the target) + one per jogging hour. All stars = gold medal; gold weeks build a streak.
function weekStars(w, g) {
  const jh = Math.max(1, Math.round((toNum(g.jogMin) || 60) / 60)), per = (toNum(g.jogMin) || 60) / jh;
  const liftMax = Math.max(1, toNum(g.sessions) || 3);
  const lift = Math.min(w.gym, liftMax), jog = Math.min(jh, Math.floor(w.jogMin / per + 1e-9));
  return { lift, jog, liftMax, jogMax: jh, per, total: lift + jog, max: liftMax + jh };
}
const MEDALS = { gold: ['🥇', 'Gold'], silver: ['🥈', 'Silver'], bronze: ['🥉', 'Bronze'] }; // emoji only in plain-text toasts
const medalArt = (m, size) => (m ? ART.medal(m, size) : ART.noMedal(size));
const medalNeed = (st, m) => (m === 'gold' ? st.max : m === 'silver' ? Math.ceil((st.max * 2) / 3) : Math.ceil(st.max / 3));
function medalOf(st) {
  return ['gold', 'silver', 'bronze'].find((m) => st.total >= medalNeed(st, m)) || null;
}
/** Lifetime stars → level; consecutive gold weeks → streak (this week counts once it's gold). */
function questStats(ws, g) {
  const first = db.sessions.reduce((m, x) => Math.min(m, new Date(x.date).getTime()), Infinity);
  let stars = 0;
  if (isFinite(first)) for (let t = weekStartOf(new Date(first)); t <= ws; t += 7 * 864e5) stars += weekStars(weekStats(t), g).total;
  let streak = medalOf(weekStars(weekStats(ws), g)) === 'gold' ? 1 : 0;
  for (let t = ws - 7 * 864e5, n = 0; n < 520 && medalOf(weekStars(weekStats(t), g)) === 'gold'; t -= 7 * 864e5, n++) streak += 1;
  const PER = 10, level = 1 + Math.floor(stars / PER);
  return { stars, level, toNext: PER - (stars % PER), lvPct: ((stars % PER) / PER) * 100, streak };
}
/** Lifting: one badge per session — PT or own — with empty badges still to earn. */
function liftBadges(w, g) {
  const n = Math.max(g.sessions, w.days.length);
  return `<div class="slots" role="img" aria-label="${w.gym} of ${g.sessions} lifting sessions done">${Array.from({ length: n }, (_, i) => {
    const k = w.days[i];
    return k ? `<span class="slot done ${k}" title="${KINDS[k]}">${ART.star(20)}<b>${k === 'pt' ? 'PT' : 'Own'}</b></span>` : '<span class="slot" title="To do">☆</span>';
  }).join('')}</div>`;
}
/** Jogging as a road: the runner moves along, each hour is a star flag, the last one is the finish. */
function jogRoad(w, st) {
  const goal = st.jogMax * st.per, max = Math.max(goal, w.jogMin), X = (m) => Math.min(100, (m / max) * 100);
  const flags = Array.from({ length: st.jogMax }, (_, i) => (i + 1) * st.per);
  return `<div class="road" role="img" aria-label="${w.jogMin} of ${Math.round(goal)} minutes jogging">
      <span class="road-fill" style="width:${X(w.jogMin)}%"></span>
      ${flags.map((m, i) => `<i class="flag ${w.jogMin >= m ? 'on' : ''} ${i === flags.length - 1 ? 'fin' : ''}" style="left:${X(m)}%">${i === flags.length - 1 ? ART.flag(20) : '★'}</i>`).join('')}
      <b class="runner" style="left:clamp(23px, ${X(w.jogMin)}%, calc(100% - 23px))">${ART.buddy({ m: 0, j: w.jogMin / goal, pose: 'run', size: 46 })}</b>
    </div>
    <div class="jogscale">${flags.map((m) => `<span style="left:${X(m)}%">${m % 60 ? `${Math.round(m)}m` : `${m / 60}h`}</span>`).join('')}</div>`;
}
// ---------------------------------------------------------------- Buddy's happiness (a tamagotchi you feed by moving)
// Worked out from the workout history, so it needs no daily check-in and survives export/import.
// Every day you move feeds Buddy (more on streaks); every day you don't, Buddy gets a little sadder than the day before.
// Gains stop at 84 ("Happy") until you hit a weekly goal — only goals make Buddy "Over the moon".
const PET = { start: 50, cap: 84, feed: 10, streakStep: 2, streakMax: 5, extra: 3, hungerStep: 3, hungerMax: 15, goal: 15, gold: 10, window: 120 };
const PET_TIERS = [
  { k: 'ecstatic', min: 85, name: 'Over the moon' },
  { k: 'happy', min: 65, name: 'Happy' },
  { k: 'okay', min: 45, name: 'Okay' },
  { k: 'gloomy', min: 25, name: 'Gloomy' },
  { k: 'sad', min: 0, name: 'Sad' },
];
const petTier = (score) => PET_TIERS.find((t) => score >= t.min);
function petState() {
  const g = db.goals, today = dayStart(new Date());
  const byDay = new Map(); // dayStart → { n, gym, jog }
  let first = Infinity;
  db.sessions.forEach((s) => {
    const d = dayStart(new Date(s.date)); if (d > today) return;
    const k = kindOf(s), x = byDay.get(d) || { n: 0, gym: 0, jog: 0 };
    x.n += 1; if (k === 'pt' || k === 'self') x.gym += 1; x.jog += jogSecs(s) / 60;
    byDay.set(d, x); first = Math.min(first, d);
  });
  const from = new Date(Math.max(isFinite(first) ? first : today, today - PET.window * 864e5));
  let score = PET.start, fed = 0, hungry = 0, week = null, run = null;
  const days = [];
  for (const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12); dayStart(d) <= today; d.setDate(d.getDate() + 1)) {
    const t = dayStart(d), ws = weekStartOf(d), x = byDay.get(t);
    if (ws !== week) { week = ws; run = { gym: 0, jog: 0, lift: false, jogDone: false }; }
    if (x) {
      fed += 1; hungry = 0; run.gym += x.gym; run.jog += x.jog;
      let gain = PET.feed + PET.streakStep * Math.min(fed - 1, PET.streakMax) + (x.n > 1 ? PET.extra : 0);
      const st = weekStars({ gym: run.gym, jogMin: Math.round(run.jog) }, g);
      const liftNow = st.lift >= st.liftMax, jogNow = st.jog >= st.jogMax;
      if (liftNow && !run.lift) gain += PET.goal;
      if (jogNow && !run.jogDone) gain += PET.goal;
      if (liftNow && jogNow && !(run.lift && run.jogDone)) gain += PET.gold;
      run.lift = liftNow; run.jogDone = jogNow;
      score = Math.max(score, Math.min(run.lift || run.jogDone ? 100 : PET.cap, score + gain));
    } else if (t < today) { // today isn't over yet, so it can't count against Buddy
      fed = 0; hungry += 1;
      score = Math.max(0, score - Math.min(PET.hungerMax, PET.hungerStep * hungry));
    }
    days.push({ t, score: Math.round(score), fed: !!x });
  }
  const goalWeek = !!run && week === weekStartOf(new Date()) && (run.lift || run.jogDone);
  const s = Math.round(score), prev = days.length > 1 ? days[days.length - 2].score : s;
  return {
    score: s, tier: petTier(s), trend: s - prev, fedToday: byDay.has(today), streak: fed, hungry, goalWeek,
    nextLoss: Math.min(PET.hungerMax, PET.hungerStep * (hungry + 1)),
    days: Array.from({ length: 7 }, (_, i) => { // always the last 7 days, even before the history starts
      const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 6 + i);
      const t = dayStart(d); return days.find((y) => y.t === t) || { t, score: null, fed: false };
    }),
  };
}
const HEART = (fill) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><defs><clipPath id="hc${fill * 10}"><rect width="${fill * 24}" height="24"/></clipPath></defs>
  <path d="M12 20.6s-7.6-4.6-7.6-10.2a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.6-7.6 10.2-7.6 10.2z" fill="var(--pet-empty)"/>
  ${fill ? `<path clip-path="url(#hc${fill * 10})" d="M12 20.6s-7.6-4.6-7.6-10.2a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.6-7.6 10.2-7.6 10.2z" fill="var(--pet-heart)"/>` : ''}</svg>`;
const BOWL = (full) => `<svg viewBox="0 0 32 24" width="30" height="22" aria-hidden="true">
  ${full ? '<ellipse cx="16" cy="11" rx="10" ry="5" fill="var(--pet-food)"/><circle cx="11" cy="9" r="2.4" fill="var(--pet-food-2)"/><circle cx="19" cy="8" r="2.6" fill="var(--pet-food-2)"/><circle cx="15" cy="7" r="2" fill="var(--pet-food)"/>' : ''}
  <path d="M3 12h26l-2.6 7.2a3 3 0 0 1-2.8 2H8.4a3 3 0 0 1-2.8-2z" fill="${full ? 'var(--pet-bowl)' : 'none'}" stroke="var(--pet-bowl)" stroke-width="2" stroke-linejoin="round"/></svg>`;
/** Buddy drawn in the mood it's in: busy and bouncy when happy, sitting under a rain cloud when sad. */
function petBuddy(p, pose, size, gold) {
  const k = p.tier.k, low = k === 'gloomy' || k === 'sad';
  let img = ART.buddy({ gold, pose: low || k === 'okay' ? 'water' : pose, size });
  if (low) img = img.replace('mascot/water-break.webp', 'mascot/water-break-still.webp');
  const src = (img.match(/src="([^"]+)"/) || [])[1];
  const fx = k === 'ecstatic'
    ? `<span class="pet-fx hearts">${[0, 1, 2].map((i) => `<i style="--i:${i}">${HEART(1)}</i>`).join('')}</span>`
    : low ? `<span class="pet-fx cloud"><svg viewBox="0 0 64 40" aria-hidden="true"><path d="M16 30a10 10 0 0 1 1-20 13 13 0 0 1 24-3 11 11 0 0 1 8 23z" fill="var(--cloud)"/></svg>
        ${k === 'sad' ? '<span class="rain"><i></i><i></i><i></i><i></i></span>' : ''}</span>` : '';
  return `<span class="pet-wrap mood-${k}">${img}${low ? `<span class="pet-tint" style="--src:url('${src}')"></span>` : ''}${fx}</span>`;
}
function petTip(p) {
  if (p.fedToday) {
    if (p.tier.k === 'ecstatic') return p.goalWeek ? 'You hit your goal this week — Buddy is over the moon!' : 'Still glowing from your goal — keep moving to stay here.';
    if (p.score >= PET.cap && !p.goalWeek) return `Fed today · ${plural(p.streak, 'day')} in a row. Hit a weekly goal to make Buddy over the moon.`;
    return `Fed today · ${plural(p.streak, 'day')} in a row. Every extra day in a row feeds Buddy a little more.`;
  }
  if (!p.hungry) return 'Buddy hasn’t eaten today — any workout, jog, class or walk feeds it.';
  if (!p.score) return `${plural(p.hungry, 'day')} without moving — Buddy can’t get any sadder. Move today to start cheering it up.`;
  return `${plural(p.hungry, 'day')} without moving — Buddy gets sadder every day. Move today, or tomorrow costs ♥ ${p.nextLoss}.`;
}
/** Buddy's mood panel on the Train tab: hearts, the last 7 days as food bowls, and what to do next. */
function petSection(p) {
  const hearts = Array.from({ length: 5 }, (_, i) => HEART(Math.max(0, Math.min(1, Math.round(((p.score - i * 20) / 20) * 2) / 2)))).join('');
  const trend = p.trend > 0 ? `<span class="pet-trend up">▲ ${p.trend}</span>` : p.trend < 0 ? `<span class="pet-trend down">▼ ${-p.trend}</span>` : '';
  return `<div class="row q-shelf-l"><span class="lbl grow">Buddy’s mood</span><button class="btn sm ghost" data-act="pet-ics">Daily reminder</button></div>
    <div class="pet mood-${p.tier.k}">
      <div class="row pet-top"><b class="pet-name grow">${p.tier.name}</b>${trend}<span class="num pet-score">♥ ${p.score}</span></div>
      <div class="pet-hearts" role="img" aria-label="Happiness ${p.score} of 100">${hearts}</div>
      <div class="pet-bowls" role="img" aria-label="Fed on ${p.days.filter((d) => d.fed).length} of the last 7 days">${p.days.map((d, i) => `<span class="pet-bowl ${d.fed ? 'fed' : ''} ${i === p.days.length - 1 ? 'today' : ''}">${BOWL(d.fed)}<small>${i === p.days.length - 1 ? 'Today' : new Date(d.t).toLocaleDateString(undefined, { weekday: 'narrow' })}</small></span>`).join('')}</div>
      <div class="small pet-tip">${petTip(p)}</div>
    </div>`;
}
// ---------------------------------------------------------------- treasures: now and then Buddy brings something home
// At most one a day, only on a day you moved. Jogs and walks turn up outdoor finds, gym sessions gym finds, classes class finds;
// hitting a weekly goal guarantees a rare or shiny one. Unfound treasures are preferred so the shelf fills up.
const TREASURES = [
  { id: 'leaf', name: 'Autumn leaf', r: 'common', at: 'jog' },
  { id: 'pebble', name: 'Smooth pebble', r: 'common', at: 'jog' },
  { id: 'feather', name: 'Pigeon feather', r: 'common', at: 'jog' },
  { id: 'flower', name: 'Dandelion puff', r: 'common', at: 'jog' },
  { id: 'acorn', name: 'Perfect acorn', r: 'rare', at: 'jog' },
  { id: 'sock', name: 'Lost sock', r: 'common', at: 'gym' },
  { id: 'hairtie', name: 'Scrunchie', r: 'common', at: 'gym' },
  { id: 'cap', name: 'Bottle cap', r: 'common', at: 'gym' },
  { id: 'sweatband', name: 'Sweatband', r: 'rare', at: 'gym' },
  { id: 'ribbon', name: 'Ribbon bow', r: 'common', at: 'class' },
  { id: 'bead', name: 'Lucky bead', r: 'rare', at: 'class' },
  { id: 'yarn', name: 'Ball of yarn', r: 'common', at: 'any' },
  { id: 'bell', name: 'Little bell', r: 'rare', at: 'any' },
  { id: 'goldfish', name: 'Golden fish', r: 'shiny', at: 'goal' },
  { id: 'crown', name: 'Tiny crown', r: 'shiny', at: 'goal' },
  { id: 'star', name: 'Fallen star', r: 'shiny', at: 'goal' },
];
const T_RARITY = { common: 'Common', rare: 'Rare', shiny: 'Shiny' };
const T_WHERE = { jog: 'on jogs and walks', gym: 'after gym sessions', class: 'after classes', any: 'after any workout', goal: 'on days you hit a weekly goal' };
const treasureOf = (id) => TREASURES.find((t) => t.id === id);
const treasureCount = (id) => db.treasures.filter((x) => x.id === id).length;
/** Roll for a treasure after a log. `what` = lift | pt | jog | class; `goal` = a weekly goal was just reached. */
function rollTreasure(what, goal, p) {
  if (!p.fedToday || db.treasures.some((x) => isoDay(new Date(x.date)) === isoDay(new Date()))) return null;
  if (!goal && Math.random() > Math.min(0.6, 0.3 + 0.1 * Math.max(0, p.streak - 1))) return null;
  const place = what === 'jog' ? 'jog' : what === 'class' ? 'class' : 'gym';
  const rarity = goal ? (Math.random() < 0.5 ? 'shiny' : 'rare') : Math.random() < 0.25 ? 'rare' : 'common';
  const pool = TREASURES.filter((t) => t.r === rarity && (rarity === 'shiny' || t.at === place || t.at === 'any'));
  const fresh = pool.filter((t) => !treasureCount(t.id));
  const t = pick(fresh.length && Math.random() < 0.9 ? fresh : pool);
  const rec = { id: t.id, date: localISO(), via: goal ? 'goal' : place };
  db.treasures.push(rec); save();
  return { t, first: treasureCount(t.id) === 1 };
}
/** The shelf under Buddy's mood: newest finds first, tap for the whole collection. */
function treasureShelf() {
  const found = new Set(db.treasures.map((x) => x.id));
  const recent = [...new Map([...db.treasures].reverse().map((x) => [x.id, x])).values()].slice(0, 6);
  return `<div class="row q-shelf-l"><span class="lbl grow">Treasures</span><button class="btn sm ghost" data-act="treasures">${found.size} of ${TREASURES.length}</button></div>
    <button class="t-shelf" data-act="treasures" aria-label="Open the treasure collection">${recent.length
      ? recent.map((x) => `<span class="t-item r-${treasureOf(x.id).r}">${ART.treasure(x.id, 40, treasureOf(x.id).name)}</span>`).join('')
      : '<span class="small muted">Now and then Buddy brings something home after you move. Nothing yet — go on an outing!</span>'}</button>`;
}
function treasureAlbum() {
  const found = new Set(db.treasures.map((x) => x.id));
  openModal(`<div class="row"><h3 class="grow">Buddy’s treasures</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <p class="small muted">${found.size} of ${TREASURES.length} found. Different places turn up different things — and hitting a weekly goal always brings back something special.</p>
    <div class="t-album">${TREASURES.map((t) => {
      const n = treasureCount(t.id), first = n ? db.treasures.find((x) => x.id === t.id) : null;
      return `<div class="t-card r-${t.r} ${n ? '' : 'locked'}"><span class="t-pic">${ART.treasure(t.id, 52, n ? t.name : 'Not found yet')}</span>
        <b>${n ? esc(t.name) : '???'}</b><span class="small muted">${n ? `${T_RARITY[t.r]}${n > 1 ? ` · ×${n}` : ''} · ${shortDate(new Date(first.date).getTime())}` : `${T_RARITY[t.r]} · found ${T_WHERE[t.at]}`}</span></div>`;
    }).join('')}</div>`, { close: closeModal });
}

// ---------------------------------------------------------------- nudges: Buddy lets you know when you've stayed in too long
/** Shown on the Train tab once yesterday went by without moving, or in the evening of a day without moving yet. */
function petNudgeLevel(p = petState()) {
  if (p.fedToday || db.petLater === isoDay(new Date())) return 0;
  if (p.hungry >= 4) return 3;
  if (p.hungry >= 2) return 2;
  if (p.hungry >= 1 || new Date().getHours() >= 17) return 1;
  return 0;
}
function petNudge(p) {
  const lvl = petNudgeLevel(p); if (!lvl) return '';
  const nd = nextDay(), d = plural(p.hungry, 'day');
  const [title, sub] = !p.hungry ? ['Buddy’s waiting by the door', 'Still time to move today — even a short walk feeds Buddy.']
    : lvl === 1 ? ['Buddy waited by the door all day yesterday', 'Move today before Buddy gets gloomy.']
    : lvl === 2 ? [`Buddy’s sitting on your sneakers · ${d}`, `Every day without moving hurts a little more. Tomorrow costs ♥ ${p.nextLoss}.`]
    : [`Buddy stopped waiting by the door · ${d}`, 'Buddy misses you. One workout, jog or class starts cheering it up.'];
  return `<section class="card pet-nudge lvl-${lvl}">
    <div class="row"><span class="pn-cat">${petBuddy(p, 'water', 72)}</span>
      <div class="grow"><b>${title}</b><div class="small muted">${sub}</div></div></div>
    <div class="row pn-acts">${nd ? `<button class="btn sm primary" data-act="start" data-day="${nd.id}">Start workout</button>` : ''}
      <button class="btn sm soft" data-act="quick-log" data-k="jog">Log a jog</button><span class="grow"></span>
      <button class="btn sm ghost" data-act="pet-later">Later</button></div>
  </section>`;
}
/** A daily calendar alarm — web apps can't schedule notifications on their own. */
function petReminderIcs() {
  const d = new Date(); d.setHours(18, 0, 0, 0);
  const ymd = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Swole Cat//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:buddy-daily-${ymd}@swole-cat`, `DTSTAMP:${stamp}`,
    `DTSTART:${ymd}T180000`, `DTEND:${ymd}T181500`, 'RRULE:FREQ=DAILY', 'SUMMARY:Feed Buddy — move today', 'DESCRIPTION:Any workout\\, jog\\, class or walk keeps Buddy happy. Open Swole Cat to log it.',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Buddy is waiting by the door', 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  const file = new File([lines.join('\r\n')], 'buddy-daily-reminder.ics', { type: 'text/calendar' });
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url;
  if (!/iPhone|iPad/i.test(navigator.userAgent)) a.download = file.name; // iPhone opens it straight into Calendar
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Adding a daily 6 pm reminder — change the time in Calendar');
}
/** One week in detail: medal, goals and every workout day by day. Arrows step through earlier weeks. */
function weekModal(ws) {
  const g = db.goals, cur = weekStartOf(new Date());
  ws = weekStartOf(new Date(Math.min(ws, cur) + 12 * 36e5)); // snap (DST-safe)
  const w = weekStats(ws), st = weekStars(w, g), m = medalOf(st);
  const first = db.sessions.reduce((a, x) => Math.min(a, new Date(x.date).getTime()), Infinity);
  const hasPrev = isFinite(first) && ws - 7 * 864e5 >= weekStartOf(new Date(first)) - 1;
  const end = ws + 6 * 864e5;
  const label = ws === cur ? 'This week' : ws === weekStartOf(new Date(Date.now() - 7 * 864e5)) ? 'Last week' : `Week of ${shortDate(ws)}`;
  const days = Array.from({ length: 7 }, (_, i) => {
    const t = ws + i * 864e5;
    const ss = db.sessions.filter((x) => dayStart(new Date(x.date)) === dayStart(new Date(t + 12 * 36e5))).sort((a, b) => (a.date < b.date ? -1 : 1));
    return { t, ss };
  });
  const row = (s) => {
    const k = kindOf(s), jm = Math.round(jogSecs(s) / 60);
    const art = k === 'pt' ? ART.flex(28) : k === 'class' ? ART.dance(28) : k === 'cardio' || jm ? ART.jog(28) : ART.lift(28);
    const bits = [k === 'pt' ? 'PT' : k === 'self' ? 'Own' : k === 'class' ? 'Class' : '', jm ? `${jm} min jog` : s.duration ? fmtDur(s.duration) : '', s.distance ? `${s.distance} km` : ''].filter(Boolean);
    return `<button class="wk-s" data-act="m:open" data-id="${s.id}"><span class="wk-a">${art}</span><span class="grow"><b>${esc(s.dayName || 'Workout')}</b><span class="small muted">${bits.join(' · ')}</span></span><span class="chev faint">${ICON.chev}</span></button>`;
  };
  openModal(`
    <div class="row"><button class="icon-btn" data-act="m:prev" aria-label="Earlier week" ${hasPrev ? '' : 'disabled'}>‹</button>
      <div class="grow" style="text-align:center"><h3 style="margin:0">${label}</h3><div class="small muted">${shortDate(ws)} – ${shortDate(end)}</div></div>
      <button class="icon-btn" data-act="m:next" aria-label="Later week" ${ws < cur ? '' : 'disabled'}>›</button></div>
    <div class="wk-head"><span class="wk-bd" aria-hidden="true">${ART.buddy({ m: w.gym / st.liftMax, j: w.jogMin / (st.jogMax * st.per), gold: m === 'gold', pose: pick([...LIFT_POSES, ...(w.jogMin ? RUN_POSES : [])]), size: 92 })}</span>
      <span class="q-medal ${m || 'none'}" aria-hidden="true">${medalArt(m, 44)}</span>
      <div class="grow"><div class="q-score num"><b>${st.total}</b> / ${st.max} ★</div>
        <div class="small muted">${m ? `${MEDALS[m][1]} week` : 'No medal'}${m === 'gold' ? ' — every star earned!' : ''}</div></div></div>
    <div class="wk-tiles">
      <div class="wk-t tile-lav"><span class="il">${ART.lift(26)}</span><b class="num">${w.gym}<small> / ${g.sessions}</small></b><span class="small muted">lifts${w.pt ? ` · ${w.pt} with PT` : ''}</span></div>
      <div class="wk-t tile-peach"><span class="il">${ART.jog(26)}</span><b class="num">${w.jogMin}<small> / ${g.jogMin}</small></b><span class="small muted">min jogging</span></div>
      <div class="wk-t tile-mint"><span class="il">${ART.dance(26)}</span><b class="num">${w.classes}</b><span class="small muted">${w.classes === 1 ? 'class' : 'classes'}</span></div>
    </div>
    <div class="wk-days">${days.map((d) => `<div class="wk-d ${d.ss.length ? 'on' : ''}"><div class="wk-dl">${new Date(d.t).toLocaleDateString(undefined, { weekday: 'short' })}<span class="num">${new Date(d.t).getDate()}</span></div>
      <div class="grow">${d.ss.length ? d.ss.map(row).join('') : `<span class="small faint">${d.t > Date.now() ? '—' : 'Rest'}</span>`}</div></div>`).join('')}</div>
    <div class="actions"><button class="btn primary" data-act="m:close">Done</button></div>`,
  {
    close: closeModal,
    prev: () => weekModal(ws - 7 * 864e5),
    next: () => weekModal(ws + 7 * 864e5),
    open: (el) => { const s = db.sessions.find((x) => x.id === el.dataset.id); if (s) { closeModal(); openSessionEditor(s, false); } },
  });
}
function questLine(st, w, daysLeft) {
  const m = medalOf(st);
  if (m === 'gold') return 'All stars earned — gold week!';
  const next = m === 'silver' ? 'gold' : m === 'bronze' ? 'silver' : 'bronze';
  const need = medalNeed(st, next) - st.total;
  const liftLeft = st.liftMax - st.lift, jogLeftMin = Math.max(0, Math.round(st.jogMax * st.per - w.jogMin));
  const bits = [];
  if (liftLeft) bits.push(plural(liftLeft, 'lift'));
  if (jogLeftMin) bits.push(`${jogLeftMin} min jog`);
  return `<b>${plural(need, 'star')}</b> to ${MEDALS[next][1]} · gold needs ${bits.join(' + ')} in ${plural(daysLeft + 1, 'day')}`;
}
/** Confetti burst for a newly earned star (skipped with reduced motion). */
function celebrate(msg) {
  if (msg) toast(msg);
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const bits = ['★', '✦', '•', '✧', '★'];
  box.innerHTML = Array.from({ length: 26 }, (_, i) => `<span style="left:${Math.random() * 100}%;animation-delay:${(Math.random() * 0.3).toFixed(2)}s;font-size:${Math.round(14 + Math.random() * 14)}px">${bits[i % bits.length]}</span>`).join('');
  document.body.appendChild(box); setTimeout(() => box.remove(), 2400);
}
function weekCard() {
  const g = db.goals, now = new Date(), ws = weekStartOf(now), w = weekStats(ws);
  const daysLeft = 6 - ((now.getDay() + 6) % 7);
  const st = weekStars(w, g), m = medalOf(st), q = questStats(ws, g), pet = petState();
  // celebrate stars earned since the card was last shown
  const prev = db.quest && db.quest.ws === ws ? db.quest.stars : null;
  if (prev !== st.total) {
    if (prev != null && st.total > prev) {
      const mPrev = medalOf({ ...st, total: prev });
      setTimeout(() => celebrate(m && m !== mPrev ? `${MEDALS[m][0]} ${MEDALS[m][1]} unlocked! ${st.total}/${st.max} ★` : `⭐ Star earned — ${st.total}/${st.max} this week`), 350);
    }
    db.quest = { ws, stars: st.total }; save();
  }
  return `<section class="card week quest"><div class="q-hero mood-${pet.tier.k}">
    <div class="row"><b class="grow">Weekly quest</b>
      <span class="pill num ip" title="${q.stars} stars all-time">${ART.star(18)} Lv ${q.level}</span>
      <span class="pill num ip ${q.streak ? 'streak' : ''}" title="Gold weeks in a row">${ART.flame(18)} ${q.streak}</span></div>
    ${buddyBlock(pet)}
    <div class="q-head">
      <div class="q-medal ${m || 'none'}" aria-hidden="true">${medalArt(m, 46)}</div>
      <div class="grow"><div class="q-score num"><b>${st.total}</b> / ${st.max} ★</div>
        <div class="small muted">${questLine(st, w, daysLeft)}</div></div>
    </div>
    <div class="q-lv" title="${q.toNext} stars to level ${q.level + 1}"><span style="width:${q.lvPct}%"></span></div>
    <div class="q-lvtxt">${plural(q.toNext, 'star')} to level ${q.level + 1}${q.streak ? ` · ${plural(q.streak, 'gold week')} in a row` : ' · win gold to start a streak'}</div>
    </div>
    <div class="q-tiles"><div class="goal tile-lav"><div class="row"><span class="grow il">${ART.lift(30)}Weight lifting${w.classes ? ` <span class="pill">+${plural(w.classes, 'class')}</span>` : ''}</span><span class="num"><b>${w.gym}</b> / ${g.sessions}</span></div>
      ${liftBadges(w, g)}</div>
    <div class="goal tile-peach"><div class="row"><span class="grow il">${ART.jog(30)}Jogging</span><span class="num"><b>${w.jogMin}</b> / ${g.jogMin} min</span></div>
      ${jogRoad(w, st)}</div></div>
    <div class="row q-actions"><button class="btn soft grow il" data-act="pt-log">${ART.flex(26)} Log a PT session</button></div>
    ${petSection(pet)}
    ${treasureShelf()}
  </section>`;
}

// ---------------------------------------------------------------- surprises (after logging / completing goals)
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function questSnap() {
  const g = db.goals, ws = weekStartOf(new Date()), w = weekStats(ws), st = weekStars(w, g), q = questStats(ws, g);
  return { ws, w, st, m: medalOf(st), lv: q.level, streak: q.streak, pet: petState() };
}
const POPS = {
  lift: [['lift', 'Beast mode!'], ['flex', 'Stronger than yesterday'], ['flame', 'On fire!'], ['lift', 'Gains incoming'], ['flex', 'Strong like a bear'], ['star', 'Lift-off!']],
  pt: [['lift', 'Great PT session!'], ['star', 'Coach-approved!'], ['flame', 'PT crushed it — and so did you']],
  jog: [['jog', 'Zoom zoom!'], ['flame', 'Speedy legs!'], ['jog', 'Runner’s high!'], ['star', 'Cheetah mode'], ['jog', 'Miles in the bank']],
  class: [['dance', 'Class crushed!'], ['dance', 'Nice moves!'], ['star', 'Bonus energy!']],
};
const FX = ['pop', 'spin', 'bounce', 'rocket', 'wobble'];
function fanfare(big) {
  if (big) { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.22, 0.25)); buzz([60, 40, 60, 40, 160]); }
  else { tone(784, 0, 0.12, 0.2); tone(1175, 0.1, 0.18, 0.2); buzz(40); }
}
/** One surprise card in the middle of the screen; tap or wait to close. Returns a promise when it's gone. */
function showSurprise({ emoji, title, sub, big, grow }) {
  return new Promise((done) => {
    const fx = big ? 'big' : pick(FX);
    const el = document.createElement('div');
    el.className = `surprise fx-${grow ? 'grow' : fx}`; el.setAttribute('role', 'status');
    const sparks = Array.from({ length: big ? 0 : 12 }, (_, i) => `<span style="--a:${i * 30 + Math.round(Math.random() * 14)}deg">${pick(['✦', '★', '✧', '•'])}</span>`).join('');
    const fw = big ? Array.from({ length: 5 }, () => `<div class="fw" style="left:${10 + Math.random() * 80}%;top:${8 + Math.random() * 45}%;animation-delay:${(Math.random() * 0.9).toFixed(2)}s">${
      Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * (360 / 14)}deg;background:${pick(['#6a3de8', '#f2557a', '#f7b52b', '#22a55a', '#4b9ef5'])}"></i>`).join('')}</div>`).join('') : '';
    const pic = grow ? ART.buddy({ m: grow.from.m, j: grow.from.j, gold: grow.gold, pose: grow.pose, size: 190 }) : emoji.startsWith('<') ? emoji : ART[emoji] ? ART[emoji](big ? 120 : 100) : emoji;
    el.innerHTML = `${fw}<div class="sp-card"><div class="sp-emoji">${pic}</div><div class="sp-burst" aria-hidden="true">${sparks}</div>
      <div class="sp-title">${title}</div>${sub ? `<div class="sp-sub">${sub}</div>` : ''}</div>`;
    document.body.appendChild(el);
    fanfare(big);
    if (big) celebrate('');
    let gone = false;
    const close = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => { el.remove(); done(); }, 260); };
    el.addEventListener('click', close);
    if (grow) setTimeout(() => { const bd = el.querySelector('.buddy'); ART.buddySet(bd, grow.to.m, grow.to.j); el.querySelector('.sp-emoji').classList.add(grow.run ? 'r-jump' : 'r-flex'); }, 650);
    setTimeout(close, big ? 3400 : grow ? 2900 : 2100);
  });
}
/** Compare the weekly quest before/after a log and pick the best surprise(s). */
async function surpriseAfterLog(before, what) {
  const a = questSnap();
  db.quest = { ws: a.ws, stars: a.st.total }; save(); // so the Train card doesn't celebrate twice
  const ev = [];
  if (a.m === 'gold' && before.m !== 'gold') {
    ev.push({ big: true, emoji: 'trophy', title: 'GOLD WEEK!', sub: `All ${a.st.max} stars earned${a.streak > 1 ? ` · ${a.streak} gold weeks in a row` : ' · your streak starts now'}` });
  } else {
    if (a.st.lift >= a.st.liftMax && before.st.lift < before.st.liftMax) ev.push({ big: true, emoji: 'lift', title: 'Lifting goal smashed!', sub: `${a.st.liftMax} sessions this week — every ⭐ earned` });
    if (a.st.jog >= a.st.jogMax && before.st.jog < before.st.jogMax) ev.push({ big: true, emoji: 'flag', title: `${Math.round((a.st.jogMax * a.st.per) / 60)} hours run!`, sub: 'Jogging goal complete' });
    if (!ev.length && a.m && a.m !== before.m) ev.push({ emoji: ART.medal(a.m, 100), title: `${MEDALS[a.m][1]} unlocked!`, sub: `${a.st.total}/${a.st.max} ★ this week` });
  }
  if (a.lv > before.lv) ev.push({ emoji: 'star', title: `Level ${a.lv}!`, sub: 'Level up — keep stacking stars' });
  // a lifting session → Buddy's muscles swell; a jog → Buddy's legs and sneakers grow. New pose every time.
  const lifted = a.w.gym > before.w.gym, ran = a.w.jogMin > before.w.jogMin;
  if (lifted || ran) {
    const lp = (x) => ({ m: x.w.gym / x.st.liftMax, j: x.w.jogMin / (x.st.jogMax * x.st.per) });
    const grow = { from: lp(before), to: lp(a), gold: a.m === 'gold', run: !lifted, pose: nextPose(lifted ? LIFT_POSES : RUN_POSES) };
    ui.cardPose = grow.pose; // the quest card keeps the pose from the celebration
    const head = ev[0];
    if (head && head.big) { head.grow = grow; head.emoji = ''; } else {
      const toGoal = Math.max(0, Math.round(a.st.jogMax * a.st.per - a.w.jogMin));
      ev.unshift(lifted ? {
        grow, emoji: '', title: a.w.gym >= a.st.liftMax && before.w.gym < a.st.liftMax ? 'MAX MUSCLE!' : pick(['Muscles grew!', 'Look at these guns!', 'Bicep upgrade!', 'Getting swole!', 'Pump unlocked!']),
        sub: `Buddy’s muscle power ${a.w.gym}/${a.st.liftMax}${a.st.total > before.st.total ? ` · +${a.st.total - before.st.total} ${ART.star(20)}` : ''}`,
      } : {
        grow, emoji: '', title: pick(['Legs leveled up!', 'Zoom zoom!', 'Speedy sneakers!', 'Calves of steel!', 'Running machine!']),
        sub: `Buddy’s leg power ${a.w.jogMin}/${Math.round(a.st.jogMax * a.st.per)} min${a.st.total > before.st.total ? ` · +${a.st.total - before.st.total} ${ART.star(20)}` : toGoal ? ` · ${toGoal} min to go` : ''}`,
      });
      if (ev.length > 2) ev.length = 2;
    }
  }
  if (!ev.length) {
    const [emoji, title] = pick(POPS[what] || POPS.lift);
    const gained = a.st.total - before.st.total;
    const toJogStar = Math.max(0, Math.round((a.st.jog + 1) * a.st.per - a.w.jogMin));
    const sub = gained > 0 ? `+${gained} ${ART.star(20)} — ${a.st.total}/${a.st.max} this week`
      : what === 'jog' && a.st.jog < a.st.jogMax ? `${toJogStar} more min to your next ${ART.star(20)}`
      : what === 'class' ? 'Bonus workout — nice!' : `${a.st.total}/${a.st.max} ★ this week`;
    ev.push({ emoji, title, sub });
  }
  for (const e of ev.slice(0, 2)) await showSurprise(e); // eslint-disable-line no-await-in-loop
  // Buddy eats: cheer-up card when the mood goes up a level, otherwise a quick note
  const p = petState(), was = before.pet;
  if (was && p.score > was.score) {
    if (PET_TIERS.indexOf(p.tier) < PET_TIERS.indexOf(was.tier)) {
      await showSurprise({ emoji: petBuddy(p, nextPose(LIFT_POSES), 150, a.m === 'gold'), title: p.tier.k === 'ecstatic' ? 'Buddy is over the moon!' : 'Buddy cheered up!', sub: `${was.tier.name} → ${p.tier.name} · ♥ ${was.score} → ${p.score}` });
    } else toast(`Buddy ate! ♥ ${was.score} → ${p.score}`);
    render();
  }
  const goal = (a.st.lift >= a.st.liftMax && before.st.lift < before.st.liftMax) || (a.st.jog >= a.st.jogMax && before.st.jog < before.st.jogMax);
  const found = rollTreasure(what, goal, p);
  if (found) {
    await showSurprise({ emoji: `<span class="sp-treasure r-${found.t.r}">${ART.treasure(found.t.id, 120)}</span>`, title: goal ? 'Buddy found something special!' : 'Buddy brought you a treasure!',
      sub: `${found.t.name} · ${T_RARITY[found.t.r]}${found.first ? ' · new for the shelf!' : ` · ×${treasureCount(found.t.id)}`}` });
    render();
  }
}

/** Body-scan card on the Train tab: when the next scan is due and how many measures need work. */
function scanCard() {
  const sc = sortedScans();
  if (!sc.length) {
    return `<button class="card day-card" data-act="go-body"><div class="grow"><div class="title">Body scan</div>
      <div class="sub">Add your body scan to see where you’re healthy and what to work on</div></div><span class="chev faint">${ICON.chev}</span></button>`;
  }
  const latest = sc[sc.length - 1], items = scoreItems(latest), work = items.filter((x) => x.st.cls === 'warn').length;
  return `<button class="card day-card" data-act="go-body"><div class="grow">
      <div class="row"><span class="title grow">Body scan</span><span class="small muted">next scan ${nextScanText(latest)}</span></div>
      <div class="sub">${items.length ? `<span class="st good">✓ ${items.length - work} healthy</span> · <span class="st ${work ? 'warn' : 'good'}">${work ? `▼ ${work} to work on` : 'nothing to work on'}</span>` : `Last scan ${shortDate(latest.date)}`}</div>
    </div><span class="chev faint">${ICON.chev}</span></button>`;
}

// ---------------------------------------------------------------- membership & PT pack
// Stored only on the device (db.membership). Notice deadline = end of term minus the notice period.
const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayFrom = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const longDate = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function memInfo() {
  const m = db.membership; if (!m || !m.start) return null;
  const s = new Date(dayFrom(m.start));
  const end = new Date(s.getFullYear(), s.getMonth() + (toNum(m.months) || 0), s.getDate()).getTime();
  const deadline = end - (toNum(m.noticeDays) || 0) * 864e5;
  const today = dayStart(new Date());
  const daysToDeadline = Math.round((deadline - today) / 864e5), daysToEnd = Math.round((end - today) / 864e5);
  const ptFrom = dayFrom(m.ptStart || m.start);
  const ptLogged = db.sessions.filter((x) => kindOf(x) === 'pt' && new Date(x.date).getTime() >= ptFrom).length;
  const ptUsed = Math.max(0, ptLogged + (toNum(m.ptAdjust) || 0)), ptTotal = toNum(m.ptTotal) || 0, ptLeft = Math.max(0, ptTotal - ptUsed);
  const perWeek = Math.max(1, toNum(db.goals.pt) || 2);
  const ptOut = ptLeft ? today + Math.ceil(ptLeft / perWeek) * 7 * 864e5 : null;
  return { m, start: s.getTime(), end, deadline, today, daysToDeadline, daysToEnd, ptUsed, ptLeft, ptTotal, ptOut, perWeek };
}
const memUrgent = (i) => i && !i.m.decision && i.daysToDeadline <= 14 && i.daysToDeadline >= 0;

/** Timeline: start → notice deadline → end of term, with today marked. */
function memTimeline(i) {
  const span = i.end - i.start || 1, X = (t) => Math.max(0, Math.min(100, ((t - i.start) / span) * 100));
  return `<div class="mtl" role="img" aria-label="Membership ${longDate(i.start)} to ${longDate(i.end)}; notice deadline ${longDate(i.deadline)}">
      <div class="mtl-bar"><span style="width:${X(i.today)}%"></span>
        <i class="mtl-notice" style="left:${X(i.deadline)}%"></i>
        ${i.today >= i.start && i.today <= i.end ? `<b class="mtl-today" style="left:${X(i.today)}%">Today</b>` : ''}</div>
      <div class="mtl-lab"><span>${shortDate(i.start)}<br><em>Start</em></span>
        <span class="n" style="left:${X(i.deadline)}%">${shortDate(i.deadline)}<br><em>Notify by</em></span>
        <span class="e">${shortDate(i.end)}<br><em>Ends</em></span></div>
    </div>`;
}
/** PT pack as a grid of squares: filled = used. */
function ptGrid(i) {
  if (!i.ptTotal) return '';
  return `<div class="ptg" role="img" aria-label="${i.ptUsed} of ${i.ptTotal} PT sessions used">${Array.from({ length: i.ptTotal }, (_, k) =>
    `<span class="${k < i.ptUsed ? 'on' : ''}" title="Session ${k + 1}${k < i.ptUsed ? ' — used' : ''}"></span>`).join('')}</div>`;
}
function membershipCard() {
  const i = memInfo();
  if (!i) {
    return `<button class="card day-card" data-act="mem-edit"><div class="grow"><div class="title">Membership &amp; PT pack</div>
      <div class="sub">Track your PT sessions and the date you must give notice by</div></div><span class="chev faint">${ICON.chev}</span></button>`;
  }
  const d = i.m.decision;
  let status;
  if (d === 'cancel') status = `<span class="pill">✓ Cancel notice given${i.m.decisionDate ? ` ${shortDate(dayFrom(i.m.decisionDate))}` : ''}</span>`;
  else if (d === 'continue') status = '<span class="pill accent">✓ Continuing</span>';
  else if (i.daysToDeadline < 0) status = '<span class="pill">Notice date passed — it continues</span>';
  else status = `<span class="pill ${i.daysToDeadline <= 14 ? 'warnpill' : ''} num">${i.daysToDeadline <= 14 ? '⚠ ' : ''}${i.daysToDeadline === 0 ? 'Notify today' : `${i.daysToDeadline} days to decide`}</span>`;
  return `<section class="card mem ${memUrgent(i) ? 'urgent' : ''}">
    <div class="row"><b class="grow">Membership</b>${status}</div>
    ${memTimeline(i)}
    ${!d && i.daysToDeadline >= 0 ? `<div class="small muted" style="margin-top:8px">To stop after ${longDate(i.end)}, tell the gym on or before <b style="color:var(--text)">${longDate(i.deadline)}</b>.</div>` : ''}
    <div class="row" style="margin-top:10px;flex-wrap:wrap">
      ${!d && i.daysToDeadline >= 0 ? '<button class="btn sm soft" data-act="mem-ics">📅 Add reminders</button><button class="btn sm ghost" data-act="mem-decide">I’ve decided…</button>' : ''}
      <button class="btn sm ghost" data-act="mem-edit">Edit</button></div>
    ${i.ptTotal ? `<div class="goal" style="margin-top:14px"><div class="row"><span class="grow">PT sessions</span><span class="num"><b>${i.ptLeft}</b> left of ${i.ptTotal}</span></div>
      ${ptGrid(i)}
      <div class="small muted">${i.ptLeft ? `At ${i.perWeek}/week the pack runs out ~${shortDate(i.ptOut)}${i.ptOut > i.deadline && !d ? ' — after your notice date' : ''}.` : 'All PT sessions used.'}</div></div>` : ''}
  </section>`;
}
function memModal() {
  const m = db.membership || {};
  openModal(`<div class="row"><h3 class="grow">Membership &amp; PT pack</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <p class="small muted">Stored only on this device.</p>
    <div class="scan-grid">
      <div><label class="lbl">Membership start</label><input type="date" class="field" id="mm-start" value="${esc(m.start || '')}"></div>
      <div><label class="lbl">Length (months)</label><input class="field" id="mm-months" inputmode="numeric" value="${esc(m.months ?? 3)}"></div>
      <div><label class="lbl">Notice needed (days)</label><input class="field" id="mm-notice" inputmode="numeric" value="${esc(m.noticeDays ?? 30)}"></div>
      <div><label class="lbl">PT sessions bought</label><input class="field" id="mm-pt" inputmode="numeric" value="${esc(m.ptTotal ?? '')}" placeholder="e.g. 20"></div>
      <div><label class="lbl">PT pack start</label><input type="date" class="field" id="mm-ptstart" value="${esc(m.ptStart || m.start || '')}"></div>
      <div><label class="lbl">PT used, not logged</label><input class="field" id="mm-adj" inputmode="numeric" value="${esc(m.ptAdjust ?? 0)}"></div>
    </div>
    <p class="small faint" style="margin-top:8px">PT sessions count automatically from workouts logged as “With PT” from the pack start. Use “used, not logged” for any you didn’t log.</p>
    <div class="actions">${db.membership ? '<button class="btn danger" data-act="m:del">Remove</button>' : '<button class="btn" data-act="m:close">Cancel</button>'}<button class="btn primary" data-act="m:save">Save</button></div>`,
  {
    close: closeModal,
    del: () => { db.membership = null; save(); closeModal(); renderView(); },
    save: () => {
      const start = $('#mm-start').value; if (!start) { toast('Enter the start date'); return; }
      db.membership = { ...(db.membership || {}), start, months: toNum($('#mm-months').value) || 1, noticeDays: toNum($('#mm-notice').value) ?? 0,
        ptTotal: toNum($('#mm-pt').value) || 0, ptStart: $('#mm-ptstart').value || start, ptAdjust: toNum($('#mm-adj').value) || 0 };
      save(); closeModal(); toast('Saved'); renderView();
    },
  });
}
function memDecide() {
  const i = memInfo();
  openModal(`<h3>Membership decision</h3>
    <p class="muted">Your current term ends ${longDate(i.end)}. Notice is due by ${longDate(i.deadline)}.</p>
    <div class="stack" style="margin-top:12px">
      <button class="btn big primary" data-act="m:keep">I’m continuing</button>
      <button class="btn big" data-act="m:cancel">I’ve given notice to cancel</button>
      <button class="btn big ghost" data-act="m:close">Not yet</button></div>`,
  {
    close: closeModal,
    keep: () => { db.membership.decision = 'continue'; db.membership.decisionDate = isoDay(Date.now()); save(); closeModal(); renderView(); },
    cancel: () => { db.membership.decision = 'cancel'; db.membership.decisionDate = isoDay(Date.now()); save(); closeModal(); renderView(); },
  });
}
/** Calendar file: a heads-up 7 days before the notice date and one on the day (9 am, with alerts). */
function memIcs() {
  const i = memInfo(); if (!i) return;
  const ymd = (t) => isoDay(t).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = (t, title, desc, id) => ['BEGIN:VEVENT', `UID:${id}-${ymd(t)}@gym-log`, `DTSTAMP:${stamp}`, `DTSTART:${ymd(t)}T090000`, `DTEND:${ymd(t)}T093000`,
    `SUMMARY:${title}`, `DESCRIPTION:${desc}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT'];
  const desc = `Gym membership ends ${longDate(i.end)}. To cancel\\, give notice by ${longDate(i.deadline)}.`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym Log//EN', 'CALSCALE:GREGORIAN',
    ...ev(i.deadline - 7 * 864e5, 'Decide: keep gym membership? (notice due in 7 days)', desc, 'mem-wk'),
    ...ev(i.deadline, 'Last day to give gym membership notice', desc, 'mem-day'), 'END:VCALENDAR'];
  const file = new File([lines.join('\r\n')], 'gym-membership-reminders.ics', { type: 'text/calendar' });
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url;
  if (!/iPhone|iPad/i.test(navigator.userAgent)) a.download = file.name; // iPhone opens it straight into Calendar
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Opening calendar reminders…');
}

// ---------------------------------------------------------------- daily stars (birth chart from Settings; computed on device)
// Low-precision positions (about 1–2°): good enough for signs. Houses are whole-sign from the rising sign.
const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const GLYPH = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'].map((g) => `${g}︎`);
// birthplace → [latitude, longitude, standard UTC offset in hours]
const PLACES = {
  'Taiwan (Taipei)': [25.03, 121.57, 8], 'Taiwan (Taichung)': [24.15, 120.67, 8], 'Taiwan (Kaohsiung)': [22.63, 120.30, 8],
  'Hong Kong': [22.32, 114.17, 8], Singapore: [1.35, 103.82, 8], 'Kuala Lumpur': [3.14, 101.69, 8], Shanghai: [31.23, 121.47, 8],
  Tokyo: [35.68, 139.69, 9], Seoul: [37.57, 126.98, 9], Sydney: [-33.87, 151.21, 10], Melbourne: [-37.81, 144.96, 10],
  London: [51.51, -0.13, 0], 'New York': [40.71, -74.01, -5], 'Los Angeles': [34.05, -118.24, -8],
};
const rad = (d) => (d * Math.PI) / 180, norm360 = (d) => ((d % 360) + 360) % 360;
const jdDays = (ms) => ms / 864e5 + 2440587.5 - 2451545.0; // days since J2000
function sunLon(d) { const g = rad(357.529 + 0.98560028 * d); return norm360(280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)); }
function moonLon(d) {
  const L = 218.316 + 13.176396 * d, M = rad(134.963 + 13.064993 * d), Ms = rad(357.529 + 0.98560028 * d), D = rad(297.850 + 12.190749 * d), F = rad(93.272 + 13.229350 * d);
  return norm360(L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F));
}
function ascLon(d, lat, lon) {
  const ramc = rad(norm360(280.46061837 + 360.98564736629 * d + lon)), eps = rad(23.4393);
  return norm360((Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(rad(lat)) * Math.sin(eps))) * 180) / Math.PI);
}
/** Natal Sun / Moon / Rising from Settings, or null if no birth date. */
function natalChart() {
  const s = db.settings; if (!s.birthDate) return null;
  const [y, m, dd] = s.birthDate.split('-').map(Number);
  const [hh, mi] = String(s.birthTime || '12:00').split(':').map(Number);
  const pl = PLACES[s.birthPlace] || PLACES['Taiwan (Taipei)'];
  const ut = Date.UTC(y, m - 1, dd, hh, mi) - pl[2] * 36e5, d = jdDays(ut);
  const sign = (lon) => Math.floor(lon / 30);
  return { sun: sign(sunLon(d)), moon: s.birthTime ? sign(moonLon(d)) : null, rising: s.birthTime ? sign(ascLon(d, pl[0], pl[1])) : null };
}
const HOUSE_READ = [
  ['All about you', ['The Moon is in your sign — your feelings are loud today. Lead with them.', 'You’re the main character today. A solo workout where you set the pace suits you.']],
  ['Treat yourself', ['Comfort and money are on your mind. A slow, steady session and a good meal will ground you.', 'Your senses are switched on — enjoy good food, music and a calm stretch.']],
  ['Chatty day', ['Your mind is busy and curious. Messages, short trips and a podcast walk feel good.', 'Talk it out — a quick catch-up with someone could lift your mood.']],
  ['Home & heart', ['You want to nest. Rest, family time or a home workout fits better than a crowded gym.', 'Feelings run deep today. Be gentle with yourself and keep plans cosy.']],
  ['Play day', ['Fun and creativity glow. Try a class, dance or something new — joy is the goal.', 'Your Leo spark is lit. Do the thing that makes you feel like yourself.']],
  ['Get it done', ['A productive, tidy-up kind of day. Routines, meal prep and a solid training session all click.', 'Small habits pay off today. Tick boxes and look after your body.']],
  ['People day', ['Others pull your focus. Train with a friend or your PT — teamwork helps.', 'Relationships take centre stage. Meet people halfway and enjoy the company.']],
  ['Go deep', ['Intense feelings may surface. A hard workout is a great outlet; sleep early.', 'Let something go today. Good day for honest talks and real rest.']],
  ['Big picture', ['Restless and optimistic — get outside, go somewhere new, or plan an adventure.', 'Learning and exploring feel good. A new route for your jog would be perfect.']],
  ['Work mode', ['Ambition is up. Focus on goals and give your best — then switch off.', 'Responsibilities call. Structure your day; a short, efficient workout fits.']],
  ['Friends & future', ['Social and hopeful. Group plans, friends and a class workout lift you.', 'Think about what you want next — and who you want around you.']],
  ['Recharge', ['Your battery is low-ish. Quiet time, a nap or gentle yoga is the win today.', 'Rest and reflect. Journal, sleep well, and don’t overbook yourself.']],
];
const ASPECT_NOTE = { 0: 'The Moon sits on your Sun — energy and confidence are high.', 4: 'The Moon flows with your Sun — things click easily.', 8: 'The Moon flows with your Sun — things click easily.',
  3: 'The Moon squares your Sun — a bit of friction, so pace yourself.', 9: 'The Moon squares your Sun — a bit of friction, so pace yourself.', 6: 'The Moon opposes your Sun — balance your needs with others’.' };
function phaseNote(a) {
  if (a < 20 || a > 345) return ['🌑', 'New Moon — set one small intention.'];
  if (a > 165 && a < 195) return ['🌕', 'Full Moon — emotions peak; a good day to release, not to start.'];
  return a < 180 ? [a < 90 ? '🌒' : '🌔', 'Waxing Moon — build momentum.'] : [a < 270 ? '🌖' : '🌘', 'Waning Moon — wind down and tidy up.'];
}
/** Today's reading: where the Moon is now, relative to your chart. */
function dailyStars() {
  const nat = natalChart(); if (!nat) return null;
  const d = jdDays(Date.now()), ml = moonLon(d), sl = sunLon(d), mSign = Math.floor(ml / 30);
  const base = nat.rising != null ? nat.rising : nat.sun;
  const house = (mSign - base + 12) % 12;
  const [title, lines] = HOUSE_READ[house];
  const doy = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);
  const [moonIcon, phase] = phaseNote(norm360(ml - sl));
  const aspect = ASPECT_NOTE[(mSign - nat.sun + 12) % 12] || '';
  const emo = nat.moon != null && mSign === nat.moon ? 'The Moon returns to your Moon sign — an emotional reset.' : '';
  return { nat, mSign, house: house + 1, title, text: lines[doy % lines.length], aspect, emo, phase, moonIcon };
}
const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
function starsModal() {
  const r = dailyStars(); if (!r) { go('settings'); return; }
  const { nat } = r;
  openModal(`<div class="row"><h3 class="grow">${GLYPH[nat.sun]} ${r.title}</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <p class="small muted" style="margin:0">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · ${r.moonIcon} Moon in ${SIGNS[r.mSign]}, your ${ordinal(r.house)} house</p>
    <p style="margin:14px 0 0;font-size:17px;line-height:1.45">${r.text}</p>
    ${[r.aspect, r.emo, r.phase].filter(Boolean).map((t) => `<p class="small" style="margin:8px 0 0">${t}</p>`).join('')}
    <div class="mchips stars-chips"><span>☉ Sun ${GLYPH[nat.sun]} ${SIGNS[nat.sun]}</span>${nat.moon != null ? `<span>☽ Moon ${GLYPH[nat.moon]} ${SIGNS[nat.moon]}</span>` : ''}${nat.rising != null ? `<span>↑ Rising ${GLYPH[nat.rising]} ${SIGNS[nat.rising]}</span>` : ''}</div>
    <p class="small muted" style="margin-top:12px">Worked out on your phone from your birth details in Settings. Positions are approximate (about 1–2°), so a sign right on a border could be off by one. Just for fun.</p>
    <div class="actions"><button class="btn primary" data-act="m:close">Nice</button></div>`, { close: closeModal });
}
/** Header: today's star-sign reading (or a greeting until a birth date is set) with the date. */
function helloTitle() {
  const n = (db.settings.name || '').trim(), h = new Date().getHours();
  const hi = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const r = dailyStars();
  if (r) return `<button class="hello grow stars-btn" data-act="stars"><div class="hello-hi">${GLYPH[r.nat.sun]} ${SIGNS[r.nat.sun]} · ${r.moonIcon} Moon in ${SIGNS[r.mSign]}</div><h1>${r.title}</h1><div class="stars-line">${r.text}</div></button>
    <span class="date-chip num">${new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>`;
  return `<div class="hello grow"><div class="hello-hi">${hi}${n ? ',' : ''} ${ART.wave(22)}</div><h1>${n ? esc(n) : 'Ready to train?'}</h1></div>
    <span class="date-chip num">${new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>`;
}
/** This week as day pills: ✓ lifted, 🏃 jogged, ★ class; today ringed; days ahead faint. */
function weekStrip() {
  const ws = weekStartOf(new Date()), today = dayStart(new Date());
  const days = Array.from({ length: 7 }, (_, i) => {
    const t = ws + i * 864e5, d = new Date(t);
    const ss = db.sessions.filter((x) => dayStart(new Date(x.date)) === t), ks = ss.map(kindOf);
    const lift = ks.some((k) => k === 'pt' || k === 'self'), jog = ss.some((x) => jogSecs(x) > 0), cls = ks.includes('class');
    const icon = lift ? ICON.check : jog ? ART.jog(24) : cls ? ART.dance(24) : t === today ? '<i class="ring"></i>' : t > today ? '<i class="dot"></i>' : '<i class="dash"></i>';
    const cls2 = `${lift || jog || cls ? 'done' : ''} ${t === today ? 'today' : ''} ${t > today ? 'ahead' : ''}`;
    const tip = ss.length ? ss.map((x) => x.dayName || 'Workout').join(', ') : t === today ? 'Today' : t > today ? 'Coming up' : 'Rest day';
    return `<div class="dpill ${cls2}" title="${esc(tip)}"><span class="dp-l">${t === today ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' })}</span><span class="dp-i">${icon}</span></div>`;
  });
  return `<div class="strip-h small">Days this week</div><div class="dstrip" role="img" aria-label="This week's training days">${days.join('')}</div>`;
}
// ---------------------------------------------------------------- Buddy, the mascot: muscles grow with this week's lifting sessions
function buddyState(ws = weekStartOf(new Date())) {
  const g = db.goals, w = weekStats(ws), st = weekStars(w, g);
  return { w, st, m: w.gym / st.liftMax, j: w.jogMin / (st.jogMax * st.per), gold: medalOf(st) === 'gold' };
}
const LIFT_POSES = ['press', 'curl', 'row', 'boxing', 'bench', 'legpress'], RUN_POSES = ['treadmill', 'jumprope'];
/** A different pose from last time. */
function nextPose(list) {
  const opts = list.filter((p) => p !== ui.lastPose);
  ui.lastPose = pick(opts.length ? opts : list);
  return ui.lastPose;
}
const POSE_SAY = {
  press: 'Overhead press — up, up, UP!', curl: 'Curl, squeeze, repeat…', row: 'Row, row, row that cable!', boxing: 'Jab, jab — POW!',
  bench: 'Bench day! Spot me?', legpress: 'Leg press… feel the burn!', treadmill: 'Running — puff puff!', jumprope: 'Skip, skip, skip!',
};
/** Speech lines that match Buddy's mood and what it's doing in the picture. */
function buddyLines(b, pose, p) {
  const k = p.tier.k, days = plural(p.hungry, 'day');
  if (k === 'sad') return [p.hungry ? `${days} without moving… I’m so hungry. Please take me to the gym.` : 'Still feeling blue… a few more workouts and the sun comes back.', 'It’s raining in here. Even a short walk would cheer me up.'];
  if (k === 'gloomy') return [p.hungry ? `I miss our workouts… it’s been ${days}.` : 'Thanks for the snack! I’m still a bit gloomy — keep it coming.', 'A jog, a class, anything — I just want to move with you.'];
  if (k === 'okay') return [p.fedToday ? 'Mmm, that hit the spot. Again tomorrow?' : 'Sipping water… a workout would make my day!', 'Feeling okay. Move every day and watch me light up.'];
  const left = b.st.liftMax - b.w.gym, jogGoal = Math.round(b.st.jogMax * b.st.per), jogLeft = Math.max(0, jogGoal - b.w.jogMin);
  const say = POSE_SAY[pose] || 'Let’s go!';
  const out = RUN_POSES.includes(pose)
    ? [`${say} ${jogLeft ? `${jogLeft} more jog minutes this week.` : 'Jogging goal done!'}`, `Leg power ${b.w.jogMin}/${jogGoal} min. Calves of steel!`]
    : [`${say} ${left > 0 ? `${plural(left, 'more lift')} this week.` : 'Lifting goal done — so strong!'}`, `Muscle power ${b.w.gym}/${b.st.liftMax}. Feel these guns!`];
  if (k === 'ecstatic') out.push(b.gold ? 'Gold week! Best. Cat. Ever.' : 'Goal smashed — I’m over the moon!');
  else if (!p.fedToday) out.push('Feed me a workout today to keep me this happy!');
  return out;
}
/** Poses to pick from: lifting ones once you've lifted, running ones once you've jogged. */
const posePool = (b) => (b.w.gym && b.w.jogMin ? [...LIFT_POSES, ...RUN_POSES] : b.w.jogMin ? RUN_POSES : LIFT_POSES);
const pips = (n, max, cls = '') => `<span class="bd-pips ${cls}">${Array.from({ length: Math.max(max, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const petActive = (p) => p.tier.k === 'ecstatic' || p.tier.k === 'happy';
/** Buddy at the top of the Weekly quest: busy training when happy, sipping water when okay, under a rain cloud when sad. */
function buddyBlock(p = petState()) {
  const b = buddyState(), hours = Math.min(b.st.jogMax, Math.floor(b.w.jogMin / b.st.per + 1e-9));
  if (ui.cardPose && !posePool(b).includes(ui.cardPose)) ui.cardPose = null;
  const pose = ui.cardPose || (ui.cardPose = pick(posePool(b)));
  return `<div class="q-buddy">
    <button class="buddy-btn" data-act="buddy-tap" aria-label="Poke Buddy — ${p.tier.name}">${petBuddy(p, pose, 200, b.gold)}</button>
    <div class="bd-side">
      <div class="bd-bubble" id="bd-say" aria-live="polite">${buddyLines(b, pose, p)[(ui.pokes || 0) % 2]}</div>
      <div class="bd-meter" role="img" aria-label="Muscle power ${b.w.gym} of ${b.st.liftMax} lifts"><span class="il">${ART.lift(22)}</span>${pips(b.w.gym, b.st.liftMax)}</div>
      <div class="bd-meter" role="img" aria-label="Leg power ${hours} of ${b.st.jogMax} jogging hours"><span class="il">${ART.jog(22)}</span>${pips(hours, b.st.jogMax, 'peach')}</div>
    </div></div>`;
}
const POKE = ['r-flex', 'r-jump', 'r-wiggle', 'r-flex', 'r-spin'];
function buddyPoke(btn) {
  ui.pokes = (ui.pokes || 0) + 1;
  const b = buddyState(), p = petState(), active = petActive(p);
  // a happy Buddy shows a new pose on every poke (and the line matches it); a sad one just sighs
  if (active) ui.cardPose = nextPose(posePool(b));
  const lines = buddyLines(b, ui.cardPose, p);
  const say = $('#bd-say');
  const giggle = active && ui.pokes % 7 === 0;
  if (say) { say.textContent = giggle ? 'Hehe, that tickles!' : lines[ui.pokes % lines.length]; say.classList.remove('pop'); void say.offsetWidth; say.classList.add('pop'); }
  btn.innerHTML = petBuddy(p, ui.cardPose || pick(posePool(b)), 200, b.gold);
  POKE.forEach((c) => btn.classList.remove(c)); void btn.offsetWidth;
  btn.classList.add(!active ? 'r-wiggle' : giggle ? 'r-wiggle' : POKE[ui.pokes % POKE.length]);
  try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* ignore */ }
}
/** Floating + : quick ways to log something. */
function quickAdd() {
  const nd = nextDay();
  openModal(`<div class="row"><h3 class="grow">Log something</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <div class="qa-grid">
      ${nd ? `<button class="qa lav" data-act="m:start"><span class="qa-e">${ART.lift(44)}</span><b>Start workout</b><span>${esc(nd.name)}</span></button>` : ''}
      <button class="qa peach" data-act="m:jog"><span class="qa-e">${ART.jog(44)}</span><b>Log a jog</b><span>Minutes &amp; km</span></button>
      <button class="qa mint" data-act="m:cls"><span class="qa-e">${ART.dance(44)}</span><b>Log a class</b><span>Pilates, yoga…</span></button>
      <button class="qa sky" data-act="m:pt"><span class="qa-e">${ART.flex(44)}</span><b>PT session</b><span>Just pick the focus</span></button>
      <button class="qa plain" data-act="m:past"><span class="qa-e">${ART.calendar(44)}</span><b>Log past</b><span>Any earlier day</span></button>
      <button class="qa plain" data-act="m:scan"><span class="qa-e">${ART.scan(44)}</span><b>Body scan</b><span>Upload a result</span></button>
      <button class="qa plain" data-act="m:watch"><span class="qa-e">${ART.watch(44)}</span><b>From Watch</b><span>Paste a workout</span></button>
    </div>`, {
    close: closeModal,
    start: () => { closeModal(); startWorkout(nd.id); },
    jog: () => { closeModal(); quickLogModal('jog'); },
    cls: () => { closeModal(); quickLogModal('class'); },
    pt: () => { closeModal(); ptLogModal(); },
    past: () => { closeModal(); logPastModal(); },
    scan: () => { closeModal(); scanModal(); },
    watch: () => { closeModal(); pasteFromWatch(); },
  });
}
function idleView() {
  const nd = nextDay();
  const last = nd && lastDoneOf(nd.id);
  const ndKind = nd ? dayKind(nd) : null;

  const notice = db.planNotice ? `<section class="card notice">
      <b>Your new plan is loaded</b>
      <div class="small muted" style="margin-top:4px">3 weight sessions (tick “with PT” when you finish), and jogging toward ${db.goals.jogMin / 60} h a week. Your previous routine is saved — restore it any time in Settings.</div>
      <div class="row" style="margin-top:10px"><button class="btn sm soft" data-act="go" data-tab="routine">See routine</button><button class="btn sm ghost" data-act="dismiss-plan">Got it</button></div>
    </section>` : '';

  const hero = nd ? `
    <section class="card hero">
      <div class="eyebrow">Up next</div>
      <h2>${esc(nd.name)}</h2>
      <div class="small muted">${last ? `Last done ${fmtDate(last.date)} · ${relDays(last.date)}` : 'Not done yet'}</div>
      <ul>${nd.exercises.map((x) => `<li data-act="guide" data-name="${esc(x.name)}">${thumb(x.name, 'sm')}<span class="guide-link">${esc(x.name)}</span><span class="num">${summarize(Array.from({ length: +x.sets || 1 }, () => ({ w: x.weight, r: x.reps })), x.timed)}</span></li>`).join('')}</ul>
      ${ndKind === 'gym' ? '<p class="small muted" style="margin:-6px 0 12px">With your PT today? They may swap exercises — rename one with ⋯ or add new ones. You’ll tick “with PT” when you finish.</p>' : ''}
      <button class="btn primary big" data-act="start" data-day="${nd.id}">Start workout</button>
    </section>` : `<div class="card empty">No routine yet. Add training days in <b>Settings → Routine</b>.</div>`;

  const others = db.routine.filter((d) => !nd || d.id !== nd.id).map((d) => {
    const l = lastDoneOf(d.id), k = dayKind(d);
    return `<button class="card day-card" data-act="start" data-day="${d.id}">
      <div class="grow"><div class="title">${esc(d.name)}${k === 'cardio' ? ' <span class="pill">timer</span>' : ''}</div>
      <div class="sub">${d.exercises.map((x) => esc(x.name)).join(' · ') || 'No exercises'}</div></div>
      <span class="faint small">${l ? relDays(l.date) : ''}</span><span class="chev faint">${ICON.chev}</span></button>`;
  }).join('');

  return {
    title: helloTitle(),
    body: `${weekStrip()}<div class="stack">
      ${notice}
      ${moodDue() ? `<button class="card m-nudge" data-act="go" data-tab="mood">${moodFace(4, 36)}<div class="grow"><b>Mood check-in</b><div class="small muted">How was ${moodDayLabel(moodDue())}? Takes 20 seconds.</div></div><span class="chev faint">${ICON.chev}</span></button>` : ''}
      ${petNudge(petState())}
      ${memUrgent(memInfo()) ? membershipCard() : ''}
      ${weekCard()}
      ${hero}
    </div>
    ${others ? `<div class="section-title">Other days</div><div class="stack">${others}</div>` : ''}
    ${memUrgent(memInfo()) ? '' : `<div class="section-title">Membership</div><div class="stack">${membershipCard()}</div>`}
    <div class="section-title">Body</div>
    <div class="stack">${scanCard()}</div>`,
  };
}

function activeView() {
  const a = db.active;
  const totalSets = a.entries.reduce((n, e) => n + e.sets.length, 0);
  const doneSets = a.entries.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
  const cards = a.entries.map((e, ei) => exCard(e, ei)).join('');
  return {
    title: `<div class="grow"><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.dayName)}</div>
        <div class="clock ${a.pausedAt ? 'paused' : ''}" data-clock>0:00</div></div>
      <button class="btn sm" data-act="pause">${a.pausedAt ? 'Resume' : 'Pause'}</button>
      <button class="btn sm primary" data-act="finish">Finish</button>`,
    body: `<div class="wk-summary"><span class="pill accent num">${doneSets}/${totalSets} sets</span>
        <span class="pill num">Started ${new Date(a.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
        ${a.pausedAt ? '<span class="pill">Paused</span>' : ''}</div>
      <div class="stack">${cards || '<div class="card empty">No exercises yet — add one below.</div>'}</div>
      <div class="stack" style="margin-top:16px">
        <button class="btn big soft" data-act="add-ex">+ Add exercise</button>
        <button class="btn big ghost" data-act="watch-paste">${a.watch ? `⌚ Watch added · ${watchPill(a.watch) || fmtDur(a.watch.secs * 1000)}` : '⌚ Paste from Watch'}</button>
        <button class="btn big primary" data-act="finish">Finish workout</button>
        <button class="btn big ghost danger" data-act="discard">Discard workout</button>
      </div>`,
  };
}

function exCard(e, ei) {
  const a = db.active;
  const prev = lastEntry(e.name, a.id);
  const allDone = e.sets.length && e.sets.every((s) => s.done);
  const rows = e.sets.map((s, si) => {
    let btn;
    const running = a.setTimer && a.setTimer.ei === ei && a.setTimer.si === si;
    if (s.done) btn = `<button class="check" data-act="toggle-set" aria-label="Undo set">${ICON.check}</button>`;
    else if (e.timed && running) btn = `<button class="check running" data-act="stop-timer" data-settimer aria-label="Stop timer">…</button>`;
    else if (e.timed) btn = `<button class="check play" data-act="start-timer" aria-label="Start timer">${ICON.play}</button>`;
    else btn = `<button class="check" data-act="toggle-set" aria-label="Complete set">${ICON.check}</button>`;
    return `<tr class="${s.done ? 'done' : ''}" data-ei="${ei}" data-si="${si}">
      <td>${si + 1}</td>
      <td><input data-bind="set" data-f="w" value="${esc(s.w)}" inputmode="${wMode(s.w)}" enterkeyhint="done" aria-label="Weight set ${si + 1}"></td>
      <td><input data-bind="set" data-f="r" value="${esc(s.r)}" inputmode="numeric" enterkeyhint="done" aria-label="${e.timed ? 'Seconds' : 'Reps'} set ${si + 1}"></td>
      <td>${btn}</td></tr>`;
  }).join('');
  return `<section class="card ex ${allDone ? 'complete' : ''}" data-ei="${ei}">
    <div class="ex-head">${thumb(e.name, 'lg')}<div class="grow"><button class="ex-name guide-link" data-act="guide" data-name="${esc(e.name)}">${esc(e.name)}</button>
      <div class="ex-meta">${prev ? `Last: ${summarize(prev.entry.sets, e.timed)} <span class="faint">(${shortDate(prev.session.date)})</span>` : 'First time'}</div></div>
      <button class="icon-btn" data-act="guide" data-name="${esc(e.name)}" aria-label="How to do ${esc(e.name)}">${ICON.info}</button>
      <button class="icon-btn" data-act="ex-menu" aria-label="Exercise options">${ICON.more}</button></div>
    ${e.notes ? `<div class="ex-notes">${esc(e.notes)}</div>` : ''}
    <table class="sets"><thead><tr><th>Set</th><th>${unit()}</th><th>${e.timed ? 'Sec' : 'Reps'}</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="ex-foot"><button class="btn sm ghost" data-act="add-set">+ Set</button>
      <button class="btn sm ghost" data-act="del-set" ${e.sets.length < 2 ? 'disabled' : ''}>− Set</button>
      <span class="grow"></span>
      ${e.rest ? `<button class="btn sm soft" data-act="rest-now">Rest ${fmtSecs(e.rest)}</button>` : ''}</div>
  </section>`;
}

function historyList() {
  const list = sortedSessions();
  let html = '', month = '';
  list.forEach((s) => {
    const d = new Date(s.date);
    const m = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (m !== month) { html += `<div class="section-title">${m}</div>`; month = m; }
    html += `<button class="card sess" data-act="edit-session" data-id="${s.id}" style="margin-bottom:10px">
      <div class="row"><span class="d grow">${fmtDate(s.date)}</span>
        ${s.distance ? `<span class="pill num">${s.distance} km${pace(s) ? ` · ${pace(s)}` : ''}</span>` : ''}
        ${watchPill(s.watch) ? `<span class="pill num" title="From Apple Watch">⌚ ${watchPill(s.watch)}</span>` : ''}
        ${s.duration ? `<span class="pill num">${fmtDur(s.duration)}</span>` : ''}</div>
      <div class="small muted">${esc(s.dayName || 'Workout')} <span class="faint">· ${KINDS[kindOf(s)]}</span></div>
      <div class="ex-list">${s.entries.map((e) => `${esc(e.name)} <span class="faint">— ${summarize(e.sets, e.timed)}</span>`).join('<br>')}</div>
    </button>`;
  });
  return {
    title: '<h1>History</h1><button class="btn sm soft" data-act="quick-log" data-k="jog">+ Jog</button><button class="btn sm soft" data-act="log-past">+ Log past</button>',
    body: html || '<div class="card empty">No workouts logged yet.</div>',
  };
}

function metricsFor(name) {
  const rows = [];
  [...db.sessions].sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((s) => {
    const e = s.entries.find((x) => norm(x.name) === norm(name)); if (!e || !e.sets.length) return;
    const numericW = e.sets.every((x) => toNum(x.w) != null && !/[a-z]/i.test(String(x.w)));
    const rs = e.sets.map((x) => toNum(x.r)).filter((v) => v != null);
    rows.push({
      t: new Date(s.date).getTime(), date: s.date, entry: e, timed: e.timed,
      weight: numericW ? Math.max(...e.sets.map((x) => toNum(x.w))) : null,
      reps: rs.length ? Math.max(...rs) : null,
      volume: numericW && !e.timed ? e.sets.reduce((v, x) => v + toNum(x.w) * (toNum(x.r) || 0), 0) : null,
      total: rs.length ? rs.reduce((a, b) => a + b, 0) : null,
    });
  });
  return rows;
}

// History tab: the workout log and per-exercise progress side by side
const modeSeg = () => `<div class="seg full" role="tablist" style="margin-bottom:12px">
  <button class="${ui.histMode !== 'progress' ? 'on' : ''}" data-act="hist-mode" data-m="list">Workouts</button>
  <button class="${ui.histMode === 'progress' ? 'on' : ''}" data-act="hist-mode" data-m="progress">Progress</button></div>`;
views.history = () => {
  const v = ui.histMode === 'progress' ? exerciseProgress() : historyList();
  return { title: v.title, body: modeSeg() + v.body };
};
views.body = () => bodyView();

// ---------------------------------------------------------------- body scan visuals
// status: lean measures are fine at/above range; body fat is only fine inside it. Icon + label always ship with the colour.
const signed = (d) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmt1(Math.abs(d))}`;
// keep the sheet's precision: 20.0, 1.53
const fmtN = (v) => (v == null ? '—' : Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? (+v).toFixed(1) : String(+(+v).toFixed(2)));

/** Weight split into skeletal muscle / other lean / fat, one stacked bar. */
function compositionViz(s, first) {
  const w = toNum(s.weight), f = toNum(s.fat), smm = toNum(s.smm);
  if (w == null || f == null) return '';
  const fatKg = (w * f) / 100, lean = toNum(s.lbm) ?? w - fatKg;
  const parts = [['smm', 'Skeletal muscle', smm], ['other', 'Other lean', smm != null ? lean - smm : lean], ['fatkg', 'Fat', fatKg]]
    .filter((p) => p[2] != null && p[2] > 0);
  const tot = parts.reduce((t, p) => t + p[2], 0);
  const was = (k) => {
    if (!first || first === s) return null;
    const fw = toNum(first.weight), ff = toNum(first.fat), fs = toNum(first.smm);
    if (fw == null || ff == null) return null;
    const ffk = (fw * ff) / 100, fl = toNum(first.lbm) ?? fw - ffk;
    return k === 'smm' ? fs : k === 'fatkg' ? ffk : fs != null ? fl - fs : fl;
  };
  const u = unit();
  return `<div class="viz-block">
    <div class="viz-h"><b class="vt"><span class="bub" aria-hidden="true">${ART.pie(30)}</span>What your ${fmt1(w)} ${u} is made of</b></div>
    <div class="comp-bar" role="img" aria-label="${parts.map((p) => `${p[1]} ${fmt1(p[2])} ${u}`).join(', ')}">
      ${parts.map((p) => `<span class="seg-${p[0]}" style="flex:${p[2]}" title="${p[1]}: ${fmt1(p[2])} ${u} (${Math.round((p[2] / tot) * 100)}%)"></span>`).join('')}
    </div>
    <div class="comp-legend">${parts.map((p) => {
      const b = was(p[0]);
      return `<div><span class="sw seg-${p[0]}"></span><span class="grow">${p[1]}</span>
        <span class="num"><b>${fmt1(p[2])}</b> ${u}</span><span class="num faint pct">${Math.round((p[2] / tot) * 100)}%</span>
        ${b != null ? `<span class="num small delta">${signed(p[2] - b)}</span>` : ''}</div>`;
    }).join('')}</div>
    ${first && first !== s ? `<div class="small faint" style="margin-top:4px">Change since ${shortDate(first.date)} on the right.</div>` : ''}
  </div>`;
}

// Judge one measure, using the sheet's own range plus the Evolt explainer's guides
// (visceral fat level 1–5 optimal, BWI 8+ optimal, bio age ≤ real age, abdomen < 88 cm women / 102 cm men).
function statusOf(k, s) {
  const v = toNum(s[k]); if (v == null) return null;
  const dir = FIELD[k] && FIELD[k][4];
  // visceral fat area: Evolt's guide is 40–80 cm² for women, 50–100 cm² for men
  const r = HAS_RANGE(k) ? rangeFor(k, s) || (k === 'vfa' ? (s.sex === 'M' ? [50, 100] : [40, 80]) : null) : null;
  const ok = (t = 'Optimal') => ({ cls: 'good', icon: '✓', text: t });
  const work = (icon, t) => ({ cls: 'warn', icon, text: t });
  const said = !r && s.status && s.status[k];
  if (said && /^(up|down|mid)$/.test(dir)) {
    if (said === 'optimal') return ok();
    if (said === 'under') return dir === 'down' ? ok('Under — fine') : work('▼', 'Under (Evolt)');
    return dir === 'up' ? ok('Above range') : work('▲', 'High (Evolt)');
  }
  switch (dir) {
    case 'up': return r ? (v < r[0] ? work('▼', v >= r[0] * 0.97 ? 'Just below range' : 'Below range') : ok(v > r[1] ? 'Above range' : 'Optimal')) : null;
    case 'down': return r ? (v > r[1] ? work('▲', v <= r[1] * 1.03 ? 'Just above range' : 'Above range') : ok(v < r[0] ? 'Low — fine' : 'Optimal')) : null;
    case 'mid': return r ? (v < r[0] ? work('▼', 'Below range') : v > r[1] ? work('▲', 'Above range') : ok()) : null;
    case 'vfl': return v <= 5 ? ok() : v <= 9 ? work('▲', 'Balanced (6–9)') : work('▲', 'Over (10+)');
    case 'bwi': return v >= 9 ? ok('Athletic') : v >= 8 ? ok('Optimal') : v >= 7 ? work('▼', 'Average') : v >= 6 ? work('▼', 'Below average') : work('▼', 'Poor');
    case 'bioAge': { const age = toNum(s.age); if (age == null) return null; return v <= age ? ok(v < age ? `${age - v} yrs younger` : 'Same as age') : work('▲', `${v - age} yrs older`); }
    case 'abd': { const lim = s.sex === 'M' ? 102 : 88; return v < lim ? ok(`Under ${lim} cm`) : work('▲', `Over ${lim} cm`); }
    default: return null;
  }
}
// what each measure means (paraphrased from the Evolt explainer)
const SCORE_ITEMS = [
  ['smm', 'Skeletal muscle', null, 'Muscle attached to your skeleton. More of it raises the calories you burn at rest — your main goal.'],
  ['lbm', 'Lean mass', null, 'Everything except fat: muscle, protein, minerals and water.'],
  ['arms', 'Arm muscle', ['armL', 'armR'], 'Lean mass in each arm. Compare left and right to spot imbalances.'],
  ['legs', 'Leg muscle', ['legL', 'legR'], 'Lean mass in each leg.'],
  ['torso', 'Torso muscle', null, 'Lean mass in your trunk.'],
  ['protein', 'Protein', null, 'Protein stored in your body, used to build and repair muscle.'],
  ['mineral', 'Minerals', null, 'Mostly bone mineral. Strength training helps keep it up as you age.'],
  ['water', 'Body water', null, 'Water inside and outside your cells — healthy is about 45–65% of body weight. Drink steadily through the day.'],
  ['fat', 'Body fat %', null, 'Fat as a share of your weight. See the WHO table below.'],
  ['fatMass', 'Fat mass', null, 'Total fat in kg. Slightly under range is fine while you build muscle.'],
  ['armsF', 'Arm fat', ['armLF', 'armRF'], 'Fat stored in each arm — useful for seeing where fat changes.'],
  ['legsF', 'Leg fat', ['legLF', 'legRF'], 'Fat stored in each leg.'],
  ['torsoF', 'Torso fat', null, 'Fat stored around your trunk.'],
  ['vfl', 'Visceral fat level', null, 'Fat around your organs. 1–5 is optimal, 6–9 balanced, 10+ over range.'],
  ['vfa', 'Visceral fat area', null, 'Area of fat around your organs. Lower is better.'],
  ['whr', 'Waist-to-hip', null, 'How your fat is distributed. Lower is better.'],
  ['abd', 'Waist (abdomen)', null, 'Measured around your navel.'],
  ['bwi', 'BWI score', null, 'Bio-Wellness Index from your lean vs fat mass: 8.0+ optimal, 9+ athletic.'],
  ['bioAge', 'Bio age', null, 'The age your body composition suggests. Younger than your real age means you’re on track.'],
];
const INT_FIELDS = new Set(['vfl', 'vfa', 'bioAge', 'age', 'bmr']);
const fmtK = (k, v) => (v == null ? '—' : INT_FIELDS.has(k) ? String(Math.round(v)) : fmtN(v));
const unitOf = (k) => { const u = FIELD[k] ? FIELD[k][2] : ''; return u === 'w' ? unit() : u; };
function scoreItems(s) {
  return SCORE_ITEMS.map(([id, name, pair, tip]) => {
    const keys = pair || [id];
    const st = keys.map((k) => statusOf(k, s)).filter(Boolean);
    const vals = keys.map((k) => toNum(s[k]));
    if (!st.length) return null;
    const worst = st.find((x) => x.cls === 'warn') || st[0];
    const valTxt = pair ? vals.map((v, i) => (v == null ? '' : `${i ? 'R' : 'L'} ${fmtN(v)}`)).filter(Boolean).join(' · ') : fmtK(keys[0], vals[0]);
    const r = HAS_RANGE(keys[0]) ? rangeFor(keys[0], s) : null;
    return { id, name, keys, tip, st: worst, valTxt, un: unitOf(keys[0]), r };
  }).filter(Boolean);
}
/** Scorecard: every measure as a tile, grouped Needs work / Optimal, with a summary strip. */
function scorecardViz(s) {
  const items = scoreItems(s); if (!items.length) return '';
  const work = items.filter((x) => x.st.cls === 'warn'), good = items.filter((x) => x.st.cls === 'good');
  const tile = (x) => `<details class="tile ${x.st.cls} ${x.keys.length > 1 ? 'pair' : ''}"><summary><span class="t-ic">${x.st.icon}</span><span class="t-n">${x.name}</span>
      <span class="t-v num">${x.valTxt}${x.un && x.un !== '/10' ? ` <small>${x.un}</small>` : x.un ? '<small>/10</small>' : ''}</span><span class="t-s">${x.st.text}</span></summary>
      <p>${x.tip}${x.r ? ` <b>Your range: ${x.r[0]}–${x.r[1]}${x.un && x.un !== '/10' ? ` ${x.un}` : ''}.</b>` : ''}</p></details>`;
  return `<div class="viz-block">
    <div class="viz-h"><b class="vt"><span class="bub" aria-hidden="true">${ART.target(30)}</span>Where you stand</b><span class="small faint">tap a tile</span></div>
    <div class="sc-strip" role="img" aria-label="${good.length} optimal, ${work.length} need work">${work.map((x) => `<span class="warn" title="${x.name}: ${x.st.text}"></span>`).join('')}${good.map((x) => `<span class="good" title="${x.name}: ${x.st.text}"></span>`).join('')}</div>
    <div class="sc-count"><span class="st warn">▼ ${work.length} to work on</span><span class="st good">✓ ${good.length} optimal</span></div>
    ${work.length ? `<div class="sc-h warn">${ART.sprout(24)}Needs work</div><div class="tiles">${work.map(tile).join('')}</div>` : ''}
    ${good.length ? `<div class="sc-h good">${ART.star(24)}Already optimal</div><div class="tiles">${good.map(tile).join('')}</div>` : ''}
  </div>`;
}
/** Every measure with a healthy range, as a coloured zone bar:
 *  green = healthy range, amber = the side to work on, pale = the side that's fine to be on. */
function rangeZones(s) {
  const items = scoreItems(s).filter((x) => x.r && FIELD[x.keys[0]][3] === 'seg');
  if (!items.length) return '';
  const order = items.filter((x) => x.st.cls === 'warn').concat(items.filter((x) => x.st.cls !== 'warn'));
  const rows = order.map((x) => {
    const r = x.r, dir = FIELD[x.keys[0]][4];
    const lowCls = dir === 'up' || dir === 'mid' ? 'bad' : 'fine', highCls = dir === 'down' || dir === 'mid' ? 'bad' : 'fine';
    const pts = x.keys.map((k, i) => ({ v: toNum(s[k]), tag: x.keys.length > 1 ? (i ? 'R' : 'L') : '' })).filter((p) => p.v != null);
    const w = r[1] - r[0], x0 = Math.min(r[0] - w * 0.45, ...pts.map((p) => p.v - w * 0.08)), x1 = Math.max(r[1] + w * 0.45, ...pts.map((p) => p.v + w * 0.08));
    const X = (v) => ((v - x0) / (x1 - x0)) * 100;
    const out = pts.map((p) => (p.v < r[0] ? r[0] - p.v : p.v > r[1] ? p.v - r[1] : 0));
    const gap = Math.max(...out), below = pts.some((p) => p.v < r[0]);
    const foot = x.st.cls === 'warn'
      ? `<span class="st warn">${x.st.icon} ${below ? `+${fmtN(+gap.toFixed(2))} ${x.un} to reach healthy` : `${fmtN(+gap.toFixed(2))} ${x.un} over healthy`}</span>`
      : `<span class="st good">✓ ${x.st.text}</span>`;
    return `<div class="zb">
      <div class="rb-h"><span class="grow">${x.name}</span><span class="num">${x.valTxt} ${x.un}</span></div>
      <div class="zb-bar ${pts.length > 1 ? 'pair' : ''}" role="img" aria-label="${x.name} ${x.valTxt}; healthy ${r[0]} to ${r[1]}; ${x.st.text}">
        <span class="z ${lowCls}" style="left:0;width:${X(r[0])}%"></span>
        <span class="z ok" style="left:${X(r[0])}%;width:${X(r[1]) - X(r[0])}%" title="Healthy ${r[0]}–${r[1]}"></span>
        <span class="z ${highCls}" style="left:${X(r[1])}%;right:0"></span>
        ${pts.map((p) => { const bad = (p.v < r[0] && lowCls === 'bad') || (p.v > r[1] && highCls === 'bad'); return `<span class="mk ${bad ? 'warn' : 'good'}" style="left:${X(p.v)}%" title="${p.tag ? `${p.tag}: ` : ''}${fmtN(p.v)}">${p.tag}</span>`; }).join('')}
      </div>
      <div class="zb-ax num"><span style="left:${X(r[0])}%">${r[0]}</span><span class="mid" style="left:${(X(r[0]) + X(r[1])) / 2}%">healthy</span><span style="left:${X(r[1])}%">${r[1]}</span></div>
      <div class="rb-f">${foot}</div>
    </div>`;
  });
  return `<div class="viz-block"><div class="viz-h"><b class="vt"><span class="bub" aria-hidden="true">${ART.tape(30)}</span>Body parts vs healthy range</b></div>
    <div class="zb-key small"><span><i class="z ok"></i>Healthy</span><span><i class="z bad"></i>Work on</span><span><i class="z fine"></i>Fine</span></div>
    ${rows.join('')}</div>`;
}
/** A value on a banded scale (BWI, WHO body fat, visceral level, bio age). */
function gauge(title, v, bands, min, max, fmt, note) {
  const X = (t) => ((Math.max(min, Math.min(max, t)) - min) / (max - min)) * 100;
  const cur = bands.find((b) => v >= b.from && v < b.to) || bands[bands.length - 1];
  return `<div class="gauge">
    <div class="rb-h"><span class="grow">${title}</span><span class="num"><b>${fmt(v)}</b></span></div>
    <div class="g-bands" role="img" aria-label="${title}: ${fmt(v)}, ${cur.label}">
      ${bands.map((b) => `<span class="${b.good ? 'good' : 'bad'} ${b === cur ? 'cur' : ''}" style="left:${X(b.from)}%;width:${X(b.to) - X(b.from)}%"><em>${b.label}</em></span>`).join('')}
      <i class="g-mk ${cur.good ? 'good' : 'warn'}" style="left:${X(v)}%"></i>
    </div>
    <div class="small muted">${cur.good ? '✓' : '▼'} ${cur.label}${note ? ` · ${note}` : ''}</div>
  </div>`;
}
const WHO_FAT = { // Evolt explainer, WHO/NIH body fat % tables: [age to, low<, normal<, high<]
  F: [[39, 21, 33, 39], [59, 23, 35, 41], [79, 25, 38, 43]], M: [[39, 8, 21, 26], [59, 11, 23, 29], [79, 13, 25, 31]],
};
/** A measure with a healthy range from the scan as a gauge: the side to work on is amber, the other side is fine. */
function rangeGauge(k, s, name) {
  const v = toNum(s[k]); if (v == null) return '';
  const dir = FIELD[k][4], un = unitOf(k);
  const r = rangeFor(k, s) || (k === 'vfa' ? (s.sex === 'M' ? [50, 100] : [40, 80]) : null);
  if (!r) {
    const st = statusOf(k, s); if (!st) return '';
    return `<div class="gauge"><div class="rb-h"><span class="grow">${name}</span><span class="num"><b>${fmtK(k, v)} ${un}</b></span></div>
      <div class="small"><span class="st ${st.cls}">${st.icon} ${st.text}</span> <span class="faint">· add the range from your sheet to see how far</span></div></div>`;
  }
  const w = r[1] - r[0], min = Math.min(r[0] - w * 0.6, v - w * 0.1), max = Math.max(r[1] + w * 0.6, v + w * 0.1);
  const lowBad = dir === 'up' || dir === 'mid', highBad = dir === 'down' || dir === 'mid';
  const bands = [{ from: min, to: r[0], label: lowBad ? 'Low' : 'Low · fine', good: !lowBad },
    { from: r[0], to: r[1], label: `Healthy ${r[0]}–${r[1]}`, good: true },
    { from: r[1], to: max + 1e-9, label: highBad ? 'High' : 'Above · fine', good: !highBad }];
  const gap = v < r[0] ? r[0] - v : v > r[1] ? v - r[1] : 0;
  const note = v < r[0] && lowBad ? `+${fmtN(+gap.toFixed(2))} ${un} to reach healthy` : v > r[1] && highBad ? `${fmtN(+gap.toFixed(2))} ${un} over healthy` : '';
  return gauge(name, v, bands, min, max, (x) => `${fmtK(k, x)} ${un}`.trim(), note);
}
function gaugesViz(s) {
  const sec = (title, parts) => { const p = parts.filter(Boolean); return p.length ? `<div class="gs-sec"><div class="gs-h">${title}</div>${p.join('')}</div>` : ''; };
  const age = toNum(s.age);
  // Weight → BMI (WHO), using the height from this or an earlier scan
  const wt = toNum(s.weight), ht = toNum(s.height) || lastHeight(s);
  let weight = '';
  if (wt != null && ht) {
    const m2 = (ht / 100) ** 2, bmi = wt / m2, lo = 18.5 * m2, hi = 24.9 * m2;
    weight = gauge(`Weight · BMI ${bmi.toFixed(1)}`, bmi, [{ from: 14, to: 18.5, label: 'Under' }, { from: 18.5, to: 25, label: 'Healthy', good: true },
      { from: 25, to: 30, label: 'Over' }, { from: 30, to: 35.01, label: 'Obese' }], 14, 35, () => `${fmtN(wt)} ${unit()}`,
    bmi < 18.5 ? `+${fmtN(+(lo - wt).toFixed(1))} ${unit()} to reach healthy` : `healthy for ${Math.round(ht)} cm: ${fmtN(+lo.toFixed(1))}–${fmtN(+hi.toFixed(1))} ${unit()}`);
  } else if (wt != null) {
    weight = `<div class="gauge"><div class="rb-h"><span class="grow">Weight</span><span class="num"><b>${fmtN(wt)} ${unit()}</b></span></div>
      <div class="small muted">Add your height to a scan to see your healthy weight range.</div></div>`;
  }
  const muscle = ['smm', 'lbm', 'protein', 'mineral', 'water'].map((k) => rangeGauge(k, s, FIELD[k][1]));
  const fat = toNum(s.fat);
  let fatPct = '';
  if (fat != null) {
    const row = (WHO_FAT[s.sex === 'M' ? 'M' : 'F']).find((r) => (age || 30) <= r[0]) || WHO_FAT.F[2];
    const [, a, b, c] = row;
    fatPct = gauge(`Body fat % · WHO for ${s.sex === 'M' ? 'men' : 'women'} ${age ? (age < 40 ? '20–39' : age < 60 ? '40–59' : '60–79') : ''}`, fat,
      [{ from: a - 9, to: a, label: 'Low' }, { from: a, to: b, label: 'Normal', good: true }, { from: b, to: c, label: 'High' }, { from: c, to: c + 9, label: 'Very high' }],
      a - 9, c + 9, (v) => `${fmtN(v)}%`, `WHO normal ${a}–${b - 0.1}%`);
  }
  const vfl = toNum(s.vfl);
  const vflG = vfl == null ? '' : gauge('Visceral fat level', vfl, [{ from: 1, to: 6, label: 'Optimal', good: true }, { from: 6, to: 10, label: 'Balanced' }, { from: 10, to: 16, label: 'Over' }],
    1, 16, (v) => String(Math.round(v)), '');
  const abd = toNum(s.abd), lim = s.sex === 'M' ? 102 : 88;
  const abdG = abd == null ? '' : gauge('Waist (abdomen)', abd, [{ from: lim - 30, to: lim, label: `Under ${lim} cm`, good: true }, { from: lim, to: lim + 25, label: 'Over' }],
    lim - 30, lim + 25, (v) => `${fmtN(v)} cm`, '');
  const fatSec = [fatPct, rangeGauge('fatMass', s, 'Fat mass'), vflG, rangeGauge('vfa', s, 'Visceral fat area'), rangeGauge('whr', s, 'Waist-to-hip ratio'), abdG];
  const bwi = toNum(s.bwi), bio = toNum(s.bioAge);
  const overall = [
    bwi == null ? '' : gauge('BWI score', bwi, [{ from: 5, to: 6, label: 'Poor' }, { from: 6, to: 7, label: 'Below avg' }, { from: 7, to: 8, label: 'Average' },
      { from: 8, to: 9, label: 'Optimal', good: true }, { from: 9, to: 10.01, label: 'Athletic', good: true }], 5, 10, (v) => `${fmtN(v)}/10`,
    bwi < 8 ? `+${fmtN(+(8 - bwi).toFixed(1))} to reach Optimal` : ''),
    bio == null || age == null ? '' : gauge('Bio age vs your age', bio, [{ from: age - 12, to: age + 0.5, label: 'Younger', good: true }, { from: age + 0.5, to: age + 12, label: 'Older' }],
      age - 12, age + 12, (v) => `${v} yrs`, `your age is ${age}${bio < age ? ` — ${age - bio} years younger` : ''}`),
  ];
  const body = sec(`${ART.scale(22)}Weight`, [weight]) + sec(`${ART.flex(22)}Muscle`, muscle) + sec(`${ART.drop(22)}Fat`, fatSec) + sec(`${ART.star(22)}Overall`, overall);
  return body ? `<div class="viz-block"><div class="viz-h"><b class="vt"><span class="bub" aria-hidden="true">${ART.heart(30)}</span>Health scores</b><span class="small faint">scan, WHO &amp; Evolt</span></div>
    <div class="zb-key small"><span><i class="z ok"></i>Healthy</span><span><i class="z bad"></i>Work on</span></div>${body}</div>` : '';
}

/** Front-facing figure: each segment coloured by where its lean mass sits vs. range. */
function bodyMapViz(s) {
  const seg = (k) => { const v = toNum(s[k]), f = statusOf(`${k}F`, s); return { v, st: statusOf(k, s), fatHigh: f && f.cls === 'warn' }; };
  const m = { armR: seg('armR'), armL: seg('armL'), legR: seg('legR'), legL: seg('legL'), torso: seg('torso') };
  if (!Object.values(m).some((x) => x.v != null)) return '';
  const cls = (x) => (x.st ? x.st.cls : 'none');
  const lab = (x, tag) => (x.v == null ? '' : `${tag} ${fmtN(x.v)}${x.st ? ` ${x.st.icon}` : ''}`);
  const fatNote = (x, X, Y, anchor) => (x.fatHigh ? `<text class="fatnote" x="${X}" y="${Y}" text-anchor="${anchor}">fat ▲ over range</text>` : '');
  const tip = (x, n) => `<title>${n}: ${x.v == null ? 'no data' : `${fmtN(x.v)} ${unit()}${x.st ? ` — ${x.st.text}` : ''}`}</title>`;
  // the figure faces you, so the person's right side is on the left of the picture
  return `<div class="viz-block">
    <div class="viz-h"><b class="vt"><span class="bub" aria-hidden="true">${ART.flex(30)}</span>Lean mass by body part</b><span class="small faint">facing you</span></div>
    <svg class="bodymap" viewBox="0 0 300 236" role="img" aria-label="Body map of lean mass by segment">
      <circle class="head" cx="150" cy="23" r="18"/>
      <ellipse class="blush" cx="139" cy="28" rx="4" ry="2.4"/><ellipse class="blush" cx="161" cy="28" rx="4" ry="2.4"/>
      <circle class="eye" cx="144" cy="22" r="2"/><circle class="eye" cx="156" cy="22" r="2"/>
      <path class="smile" d="M146 28 Q150 31.5 154 28"/>
      <rect class="b ${cls(m.torso)}" x="121" y="44" width="58" height="81" rx="22">${tip(m.torso, 'Torso')}</rect>
      <rect class="b ${cls(m.armR)}" x="96" y="46" width="21" height="76" rx="10">${tip(m.armR, 'Right arm')}</rect>
      <rect class="b ${cls(m.armL)}" x="183" y="46" width="21" height="76" rx="10">${tip(m.armL, 'Left arm')}</rect>
      <rect class="b ${cls(m.legR)}" x="123" y="129" width="25" height="100" rx="12">${tip(m.legR, 'Right leg')}</rect>
      <rect class="b ${cls(m.legL)}" x="152" y="129" width="25" height="100" rx="12">${tip(m.legL, 'Left leg')}</rect>
      <text x="88" y="88" text-anchor="end">${lab(m.armR, 'R arm')}</text>
      <text x="212" y="88" text-anchor="start">${lab(m.armL, 'L arm')}</text>
      ${fatNote(m.armR, 88, 103, 'end')}${fatNote(m.armL, 212, 103, 'start')}${fatNote(m.legR, 115, 199, 'end')}${fatNote(m.legL, 185, 199, 'start')}
      <text x="115" y="184" text-anchor="end">${lab(m.legR, 'R leg')}</text>
      <text x="185" y="184" text-anchor="start">${lab(m.legL, 'L leg')}</text>
      ${m.torso.v != null ? `<text class="in ${cls(m.torso)}" x="150" y="89" text-anchor="middle">${fmtN(m.torso.v)}</text>` : ''}
    </svg>
    <div class="map-legend small"><span><i class="sw good"></i>✓ Healthy</span><span><i class="sw warn"></i>▼ Work on</span><span><i class="sw none"></i>No range</span></div>
    ${Object.values(m).some((x) => x.v != null && !x.st) ? `<div class="map-hint small">Grey parts have no healthy range on this scan, so they can’t be coloured.
      Add the [bracket] numbers from your sheet — or upload the scan photo again.
      <button class="btn sm soft" data-act="edit-scan" data-id="${s.id}">Add ranges</button></div>` : ''}
  </div>`;
}

/** Little blob mascot for the Body hero; mood follows how many measures are optimal. */
function blobFace(mood) {
  const mouth = mood === 'happy' ? '<path d="M50 66 Q60 76 70 66" stroke="#34304d" stroke-width="3.4" stroke-linecap="round" fill="none"/>'
    : '<path d="M52 69 Q60 73 68 69" stroke="#34304d" stroke-width="3.4" stroke-linecap="round" fill="none"/>';
  const extra = mood === 'happy' ? '<path d="M98 18 l3 9 9 3 -9 3 -3 9 -3 -9 -9 -3 9 -3z" fill="#fff"/>'
    : '<rect x="24" y="30" width="72" height="9" rx="4.5" fill="#f58646"/><path d="M95 33 l12 -6 M95 36 l12 4" stroke="#f58646" stroke-width="4" stroke-linecap="round"/>';
  return `<svg class="blob" viewBox="0 0 120 110" aria-hidden="true">
    <path d="M60 16 C92 16 108 44 108 70 C108 94 88 104 60 104 C32 104 12 94 12 70 C12 44 28 16 60 16 Z" fill="#fff"/>
    ${extra}
    <ellipse cx="38" cy="66" rx="8" ry="5" fill="#ffab9d" opacity=".8"/><ellipse cx="82" cy="66" rx="8" ry="5" fill="#ffab9d" opacity=".8"/>
    <circle cx="47" cy="56" r="5" fill="#34304d"/><circle cx="73" cy="56" r="5" fill="#34304d"/>
    <circle cx="49" cy="54" r="1.6" fill="#fff"/><circle cx="75" cy="54" r="1.6" fill="#fff"/>${mouth}</svg>`;
}
function bodyHero(s) {
  const items = scoreItems(s), work = items.filter((x) => x.st.cls === 'warn').length, good = items.length - work;
  const mood = good >= work * 1.5 ? 'happy' : 'focus';
  const msg = !items.length ? 'Add ranges to see how you’re doing' : mood === 'happy' ? 'Looking great — keep it up!' : 'Game on — let’s build some muscle!';
  return `<section class="b-hero">
    <div class="b-hero-t"><span class="b-chip">Latest scan · ${shortDate(s.date)}</span>
      <div class="b-msg">${msg}</div>
      <div class="b-counts"><span class="b-c good"><b class="num">${good}</b> optimal</span><span class="b-c warn"><b class="num">${work}</b> to work on</span></div>
      <span class="b-next il">${ART.calendar(20)}Next scan ${nextScanText(s)}</span></div>
    ${(() => { const b = buddyState(); return ART.buddy({ m: b.m, j: b.j, gold: b.gold, pose: !b.w.gym && !b.w.jogMin ? 'nap' : mood === 'happy' ? pick(['boxing', 'curl', 'water']) : pick(['press', 'curl', 'squat']), size: 168 }); })()}
  </section>`;
}
function bodyView() {
  const sc = sortedScans();
  const title = '<h1>Body</h1><button class="btn sm soft" data-act="add-scan">+ Scan</button>';
  const fuel = `<div class="card fuel small muted" style="line-height:1.6"><span class="fuel-e" aria-hidden="true">${ART.avocado(34)}</span><b style="color:var(--text)">Daily fuel for muscle gain</b><br>
    About <b class="num" style="color:var(--text)">${Number(db.goals.kcal).toLocaleString()} kcal</b> and <b class="num" style="color:var(--text)">${db.goals.protein} g protein</b> a day, protein spread over 3–4 meals.
    Add ~200–300 kcal on long jog days. If your weight hasn’t gone up after 4 weeks, add 100–150 kcal. Change these in Settings.</div>`;
  if (!sc.length) {
    return { title, body: `<div class="stack"><div class="card empty">No body scans yet.<br><span class="small">Add your Evolt or InBody results to see where you’re healthy and what to work on.</span>
      <div style="margin-top:12px"><button class="btn primary" data-act="add-scan">Add body scan</button></div></div>${fuel}</div>` };
  }
  const k = BODY.some((b) => b[0] === ui.bodyMetric) ? ui.bodyMetric : 'smm';
  const meta = BODY.find((b) => b[0] === k), un = meta[3] === 'w' ? unit() : '%';
  const fmtV = (v) => (v == null ? '—' : `${fmt1(v)} ${un}`);
  const pts = sc.filter((s) => bodyVal(s, k) != null).map((s) => ({ t: new Date(s.date).getTime(), v: bodyVal(s, k), label: shortDate(s.date) }));
  const latest = sc[sc.length - 1];
  ui.chart = { pts, fmtV };
  const first = pts.length ? pts[0].v : null, last = pts.length ? pts[pts.length - 1].v : null;
  const delta = first != null && pts.length > 1 ? last - first : null;
  const card = (cls, html) => (html ? `<div class="card bcard ${cls}">${html}</div>` : '');
  const overview = `${bodyHero(latest)}
    ${card('lav', scorecardViz(latest))}
    ${card('peach', compositionViz(latest, sc.length > 1 ? sc[0] : null))}
    ${card('mint', bodyMapViz(latest) + rangeZones(latest))}
    ${card('plain', gaugesViz(latest))}`;
  return {
    title,
    body: `<div class="stack">
      ${overview}
      <div class="section-title il" style="margin:10px 2px 0">${ART.chart(26)}Trends</div>
      <div class="seg full" role="tablist">${BODY.map(([key, l]) => `<button class="${key === k ? 'on' : ''}" data-act="body-metric" data-k="${key}">${l}</button>`).join('')}</div>
      <div class="stats">
        <div class="stat"><div class="v num">${fmtV(last)}</div><div class="k">${meta[2]}</div></div>
        <div class="stat"><div class="v num">${delta == null ? '—' : (delta > 0 ? '+' : delta < 0 ? '−' : '±') + fmt1(Math.abs(delta))}</div><div class="k">Since ${pts.length ? shortDate(pts[0].t) : 'start'}</div></div>
        <div class="stat"><div class="v num">${sc.length}</div><div class="k">Scan${sc.length === 1 ? '' : 's'}</div></div>
      </div>
      <div class="card chart-wrap">${pts.length ? chartSVG(pts) : '<div class="empty">No values for this measure yet — edit a scan to add them.</div>'}<div class="tip" hidden></div></div>
      <div class="card"><table class="tbl"><thead><tr><th>Date</th><th class="r">Weight</th><th class="r">Muscle</th><th class="r">Fat %</th></tr></thead><tbody>
        ${[...sc].reverse().map((s) => `<tr class="tap" data-act="edit-scan" data-id="${s.id}"><td>${shortDate(s.date)}</td><td class="r">${fmt1(s.weight)}</td><td class="r">${fmt1(s.smm)}</td><td class="r">${fmt1(s.fat)}</td></tr>`).join('')}
      </tbody></table><div class="small faint" style="margin-top:8px">Tap a row to edit. Scan at the same time of day, before eating, for comparable numbers.</div></div>
      ${fuel}
    </div>`,
  };
}

function exerciseProgress() {
  const names = knownNames().filter((n) => db.sessions.some((s) => s.entries.some((e) => norm(e.name) === norm(n))));
  if (!names.length) return { title: '<h1>History</h1>', body: '<div class="card empty">Log a workout to see progress.</div>' };
  if (!ui.progressEx || !names.some((n) => norm(n) === norm(ui.progressEx))) ui.progressEx = names[0];
  const rows = metricsFor(ui.progressEx);
  const timed = rows.some((r) => r.timed);
  const hasW = rows.some((r) => r.weight != null);
  const metrics = [];
  if (hasW) metrics.push(['weight', 'Top weight']);
  metrics.push(['reps', timed ? 'Longest' : 'Best reps']);
  if (hasW && !timed) metrics.push(['volume', 'Volume']);
  metrics.push(['total', timed ? 'Total time' : 'Total reps']);
  if (!metrics.some((m) => m[0] === ui.metric)) ui.metric = metrics[0][0];
  const key = ui.metric;
  const fmtV = (v) => (v == null ? '—'
    : key === 'weight' ? `${+v.toFixed(2)} ${unit()}`
    : key === 'volume' ? `${Math.round(v).toLocaleString()} ${unit()}`
    : timed ? fmtSecs(Math.round(v)) : String(Math.round(v)));
  const pts = rows.filter((r) => r[key] != null).map((r) => ({ t: r.t, v: r[key], label: shortDate(r.t) }));
  const best = pts.length ? Math.max(...pts.map((p) => p.v)) : null;
  const latest = pts.length ? pts[pts.length - 1].v : null;
  const first = pts.length ? pts[0].v : null;
  const delta = latest != null && first != null ? latest - first : null;
  ui.chart = { pts, fmtV };

  // group the dropdown: routine days first, then anything else from history
  const used = new Set();
  const groups = db.routine.map((d) => {
    const opts = d.exercises.filter((x) => names.some((n) => norm(n) === norm(x.name)) && !used.has(norm(x.name)))
      .map((x) => { used.add(norm(x.name)); return x.name; });
    return opts.length ? `<optgroup label="${esc(d.name)}">${opts.map((n) => `<option ${norm(n) === norm(ui.progressEx) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const rest = names.filter((n) => !used.has(norm(n)));
  const restGroup = rest.length ? `<optgroup label="Past exercises">${rest.map((n) => `<option ${norm(n) === norm(ui.progressEx) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>` : '';

  return {
    title: '<h1>History</h1>',
    body: `<div class="stack">
      <select class="field" data-bind="progress-ex" aria-label="Exercise">${groups}${restGroup}</select>
      <div class="seg full" role="tablist">${metrics.map(([k, l]) => `<button class="${k === key ? 'on' : ''}" data-act="metric" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="stats">
        <div class="stat"><div class="v num">${fmtV(latest)}</div><div class="k">Latest</div></div>
        <div class="stat"><div class="v num">${fmtV(best)}</div><div class="k">Best</div></div>
        <div class="stat"><div class="v num">${delta == null ? '—' : (delta > 0 ? '+' : delta < 0 ? '−' : '±') + fmtV(Math.abs(delta))}</div><div class="k">Since ${pts.length ? shortDate(pts[0].t) : 'start'}</div></div>
      </div>
      <div class="card chart-wrap">${pts.length ? chartSVG(pts, timed && key !== 'weight' ? (v) => fmtSecs(v) : undefined) : '<div class="empty">No numeric data for this metric.</div>'}<div class="tip" hidden></div></div>
      <div class="card"><table class="tbl"><thead><tr><th>Date</th><th>Sets</th><th class="r">${metrics.find((m) => m[0] === key)[1]}</th></tr></thead><tbody>
        ${[...rows].reverse().map((r) => `<tr><td>${shortDate(r.t)}</td><td class="muted">${summarize(r.entry.sets, r.timed)}</td><td class="r">${fmtV(r[key])}</td></tr>`).join('')}
      </tbody></table></div>
    </div>`,
  };
}

function niceTicks(lo, hi, n = 4) {
  if (lo === hi) { hi = hi > 0 ? hi * 1.2 : 1; lo = 0; } // flat series: show it against zero, not a ±1 zoom
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), err = raw / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const out = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 1e6; v += step) out.push(+v.toFixed(6));
  return out;
}
const CH = { W: 640, H: 240, L: 44, R: 16, T: 16, B: 30 };
function chartSVG(pts, axisFmt = (v) => +v.toFixed(2), target = null) {
  const { W, H, L, R, T, B } = CH;
  let x0 = pts[0].t, x1 = pts[pts.length - 1].t;
  if (x0 === x1) { x0 -= 3 * 864e5; x1 += 3 * 864e5; }
  const vals = pts.map((p) => p.v).concat(target != null ? [target] : []);
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const X = (t) => L + ((t - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  pts.forEach((p) => { p.x = X(p.t); p.y = Y(p.v); });
  const grid = ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="axis" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${axisFmt(v)}</text>`).join('');
  const xl = [pts[0], pts[Math.floor((pts.length - 1) / 2)], pts[pts.length - 1]]
    .filter((p, i, arr) => arr.indexOf(p) === i)
    .map((p, i, arr) => `<text class="axis" x="${p.x}" y="${H - 8}" text-anchor="${arr.length === 1 ? 'middle' : i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle'}">${p.label}</text>`).join('');
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  const area = pts.length > 1 ? `<path class="area" d="${line}L${pts[pts.length - 1].x.toFixed(1)},${Y(lo)}L${pts[0].x.toFixed(1)},${Y(lo)}Z"/>` : '';
  const dots = pts.map((p, i) => `<circle class="pt" data-i="${i}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4"/>`).join('');
  const goal = target != null ? `<line class="goal-line" x1="${L}" x2="${W - R}" y1="${Y(target)}" y2="${Y(target)}"/>
    <text class="axis goal-l" x="${W - R - 4}" y="${Y(target) - 6}" text-anchor="end">Goal ${+target.toFixed(1)}</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Progress chart">${grid}${goal}${xl}${area}
    <path class="line" d="${line}"/><line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>${dots}
    <rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" data-hit/></svg>`;
}
function bindChart() {
  const wrap = $('.chart-wrap'); if (!wrap || !ui.chart || !ui.chart.pts.length) return;
  const svg = wrap.querySelector('svg'), tip = wrap.querySelector('.tip'), cross = svg.querySelector('.cross');
  const { pts, fmtV } = ui.chart;
  let cur = -1;
  const show = (e) => {
    const rect = svg.getBoundingClientRect(), wrapRect = wrap.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * CH.W;
    let i = 0; pts.forEach((p, k) => { if (Math.abs(p.x - sx) < Math.abs(pts[i].x - sx)) i = k; });
    if (i !== cur) {
      svg.querySelectorAll('.pt').forEach((c) => c.setAttribute('r', '4'));
      svg.querySelector(`.pt[data-i="${i}"]`).setAttribute('r', '6');
      cur = i;
    }
    const p = pts[i];
    cross.setAttribute('x1', p.x); cross.setAttribute('x2', p.x); cross.setAttribute('visibility', 'visible');
    tip.innerHTML = `${fmtDate(new Date(p.t).toISOString())}<br><b class="num">${fmtV(p.v)}</b>`;
    tip.hidden = false;
    const left = rect.left - wrapRect.left + (p.x / CH.W) * rect.width;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(left, tw / 2 + 4), wrapRect.width - tw / 2 - 4)}px`;
    const top = rect.top - wrapRect.top + (p.y / CH.H) * rect.height - tip.offsetHeight - 12;
    tip.style.top = `${top < 0 ? rect.top - wrapRect.top + (p.y / CH.H) * rect.height + 14 : top}px`;
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); svg.querySelectorAll('.pt').forEach((c) => c.setAttribute('r', '4')); cur = -1; };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', hide);
}

views.routine = () => {
  const days = db.routine.map((d, di) => `
    <details class="card day-edit" data-di="${di}" ${ui.openDays.has(d.id) ? 'open' : ''}>
      <summary><span class="chev">${ICON.chev}</span><div class="grow"><div style="font-weight:700" data-dayname="${di}">${esc(d.name)}</div>
        <div class="small muted">${DAY_KINDS[dayKind(d)]} · ${d.exercises.length} exercise${d.exercises.length === 1 ? '' : 's'}</div></div>
        <button class="btn sm soft" data-act="start" data-day="${d.id}">Start</button></summary>
      <div style="margin-top:12px">
        <div class="row" style="align-items:flex-end">
          <div class="grow"><label class="lbl">Day name</label><input class="field" data-bind="rday" data-di="${di}" value="${esc(d.name)}"></div>
          <div style="width:136px"><label class="lbl">Type</label><select class="field" data-bind="rkind" data-di="${di}">
            ${Object.keys(DAY_KINDS).map((k) => `<option value="${k}" ${dayKind(d) === k ? 'selected' : ''}>${DAY_KINDS[k]}</option>`).join('')}</select></div>
        </div>
        <div style="margin-top:12px">${d.exercises.map((x, xi) => exEditor(x, di, xi, d.exercises.length)).join('')}</div>
        <button class="btn soft" style="width:100%" data-act="rx-add" data-di="${di}">+ Add exercise</button>
        <div class="row" style="margin-top:12px">
          <button class="btn sm" data-act="day-move" data-di="${di}" data-d="-1" ${di === 0 ? 'disabled' : ''}>Move up</button>
          <button class="btn sm" data-act="day-move" data-di="${di}" data-d="1" ${di === db.routine.length - 1 ? 'disabled' : ''}>Move down</button>
          <span class="grow"></span>
          <button class="btn sm danger" data-act="day-del" data-di="${di}">Delete day</button>
        </div>
      </div>
    </details>`).join('');
  return {
    title: `<button class="icon-btn back-btn" data-act="go" data-tab="settings" aria-label="Back to Settings"><span style="display:inline-flex;transform:scaleX(-1)">${ICON.chev}</span></button><h1>Routine</h1>`,
    body: `<div class="card week-plan">
        <b>Suggested week</b>
        <table class="tbl plan"><tbody>
          <tr><td>Mon</td><td>Shoulders, chest &amp; back</td></tr>
          <tr><td>Tue</td><td>Jog 60 min, easy</td></tr>
          <tr><td>Wed</td><td>Arms &amp; upper (+ optional 30 min easy jog)</td></tr>
          <tr><td>Thu</td><td>Lower body</td></tr>
          <tr><td>Fri</td><td>Rest</td></tr>
          <tr><td>Sat</td><td>Glutes &amp; legs, or a class</td></tr>
          <tr><td>Sun</td><td>Jog 60–90 min, easy</td></tr>
        </tbody></table>
        <div class="small muted" style="margin-top:8px">Any order works — the Train tab tracks your weekly totals. Keep most jogs easy, and avoid a hard run the day before lower body. Do any of these with your PT — tick “with PT” when you finish and it counts toward your pack. Add weight once you hit the top of the rep range on every set.</div>
      </div>
      <p class="small muted" style="margin:14px 2px 12px">“Up next” on Train is the first gym day you haven’t done this week. Weight, reps and sets here are the starting values when you begin a workout.</p>
      <div class="stack">${days}</div>
      <button class="btn big soft" style="margin-top:14px" data-act="day-add">+ Add training day</button>
      <datalist id="ex-names">${knownNames().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`,
  };
};
function exEditor(x, di, xi, n) {
  const b = (f) => `data-bind="rx" data-di="${di}" data-xi="${xi}" data-f="${f}"`;
  return `<div class="ex-edit">
    <div class="row">${thumb(x.name, 'sm')}<input class="field grow" ${b('name')} value="${esc(x.name)}" list="ex-names" placeholder="Exercise name" aria-label="Exercise name">
      <div class="tools">
        <button class="icon-btn" data-act="guide" data-name="${esc(x.name)}" aria-label="How to do it">${ICON.info}</button>
        <button class="icon-btn" data-act="rx-move" data-di="${di}" data-xi="${xi}" data-d="-1" ${xi === 0 ? 'disabled' : ''} aria-label="Move up">${ICON.up}</button>
        <button class="icon-btn" data-act="rx-move" data-di="${di}" data-xi="${xi}" data-d="1" ${xi === n - 1 ? 'disabled' : ''} aria-label="Move down">${ICON.down}</button>
        <button class="icon-btn" data-act="rx-del" data-di="${di}" data-xi="${xi}" aria-label="Delete exercise">${ICON.trash}</button>
      </div></div>
    <div class="ex-edit-grid">
      <div><label class="lbl">Sets</label><input class="field" ${b('sets')} value="${esc(x.sets)}" inputmode="numeric"></div>
      <div><label class="lbl">${x.timed ? 'Seconds' : 'Reps'}</label><input class="field" ${b('reps')} value="${esc(x.reps)}" inputmode="numeric"></div>
      <div><label class="lbl">Weight</label><input class="field" ${b('weight')} value="${esc(x.weight)}" inputmode="${wMode(x.weight)}" placeholder="${unit()}"></div>
      <div><label class="lbl">Rest (s)</label><input class="field" ${b('rest')} value="${esc(x.rest)}" inputmode="numeric"></div>
    </div>
    <div class="row" style="margin-top:8px">
      <input class="field grow" ${b('notes')} value="${esc(x.notes)}" placeholder="Notes (optional)">
      <label class="row small muted" style="gap:8px;flex:none">Timed<span class="switch"><input type="checkbox" ${b('timed')} ${x.timed ? 'checked' : ''}><span></span></span></label>
    </div>
  </div>`;
}

views.settings = () => {
  const s = db.settings;
  const sw = (k, title, sub) => `<label class="setting"><div class="grow"><div>${title}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>
    <span class="switch"><input type="checkbox" data-bind="setting" data-k="${k}" ${s[k] ? 'checked' : ''}><span></span></span></label>`;
  const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${s[k] === v ? 'on' : ''}" data-act="setting-seg" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return {
    title: '<h1>Settings</h1>',
    body: `
    <div class="section-title">You</div>
    <div class="card flush">
      <div class="setting"><div class="grow"><div>Your name</div><div class="small muted">For the greeting on Train</div></div>
        <input class="field" style="width:150px" data-bind="setting" data-k="name" value="${esc(s.name || '')}" placeholder="Optional" autocomplete="given-name"></div>
    </div>
    <div class="section-title">Star chart</div>
    <div class="card flush">
      <div class="setting"><div class="grow"><div>Birth date</div><div class="small muted">For your daily reading on Train. Stays on this device.</div></div>
        <input type="date" class="field" style="width:150px" data-bind="setting" data-k="birthDate" value="${esc(s.birthDate || '')}"></div>
      <div class="setting"><div class="grow"><div>Birth time</div><div class="small muted">For your Moon and rising sign</div></div>
        <input type="time" class="field" style="width:118px" data-bind="setting" data-k="birthTime" value="${esc(s.birthTime || '')}"></div>
      <div class="setting"><div class="grow"><div>Birthplace</div></div>
        <select class="field" style="width:170px" data-bind="setting" data-k="birthPlace">${Object.keys(PLACES).map((p) => `<option ${(s.birthPlace || 'Taiwan (Taipei)') === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
      ${(() => { const c = natalChart(); return c ? `<div class="setting"><div class="grow small muted">☉ ${SIGNS[c.sun]}${c.moon != null ? ` · ☽ ${SIGNS[c.moon]}` : ''}${c.rising != null ? ` · ↑ ${SIGNS[c.rising]} rising` : ''}</div></div>` : ''; })()}
    </div>
    <div class="section-title">Training</div>
    <div class="card flush">
      <button class="setting setting-link" data-act="go" data-tab="routine"><div class="grow"><div>Routine</div><div class="small muted">${plural(db.routine.length, 'training day')} · exercises, sets, weights &amp; rest</div></div><span class="chev faint">${ICON.chev}</span></button>
    </div>
    <div class="section-title">Workout</div>
    <div class="card flush">
      <div class="setting"><div class="grow"><div>Weight unit</div><div class="small muted">Label only — numbers aren't converted</div></div>${seg('unit', [['kg', 'kg'], ['lb', 'lb']])}</div>
      <div class="setting"><div class="grow"><div>Default rest</div><div class="small muted">For newly added exercises (seconds)</div></div>
        <input class="field" style="width:84px;text-align:center" data-bind="setting" data-k="defaultRest" value="${s.defaultRest}" inputmode="numeric"></div>
      ${sw('sound', 'Timer sounds', 'Beeps at 3-2-1 and when rest ends')}
      ${sw('vibrate', 'Vibration', 'Android only — iPhone doesn’t allow web vibration')}
      ${sw('keepAwake', 'Keep screen awake', 'During a workout, so timers stay visible')}
      <div class="setting"><div class="grow"><div>Appearance</div></div>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']])}</div>
    </div>
    <div class="section-title">Goals</div>
    <div class="card flush">
      ${[['sessions', 'Weight-lifting sessions a week', 'PT + your own sessions (classes are extra)'], ['pt', 'PT sessions a week', ''], ['scanDays', 'Body scan every (days)', '30 = monthly'],
        ['jogMin', 'Jogging minutes a week', '180 = 3 hours. If you’re new to jogging, build up ~15 min a week'],
        ['kcal', 'Calories a day', 'Reminder only'], ['protein', 'Protein a day (g)', 'Reminder only']]
        .map(([k, t, sub]) => `<div class="setting"><div class="grow"><div>${t}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>
        <input class="field" style="width:84px;text-align:center" data-bind="goal" data-k="${k}" value="${esc(db.goals[k])}" inputmode="decimal"></div>`).join('')}
    </div>
    <div class="section-title">Your data</div>
    <div class="card flush">
      ${db.prevRoutine ? `<div class="setting"><div class="grow"><div>Previous routine</div><div class="small muted">Swap back to the routine you had before the PT plan (the current one is kept for swapping again)</div></div><button class="btn sm" data-act="swap-routine">Swap</button></div>` : ''}
      <div class="setting"><div class="grow"><div>Stored on this device</div><div class="small muted">${db.sessions.length} workouts · ${db.scans.length} body scans · ${Object.keys(db.moods).length} mood check-ins · ${db.routine.length} training days. Each device keeps its own copy — use backup files to move data between your phone and Mac.</div></div></div>
      <div class="setting"><div class="grow"><div>Export backup</div><div class="small muted">Save everything as a .json file</div></div><button class="btn sm" data-act="export">Export</button></div>
      <div class="setting"><div class="grow"><div>Import backup</div><div class="small muted">Merge or replace from a .json file</div></div>
        <label class="btn sm" style="position:relative;overflow:hidden">Import<input type="file" accept="application/json,.json" data-bind="import" style="position:absolute;inset:0;opacity:0"></label></div>
      <div class="setting"><div class="grow"><div>Reset everything</div><div class="small muted">Erase workouts, scans and mood log, and restore the original routine</div></div><button class="btn sm danger" data-act="reset">Reset</button></div>
    </div>
    <div class="section-title">Membership</div>
    <div class="card flush"><div class="setting"><div class="grow"><div>Membership &amp; PT pack</div><div class="small muted">${memInfo() ? `Ends ${longDate(memInfo().end)} · notice by ${longDate(memInfo().deadline)}` : 'Not set up'}</div></div><button class="btn sm" data-act="mem-edit">${memInfo() ? 'Edit' : 'Set up'}</button></div></div>
    <div class="section-title">Credits</div>
    <div class="card small muted" style="line-height:1.6">${REPDB_CREDIT}. Illustrations from the RepDB free tier.</div>
    <div class="section-title">Install as an app</div>
    <div class="card small muted" style="line-height:1.6">
      ${standalone ? '<b style="color:var(--accent)">✓ Running as an installed app.</b><br>' : ''}
      <b style="color:var(--text)">iPhone:</b> open in Safari → Share → <i>Add to Home Screen</i>.<br>
      <b style="color:var(--text)">Android:</b> Chrome menu → <i>Install app</i>.<br>
      <b style="color:var(--text)">Mac:</b> Safari → File → <i>Add to Dock</i>, or Chrome → install icon in the address bar.
    </div>`,
  };
};

// ---------------------------------------------------------------- mood journal
// One check-in per day in db.moods['YYYY-MM-DD'], filled in card by card (each card can be skipped):
//   sleep: sleep h, bed/wake 'HH:MM', sleepScore 1–10, sleepTags[]   cycle: period 0–4, pms 0–3, pmsTags[]
//   move: out bool, outTime, move[]   people: social, tags[]   day: tags[]   mood: mood 1–5, feel[]   notes: { card: text }
// The check-in after midnight (before 5 am) is for the day that just ended.
const MOOD_NAMES = ['', 'Awful', 'Bad', 'Okay', 'Good', 'Great'];
const FLOW = ['None', 'Spotting', 'Light', 'Medium', 'Heavy'];
const PMS_LEVEL = ['None', 'Mild', 'Moderate', 'Strong'];
const SOCIAL = { none: 'No one', online: 'Online / texts', person: 'In person' };
const OUT_TIME = ['Under 15 min', '15–60 min', '1–3 h', '3 h +'];
const SLEEP_BAD = ['Interrupted sleep', 'Couldn’t fall asleep', 'Woke too early', 'Restless', 'Bad dreams', 'Too hot / cold', 'Noise', 'Pain or cramps', 'Racing thoughts', 'Screens in bed', 'Late caffeine', 'Alcohol', 'Bathroom trips', 'Went to bed late'];
const SLEEP_GOOD = ['Early night', 'No screens before bed', 'Wind-down routine', 'Read before bed', 'Worked out earlier', 'Cool, dark room', 'Slept in', 'Napped'];
const PMS_TAGS = ['Mood swings', 'Irritable', 'Teary', 'Anxious', 'Low mood', 'Cravings', 'Bloating', 'Tender breasts', 'Cramps', 'Headache', 'Fatigue', 'Breakouts', 'Back pain', 'Trouble sleeping'];
const MOVE_TAGS = ['Gym workout', 'PT session', 'Jog / run', 'Walk', 'Class', 'Yoga / stretching', 'Cycling', 'Swim', 'Sport', 'Dance', 'Just rested'];
const OUT_TAGS = ['Sunshine', 'Nature', 'Errands', 'Commute', 'Café / restaurant', 'Shopping'];
const PEOPLE_TAGS = ['Family', 'Friends', 'Acquaintance (PT)'];
const DAY_TAGS = [['Doing', ['Work', 'Study', 'Hobby', 'Chores', 'Travel', 'Lots of screen time', 'Lazy day', 'Busy day', 'Productive']],
  ['Food & drink', ['Ate well', 'Junk food', 'Caffeine', 'Alcohol', 'Skipped meals', 'Drank enough water']]];
const ENERGY = ['', 'Low', 'Neutral', 'High'];
const ENERGY_LOW = ['Poor sleep', 'Period / PMS', 'Stress', 'Didn’t eat enough', 'Sick', 'Overworked', 'Hard workout', 'Hangover', 'Bored', 'Gloomy weather'];
const ENERGY_HIGH = ['Slept well', 'Worked out', 'Ate well', 'Sunshine', 'Caffeine', 'Time with people', 'Rested', 'Good news', 'Achieved something'];
const FEEL_TAGS = ['Happy', 'Calm', 'Grateful', 'Motivated', 'Confident', 'Stressed', 'Anxious', 'Irritable', 'Sad', 'Lonely', 'Overwhelmed', 'Bored'];
const CARDS = [['sleep', 'Sleep'], ['move', 'Out & moving'], ['people', 'People'], ['day', 'Your day'], ['feel', 'Energy'], ['cycle', 'Cycle']];
const CARD_ICON = {
  sleep: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  cycle: '<path d="M12 3.5C9 8 6.5 11 6.5 14.5a5.5 5.5 0 0 0 11 0C17.5 11 15 8 12 3.5z"/>',
  move: '<circle cx="13.5" cy="4.8" r="1.8"/><path d="M9 21l2.6-6.2 3 2.7V21M8 11.5l3-3.3 3.4.6 2 3.2 2.4.8M11.6 14.8l1.2-5.6"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><circle cx="16.5" cy="9" r="2.4"/><path d="M16.2 13.8c2.3.1 3.8 1.6 4.3 4.4"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>',
  feel: '<path d="M13.5 3L5.5 13.5H11L10 21l8.5-10.5H13z"/>',
};

const CAT_HEAD = 'M5 19.5c-.8-2.6-1-5.6-.6-8.3L5.6 4l4.2 3.6c1.4-.4 3-.4 4.4 0L18.4 4l1.2 7.2c.4 2.7.2 5.7-.6 8.3z';
const MOOD_FACE = {
  1: '<path d="M8.4 12l2.1 1M15.6 12l-2.1 1M9.6 17.4c1.4-1.8 3.4-1.8 4.8 0"/>',
  2: '<path d="M9.8 12.9h.01M14.2 12.9h.01" stroke-width="2.2"/><path d="M10 17c1.3-.9 2.7-.9 4 0"/>',
  3: '<path d="M9.8 12.9h.01M14.2 12.9h.01" stroke-width="2.2"/><path d="M10.2 16.4h3.6"/>',
  4: '<path d="M9.8 12.9h.01M14.2 12.9h.01" stroke-width="2.2"/><path d="M9.8 15.6c1.3 1.6 3.1 1.6 4.4 0"/>',
  5: '<path d="M8.8 13.3l1-1.3 1 1.3M13.2 13.3l1-1.3 1 1.3"/><path d="M9.5 15.2h5c-.4 2.2-4.6 2.2-5 0z" fill="var(--text)"/>',
};
const moodFace = (n, size = 40) => `<svg class="mface" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${CAT_HEAD}" fill="var(--m${n})"/><g fill="none" stroke="var(--text)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${CAT_HEAD}"/>${MOOD_FACE[n]}</g></svg>`;
const DROP = '<svg class="drop" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.2C4.2 4 3 5.6 3 7.4a3 3 0 0 0 6 0C9 5.6 7.8 4 6 1.2z"/></svg>';

const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return isoDay(d); };
const dayDiff = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
const moodDay = () => { const d = new Date(); if (d.getHours() < 5) d.setDate(d.getDate() - 1); return isoDay(d); };
const moodDayLabel = (k) => (k === isoDay(Date.now()) ? 'today' : k === addDays(isoDay(Date.now()), -1) ? 'yesterday' : fmtDate(parseDay(k)));
const daySessions = (k) => db.sessions.filter((s) => String(s.date).slice(0, 10) === k);
const workedOut = (k) => daySessions(k).length > 0;
const hmMin = (hm) => { if (!hm) return null; const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const fmtTime = (hm) => { if (!hm || hm === '00:00') return 'midnight'; const [h, m] = String(hm).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const fmtH = (h) => (h == null ? '—' : `${Math.floor(h)}${h % 1 ? `<small>½</small>` : ''} h`).replace('<small>½</small>', h % 1 >= 0.5 ? '½' : '');
const pmsDay = (e) => !!e && ((e.pms || 0) >= 1 || (e.pmsTags || []).length > 0);
/** Every tag on a day, across all cards (used for "what affects your mood"). */
const allTags = (e) => [...(e.tags || []), ...(e.move || []), ...(e.pmsTags || []), ...(e.sleepTags || []), ...(e.feel || []), ...(e.energyTags || [])];
const customTags = (g) => db.moodTags.filter((x) => x.g === g).map((x) => x.t);

/** What needs a check-in right now: tonight's (after 8 pm / before 5 am), or yesterday's if it was missed. */
function moodDue() {
  const t = moodDay(), h = new Date().getHours();
  if (!db.moods[t] && (h >= 20 || h < 5)) return t;
  const y = addDays(isoDay(Date.now()), -1);
  if (h >= 5 && !db.moods[y] && Object.keys(db.moods).length) return y;
  return null;
}

/** Period starts, cycle length and the PMS window — both learned from your logs once there's enough data. */
function cycleInfo() {
  const flowDays = Object.keys(db.moods).filter((k) => (db.moods[k].period || 0) >= 2).sort();
  const starts = [];
  flowDays.forEach((k) => { const l = starts[starts.length - 1]; if (!l || dayDiff(l, k) >= 12) starts.push(k); });
  const gaps = starts.slice(1).map((k, i) => dayDiff(starts[i], k)).filter((g) => g >= 18 && g <= 45).slice(-6);
  const len = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 28;
  // PMS onset: for each period, the earliest day in the 14 before it with PMS symptoms logged
  const onsets = [];
  starts.forEach((s) => {
    let first = 0;
    for (let d = 14; d >= 1; d--) if (pmsDay(db.moods[addDays(s, -d)])) { first = d; break; }
    if (first) onsets.push(first);
  });
  onsets.sort((a, b) => a - b);
  const onset = onsets.length ? onsets[Math.floor(onsets.length / 2)] : 5;
  const nextStartAfter = (k) => starts.find((s) => s > k) || null;
  const phase = (k) => {
    const e = db.moods[k];
    if (e && e.period >= 1) return 'period';
    const s = starts.filter((x) => x <= k).pop();
    const ns = nextStartAfter(k);
    if (ns && dayDiff(k, ns) <= onset) return 'pre';
    if (!s) return ns && dayDiff(k, ns) <= 14 ? 'luteal' : null;
    const cd = dayDiff(s, k) + 1, ov = len - 14;
    if (cd <= 5 && !(e && e.period === 0)) return 'period';
    if (ns) { const b = dayDiff(k, ns); if (b <= 13 && b > onset) return 'luteal'; }
    if (cd < ov - 1) return 'follicular';
    if (cd <= ov + 1) return 'ovulation';
    if (cd <= len - onset) return 'luteal';
    if (cd <= len + 7) return 'pre';
    return null;
  };
  const last = starts[starts.length - 1] || null;
  const next = last ? addDays(last, len) : null;
  return { starts, len, measured: gaps.length > 0, last, next, pmsFrom: next ? addDays(next, -onset) : null, onset, learned: onsets.length, phase, nextStartAfter };
}
const PHASES = { period: 'Period', follicular: 'Follicular', ovulation: 'Ovulation (est.)', luteal: 'Luteal', pre: 'PMS window' };
const PHASE_NOTE = {
  period: 'Energy can dip — be kind to yourself.', follicular: 'Energy usually rises — good days for hard sessions.',
  ovulation: 'Often peak energy and confidence.', luteal: 'Energy starts easing off.', pre: 'Your usual PMS days — mood swings are hormonal, not you. Plan easy wins.',
};

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Split days into "with" vs "without" a factor and compare a metric (mood by default). */
function compare(days, metric, defs) {
  const F = [];
  defs.forEach(([label, test]) => {
    const w = [], wo = [];
    days.forEach((k) => { const e = db.moods[k], v = metric(e); if (v == null) return; const r = test(e, k); if (r === true) w.push(v); else if (r === false) wo.push(v); });
    if (w.length >= 3 && wo.length >= 3) F.push({ label, n: w.length, m: wo.length, with: avg(w), without: avg(wo), diff: avg(w) - avg(wo) });
  });
  return F;
}
function moodFactors() {
  const days = Object.keys(db.moods).filter((k) => db.moods[k].mood);
  const cyc = cycleInfo();
  const tags = new Set(); days.forEach((k) => allTags(db.moods[k]).forEach((t) => tags.add(t)));
  const lateBed = (e) => { const m = hmMin(e.bed); return m == null ? null : (m < 720 ? m + 1440 : m) > 1470; };
  const defs = [...tags].map((t) => [t, (e) => allTags(e).includes(t)]).concat([
    ['Low energy', (e) => (e.energy == null ? null : e.energy === 1)],
    ['High energy', (e) => (e.energy == null ? null : e.energy === 3)],
    ['Left the house', (e) => (e.out == null ? null : e.out)],
    ['Saw people in person', (e) => (e.social == null ? null : e.social === 'person')],
    ['No social contact', (e) => (e.social == null ? null : e.social === 'none')],
    ['Moved your body', (e, k) => workedOut(k) || (e.move || []).some((t) => t !== 'Just rested')],
    ['Slept 7 h or more', (e) => (e.sleep == null ? null : e.sleep >= 7)],
    ['Slept badly (4/10 or less)', (e) => (e.sleepScore != null ? e.sleepScore <= 4 : e.sleepQ ? e.sleepQ === 1 : null)],
    ['Bedtime after 12:30 am', lateBed],
    ['On your period', (e, k) => { const p = cyc.phase(k); return p ? p === 'period' : null; }],
    ['PMS window', (e, k) => { const p = cyc.phase(k); return p ? p === 'pre' : null; }],
  ]);
  return compare(days, (e) => e.mood || null, defs).filter((f) => Math.abs(f.diff) >= 0.15).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}
function sleepFactors() {
  const days = Object.keys(db.moods).filter((k) => db.moods[k].sleepScore != null);
  const tags = new Set(); days.forEach((k) => (db.moods[k].sleepTags || []).forEach((t) => tags.add(t)));
  const cyc = cycleInfo();
  const defs = [...tags].map((t) => [t, (e) => (e.sleepTags || []).includes(t)]).concat([
    ['Bedtime after 12:30 am', (e) => { const m = hmMin(e.bed); return m == null ? null : (m < 720 ? m + 1440 : m) > 1470; }],
    ['Worked out that day', (e, k) => workedOut(addDays(k, -1)) || (db.moods[addDays(k, -1)] && (db.moods[addDays(k, -1)].move || []).some((t) => t !== 'Just rested')) || false],
    ['PMS window', (e, k) => { const p = cyc.phase(k); return p ? p === 'pre' : null; }],
  ]);
  return compare(days, (e) => e.sleepScore, defs).filter((f) => Math.abs(f.diff) >= 0.4).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}
const fmtDiff = (d) => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`;

function moodBars(rows, scale = [1, 5], colour = (a) => `var(--m${Math.round(a)})`) { // rows: [label, avg|null, n]
  return `<div class="mbars">${rows.map(([l, a, n]) => `<div class="mbar"><span class="mb-l">${esc(l)}</span>
    <span class="mb-t">${a == null ? '' : `<i style="width:${Math.max(4, ((a - scale[0]) / (scale[1] - scale[0])) * 100)}%;background:${colour(a)}"></i>`}</span>
    <span class="mb-v num">${a == null ? '<span class="faint">—</span>' : `${a.toFixed(1)}<small> · ${n}d</small>`}</span></div>`).join('')}</div>`;
}
function factorRows(list, unitLabel = 'Mood') {
  const max = Math.max(1, ...list.map((f) => Math.abs(f.diff)));
  return list.map((f) => `<div class="fx ${f.diff > 0 ? 'up' : 'dn'}">
    <div class="fx-h"><b>${esc(f.label)}</b><span class="num">${fmtDiff(f.diff)}</span></div>
    <div class="fx-bar"><i style="width:${(Math.abs(f.diff) / max) * 50}%"></i></div>
    <div class="small muted">${unitLabel} ${f.with.toFixed(1)} on ${plural(f.n, 'day')} with it vs ${f.without.toFixed(1)} without</div></div>`).join('');
}
/** Mood in the 14 days before each period, plus the PMS symptoms you log most in that stretch. */
function pmsInsight(cyc) {
  const by = Array.from({ length: 15 }, () => []), sym = {}; let pre = 0;
  Object.keys(db.moods).forEach((k) => {
    const ns = cyc.nextStartAfter(k); if (!ns) return;
    const b = dayDiff(k, ns); if (b < 1 || b > 14) return;
    const e = db.moods[k]; if (e.mood) by[b].push(e.mood);
    if (b <= cyc.onset) { pre += 1; (e.pmsTags || []).forEach((t) => { sym[t] = (sym[t] || 0) + 1; }); }
  });
  if (by.every((v) => !v.length)) return '';
  const cols = [];
  for (let b = 14; b >= 1; b--) {
    const a = avg(by[b]);
    cols.push(`<div class="pc${b <= cyc.onset ? ' win' : ''}" title="${b} days before: ${a ? a.toFixed(1) : 'no data'}"><i style="height:${a ? ((a - 0.6) / 4.4) * 100 : 0}%;background:${a ? `var(--m${Math.round(a)})` : 'none'}"></i><span>${b}</span></div>`);
  }
  const top = Object.entries(sym).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return `<div class="section-title">Before your period</div><section class="card">
    <div class="small muted">Average mood on each of the 14 days before a period. Shaded = your PMS window (${plural(cyc.onset, 'day')}${cyc.learned ? `, learned from ${plural(cyc.learned, 'cycle')}` : ', assumed until you log symptoms'}).</div>
    <div class="pchart">${cols.join('')}</div><div class="small muted" style="text-align:center">days before period</div>
    ${top.length ? `<div class="mq"><b>Most common in your PMS window</b>${top.map(([t, n]) => `<div class="mbar"><span class="mb-l">${esc(t)}</span><span class="mb-t"><i style="width:${(n / pre) * 100}%;background:var(--flow)"></i></span><span class="mb-v num">${Math.round((n / pre) * 100)}%</span></div>`).join('')}</div>` : ''}
  </section>`;
}

function moodCalendar() {
  const now = new Date(), base = new Date(now.getFullYear(), now.getMonth() + (ui.moodMonth || 0), 1);
  const y = base.getFullYear(), m = base.getMonth(), today = isoDay(now);
  const lead = (base.getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
  const cyc = cycleInfo();
  const predicted = new Set(), pmsWin = new Set();
  if (cyc.next) {
    for (let i = 0; i < 5; i++) predicted.add(addDays(cyc.next, i));
    for (let i = 1; i <= cyc.onset; i++) pmsWin.add(addDays(cyc.next, -i));
  }
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  const logged = [];
  for (let d = 1; d <= n; d++) {
    const k = `${y}-${pad(m + 1)}-${pad(d)}`, e = db.moods[k], fut = k > today;
    if (e && e.mood) logged.push(e.mood);
    const cls = ['mday', e && e.mood ? `mm${e.mood}` : e ? 'mlog' : '', k === today ? 'today' : '',
      predicted.has(k) && !(e && e.period) ? 'pred' : '', pmsWin.has(k) && k >= today ? 'pmsw' : ''].join(' ');
    cells.push(`<button class="${cls}" ${fut ? 'disabled' : `data-act="mood-day" data-d="${k}"`} aria-label="${fmtDate(parseDay(k))}${e && e.mood ? `: ${MOOD_NAMES[e.mood]}` : ''}${e && e.period ? ', period' : ''}${pmsDay(e) ? ', PMS' : ''}">
      <span>${d}</span>${e && e.period ? DROP : ''}${pmsDay(e) && !(e && e.period) ? '<i class="pdot"></i>' : ''}</button>`);
  }
  const a = avg(logged);
  return `<section class="card mcal">
    <div class="row"><button class="icon-btn" data-act="mood-month" data-d="-1" aria-label="Previous month"><span style="display:inline-flex;transform:scaleX(-1)">${ICON.chev}</span></button>
      <b class="grow" style="text-align:center">${base.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
      <button class="icon-btn" data-act="mood-month" data-d="1" ${ui.moodMonth >= 0 ? 'disabled' : ''} aria-label="Next month">${ICON.chev}</button></div>
    <div class="mgrid mhead">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="mgrid">${cells.join('')}</div>
    <div class="mlegend">${[1, 2, 3, 4, 5].map((i) => `<span>${moodFace(i, 18)}${MOOD_NAMES[i]}</span>`).join('')}<span>${DROP}Period</span><span><i class="pdot"></i>PMS symptoms</span>${cyc.next ? '<span><i class="pred-key"></i>Predicted period</span><span><i class="pmsw-key"></i>PMS window</span>' : ''}</div>
    <div class="small muted" style="text-align:center;margin-top:6px">${logged.length ? `${plural(logged.length, 'day')} logged · average <b>${MOOD_NAMES[Math.round(a)]}</b> (${a.toFixed(1)})` : 'Tap a day to fill it in'}</div>
  </section>`;
}

function moodHero() {
  const day = moodDay(), e = db.moods[day], label = moodDayLabel(day);
  const pose = !e || !e.mood ? 'water' : e.mood >= 5 ? 'boxing' : e.mood >= 4 ? 'curl' : e.mood >= 3 ? 'water' : 'nap';
  const chips = e ? [
    e.sleep != null || e.sleepScore != null ? `Sleep ${e.sleep != null ? `${e.sleep} h` : ''}${e.sleepScore != null ? ` · ${e.sleepScore}/10` : ''}` : '',
    e.period ? `Period · ${FLOW[e.period].toLowerCase()}` : '', pmsDay(e) ? `PMS${e.pms ? ` · ${PMS_LEVEL[e.pms].toLowerCase()}` : ''}` : '',
    e.out === true ? 'Left the house' : e.out === false ? 'Stayed in' : '', ...(e.move || []),
    e.social ? SOCIAL[e.social] : '', ...(e.tags || []), ...(e.feel || []),
  ].filter(Boolean) : [];
  return `<section class="card m-hero${pose === 'nap' ? ' nap' : ''}">
    <div class="m-buddy">${ART.buddy({ m: .4, j: .3, pose, size: pose === 'nap' ? 180 : 120 }).replace('mascot/sleeping.webp', 'mascot/sleeping-zzz.webp')}</div>
    <div class="m-head"><div class="eyebrow">Nightly check-in</div>
    ${e ? `<div class="row" style="gap:10px;margin:2px 0 8px">${e.mood ? moodFace(e.mood, 44) : ''}<h2 style="margin:0">${e.mood ? `${MOOD_NAMES[e.mood]} ${label}` : `Logged ${label}`}</h2></div></div>
      <div class="mchips">${chips.slice(0, 10).map((c) => `<span>${esc(c)}</span>`).join('')}${chips.length > 10 ? `<span>+${chips.length - 10}</span>` : ''}</div>
      ${e.notes && e.notes['day-all'] ? `<p class="small" style="margin:8px 0 0">“${esc(e.notes['day-all'])}”</p>` : ''}
      <button class="btn sm m-light" style="margin-top:12px" data-act="mood-day" data-d="${day}">Edit check-in</button>`
    : `<h2>How was ${label}?</h2></div>
      <div class="mpick">${[1, 2, 3, 4, 5].map((i) => `<button data-act="mood-day" data-d="${day}" data-m="${i}" aria-label="${MOOD_NAMES[i]}">${moodFace(i, 40)}<span>${MOOD_NAMES[i]}</span></button>`).join('')}</div>
      <div class="small" style="opacity:.85;margin-top:10px">Rate your day, then add feelings, sleep, energy &amp; more if you like.</div>`}
    </section>`;
}

views.mood = () => {
  const days = Object.keys(db.moods).filter((k) => db.moods[k].mood);
  const yest = addDays(isoDay(Date.now()), -1);
  const missed = moodDay() !== yest && !db.moods[yest] && Object.keys(db.moods).length
    ? `<button class="card m-missed" data-act="mood-day" data-d="${yest}"><b class="grow">You missed yesterday — fill it in?</b><span class="chev faint">${ICON.chev}</span></button>` : '';
  const cyc = cycleInfo(), tk = isoDay(Date.now()), ph = cyc.phase(tk);
  const toPms = cyc.pmsFrom ? dayDiff(tk, cyc.pmsFrom) : null;
  const cycleCard = cyc.last ? `<section class="card mcycle">
      <div class="row"><div class="grow"><div class="eyebrow">Cycle</div>
        <b style="font-size:18px">${ph ? PHASES[ph] : 'Waiting for your next period'}</b>
        <div class="small muted">Day ${dayDiff(cyc.last, tk) + 1} · ${cyc.measured ? `your cycle averages ${cyc.len} days` : 'assuming 28 days until 2 periods are logged'}</div></div>
        <div class="mc-next"><small>Next period</small><b>${dayDiff(tk, cyc.next) >= 0 ? shortDate(parseDay(cyc.next)) : 'Due'}</b><small>${dayDiff(tk, cyc.next) > 0 ? `in ${plural(dayDiff(tk, cyc.next), 'day')}` : ''}</small></div></div>
      ${toPms != null && toPms > 0 && toPms <= 3 ? `<p class="pms-warn">Heads up: your PMS window usually starts in ${plural(toPms, 'day')} (${shortDate(parseDay(cyc.pmsFrom))}). Mood swings around then are likely hormonal.</p>`
    : ph ? `<p class="small muted" style="margin:8px 0 0">${PHASE_NOTE[ph]}</p>` : ''}
      <p class="small muted" style="margin:6px 0 0">PMS usually starts <b>${plural(cyc.onset, 'day')}</b> before your period — ${cyc.learned ? `learned from ${plural(cyc.learned, 'cycle')} of symptoms you logged` : 'a starting guess; log PMS symptoms and it learns your real pattern'}.</p></section>`
    : `<section class="card small muted mcycle">Log your period flow and PMS symptoms on the Cycle card each night. Swole Cat will learn your cycle and how many days before your period your mood swings start, then warn you ahead of time.</section>`;

  let insights;
  if (days.length < 7) {
    insights = `<section class="card"><b>What affects your mood</b>
      <p class="small muted" style="margin:4px 0 10px">Unlocks after 7 check-ins with a mood — ${plural(7 - days.length, 'more day')} to go. Patterns get clearer the longer you log.</p>
      <div class="lvl"><i style="width:${(days.length / 7) * 100}%"></i></div></section>`;
  } else {
    const F = moodFactors(), up = F.filter((f) => f.diff > 0), dn = F.filter((f) => f.diff < 0), top = F[0];
    const sleepRows = [['Under 6 h', (e) => e.sleep < 6], ['6–7 h', (e) => e.sleep >= 6 && e.sleep < 7], ['7–8 h', (e) => e.sleep >= 7 && e.sleep < 8], ['8 h +', (e) => e.sleep >= 8]]
      .map(([l, t]) => { const v = days.filter((k) => db.moods[k].sleep != null && t(db.moods[k])).map((k) => db.moods[k].mood); return [l, avg(v), v.length]; });
    const SF = sleepFactors();
    const phaseRows = Object.keys(PHASES).map((p) => { const v = days.filter((k) => cyc.phase(k) === p).map((k) => db.moods[k].mood); return [PHASES[p], avg(v), v.length]; });
    insights = `
      ${top ? `<section class="card m-top"><div class="eyebrow">Biggest effect so far</div>
        <h2>${esc(top.label)}</h2><p style="margin:0">Your mood is <b>${Math.abs(top.diff).toFixed(1)} points ${top.diff > 0 ? 'higher' : 'lower'}</b> on those days (${top.with.toFixed(1)} vs ${top.without.toFixed(1)}).</p></section>`
    : '<section class="card small muted">No clear patterns yet — keep tagging your days.</section>'}
      ${up.length ? `<div class="section-title">Lifts you up</div><section class="card">${factorRows(up.slice(0, 6))}</section>` : ''}
      ${dn.length ? `<div class="section-title">Brings you down</div><section class="card">${factorRows(dn.slice(0, 6))}</section>` : ''}
      <div class="section-title">Sleep &amp; mood</div><section class="card"><div class="small muted" style="margin-bottom:8px">Average mood by hours slept the night before</div>${moodBars(sleepRows)}</section>
      ${SF.length ? `<div class="section-title">What affects your sleep</div><section class="card">${factorRows(SF.slice(0, 6), 'Sleep score')}</section>` : ''}
      ${cyc.last ? `<div class="section-title">Cycle &amp; mood</div><section class="card"><div class="small muted" style="margin-bottom:8px">Average mood in each phase</div>${moodBars(phaseRows)}</section>${pmsInsight(cyc)}` : ''}
      <p class="small muted" style="margin:10px 4px">Based on ${plural(days.length, 'check-in')}. These are patterns, not proof — they firm up as you log more days. Each needs 3+ days with and without it.</p>`;
  }
  return {
    title: '<h1>Mood</h1>',
    body: `<div class="stack m-top-gap">${moodHero()}${missed}${moodCalendar()}${cycleCard}</div>
      <div class="section-title">What affects your mood</div>${insights}`,
  };
};

/** The check-in: six cards, one at a time. Each has its own note and can be skipped. */
function moodModal(day, preset) {
  const prev = db.moods[day];
  const e = prev ? clone(prev) : {};
  ['sleepTags', 'pmsTags', 'move', 'tags', 'feel', 'energyTags'].forEach((k) => { if (!Array.isArray(e[k])) e[k] = []; });
  if (!e.notes) e.notes = e.note ? { feel: e.note } : {};
  if (e.notes.mood) { e.notes.feel = e.notes.mood; delete e.notes.mood; }
  delete e.note;
  if (preset) e.mood = preset;
  const cyc = cycleInfo();
  if (!prev) { // suggestions from what the app already knows
    const y = db.moods[addDays(day, -1)];
    if (y && y.period >= 2 && cyc.phase(day) === 'period') e.period = y.period;
    daySessions(day).forEach((s) => {
      const k = kindOf(s), t = k === 'pt' ? 'PT session' : k === 'class' ? 'Class' : k === 'cardio' || k === 'jog' ? 'Jog / run' : 'Gym workout';
      if (!e.move.includes(t)) e.move.push(t);
    });
    if (e.move.length) e.out = true;
  }
  let step = -1; // -1 = overview (rate the day + pick a section)
  const CARD_FIELDS = { sleep: ['sleep', 'bed', 'wake', 'sleepScore', 'sleepTags'], cycle: ['period', 'pms', 'pmsTags'], move: ['out', 'outTime', 'move'], people: ['social'], day: [], feel: ['energy', 'energyTags'] };
  const CARD_TAGS = { move: ['out'], people: ['people'], day: ['day', 'food'] };
  const groupList = (g) => (g === 'out' ? OUT_TAGS : g === 'people' ? PEOPLE_TAGS : g === 'day' ? DAY_TAGS[0][1] : DAY_TAGS[1][1]).concat(customTags(g));
  const clearCard = (key) => {
    CARD_FIELDS[key].forEach((f) => { e[f] = Array.isArray(e[f]) ? [] : null; });
    (CARD_TAGS[key] || []).forEach((g) => { const l = groupList(g); e.tags = e.tags.filter((t) => !l.includes(t)); });
    delete e.notes[key];
  };
  const one = (k, v, label) => `<button class="fchip" data-act="m:one" data-k="${k}" data-v="${v}" aria-pressed="${e[k] === v}">${label}</button>`;
  const chips = (key, list, sm = true) => list.map((t) => `<button class="fchip${sm ? ' sm' : ''}" data-act="m:tag" data-key="${key}" data-t="${esc(t)}" aria-pressed="${e[key].includes(t)}">${esc(t)}</button>`).join('');
  const tagGroup = (title, key, list, g) => `<div class="mq"><b>${title}</b><div class="fchips" data-g="${g}">${chips(key, list.concat(customTags(g).filter((t) => !list.includes(t))))}</div>
    <div class="row add-tag"><input class="field grow" data-new="${g}" data-key="${key}" placeholder="Add your own" maxlength="28"><button class="btn sm soft" data-act="m:newtag" data-g="${g}">Add</button></div></div>`;
  const noteBox = (card) => `<div class="mq"><b>Notes</b><textarea class="field" data-note="${card}" rows="2" placeholder="Anything else about this? (optional)">${esc(e.notes[card] || '')}</textarea></div>`;

  const sleepWhy = () => {
    const s = e.sleepScore;
    if (s == null) return '<p class="small muted">Rate your sleep to tag what affected it.</p>';
    const bad = tagGroup(s <= 4 ? 'What made it bad?' : 'Anything that disturbed it?', 'sleepTags', SLEEP_BAD, 'sleepBad');
    const good = tagGroup(s >= 7 ? 'What helped?' : 'Anything that helped?', 'sleepTags', SLEEP_GOOD, 'sleepGood');
    return s <= 4 ? bad : s >= 7 ? good : bad + good;
  };
  const energyWhy = () => (e.energy === 1 ? tagGroup('Why was it low?', 'energyTags', ENERGY_LOW, 'enLow')
    : e.energy === 3 ? tagGroup('What gave you energy?', 'energyTags', ENERGY_HIGH, 'enHigh') : '');
  const scoreWord = (s) => (s == null ? 'Slide to rate' : s <= 2 ? 'Terrible' : s <= 4 ? 'Bad' : s <= 6 ? 'OK' : s <= 8 ? 'Good' : 'Amazing');
  const body = {
    sleep: () => `<h3>How did you sleep?</h3><p class="small muted">The night before ${moodDayLabel(day)}.</p>
      <div class="mq"><div class="row"><b class="grow">Hours slept</b><span class="big-val" id="sl-h">${e.sleep == null ? '—' : `${e.sleep} h`}</span></div>
        <input type="range" class="mrange" min="0" max="12" step="0.5" value="${e.sleep ?? 7}" data-f="sleep" aria-label="Hours slept"></div>
      <div class="row mq" style="gap:12px"><div class="grow"><label class="lbl">Went to sleep</label><input type="time" class="field" data-f="bed" value="${e.bed || ''}"></div>
        <div class="grow"><label class="lbl">Woke up</label><input type="time" class="field" data-f="wake" value="${e.wake || ''}"></div></div>
      <div class="mq"><div class="row"><b class="grow">Sleep score</b><span class="big-val" id="sl-s">${e.sleepScore == null ? '' : `${e.sleepScore}/10 · `}<small>${scoreWord(e.sleepScore)}</small></span></div>
        <input type="range" class="mrange score" min="1" max="10" step="1" value="${e.sleepScore ?? 6}" data-f="sleepScore" aria-label="Sleep score out of 10">
        <div class="range-ends"><span>Terrible</span><span>Amazing</span></div></div>
      <div id="sl-why">${sleepWhy()}</div>${noteBox('sleep')}`,
    cycle: () => {
      const ph = cyc.phase(day), ns = cyc.next ? dayDiff(day, cyc.next) : null;
      const ctx = ph === 'pre' ? `You’re in your usual PMS window${ns != null && ns >= 0 ? ` — period expected in about ${plural(ns, 'day')}` : ''}.`
        : ns != null && ns >= 0 && ns <= 14 ? `Period expected in about ${plural(ns, 'day')}.` : cyc.last ? `Cycle day ${dayDiff(cyc.last, day) + 1}.` : 'Log flow when your period comes so Swole Cat can learn your cycle.';
      return `<h3>Cycle &amp; PMS</h3><p class="small muted">${ctx}</p>
      <div class="mq"><b>Period flow</b><div class="fchips" data-group="period">${FLOW.map((f, i) => one('period', i, f)).join('')}</div></div>
      <div class="mq"><b>PMS / pre-period symptoms</b><p class="small muted" style="margin:2px 0 0">Log these even when your period isn’t here yet — that’s how Swole Cat learns how early your mood swings start.</p>
        <div class="fchips" data-g="pms">${chips('pmsTags', PMS_TAGS.concat(customTags('pms')))}</div>
        <div class="row add-tag"><input class="field grow" data-new="pms" data-key="pmsTags" placeholder="Add your own" maxlength="28"><button class="btn sm soft" data-act="m:newtag" data-g="pms">Add</button></div></div>
      <div class="mq"><b>How strong were the symptoms?</b><div class="fchips" data-group="pms">${PMS_LEVEL.map((l, i) => one('pms', i, l)).join('')}</div></div>${noteBox('cycle')}`;
    },
    move: () => `<h3>Out &amp; moving</h3>${workedOut(day) ? '<p class="small muted">Workouts you logged in Swole Cat are already ticked.</p>' : ''}
      <div class="mq"><b>Did you leave the house?</b><div class="fchips" data-group="out">${one('out', true, 'Yes')}${one('out', false, 'No, stayed in')}</div></div>
      <div class="mq"><b>Time outside</b><div class="fchips" data-group="outTime">${OUT_TIME.map((l, i) => one('outTime', i, l)).join('')}</div></div>
      ${tagGroup('Movement', 'move', MOVE_TAGS, 'move')}${tagGroup('Out and about', 'tags', OUT_TAGS, 'out')}${noteBox('move')}`,
    people: () => `<h3>People</h3>
      <div class="mq"><b>Social interaction</b><div class="fchips" data-group="social">${Object.entries(SOCIAL).map(([k, l]) => one('social', k, l)).join('')}</div></div>
      ${tagGroup('Who with', 'tags', PEOPLE_TAGS, 'people')}${noteBox('people')}`,
    day: () => `<h3>Your day</h3>${DAY_TAGS.map(([g, list]) => tagGroup(g, 'tags', list, g === 'Doing' ? 'day' : 'food')).join('')}${noteBox('day')}`,
    feel: () => `<h3>Energy</h3>
      <div class="mq"><b>How was your energy?</b><div class="fchips" data-group="energy">${[1, 2, 3].map((i) => one('energy', i, ENERGY[i])).join('')}</div></div>
      <div id="en-why">${energyWhy()}</div>${noteBox('feel')}`,
  };
  const has = {
    sleep: () => e.sleep != null || e.sleepScore != null || e.bed || e.sleepTags.length, cycle: () => e.period != null || e.pms != null || e.pmsTags.length,
    move: () => e.out != null || e.outTime != null || e.move.length, people: () => e.social != null || PEOPLE_TAGS.some((t) => e.tags.includes(t)),
    day: () => DAY_TAGS.some(([, l]) => l.some((t) => e.tags.includes(t))), feel: () => e.energy != null,
  };
  const groupTags = (key) => (CARD_TAGS[key] || []).flatMap((g) => e.tags.filter((t) => groupList(g).includes(t)));
  const summary = {
    sleep: () => [e.sleep != null && `${e.sleep} h`, e.sleepScore != null && `${e.sleepScore}/10`, e.bed && `bed ${fmtTime(e.bed)}`, ...e.sleepTags],
    cycle: () => [e.period != null && (e.period ? `${FLOW[e.period]} flow` : 'No period'), e.pms ? `${PMS_LEVEL[e.pms]} PMS` : '', ...e.pmsTags],
    move: () => [e.out === true ? 'Went out' : e.out === false ? 'Stayed in' : '', e.outTime != null && OUT_TIME[e.outTime], ...e.move, ...groupTags('move')],
    people: () => [e.social && SOCIAL[e.social], ...groupTags('people')],
    day: () => groupTags('day'), feel: () => [e.energy && `${ENERGY[e.energy]} energy`, ...e.energyTags],
  };
  const overview = () => `<div class="row mw-top"><div class="eyebrow grow">${fmtDate(parseDay(day), true)}</div><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <h3>How was ${moodDayLabel(day)}?</h3>
    <div class="mpick in-sheet">${[1, 2, 3, 4, 5].map((i) => `<button data-act="m:one" data-k="mood" data-v="${i}" aria-pressed="${e.mood === i}" aria-label="${MOOD_NAMES[i]}">${moodFace(i, 42)}<span>${MOOD_NAMES[i]}</span></button>`).join('')}</div>
    ${tagGroup('How did you feel?', 'feel', FEEL_TAGS, 'feel')}
    <div class="mq"><b>Add details</b><p class="small muted" style="margin:2px 0 8px">Tap only what you want to log.</p>
    <div class="mcats">${CARDS.map(([k, l], i) => {
      const bits = summary[k]().filter(Boolean), note = e.notes[k];
      return `<button class="mcat c-${k}${bits.length || note ? ' done' : ''}" data-act="m:goto" data-i="${i}">
        <span class="mcat-i"><svg viewBox="0 0 24 24">${CARD_ICON[k]}</svg></span>
        <span class="grow"><b>${l}</b><small>${bits.length || note ? esc([...bits, note ? '✎ note' : ''].filter(Boolean).join(' · ')) : 'Tap to add'}</small></span>
        <span class="mcat-r">${bits.length || note ? ICON.check : ICON.chev}</span></button>`;
    }).join('')}</div></div>
    <div class="mq"><b>Note about the day</b><textarea class="field" data-note="day-all" rows="2" placeholder="Anything on your mind? (optional)">${esc(e.notes['day-all'] || '')}</textarea></div>
    <div class="actions mw-nav">${prev ? '<button class="btn danger" data-act="m:del">Delete</button>' : '<button class="btn" data-act="m:close">Cancel</button>'}
      <button class="btn primary" data-act="m:save">Save check-in</button></div>`;
  const draw = () => {
    const sheet = $('#modal .sheet');
    if (step < 0) { sheet.innerHTML = overview(); sheet.scrollTop = 0; return; }
    const [key, label] = CARDS[step];
    sheet.innerHTML = `<div class="row mw-top"><button class="btn sm soft mw-back" data-act="m:home"><span style="display:inline-flex;transform:scaleX(-1)">${ICON.chev}</span> All</button>
        <div class="eyebrow grow" style="text-align:center">${label}</div><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
      ${body[key]()}
      <div class="actions mw-nav">${has[key]() || e.notes[key] ? '<button class="btn ghost" data-act="m:clear">Clear</button>' : ''}
        <button class="btn primary" data-act="m:home">Done</button></div>`;
    sheet.scrollTop = 0;
  };
  const autoSleep = () => {
    const b = hmMin(e.bed), w = hmMin(e.wake); if (b == null || w == null) return;
    e.sleep = Math.round((((w - b + 1440) % 1440) / 60) * 2) / 2;
    const r = $('#modal [data-f="sleep"]'); if (r) r.value = e.sleep;
    $('#sl-h').textContent = `${e.sleep} h`;
  };
  openModal('', {
    close: closeModal,
    goto: (el) => { step = +el.dataset.i; draw(); },
    home: () => { step = -1; draw(); },
    clear: () => { clearCard(CARDS[step][0]); draw(); },
    one: (el) => {
      const k = el.dataset.k, raw = el.dataset.v, v = raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? +raw : raw;
      e[k] = e[k] === v && k !== 'mood' ? null : v; // tap again to clear
      if (k === 'out' && v === false) e.outTime = null;
      if (k === 'energy') { const keep = e.energy === 1 ? ENERGY_LOW : e.energy === 3 ? ENERGY_HIGH : []; e.energyTags = e.energyTags.filter((t) => keep.includes(t) || customTags(e.energy === 1 ? 'enLow' : 'enHigh').includes(t)); $('#en-why').innerHTML = energyWhy(); }
      el.parentElement.querySelectorAll('[data-act="m:one"]').forEach((b) => b.setAttribute('aria-pressed', String(b === el && e[k] != null)));
    },
    tag: (el) => {
      const arr = e[el.dataset.key], t = el.dataset.t, i = arr.indexOf(t);
      if (i >= 0) arr.splice(i, 1); else arr.push(t);
      el.setAttribute('aria-pressed', String(i < 0));
      if (el.dataset.key === 'move' && i < 0 && t !== 'Just rested' && e.out == null && !/Gym|PT|Class|Yoga/.test(t)) {
        e.out = true; const y = $('#modal [data-k="out"][data-v="true"]'); if (y) y.setAttribute('aria-pressed', 'true');
      }
    },
    newtag: (el) => {
      const g = el.dataset.g, inp = $(`#modal [data-new="${g}"]`), key = inp.dataset.key, t = inp.value.trim().replace(/\s+/g, ' ');
      if (!t) return;
      const box = $(`#modal [data-g="${g}"]`);
      const existing = [...box.querySelectorAll('[data-act="m:tag"]')].find((b) => b.dataset.t.toLowerCase() === t.toLowerCase());
      const name = existing ? existing.dataset.t : t;
      if (!existing) { db.moodTags.push({ t: name, g }); save(); box.insertAdjacentHTML('beforeend', chips(key, [name])); }
      if (!e[key].includes(name)) e[key].push(name);
      const b = [...box.querySelectorAll('[data-act="m:tag"]')].find((x) => x.dataset.t === name); if (b) b.setAttribute('aria-pressed', 'true');
      inp.value = '';
    },
    save: () => {
      Object.keys(e.notes).forEach((k) => { if (!e.notes[k]) delete e.notes[k]; });
      const empty = !e.mood && !e.feel.length && !Object.keys(has).some((k) => has[k]()) && !Object.keys(e.notes).length;
      if (empty) { toast('Nothing filled in yet'); return; }
      e.at = localISO(); db.moods[day] = e; save(); closeModal();
      toast(!e.mood ? 'Check-in saved' : e.mood >= 4 ? 'Saved — glad it was a good one' : e.mood <= 2 ? 'Saved — tomorrow’s a fresh start' : 'Check-in saved');
      render();
    },
    del: async () => {
      if (!(await confirmBox({ title: 'Delete this check-in?', ok: 'Delete', danger: true }))) return;
      delete db.moods[day]; save(); closeModal(); render();
    },
  });
  const sheet = $('#modal .sheet');
  sheet.classList.add('mwiz');
  sheet.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.dataset.note) { e.notes[el.dataset.note] = el.value.trim(); return; }
    const f = el.dataset.f; if (!f) return;
    if (f === 'sleep') { e.sleep = +el.value; $('#sl-h').textContent = `${e.sleep} h`; }
    if (f === 'bed' || f === 'wake') { e[f] = el.value || null; autoSleep(); }
    if (f === 'sleepScore') {
      const before = e.sleepScore == null ? -1 : e.sleepScore <= 4 ? 0 : e.sleepScore >= 7 ? 2 : 1;
      e.sleepScore = +el.value;
      $('#sl-s').innerHTML = `${e.sleepScore}/10 · <small>${scoreWord(e.sleepScore)}</small>`;
      const after = e.sleepScore <= 4 ? 0 : e.sleepScore >= 7 ? 2 : 1;
      if (before !== after) $('#sl-why').innerHTML = sleepWhy();
    }
  });
  draw();
}

// ---------------------------------------------------------------- session editor (history)
function openSessionEditor(session, isNew) {
  ui.editing = { s: clone(session), isNew };
  renderEditor();
}
function renderEditor() {
  const { s, isNew } = ui.editing;
  const d = new Date(s.date);
  const dateVal = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const html = `
    <div class="row"><h3 class="grow">${isNew ? 'Log workout' : 'Edit workout'}</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <div class="small muted">${esc(s.dayName || 'Workout')}</div>
    <div class="row" style="margin-top:12px">
      <div class="grow"><label class="lbl">Date</label><input type="date" class="field" data-bind="ed-date" value="${dateVal}"></div>
      <div style="width:120px"><label class="lbl">Duration (min)</label><input class="field" data-bind="ed-dur" inputmode="numeric" value="${s.duration ? Math.round(s.duration / 60000) : ''}" placeholder="—"></div>
    </div>
    <div class="row" style="margin-top:10px">
      <div class="grow"><label class="lbl">Type</label><select class="field" data-bind="ed-kind">
        ${Object.keys(KINDS).map((k) => `<option value="${k}" ${kindOf(s) === k ? 'selected' : ''}>${KINDS[k]}</option>`).join('')}</select></div>
      ${jogSecs(s) || kindOf(s) === 'cardio' ? `<div style="width:120px"><label class="lbl">Distance (km)</label><input class="field" data-bind="ed-dist" inputmode="decimal" value="${s.distance ?? ''}" placeholder="—"></div>` : ''}
    </div>
    ${s.entries.map((e, ei) => `
      <div class="card ex" style="margin-top:12px">
        <div class="ex-head"><input class="field grow" data-bind="ed-name" data-ei="${ei}" value="${esc(e.name)}" aria-label="Exercise name">
          <button class="icon-btn" data-act="m:delEntry" data-ei="${ei}" aria-label="Remove exercise">${ICON.trash}</button></div>
        <table class="sets"><thead><tr><th>Set</th><th>${unit()}</th><th>${e.timed ? 'Sec' : 'Reps'}</th><th></th></tr></thead><tbody>
        ${e.sets.map((st, si) => `<tr data-ei="${ei}" data-si="${si}"><td>${si + 1}</td>
          <td><input data-bind="ed-set" data-f="w" value="${esc(st.w)}" inputmode="${wMode(st.w)}"></td>
          <td><input data-bind="ed-set" data-f="r" value="${esc(st.r)}" inputmode="numeric"></td>
          <td><button class="icon-btn" data-act="m:delSet" aria-label="Remove set">${ICON.close}</button></td></tr>`).join('')}
        </tbody></table>
        <div class="ex-foot"><button class="btn sm ghost" data-act="m:addSet" data-ei="${ei}">+ Set</button></div>
      </div>`).join('')}
    <button class="btn soft" style="width:100%;margin-top:12px" data-act="m:addEntry">+ Add exercise</button>
    <div class="actions">
      ${isNew ? '<button class="btn" data-act="m:close">Cancel</button>' : '<button class="btn danger" data-act="m:delete">Delete</button>'}
      <button class="btn primary" data-act="m:save">Save</button></div>`;
  const keepScroll = $('#modal .sheet') ? $('#modal .sheet').scrollTop : 0;
  openModal(html, {
    close: closeModal,
    addSet: (el) => { const e = ui.editing.s.entries[+el.dataset.ei]; const l = e.sets[e.sets.length - 1] || { w: '', r: '' }; e.sets.push({ w: l.w, r: l.r, done: true }); renderEditor(); },
    delSet: (el) => { const tr = el.closest('tr'); ui.editing.s.entries[+tr.dataset.ei].sets.splice(+tr.dataset.si, 1); renderEditor(); },
    delEntry: (el) => { ui.editing.s.entries.splice(+el.dataset.ei, 1); renderEditor(); },
    addEntry: () => { ui.editing.s.entries.push({ name: '', timed: false, sets: [{ w: '', r: '', done: true }] }); renderEditor(); },
    delete: async () => {
      const id = ui.editing.s.id;
      if (await confirmBox({ title: 'Delete this workout?', body: 'This can’t be undone.', ok: 'Delete', danger: true })) {
        db.sessions = db.sessions.filter((x) => x.id !== id); save(); toast('Workout deleted'); renderView();
      }
    },
    save: () => {
      const ed = ui.editing.s;
      ed.entries = ed.entries.map((e) => ({ ...e, name: e.name.trim() })).filter((e) => e.name && e.sets.length);
      const i = db.sessions.findIndex((x) => x.id === ed.id);
      if (i >= 0) db.sessions[i] = ed; else db.sessions.push(ed);
      save(); closeModal(); toast('Saved'); renderView();
    },
  });
  $('#modal').firstElementChild.scrollTop = keepScroll;
}

// ---------------------------------------------------------------- rendering
const topbar = $('#topbar'), view = $('#view');
function applyTheme() {
  const t = db.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
function renderView() {
  if (!views[ui.tab]) ui.tab = 'train';
  const v = views[ui.tab]();
  const fab = $('#fab'); if (fab) fab.hidden = !!db.active || !['train', 'history', 'body'].includes(ui.tab);
  topbar.innerHTML = `<div class="topbar-inner">${v.title}</div>`;
  view.innerHTML = v.body;
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.classList.toggle('on', b.dataset.tab === (ui.tab === 'routine' ? 'settings' : ui.tab));
    b.classList.toggle('due', (b.dataset.tab === 'mood' && !!moodDue()) || (b.dataset.tab === 'train' && !!petNudgeLevel()));
    b.classList.toggle('live', b.dataset.tab === 'train' && !!db.active);
  });
  if (ui.tab === 'body' || (ui.tab === 'history' && ui.histMode === 'progress')) bindChart();
  tick();
}
function render() { applyTheme(); renderView(); renderRest(); }
function go(tab) { ui.tab = tab; render(); }

function renderRest() {
  const el = $('#restbar'), r = db.rest;
  if (!r) { el.hidden = true; el.innerHTML = ''; el.classList.remove('over'); return; }
  el.hidden = false;
  if (!el.firstChild) {
    el.innerHTML = `<div class="restbar-inner"><div class="grow"><div class="lab" data-rl></div><div class="t" data-rt></div></div>
      <button data-act="rest-add" data-d="-15">−15</button><button data-act="rest-add" data-d="15">+15</button>
      <button class="go" data-act="rest-skip">Skip</button><div class="progress" data-rp></div></div>`;
  }
  updateRest();
}
let lastCue = null;
function updateRest() {
  const r = db.rest; if (!r) return;
  const el = $('#restbar');
  if (!el.firstChild) { renderRest(); return; }
  const left = r.endsAt - Date.now();
  if (left > 0) {
    el.classList.remove('over');
    el.querySelector('[data-rl]').textContent = r.label;
    el.querySelector('[data-rt]').textContent = fmtClock(left + 999);
    el.querySelector('[data-rp]').style.width = `${Math.max(0, Math.min(100, (left / (r.total * 1000)) * 100))}%`;
    el.querySelector('.go').textContent = 'Skip';
    const sec = Math.ceil(left / 1000);
    if (sec <= 3 && sec !== lastCue) { lastCue = sec; blip(); }
  } else {
    if (!r.fired) {
      r.fired = true; save();
      if (-left < 5000) alarm(); // don't blare if we only just came back from the background
    }
    el.classList.add('over');
    el.querySelector('[data-rl]').textContent = r.label;
    el.querySelector('[data-rt]').textContent = 'Rest over — go!';
    el.querySelector('[data-rp]').style.width = '0%';
    el.querySelector('.go').textContent = 'OK';
    if (-left > 8000) { db.rest = null; lastCue = null; save(); renderRest(); }
  }
}
function tick() {
  const a = db.active;
  if (a) {
    document.querySelectorAll('[data-clock]').forEach((c) => { c.textContent = fmtClock(elapsed(a)); });
    const st = a.setTimer;
    if (st) {
      const left = st.target * 1000 - (Date.now() - st.startedAt);
      if (left <= 0) completeSetTimer(-left < 5000);
      else { const b = $('[data-settimer]'); if (b) b.textContent = fmtClock(left + 999); }
    }
  }
  updateRest();
}
setInterval(tick, 250);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { acquireWakeLock(); tick(); } });
window.addEventListener('scroll', () => topbar.classList.toggle('scrolled', window.scrollY > 4), { passive: true });

// ---------------------------------------------------------------- events
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act], .tabs button[data-tab]');
  if (!t || t.disabled) return;
  if (t.dataset.tab) { go(t.dataset.tab); window.scrollTo(0, 0); return; }
  const act = t.dataset.act;
  if (act.startsWith('m:')) { ev.preventDefault(); const f = ui.modalActs[act.slice(2)]; if (f) f(t); return; }
  if (t.closest('summary') && act === 'start') ev.preventDefault();
  const a = db.active;
  const exEl = t.closest('[data-ei]');
  const ei = exEl ? +exEl.dataset.ei : -1;
  const e = a && ei >= 0 ? a.entries[ei] : null;
  const row = t.closest('tr[data-si]');
  const si = row ? +row.dataset.si : -1;

  switch (act) {
    case 'start': {
      if (db.active) { toast('Finish or discard the current workout first'); go('train'); break; }
      startWorkout(t.dataset.day);
      break;
    }
    case 'pause':
      if (a.pausedAt) { a.pausedMs += Date.now() - a.pausedAt; a.pausedAt = null; } else a.pausedAt = Date.now();
      save(); renderView(); break;
    case 'finish': finishFlow(); break;
    case 'discard':
      if (await confirmBox({ title: 'Discard this workout?', body: 'Nothing from this session will be saved.', ok: 'Discard', danger: true })) {
        db.active = null; db.rest = null; save(); releaseWakeLock(); render();
      }
      break;
    case 'toggle-set': {
      const s = e.sets[si]; s.done = !s.done; save();
      if (s.done) { buzz(30); if (e.rest) startRest(e.rest, `${e.name} · set ${si + 1} done`); }
      renderView(); break;
    }
    case 'start-timer': {
      const target = toNum(e.sets[si].r);
      if (!target) { toast('Enter the seconds first'); break; }
      unlockAudio();
      a.setTimer = { ei, si, startedAt: Date.now(), target }; db.rest = null; save(); renderRest(); renderView(); break;
    }
    case 'stop-timer': {
      const st = a.setTimer; if (!st) break;
      const secs = Math.max(1, Math.round((Date.now() - st.startedAt) / 1000));
      a.setTimer = null; const s = a.entries[st.ei].sets[st.si]; s.r = String(secs); s.done = true; save();
      if (e.rest) startRest(e.rest, `${e.name} · set ${si + 1} done`);
      renderView(); break;
    }
    case 'add-set': { const l = e.sets[e.sets.length - 1] || { w: '', r: '' }; e.sets.push({ w: l.w, r: l.r, done: false }); save(); renderView(); break; }
    case 'del-set': {
      if (e.sets.length < 2) break;
      if (a.setTimer && a.setTimer.ei === ei && a.setTimer.si === e.sets.length - 1) a.setTimer = null;
      e.sets.pop(); save(); renderView(); break;
    }
    case 'rest-now': unlockAudio(); startRest(e.rest, e.name); break;
    case 'rest-add': db.rest.endsAt += +t.dataset.d * 1000; db.rest.total = Math.max(db.rest.total + +t.dataset.d, 1);
      if (db.rest.endsAt <= Date.now()) db.rest.endsAt = Date.now() + 1000;
      db.rest.fired = false; lastCue = null; save(); updateRest(); break;
    case 'rest-skip': db.rest = null; lastCue = null; save(); renderRest(); break;
    case 'ex-menu': exMenu(ei); break;
    case 'guide': {
      // in the routine editor, use the name as currently typed
      const inp = t.closest('.ex-edit') && t.closest('.ex-edit').querySelector('[data-f="name"]');
      const name = (inp ? inp.value : t.dataset.name).trim();
      if (name) openGuide(name); else toast('Name the exercise first');
      break;
    }
    case 'add-ex': addExerciseModal(); break;

    case 'edit-session': openSessionEditor(db.sessions.find((s) => s.id === t.dataset.id), false); break;
    case 'log-past': logPastModal(); break;

    case 'metric': ui.metric = t.dataset.k; renderView(); break;
    case 'hist-mode': ui.histMode = t.dataset.m; renderView(); window.scrollTo(0, 0); break;
    case 'body-metric': ui.bodyMetric = t.dataset.k; renderView(); break;
    case 'add-scan': scanModal(null); break;
    case 'edit-scan': scanModal(db.scans.find((s) => s.id === t.dataset.id)); break;
    case 'go-body': go('body'); window.scrollTo(0, 0); break;
    case 'quick-log': quickLogModal(t.dataset.k); break;
    case 'watch-paste': pasteFromWatch(); break;
    case 'quick-add': quickAdd(); break;
    case 'buddy-tap': buddyPoke(t); break;
    case 'pt-log': ptLogModal(); break;
    case 'stars': starsModal(); break;
    case 'mood-day': moodModal(t.dataset.d, t.dataset.m ? +t.dataset.m : 0); break;
    case 'mood-month': ui.moodMonth = Math.min(0, (ui.moodMonth || 0) + +t.dataset.d); renderView(); break;
    case 'week-detail': weekModal(+t.dataset.ws); break;
    case 'treasures': treasureAlbum(); break;
    case 'pet-later': db.petLater = isoDay(new Date()); save(); render(); break;
    case 'pet-ics': petReminderIcs(); break;
    case 'mem-edit': memModal(); break;
    case 'mem-decide': memDecide(); break;
    case 'mem-ics': memIcs(); break;
    case 'dismiss-plan': db.planNotice = false; save(); renderView(); break;
    case 'swap-routine':
      if (await confirmBox({ title: 'Swap routines?', body: 'Your current routine is kept, so you can swap back here any time. History isn’t affected.', ok: 'Swap' })) {
        [db.routine, db.prevRoutine] = [db.prevRoutine, db.routine]; db.planNotice = false; save(); toast('Routine swapped'); render();
      }
      break;

    case 'day-add': {
      const d = { id: uid(), name: `Day ${db.routine.length + 1}`, exercises: [] };
      db.routine.push(d); ui.openDays.add(d.id); save(); renderView(); break;
    }
    case 'day-move': {
      const di = +t.dataset.di, j = di + +t.dataset.d;
      [db.routine[di], db.routine[j]] = [db.routine[j], db.routine[di]]; save(); renderView(); break;
    }
    case 'day-del': {
      const di = +t.dataset.di;
      if (await confirmBox({ title: `Delete “${db.routine[di].name}”?`, body: 'Your logged history for this day is kept.', ok: 'Delete', danger: true })) {
        db.routine.splice(di, 1); save(); renderView();
      }
      break;
    }
    case 'rx-add': {
      const d = db.routine[+t.dataset.di];
      d.exercises.push({ id: uid(), name: '', sets: 3, reps: '10', weight: '', rest: db.settings.defaultRest, timed: false, notes: '' });
      ui.openDays.add(d.id); save(); renderView();
      const inputs = view.querySelectorAll(`[data-bind="rx"][data-di="${t.dataset.di}"][data-f="name"]`);
      if (inputs.length) inputs[inputs.length - 1].focus();
      break;
    }
    case 'rx-move': {
      const list = db.routine[+t.dataset.di].exercises, i = +t.dataset.xi, j = i + +t.dataset.d;
      [list[i], list[j]] = [list[j], list[i]]; save(); renderView(); break;
    }
    case 'rx-del': {
      const list = db.routine[+t.dataset.di].exercises, i = +t.dataset.xi;
      if (await confirmBox({ title: `Remove “${list[i].name || 'exercise'}”?`, ok: 'Remove', danger: true })) { list.splice(i, 1); save(); renderView(); }
      break;
    }

    case 'setting-seg': db.settings[t.dataset.k] = t.dataset.v; save(); render(); break;
    case 'export': exportData(); break;
    case 'reset':
      if (await confirmBox({ title: 'Reset all data?', body: 'Deletes all logged workouts and restores the original routine. Export a backup first if you want to keep anything.', ok: 'Reset', danger: true })) {
        const s = db.settings; db = defaults(); db.settings = s; save(); toast('Reset done'); render();
      }
      break;
    default: break;
  }
});

// remember which routine days are expanded
document.addEventListener('toggle', (ev) => {
  const d = ev.target; if (!d.matches || !d.matches('details.day-edit')) return;
  const day = db.routine[+d.dataset.di]; if (!day) return;
  if (d.open) ui.openDays.add(day.id); else ui.openDays.delete(day.id);
}, true);

// Checkboxes are handled on 'change' (older Safari doesn't fire 'input' for them); everything else on 'input'.
document.addEventListener('input', (ev) => { if (ev.target.type !== 'checkbox') onBind(ev.target); });
function onBind(el) {
  const bind = el.dataset && el.dataset.bind; if (!bind || bind === 'import') return;
  const val = el.type === 'checkbox' ? el.checked : el.value;
  switch (bind) {
    case 'set': {
      const tr = el.closest('tr'), e = db.active.entries[+tr.dataset.ei], si = +tr.dataset.si, f = el.dataset.f;
      const old = e.sets[si][f];
      e.sets[si][f] = val;
      // carry the change down to later, not-yet-done sets that still had the same value
      for (let k = si + 1; k < e.sets.length; k++) {
        const s = e.sets[k];
        if (!s.done && s[f] === old) {
          s[f] = val;
          const inp = el.closest('tbody').querySelector(`tr[data-si="${k}"] input[data-f="${f}"]`);
          if (inp) inp.value = val;
        }
      }
      save(); break;
    }
    case 'rday': db.routine[+el.dataset.di].name = val; { const n = $(`[data-dayname="${el.dataset.di}"]`); if (n) n.textContent = val; } save(); break;
    case 'rx': {
      const x = db.routine[+el.dataset.di].exercises[+el.dataset.xi], f = el.dataset.f;
      x[f] = f === 'sets' || f === 'rest' ? (toNum(val) ?? val) : val;
      save();
      if (f === 'timed') renderView();
      break;
    }
    case 'setting': {
      const k = el.dataset.k;
      db.settings[k] = k === 'defaultRest' ? (toNum(val) ?? 60) : val; save();
      if (k === 'keepAwake') { if (val) acquireWakeLock(); else releaseWakeLock(); }
      break;
    }
    case 'progress-ex': ui.progressEx = val; ui.metric = null; renderView(); break;
    case 'ed-date': { if (!val) break; const old = new Date(ui.editing.s.date); const [y, m, d] = val.split('-').map(Number); ui.editing.s.date = localISO(new Date(y, m - 1, d, old.getHours(), old.getMinutes())); break; }
    case 'ed-dur': ui.editing.s.duration = (toNum(val) || 0) * 60000; break;
    case 'ed-kind': ui.editing.s.kind = val; break;
    case 'ed-dist': { const v = toNum(val); if (v) ui.editing.s.distance = v; else delete ui.editing.s.distance; break; }
    case 'rkind': db.routine[+el.dataset.di].kind = val; save(); renderView(); break;
    case 'goal': { const v = toNum(val); if (v != null && v >= 0) { db.goals[el.dataset.k] = v; save(); } break; }
    case 'ed-name': ui.editing.s.entries[+el.dataset.ei].name = val; break;
    case 'ed-set': { const tr = el.closest('tr'); ui.editing.s.entries[+tr.dataset.ei].sets[+tr.dataset.si][el.dataset.f] = val; break; }
    default: break;
  }
}
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.type === 'checkbox') onBind(el);
  if (el.dataset && el.dataset.bind === 'import' && el.files && el.files[0]) importData(el.files[0]);
  if (el.id === 'sc-file' && el.files && el.files.length) { onScanUpload([...el.files]); el.value = ''; }
  if (el.dataset && el.dataset.bind === 'set' && el.dataset.f === 'w') el.inputMode = wMode(el.value);
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.matches && ev.target.matches('.sets input')) ev.target.blur();
  if (ev.key === 'Escape' && !$('#modal').hidden) closeModal();
});

// ---------------------------------------------------------------- modals: workout
function exMenu(ei) {
  const a = db.active, e = a.entries[ei];
  openModal(`
    <h3>${esc(e.name)}</h3>
    <div class="row" style="margin-top:12px">
      <div class="grow"><label class="lbl">Name</label><input class="field" id="m-name" value="${esc(e.name)}"></div>
      <div style="width:110px"><label class="lbl">Rest (sec)</label><input class="field" id="m-rest" value="${e.rest}" inputmode="numeric"></div>
    </div>
    <div style="margin-top:10px"><label class="lbl">Notes</label><input class="field" id="m-notes" value="${esc(e.notes)}"></div>
    <div class="row" style="margin-top:14px">
      <button class="btn sm" data-act="m:up" ${ei === 0 ? 'disabled' : ''}>Move up</button>
      <button class="btn sm" data-act="m:down" ${ei === a.entries.length - 1 ? 'disabled' : ''}>Move down</button>
      <span class="grow"></span>
      <button class="btn sm danger" data-act="m:remove">Remove</button>
    </div>
    <div class="actions"><button class="btn" data-act="m:close">Cancel</button><button class="btn primary" data-act="m:save">Save</button></div>`,
  {
    close: closeModal,
    save: () => {
      e.name = $('#m-name').value.trim() || e.name; e.rest = toNum($('#m-rest').value) ?? 0; e.notes = $('#m-notes').value.trim();
      save(); closeModal(); renderView();
    },
    up: () => { moveEntry(ei, -1); closeModal(); },
    down: () => { moveEntry(ei, 1); closeModal(); },
    remove: () => {
      if (a.setTimer && a.setTimer.ei === ei) a.setTimer = null;
      else if (a.setTimer && a.setTimer.ei > ei) a.setTimer.ei -= 1;
      a.entries.splice(ei, 1); save(); closeModal(); renderView();
    },
  });
}
function moveEntry(ei, d) {
  const a = db.active, j = ei + d; if (j < 0 || j >= a.entries.length) return;
  [a.entries[ei], a.entries[j]] = [a.entries[j], a.entries[ei]];
  if (a.setTimer) { if (a.setTimer.ei === ei) a.setTimer.ei = j; else if (a.setTimer.ei === j) a.setTimer.ei = ei; }
  save(); renderView();
}
function addExerciseModal() {
  const names = knownNames();
  openModal(`
    <h3>Add exercise</h3>
    <div style="margin-top:12px"><label class="lbl">Name</label><input class="field" id="m-name" list="m-names" autofocus placeholder="e.g. Lat Pulldown">
      <datalist id="m-names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
    <div class="ex-edit-grid" style="grid-template-columns:repeat(4,1fr)">
      <div><label class="lbl">Sets</label><input class="field" id="m-sets" value="3" inputmode="numeric"></div>
      <div><label class="lbl" id="m-rlab">Reps</label><input class="field" id="m-reps" value="10" inputmode="numeric"></div>
      <div><label class="lbl">Weight</label><input class="field" id="m-w" placeholder="${unit()}"></div>
      <div><label class="lbl">Rest (s)</label><input class="field" id="m-rest" value="${db.settings.defaultRest}" inputmode="numeric"></div>
    </div>
    <label class="row small muted" style="margin-top:12px;gap:10px"><span class="switch"><input type="checkbox" id="m-timed"><span></span></span>Timed exercise (seconds instead of reps)</label>
    <div class="actions"><button class="btn" data-act="m:close">Cancel</button><button class="btn primary" data-act="m:add">Add</button></div>`,
  {
    close: closeModal,
    add: () => {
      const name = $('#m-name').value.trim(); if (!name) { $('#m-name').focus(); return; }
      const prev = lastEntry(name);
      const lastSet = prev && prev.entry.sets[prev.entry.sets.length - 1];
      const e = entryFrom({
        name, sets: $('#m-sets').value, timed: $('#m-timed').checked || !!(prev && prev.entry.timed),
        reps: $('#m-reps').value || (lastSet ? lastSet.r : ''), weight: $('#m-w').value || (lastSet ? lastSet.w : ''), rest: $('#m-rest').value,
      });
      e.exId = null;
      db.active.entries.push(e); save(); closeModal(); renderView();
      setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50);
    },
  });
  $('#m-timed').addEventListener('change', (ev) => { $('#m-rlab').textContent = ev.target.checked ? 'Seconds' : 'Reps'; });
}
function logPastModal() {
  openModal(`<div class="row"><h3 class="grow">Log a past workout</h3><button class="icon-btn" data-act="m:close" aria-label="Close">${ICON.close}</button></div>
    <p class="small muted">Pick the day — sets are prefilled from your routine and you can edit them.</p>
    <div class="picker-list">${db.routine.map((d) => `<button data-act="m:pick" data-day="${d.id}"><span>${esc(d.name)}</span><span class="chev faint">${ICON.chev}</span></button>`).join('')}
      <button data-act="m:pick" data-day=""><span>Blank workout</span><span class="chev faint">${ICON.chev}</span></button></div>`,
  {
    close: closeModal,
    pick: (el) => {
      const d = db.routine.find((x) => x.id === el.dataset.day);
      const now = new Date(); now.setHours(12, 0, 0, 0);
      openSessionEditor({
        id: uid(), dayId: d ? d.id : null, dayName: d ? d.name : 'Workout', date: localISO(now), duration: 0,
        entries: d ? d.exercises.map((x) => { const e = entryFrom(x); return { name: e.name, timed: e.timed, sets: e.sets.map((s) => ({ ...s, done: true })) }; })
          : [{ name: '', timed: false, sets: [{ w: '', r: '', done: true }] }],
      }, true);
    },
  });
}

// ---------------------------------------------------------------- backup
async function exportData() {
  const data = JSON.stringify({ ...db, exportedAt: new Date().toISOString(), app: 'gym-log' }, null, 1);
  const name = `gym-log-${localISO().slice(0, 10)}.json`;
  const file = new File([data], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name }); return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a'); link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Backup exported');
}
function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let d;
    try { d = JSON.parse(reader.result); } catch (e) { toast('That file isn’t valid JSON'); return; }
    if (!d || !Array.isArray(d.sessions) || !Array.isArray(d.routine)) { toast('Not a Swole Cat backup file'); return; }
    const fresh = d.sessions.filter((s) => !db.sessions.some((x) => x.id === s.id)).length;
    const scans = Array.isArray(d.scans) ? d.scans : [];
    const freshScans = scans.filter((s) => !db.scans.some((x) => x.id === s.id || String(x.date).slice(0, 10) === String(s.date).slice(0, 10))).length;
    const keepRoutine = (d.plan || 1) < (db.plan || 1);
    openModal(`<h3>Import backup</h3>
      <p class="muted">The file has ${plural(d.sessions.length, 'workout')}, ${plural(scans.length, 'body scan')} and ${plural(d.routine.length, 'training day')}. New to this device: ${plural(fresh, 'workout')}, ${plural(freshScans, 'scan')}.
        ${keepRoutine ? 'Its routine is older than yours, so merging keeps your current routine.' : ''}</p>
      <div class="stack">
        <button class="btn big primary" data-act="m:merge">Merge — add new items${keepRoutine ? '' : ', use file’s routine'}</button>
        <button class="btn big danger" data-act="m:replace">Replace everything on this device</button>
        <button class="btn big ghost" data-act="m:close">Cancel</button></div>`,
    {
      close: closeModal,
      merge: () => {
        db.sessions = db.sessions.concat(d.sessions.filter((s) => !db.sessions.some((x) => x.id === s.id)));
        // same scan = same id or same day: fill in whatever the file has that this device doesn't (values, ranges, verdicts)
        const sameScan = (a, b) => a.id === b.id || String(a.date).slice(0, 10) === String(b.date).slice(0, 10);
        let upd = 0;
        scans.forEach((s) => {
          const i = db.scans.findIndex((x) => sameScan(x, s));
          if (i < 0) { db.scans.push(s); return; }
          const cur = db.scans[i], before = JSON.stringify(cur);
          const next = { ...s, ...Object.fromEntries(Object.entries(cur).filter(([, v]) => v != null && v !== '')), id: cur.id };
          next.ranges = { ...(s.ranges || {}), ...(cur.ranges || {}) };
          next.status = { ...(s.status || {}), ...(cur.status || {}) };
          if (JSON.stringify(next) !== before) { db.scans[i] = next; upd += 1; }
        });
        if (d.membership && !db.membership) db.membership = d.membership;
        if (d.moods && typeof d.moods === 'object') Object.keys(d.moods).forEach((k) => { if (!db.moods[k]) db.moods[k] = d.moods[k]; });
        if (Array.isArray(d.treasures)) d.treasures.forEach((x) => { if (x && x.id && !db.treasures.some((y) => y.id === x.id && y.date === x.date)) db.treasures.push(x); });
        if (Array.isArray(d.moodTags)) d.moodTags.forEach((x) => { const t = typeof x === 'string' ? { t: x, g: 'day' } : x; if (t && t.t && !db.moodTags.some((y) => y.t === t.t && y.g === t.g)) db.moodTags.push(t); });
        if (!keepRoutine) { db.routine = d.routine; if (d.plan) db.plan = d.plan; }
        save(); closeModal(); toast(`Imported ${fresh} workouts, ${freshScans} scans${upd ? `, updated ${upd}` : ''}`); render();
      },
      replace: () => {
        const base = defaults();
        db = migrate({ ...base, ...d, plan: d.plan || 1, settings: { ...base.settings, ...(d.settings || {}) }, active: db.active, rest: db.rest });
        delete db.exportedAt; delete db.app;
        save(); closeModal(); toast('Backup restored'); render();
      },
    });
  };
  reader.readAsText(file);
}

// ---------------------------------------------------------------- boot
render();
if (db.active) acquireWakeLock();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  // a new version took over → reload once so page and code match (all data is in localStorage, so nothing is lost)
  let reloaded = false; const hadCtl = !!navigator.serviceWorker.controller; // first install: no reload needed
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && hadCtl) { reloaded = true; location.reload(); } });
}
})();
