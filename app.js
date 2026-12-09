'use strict';
/* ANAfitness — registro de entrenos (CrossFit / gym), carrera, baile, peso y pruebas de la oposición. */

const KEY = 'anafitness-v1';
const APP_VERSION = '1.0';

/* ================= Utilidades ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => parseDate(s).toLocaleDateString('es-ES', o);
const daysAgo = s => Math.round((parseDate(today()) - parseDate(s)) / 864e5);
const agoText = s => { const n = daysAgo(s); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`; };
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const round2 = n => Math.round(n * 100) / 100;
const fmtNum = n => n == null ? '–' : String(round2(n)).replace('.', ',');
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const weekStart = s => { const d = parseDate(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return isoDate(d); };
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const DAY = 864e5;
const tsOf = s => parseDate(s).getTime();

/* Tiempos: "3:58" → 238 s · "1:02:03" → 3723 s · "58" → 58 s · "11,4" → 11.4 s */
function parseClock(v) {
  if (v == null) return null;
  const s = String(v).trim().replace(/[′'’]/g, ':').replace(/["″]/g, '');
  if (!s) return null;
  if (s.includes(':')) {
    const p = s.split(':').map(x => num(x));
    if (p.some(x => x == null)) return null;
    return round2(p.reduce((acc, x) => acc * 60 + x, 0));
  }
  return num(s);
}
function fmtClock(sec) {
  if (sec == null) return '';
  const tenth = Math.round(sec * 10) % 10;
  const whole = Math.floor(Math.round(sec * 10) / 10);
  const h = Math.floor(whole / 3600), m = Math.floor(whole % 3600 / 60), s = whole % 60;
  const dec = tenth ? ',' + tenth : '';
  if (h) return `${h}:${pad(m)}:${pad(s)}${dec}`;
  return `${m}:${pad(s)}${dec}`;
}
/* Duraciones de actividades en minutos: "25:30" → 25,5 min · "60" → 60 min */
function parseDur(v) {
  if (v == null || String(v).trim() === '') return null;
  const s = String(v).trim();
  if (s.includes(':')) { const sec = parseClock(s); return sec == null ? null : sec / 60; }
  return num(s);
}
function fmtDur(min) {
  if (min == null) return '';
  if (Math.abs(min - Math.round(min)) < 1e-6) return min >= 60 ? `${Math.floor(min / 60)} h ${pad(Math.round(min % 60))} min` : `${Math.round(min)} min`;
  return fmtClock(min * 60);
}
const durInput = min => min == null ? '' : Math.abs(min - Math.round(min)) < 1e-6 ? String(Math.round(min)) : fmtClock(min * 60);
function paceTxt(min, km) {
  if (!min || !km) return null;
  const p = min / km; let mm = Math.floor(p), ss = Math.round((p - mm) * 60);
  if (ss === 60) { mm++; ss = 0; }
  return `${mm}:${pad(ss)} /km`;
}

/* ================= Estado ================= */
let state = load();
const ui = { tab: 'hoy', sheet: null };

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { console.error(e); }
  const s = buildSeed();
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
function migrate(s) {
  const base = buildSeed();
  for (const k of ['exercises', 'sessions', 'activities', 'body', 'tests', 'baremos', 'settings']) if (s[k] == null) s[k] = base[k];
  for (const k in base.baremos) if (!Array.isArray(s.baremos[k]) || s.baremos[k].length !== 10) s.baremos[k] = base.baremos[k];
  if (s.draft === undefined) s.draft = null;
  s.settings = { ...base.settings, ...s.settings };
  s.version = 1;
  return s;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { alert('No se pudo guardar. Exporta una copia de seguridad cuanto antes.'); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ================= Entrenos ================= */
const SES_TYPES = {
  crossfit: { name: 'CrossFit', icon: '🏋️‍♀️' },
  gym: { name: 'Gimnasio', icon: '💪' },
  otro: { name: 'Otro', icon: '✨' },
};
const sesT = t => SES_TYPES[t] || SES_TYPES.otro;
const ex = id => state.exercises[id] || { id, name: '(ejercicio borrado)', kind: 'peso' };
const kindOf = id => KINDS[ex(id).kind] || KINDS.peso;
const sortSessions = () => state.sessions.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0));

const FIELD = {
  kg: { label: 'kg', step: 2.5, mode: 'decimal' },
  reps: { label: 'reps', step: 1, mode: 'numeric' },
  m: { label: 'metros', step: 100, mode: 'numeric' },
  sec: { label: 'tiempo', mode: 'time' },
  cal: { label: 'cal', step: 1, mode: 'numeric' },
};
const setEmpty = (kind, st) => KINDS[kind].fields.every(f => st[f] == null || st[f] === '');

function setsTxt(kind, sets) {
  if (!sets.length) return '';
  if (kind === 'peso') {
    const kgs = [...new Set(sets.map(s => s.kg || 0))];
    const reps = sets.map(s => s.reps ?? '–').join('/');
    if (kgs.length === 1) return kgs[0] ? `${fmtNum(kgs[0])} kg · ${reps}` : `${reps} reps`;
    return sets.map(s => `${fmtNum(s.kg)}×${s.reps ?? '–'}`).join(', ');
  }
  if (kind === 'reps') return `${sets.map(s => s.reps ?? '–').join('/')} reps`;
  if (kind === 'cal') return `${sets.map(s => s.cal ?? '–').join('/')} cal`;
  if (kind === 'tiempo') return sets.map(s => fmtClock(s.sec) || '–').join(' / ');
  if (kind === 'dist') {
    const ms = [...new Set(sets.map(s => s.m || 0))];
    if (ms.length === 1 && sets.length > 1) return `${sets.length}×${fmtNum(ms[0])} m · ${sets.map(s => fmtClock(s.sec) || '–').join(' / ')}`;
    return sets.map(s => `${s.m ? fmtNum(s.m) + ' m' : '–'}${s.sec ? ' en ' + fmtClock(s.sec) : ''}`).join(', ');
  }
  return '';
}
/* Número que resume una sesión del ejercicio (para "mejor" y para la gráfica). */
const METRIC = {
  peso: { name: 'Peso máximo', unit: 'kg', f: sets => Math.max(0, ...sets.map(s => s.kg || 0)), fmt: v => `${fmtNum(v)} kg` },
  reps: { name: 'Mejor serie', unit: 'reps', f: sets => Math.max(0, ...sets.map(s => s.reps || 0)), fmt: v => `${fmtNum(v)} reps` },
  cal: { name: 'Mejor serie', unit: 'cal', f: sets => Math.max(0, ...sets.map(s => s.cal || 0)), fmt: v => `${fmtNum(v)} cal` },
  tiempo: { name: 'Mejor tiempo', unit: 'tiempo', f: sets => Math.max(0, ...sets.map(s => s.sec || 0)), fmt: v => fmtClock(v) },
  dist: { name: 'Distancia total', unit: 'm', f: sets => sum(sets.map(s => s.m)), fmt: v => `${fmtNum(v)} m` },
};
const metricOf = id => METRIC[ex(id).kind] || METRIC.peso;

function exHistory(exId, skipId) {
  const out = [];
  for (const w of state.sessions) {
    if (w.id === skipId) continue;
    const e = w.entries.find(x => x.exId === exId);
    if (e && e.sets.length) out.push({ date: w.date, sets: e.sets, sid: w.id });
  }
  return out;
}

function newDraft(type) {
  return { id: null, type: type || 'crossfit', date: today(), title: '', notes: '', entries: [], open: null, createdAt: Date.now() };
}
function addEntry(exId) {
  const d = state.draft;
  const h = exHistory(exId, d.id);
  const last = h[h.length - 1];
  const kind = ex(exId).kind;
  const sets = last ? last.sets.map(s => ({ ...s })) : [Object.fromEntries(KINDS[kind].fields.map(f => [f, null]))];
  d.entries.push({ exId, sets });
  d.open = d.entries.length - 1;
}
function saveDraft() {
  const d = state.draft;
  if (!d.date) { toast('Pon una fecha'); return; }
  const entries = d.entries.map(e => ({ exId: e.exId, sets: e.sets.filter(s => !setEmpty(ex(e.exId).kind, s)).map(s => { const o = {}; for (const f of KINDS[ex(e.exId).kind].fields) o[f] = s[f] ?? null; return o; }) })).filter(e => e.sets.length);
  if (!entries.length && !d.notes.trim()) { toast('Añade algún ejercicio o una nota'); return; }
  const prs = [];
  for (const e of entries) {
    const prev = exHistory(e.exId, d.id);
    if (!prev.length) continue;
    const M = metricOf(e.exId);
    const best = Math.max(...prev.map(p => M.f(p.sets)));
    const now = M.f(e.sets);
    if (now > best) prs.push(`${ex(e.exId).name}: ${M.fmt(now)}`);
  }
  const rec = { type: d.type, date: d.date, title: d.title.trim(), notes: d.notes.trim(), entries };
  let id = d.id;
  if (id && state.sessions.some(s => s.id === id)) Object.assign(state.sessions.find(s => s.id === id), rec);
  else { id = uid(); state.sessions.push({ id, createdAt: Date.now(), ...rec }); }
  sortSessions();
  state.draft = null; save();
  ui.sheet = { type: 'sesSummary', id, prs };
  ui.tab = 'entreno';
  render();
}

/* ================= Actividades ================= */
const ACT_TYPES = {
  correr: { name: 'Correr', icon: '🏃‍♀️', km: true, pace: true },
  series: { name: 'Series', icon: '⏱️', intervals: true },
  andar: { name: 'Andar', icon: '🚶‍♀️', km: true, pace: true },
  baile: { name: 'Baile', icon: '💃', style: true },
  otro: { name: 'Otro', icon: '✨', km: true },
};
const actT = t => ACT_TYPES[t] || ACT_TYPES.otro;
const FEELS = [[1, '😫', 'Muy mal'], [2, '😕', 'Mal'], [3, '😐', 'Normal'], [4, '🙂', 'Bien'], [5, '🔥', 'Genial']];
const sortedActs = () => [...state.activities].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0));
function newActDraft(type) {
  const prev = sortedActs().find(a => a.type === type);
  const d = { type, date: today(), min: null, km: null, feel: null, notes: '', style: '', intervals: [], rest: '' };
  if (type === 'baile') { d.min = prev && prev.min ? prev.min : 60; d.style = prev && prev.style ? prev.style : ''; }
  if (type === 'series' && prev && prev.intervals && prev.intervals.length) { d.intervals = prev.intervals.map(x => ({ m: x.m, sec: null })); d.rest = prev.rest || ''; }
  return d;
}
function intervalsTxt(list) {
  if (!list || !list.length) return '';
  const ms = [...new Set(list.map(x => x.m || 0))];
  const base = ms.length === 1 ? `${list.length}×${fmtNum(ms[0])} m` : list.map(x => `${fmtNum(x.m)}`).join('+') + ' m';
  const t = list.filter(x => x.sec);
  return t.length ? `${base} · media ${fmtClock(sum(t.map(x => x.sec)) / t.length)}` : base;
}

/* ================= Oposición ================= */
const PKEYS = Object.keys(PRUEBAS);
const fmtMark = (p, v) => v == null ? '–' : PRUEBAS[p].unit === 'min' ? fmtClock(v) : `${fmtNum(v)} s`;
function points(p, v) {
  if (v == null) return null;
  const t = state.baremos[p], lower = PRUEBAS[p].lower;
  let n = 0;
  for (let i = 0; i < 10; i++) if (lower ? v <= t[i] + 1e-9 : v >= t[i] - 1e-9) n = i + 1;
  return n;
}
const testsOf = p => state.tests.filter(t => t.prueba === p).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0));
const bestOf = p => { const l = testsOf(p); if (!l.length) return null; return l.reduce((b, t) => (PRUEBAS[p].lower ? t.value < b.value : t.value > b.value) ? t : b); };
const lastOf = p => { const l = testsOf(p); return l[l.length - 1] || null; };
function grade(vals) {
  // vals: { agilidad: v, suspension: v, carrera: v } (pueden faltar)
  const pts = PKEYS.map(p => points(p, vals[p]));
  const have = pts.filter(x => x != null);
  if (!have.length) return null;
  const mean = sum(have) / have.length;
  const complete = have.length === PKEYS.length;
  const zero = have.some(x => x === 0);
  return { pts, mean, complete, zero, apto: complete && !zero && mean >= 5 };
}
function nextPoint(p, v) {
  const n = points(p, v);
  if (n == null || n >= 10) return null;
  const target = state.baremos[p][n];
  const diff = Math.abs(v - target);
  const lower = PRUEBAS[p].lower;
  const txt = PRUEBAS[p].unit === 'min' ? `${Math.round(diff)} s` : `${fmtNum(Math.round(diff * 10) / 10)} s`;
  return `Para ${n + 1} ${n + 1 === 1 ? 'punto' : 'puntos'}: ${lower ? '≤' : '≥'} ${fmtMark(p, target)} (${lower ? 'te faltan' : 'te faltan'} ${txt})`;
}
const ptsClass = n => n == null ? '' : n === 0 ? 'bad' : n < 5 ? 'mid' : 'good';

/* ================= Render ================= */
const ICON_GEAR = '<svg viewBox="0 0 24 24"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4L10.6 6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1c.5.4 1.1.7 1.7 1l.4 2.7h4l.4-2.7c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';

function render() {
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === (ui.tab === 'ajustes' ? 'hoy' : ui.tab)));
  const views = { hoy: viewHoy, entreno: viewEntreno, actividad: viewActividad, oposicion: viewOposicion, progreso: viewProgreso, ajustes: viewAjustes };
  $('#app').innerHTML = views[ui.tab]();
  renderSheet();
}

/* ---------- Hoy ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.tab === 'hoy') render(); });
window.addEventListener('appinstalled', () => { installEvt = null; state.settings.hideInstall = true; save(); render(); });

function feedItems(n) {
  const items = [
    ...state.sessions.map(s => ({ date: s.date, t: s.createdAt || 0, html: sesItem(s) })),
    ...state.activities.map(a => ({ date: a.date, t: a.createdAt || 0, html: actItem(a) })),
    ...simGroups().map(g => ({ date: g.date, t: g.t, html: testItem(g) })),
  ];
  return items.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.t - a.t).slice(0, n).map(x => x.html).join('');
}

function viewHoy() {
  const hour = new Date().getHours();
  const greet = hour < 14 ? 'Buenos días' : hour < 21 ? 'Buenas tardes' : 'Buenas noches';
  const ws = weekStart(today());
  const wkS = state.sessions.filter(s => s.date >= ws);
  const wkA = state.activities.filter(a => a.date >= ws);
  const runKm = sum(wkA.filter(a => a.type === 'correr' || a.type === 'series').map(a => a.type === 'series' ? sum((a.intervals || []).map(x => x.m)) / 1000 : a.km));
  const walkKm = sum(wkA.filter(a => a.type === 'andar').map(a => a.km));
  const baile = wkA.filter(a => a.type === 'baile');
  const baileMin = sum(baile.map(a => a.min));
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const showInstall = !standalone && !state.settings.hideInstall;
  const lb = state.settings.lastBackup;
  const anyData = state.sessions.length + state.activities.length + state.body.length + state.tests.length > 0;
  const needBackup = anyData && (!lb || daysAgo(lb) >= 7);
  const welcome = !state.settings.welcomed && !anyData;
  const d = state.draft;
  const lastKg = [...state.body].sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const g = grade(Object.fromEntries(PKEYS.map(p => [p, lastOf(p) && lastOf(p).value])));

  const draftHero = d ? `<div class="hero"><div class="label">Entreno sin guardar</div><div class="big">${esc(d.title || sesT(d.type).name)}</div>
      <div class="muted">${esc(cap(fmtDate(d.date)))} · ${d.entries.length} ${d.entries.length === 1 ? 'ejercicio' : 'ejercicios'}</div>
      <button class="btn primary" data-act="tab" data-tab="entreno">Continuar →</button></div>` : '';
  const opoHero = `<button class="hero press opo-hero" data-act="tab" data-tab="oposicion"><div class="row between"><div><div class="label">Pruebas físicas</div>
      <div class="big num">${g ? fmtNum(Math.round(g.mean * 100) / 100) : '–'}<span class="muted small"> / 10</span></div></div>
      ${g ? `<span class="apto ${g.apto ? 'ok' : g.complete ? 'no' : 'part'}">${g.apto ? 'APTA' : g.complete ? 'NO APTA' : 'Incompleto'}</span>` : ''}</div>
      <div class="muted small">${g ? 'Nota con tus últimas marcas' : 'Registra tus marcas de agilidad, suspensión y 1.000 m para ver tu nota.'}</div>
      <div class="mini-pts">${PKEYS.map((p, i) => `<div class="mp ${ptsClass(g ? g.pts[i] : null)}"><div class="mpn">${g && g.pts[i] != null ? g.pts[i] : '–'}</div><div class="mpk">${PRUEBAS[p].short}</div></div>`).join('')}</div></button>`;

  return `
    <div class="top"><div><div class="sub">${esc(cap(fmtDate(today(), { weekday: 'long', day: 'numeric', month: 'long' })))}</div><h1>${greet}, Ana</h1></div>
      <button class="icon-btn" data-act="tab" data-tab="ajustes" aria-label="Ajustes">${ICON_GEAR}</button></div>
    ${showInstall ? `<div class="banner info"><div class="grow">📲 <b>Instálala</b> para usarla sin conexión y que tus datos queden a salvo.${installEvt ? '' : ' En Chrome: menú <b>⋮</b> → <b>Añadir a pantalla de inicio</b> (o <b>Instalar aplicación</b>).'}</div>
      ${installEvt ? '<button class="btn sm primary" data-act="install">Instalar</button>' : '<button class="btn sm" data-act="hideInstall">OK</button>'}</div>` : ''}
    ${welcome ? `<div class="card welcome"><div class="bold" style="font-size:18px">👋 Bienvenida a ANAfitness</div><div class="muted small" style="margin:6px 0 12px">Apunta tus entrenos de CrossFit con pesos y repeticiones, tus carreras, el baile, tu peso y las pruebas físicas de la oposición. Todo se guarda en este móvil.</div>
      <div class="btns"><button class="btn primary sm" data-act="dismissWelcome">Empezar</button><button class="btn sm" data-act="import">Tengo una copia</button></div></div>` : ''}
    ${needBackup && !welcome ? `<div class="banner"><div class="grow">💾 ${lb ? `Tu última copia fue ${agoText(lb)}.` : 'Aún no has hecho ninguna copia de seguridad.'}</div><button class="btn sm" data-act="export">Copiar</button></div>` : ''}
    ${draftHero}
    <div class="quick5">
      <button class="tile press" data-act="newSession"><span class="ti">🏋️‍♀️</span><span>Entreno</span></button>
      <button class="tile press" data-act="newAct" data-type="correr"><span class="ti">🏃‍♀️</span><span>Correr</span></button>
      <button class="tile press" data-act="newAct" data-type="baile"><span class="ti">💃</span><span>Baile</span></button>
      <button class="tile press" data-act="newBody"><span class="ti">⚖️</span><span>Peso</span></button>
      <button class="tile press" data-act="newTest"><span class="ti">🛡️</span><span>Prueba</span></button>
    </div>
    ${opoHero}
    <h2 class="sec">Esta semana</h2>
    <div class="wk-grid">
      <div class="wk ${wkS.length ? 'ok' : ''}"><div class="k">Entrenos</div><div class="v num">${wkS.length}</div><div class="x">${wkS.filter(s => s.type === 'crossfit').length} de CrossFit</div></div>
      <div class="wk ${runKm ? 'ok' : ''}"><div class="k">Corriendo</div><div class="v num">${fmtNum(Math.round(runKm * 10) / 10)}</div><div class="x">km${walkKm ? ` · andando ${fmtNum(Math.round(walkKm * 10) / 10)}` : ''}</div></div>
      <div class="wk ${baile.length ? 'ok' : ''}"><div class="k">Baile</div><div class="v num">${baile.length}</div><div class="x">${baileMin ? fmtDur(baileMin) : baile.length === 1 ? 'clase' : 'clases'}</div></div>
    </div>
    ${lastKg ? `<button class="card press row between" style="width:100%;margin-top:10px" data-act="goBody"><div><div class="muted small">Último peso · ${esc(agoText(lastKg.date))}</div><div class="bold" style="font-size:20px">${fmtNum(lastKg.kg)} kg</div></div><span class="muted">Ver evolución ›</span></button>` : ''}
    <h2 class="sec">Lo último</h2>
    <div class="card tight">${feedItems(6) || '<div class="muted small">Aún no hay nada apuntado.</div>'}</div>`;
}

/* ---------- Entreno ---------- */
function sesItem(s) {
  const d = parseDate(s.date), T = sesT(s.type);
  const names = s.entries.map(e => ex(e.exId).name.replace(/\s*\(.*\)$/, ''));
  return `<button class="hist-item" data-act="openSession" data-id="${s.id}">
    <div class="date-chip"><div class="d">${d.getDate()}</div><div class="m">${d.toLocaleDateString('es-ES', { month: 'short' })}</div></div>
    <div class="grow"><div class="bold">${T.icon} ${esc(s.title || T.name)}</div><div class="muted small ellipsis">${names.length ? esc(names.join(' · ')) : esc(s.notes || '')}</div></div>
    <div class="muted">›</div></button>`;
}

function viewEntreno() {
  if (state.draft) return viewDraft();
  const all = [...state.sessions].reverse();
  const limit = ui.sesLimit || 20;
  return `<div class="top"><h1>Entreno</h1></div>
    <div class="tiles three">${Object.entries(SES_TYPES).map(([k, t]) => `<button class="tile press" data-act="newSession" data-type="${k}"><span class="ti">${t.icon}</span><span>${t.name}</span></button>`).join('')}</div>
    <div class="muted small" style="margin:8px 4px 0">Apunta lo que has hecho al terminar: ejercicios con peso y repeticiones, metros corridos, calorías… La próxima vez verás lo que hiciste.</div>
    <h2 class="sec">Historial</h2>
    <div class="card tight">${all.length ? all.slice(0, limit).map(sesItem).join('') : '<div class="muted small">Aún no hay entrenos.</div>'}
      ${all.length > limit ? `<button class="link" style="width:100%" data-act="moreSes">Ver más (${all.length - limit})</button>` : ''}</div>`;
}

function fieldInput(f, val, i, s) {
  const F = FIELD[f];
  const attrs = `data-df="${f}" data-i="${i}" data-s="${s}"`;
  if (F.mode === 'time') return `<div class="stepper"><input class="num" inputmode="text" ${attrs} value="${esc(fmtClock(val))}" placeholder="m:ss"></div>`;
  const shown = val == null ? '' : fmtNum(val);
  return `<div class="stepper"><button data-act="dstep" ${attrs} data-d="-1">−</button><input class="num" inputmode="${F.mode}" ${attrs} value="${shown}" placeholder="–"><button data-act="dstep" ${attrs} data-d="1">+</button></div>`;
}

function entryCard(en, i) {
  const d = state.draft, e = ex(en.exId), K = KINDS[e.kind] || KINDS.peso;
  const open = d.open === i;
  const h = exHistory(en.exId, d.id);
  const last = h[h.length - 1];
  let body = '';
  if (open) {
    const M = metricOf(en.exId);
    const best = h.length ? Math.max(...h.map(x => M.f(x.sets))) : null;
    const cols = `grid-template-columns:22px repeat(${K.fields.length},1fr) 36px`;
    body = `<div class="ex-body">
      ${last ? `<div class="last"><span class="lbl">Última vez · ${esc(agoText(last.date))}</span><span class="bold num">${esc(setsTxt(e.kind, last.sets))}</span></div>` : '<div class="last"><span class="lbl">Primera vez que lo apuntas</span></div>'}
      ${best ? `<div class="muted small" style="margin:-2px 4px 10px">🏆 ${esc(M.name)}: <b style="color:var(--text)">${esc(M.fmt(best))}</b></div>` : ''}
      <div class="sets-head" style="${cols}"><span>#</span>${K.fields.map(f => `<span>${FIELD[f].label}</span>`).join('')}<span></span></div>
      ${en.sets.map((st, j) => `<div class="set" style="${cols}"><div class="n">${j + 1}</div>${K.fields.map(f => fieldInput(f, st[f], i, j)).join('')}
        <button class="del-set" data-act="delSet" data-i="${i}" data-s="${j}" aria-label="Borrar serie">✕</button></div>`).join('')}
      <div class="ex-actions"><button class="btn sm" data-act="addSet" data-i="${i}">＋ Serie</button>${last ? `<button class="btn sm" data-act="copyLast" data-i="${i}">Copiar última vez</button>` : ''}</div>
      <div class="row between" style="margin-top:6px"><span></span><button class="link danger" data-act="removeEntry" data-i="${i}">Quitar ejercicio</button></div>
    </div>`;
  }
  const filled = en.sets.filter(s => !setEmpty(e.kind, s));
  return `<div class="ex ${open ? 'open' : ''}" id="en-${i}">
    <button class="ex-head" data-act="toggleEntry" data-i="${i}"><div class="idx">${i + 1}</div>
      <div class="grow"><div class="name">${esc(e.name)}</div><div class="tgt">${filled.length ? esc(setsTxt(e.kind, filled)) : esc(K.short)}</div></div>
      <div class="cnt">${open ? '▴' : '▾'}</div></button>${body}</div>`;
}

function viewDraft() {
  const d = state.draft;
  return `<div class="session-head"><div class="row between"><div class="grow"><div class="title">${d.id ? 'Editar entreno' : 'Nuevo entreno'}</div>
      <div class="meta">${esc(cap(fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })))}</div></div>
      <button class="btn sm primary" data-act="saveDraft">Guardar</button></div></div>
    <div class="chips" style="margin:0 -14px 4px;padding:0 14px 4px">${Object.entries(SES_TYPES).map(([k, t]) => `<button class="chip ${d.type === k ? 'on' : ''}" data-act="draftType" data-t="${k}">${t.icon} ${t.name}</button>`).join('')}</div>
    <div class="grid2">
      <label class="field"><span>Fecha</span><input class="input" type="date" data-dmeta="date" value="${d.date}"></label>
      <label class="field"><span>Nombre (opcional)</span><input class="input" data-dmeta="title" value="${esc(d.title)}" placeholder="WOD, fuerza…"></label>
    </div>
    <h2 class="sec" style="margin-top:8px">Ejercicios</h2>
    ${d.entries.map(entryCard).join('')}
    <button class="btn" data-act="pickEx">＋ Añadir ejercicio</button>
    <label class="field"><span>Notas del entreno (WOD, resultado, cómo te has sentido…)</span><textarea class="input tall" data-dmeta="notes" placeholder="Ej.: AMRAP 12' de 10 wall balls + 10 burpees → 6 rondas + 4">${esc(d.notes)}</textarea></label>
    <button class="btn primary" data-act="saveDraft">Guardar entreno</button>
    <button class="btn danger" style="margin-top:6px" data-act="discardDraft">${d.id ? 'Cancelar cambios' : 'Descartar'}</button>
    <div style="height:30px"></div>`;
}

/* ---------- Actividad ---------- */
function actItem(a) {
  const T = actT(a.type);
  let bits = [];
  if (T.intervals) bits = [intervalsTxt(a.intervals), a.rest ? `desc. ${a.rest}` : null];
  else bits = [a.min != null ? fmtDur(a.min) : null, a.km ? `${fmtNum(a.km)} km` : null, T.pace ? paceTxt(a.min, a.km) : null];
  if (T.style && a.style) bits.unshift(a.style);
  bits = bits.filter(Boolean);
  return `<button class="hist-item" data-act="editAct" data-id="${a.id}"><div class="act-ic">${T.icon}</div>
    <div class="grow"><div class="bold">${esc(T.name)}</div>
      <div class="muted small">${esc(cap(fmtDate(a.date)))}${bits.length ? ' · ' + esc(bits.join(' · ')) : ''}</div>
      ${a.notes ? `<div class="muted small ellipsis">${esc(a.notes)}</div>` : ''}</div>
    ${a.feel ? `<div class="feel-badge" title="${FEELS[a.feel - 1][2]}">${FEELS[a.feel - 1][1]}</div>` : ''}</button>`;
}

function viewActividad() {
  const tiles = Object.keys(ACT_TYPES).map(t => `<button class="tile press" data-act="newAct" data-type="${t}"><span class="ti">${ACT_TYPES[t].icon}</span><span>${ACT_TYPES[t].name}</span></button>`).join('');
  const filter = ui.actFilter || 'todo';
  const all = sortedActs().filter(a => filter === 'todo' || a.type === filter);
  const limit = ui.actLimit || 20;
  const ms = isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const mo = state.activities.filter(a => a.date >= ms);
  const runKm = sum(mo.filter(a => a.type === 'correr').map(a => a.km));
  const bestPace = state.activities.filter(a => a.type === 'correr' && a.km >= 1 && a.min).sort((a, b) => a.min / a.km - b.min / b.km)[0];
  return `<div class="top"><h1>Actividad</h1></div>
    <h2 class="sec" style="margin-top:4px">Registrar</h2>
    <div class="tiles five">${tiles}</div>
    <h2 class="sec">Este mes</h2>
    <div class="wk-grid">
      <div class="wk"><div class="k">Km corriendo</div><div class="v num">${fmtNum(Math.round(runKm * 10) / 10)}</div><div class="x">${mo.filter(a => a.type === 'correr').length} salidas</div></div>
      <div class="wk"><div class="k">Series</div><div class="v num">${mo.filter(a => a.type === 'series').length}</div><div class="x">sesiones</div></div>
      <div class="wk"><div class="k">Baile</div><div class="v num">${mo.filter(a => a.type === 'baile').length}</div><div class="x">${fmtDur(sum(mo.filter(a => a.type === 'baile').map(a => a.min))) || 'clases'}</div></div>
    </div>
    ${bestPace ? `<div class="muted small" style="margin:10px 4px 0">⚡ Mejor ritmo corriendo: <b style="color:var(--text)">${paceTxt(bestPace.min, bestPace.km)}</b> (${fmtNum(bestPace.km)} km, ${esc(fmtDate(bestPace.date, { day: 'numeric', month: 'short' }))})</div>` : ''}
    <h2 class="sec">Historial</h2>
    <div class="chips" style="margin:0 -14px 10px;padding:0 14px 4px">${[['todo', 'Todo'], ...Object.entries(ACT_TYPES).map(([k, t]) => [k, t.icon + ' ' + t.name])].map(([k, n]) => `<button class="chip ${filter === k ? 'on' : ''}" data-act="actFilter" data-v="${k}">${n}</button>`).join('')}</div>
    <div class="card tight">${all.length ? all.slice(0, limit).map(actItem).join('') : '<div class="muted small">Aún no hay actividades.</div>'}
      ${all.length > limit ? `<button class="link" style="width:100%" data-act="moreActs">Ver más (${all.length - limit})</button>` : ''}</div>`;
}

function sheetAct(s) {
  const d = s.draft, T = actT(d.type);
  const chips = Object.keys(ACT_TYPES).map(t => `<button class="chip ${t === d.type ? 'on' : ''}" data-act="actType" data-t="${t}">${ACT_TYPES[t].icon} ${ACT_TYPES[t].name}</button>`).join('');
  let main = '';
  if (T.intervals) {
    main = `<div class="howto">💡 Pon la distancia de cada serie y cuántas has hecho; luego apunta el tiempo de cada una (ej. 1:35).</div>
      <div class="grid2"><label class="field"><span>Metros por serie</span><input class="input num" inputmode="numeric" id="ivM" value="${d.intervals[0] ? d.intervals[0].m || '' : ''}" placeholder="400"></label>
        <label class="field"><span>Nº de series</span><input class="input num" inputmode="numeric" id="ivN" value="${d.intervals.length || ''}" placeholder="6"></label></div>
      <button class="btn sm" style="width:100%" data-act="ivBuild">Preparar series</button>
      ${d.intervals.length ? `<div class="sets-head" style="grid-template-columns:22px 1fr 1fr 36px;margin-top:14px"><span>#</span><span>metros</span><span>tiempo</span><span></span></div>
        ${d.intervals.map((x, i) => `<div class="set" style="grid-template-columns:22px 1fr 1fr 36px"><div class="n">${i + 1}</div>
          <div class="stepper"><input class="num" inputmode="numeric" data-iv="m" data-i="${i}" value="${x.m ?? ''}" placeholder="m"></div>
          <div class="stepper"><input class="num" inputmode="text" data-iv="sec" data-i="${i}" value="${esc(fmtClock(x.sec))}" placeholder="m:ss"></div>
          <button class="del-set" data-act="ivDel" data-i="${i}" aria-label="Borrar serie">✕</button></div>`).join('')}
        <button class="link" data-act="ivAdd">＋ Añadir serie</button>
        <div class="pace muted small" id="ivOut" style="margin-top:4px">${ivLine(d)}</div>` : ''}
      <label class="field"><span>Descanso entre series</span><input class="input" data-afield="rest" value="${esc(d.rest || '')}" placeholder="1:30, trotando…"></label>`;
  } else {
    main = `<div class="${T.km ? 'grid2' : ''}">
      <label class="field"><span>${T.km ? 'Tiempo (mm:ss o minutos)' : 'Minutos'}</span><input class="input num" inputmode="${T.km ? 'text' : 'numeric'}" data-afield="min" value="${esc(durInput(d.min))}" placeholder="${T.km ? '25:30' : '90'}"></label>
      ${T.km ? `<label class="field"><span>Km</span><input class="input num" inputmode="decimal" data-afield="km" value="${d.km == null ? '' : fmtNum(d.km)}" placeholder="5"></label>` : ''}
    </div>
    ${T.km ? `<div class="pace muted small" id="paceOut">${paceLine(d)}</div>` : ''}
    ${T.style ? `<label class="field"><span>Estilo o clase (opcional)</span><input class="input" data-afield="style" value="${esc(d.style || '')}" placeholder="Salsa, bachata, zumba…"></label>` : ''}`;
  }
  return `<h3>${s.id ? 'Editar actividad' : 'Nueva actividad'}</h3>
    <div class="chips">${chips}</div>
    <label class="field"><span>Fecha</span><input class="input" type="date" data-afield="date" value="${d.date}"></label>
    ${main}
    <div class="field"><span>Sensaciones</span><div class="feels">${FEELS.map(([v, e, l]) => `<button class="feel ${d.feel === v ? 'on' : ''}" data-act="actFeel" data-v="${v}"><span class="fe">${e}</span><span>${l}</span></button>`).join('')}</div></div>
    <label class="field"><span>Notas</span><textarea class="input" data-afield="notes" placeholder="${T.style ? 'Qué coreografía, dónde, cómo te has sentido…' :'Ruta, molestias, cómo te has sentido…'}">${esc(d.notes || '')}</textarea></label>
    <button class="btn primary" data-act="saveAct">Guardar</button>
    ${s.id ? `<button class="btn danger" style="margin-top:6px" data-act="delAct">Borrar actividad</button>` : ''}`;
}
function paceLine(d) {
  if (!d.min || !d.km) return 'Pon tiempo y km para calcular el ritmo.';
  return `Ritmo <b>${paceTxt(d.min, d.km)}</b> · Velocidad <b>${fmtNum(Math.round(d.km / (d.min / 60) * 10) / 10)} km/h</b>`;
}
function ivLine(d) {
  const t = d.intervals.filter(x => x.sec && x.m);
  if (!t.length) return '';
  const avg = sum(t.map(x => x.sec)) / t.length;
  const best = Math.min(...t.map(x => x.sec));
  const pace = sum(t.map(x => x.sec)) / 60 / (sum(t.map(x => x.m)) / 1000);
  return `Media <b>${fmtClock(avg)}</b> · Mejor <b>${fmtClock(best)}</b> · Ritmo <b>${paceTxt(pace, 1)}</b>`;
}

/* ---------- Oposición ---------- */
function simGroups() {
  // Agrupa los registros de pruebas: un simulacro junta las 3; una prueba suelta va sola.
  const map = new Map();
  for (const t of state.tests) {
    const k = t.simId || t.id;
    if (!map.has(k)) map.set(k, { key: k, sim: !!t.simId, date: t.date, t: t.createdAt || 0, items: [] });
    map.get(k).items.push(t);
  }
  return [...map.values()];
}
function testItem(g) {
  const vals = Object.fromEntries(g.items.map(t => [t.prueba, t.value]));
  if (g.sim) {
    const gr = grade(vals);
    const d = parseDate(g.date);
    return `<button class="hist-item" data-act="editTest" data-id="${g.items[0].id}">
      <div class="date-chip"><div class="d">${d.getDate()}</div><div class="m">${d.toLocaleDateString('es-ES', { month: 'short' })}</div></div>
      <div class="grow"><div class="bold">🛡️ Simulacro · ${fmtNum(Math.round(gr.mean * 100) / 100)}</div>
      <div class="muted small ellipsis">${PKEYS.filter(p => vals[p] != null).map(p => `${PRUEBAS[p].short} ${fmtMark(p, vals[p])}`).join(' · ')}</div></div>
      <span class="apto sm ${gr.apto ? 'ok' : gr.complete ? 'no' : 'part'}">${gr.apto ? 'APTA' : gr.complete ? 'NO' : '…'}</span></button>`;
  }
  const t = g.items[0], P = PRUEBAS[t.prueba], n = points(t.prueba, t.value);
  return `<button class="hist-item" data-act="editTest" data-id="${t.id}"><div class="act-ic">${P.icon}</div>
    <div class="grow"><div class="bold">${esc(P.name)}</div><div class="muted small">${esc(cap(fmtDate(t.date)))} · ${fmtMark(t.prueba, t.value)}</div>
    ${t.notes ? `<div class="muted small ellipsis">${esc(t.notes)}</div>` : ''}</div>
    <span class="pts ${ptsClass(n)}">${n}</span></button>`;
}

function pruebaCard(p) {
  const P = PRUEBAS[p], list = testsOf(p), last = lastOf(p), best = bestOf(p);
  const nl = last ? points(p, last.value) : null, nb = best ? points(p, best.value) : null;
  const nxt = last ? nextPoint(p, last.value) : null;
  const t5 = state.baremos[p][4];
  const open = ui.openPrueba === p;
  const cfg = { label: P.name, fmt: v => fmtMark(p, v), ref: { y: t5, name: '5 puntos' }, invert: P.lower, series: [{ name: 'Marca', kind: 'line', dots: true, color: C_BLUE, pts: list.map((t, i) => ({ x: tsOf(t.date) + i, y: t.value, note: `${points(p, t.value)} puntos` })) }] };
  return `<div class="card prueba">
    <div class="row between"><div class="row"><span style="font-size:24px">${P.icon}</span><div><div class="bold">${esc(P.name)}</div><div class="muted small">${list.length} ${list.length === 1 ? 'registro' : 'registros'}</div></div></div>
      <button class="btn sm" data-act="newTest" data-p="${p}">＋ Marca</button></div>
    ${last ? `<div class="stat-grid"><div class="stat"><div class="v num">${fmtMark(p, last.value)}</div><div class="k">última · ${esc(agoText(last.date))}</div></div>
      <div class="stat"><div class="v num"><span class="pts big ${ptsClass(nl)}">${nl}</span></div><div class="k">puntos</div></div>
      <div class="stat"><div class="v num">${fmtMark(p, best.value)}</div><div class="k">mejor · ${nb} pts</div></div></div>
      ${nxt ? `<div class="small next">🎯 ${esc(nxt)}</div>` : '<div class="small next" style="color:var(--ok)">🏆 ¡Máxima puntuación!</div>'}
      ${list.length > 1 ? chart('pr-' + p, cfg) : ''}` : `<div class="muted small" style="margin-top:10px">Aún no has registrado esta prueba. Para el 5 necesitas ${P.lower ? '≤' : '≥'} <b style="color:var(--text)">${fmtMark(p, t5)}</b>.</div>`}
    <details class="routine" style="margin-top:12px" ${open ? 'open' : ''} data-prueba="${p}"><summary>Cómo es y baremo</summary>
      <div class="muted small" style="margin:8px 0">${esc(P.how)}</div>
      <table class="baremo">${state.baremos[p].map((v, i) => `<tr class="${nl === i + 1 ? 'on' : ''}"><td>${i + 1} ${i ? 'puntos' : 'punto'}</td><td class="num">${P.lower ? '≤' : '≥'} ${fmtMark(p, v)}</td></tr>`).join('')}
        <tr class="${nl === 0 ? 'on' : ''}"><td>0 (eliminada)</td><td class="num">${P.lower ? '>' : '<'} ${fmtMark(p, state.baremos[p][0])}</td></tr></table></details>
  </div>`;
}

function viewOposicion() {
  const lastVals = Object.fromEntries(PKEYS.map(p => [p, lastOf(p) && lastOf(p).value]));
  const bestVals = Object.fromEntries(PKEYS.map(p => [p, bestOf(p) && bestOf(p).value]));
  const gl = grade(lastVals), gb = grade(bestVals);
  const sims = simGroups().filter(g => g.sim).sort((a, b) => a.date < b.date ? 1 : -1);
  const singles = simGroups().filter(g => !g.sim).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.t - a.t);
  const hist = ui.opoHist === 'sueltas' ? singles : sims;
  return `<div class="top"><h1>Oposición</h1></div>
    <div class="hero"><div class="row between"><div><div class="label">Nota con tus últimas marcas</div>
      <div class="big num">${gl ? fmtNum(Math.round(gl.mean * 100) / 100) : '–'}<span class="muted small"> / 10</span></div></div>
      ${gl ? `<span class="apto ${gl.apto ? 'ok' : gl.complete ? 'no' : 'part'}">${gl.apto ? 'APTA' : gl.complete ? 'NO APTA' : 'Incompleto'}</span>` : ''}</div>
      <div class="mini-pts">${PKEYS.map((p, i) => `<div class="mp ${ptsClass(gl ? gl.pts[i] : null)}"><div class="mpn">${gl && gl.pts[i] != null ? gl.pts[i] : '–'}</div><div class="mpk">${PRUEBAS[p].short}</div></div>`).join('')}</div>
      ${gb && gl && gb.mean > gl.mean ? `<div class="muted small" style="margin-top:10px">Con tus mejores marcas: <b style="color:var(--text)">${fmtNum(Math.round(gb.mean * 100) / 100)}</b></div>` : ''}
      <div class="muted small" style="margin-top:8px">Apta = media de 5 o más y ningún 0.</div>
      <div class="btns" style="margin-top:14px"><button class="btn primary" data-act="newSim">🛡️ Simulacro</button><button class="btn" data-act="newTest">＋ Una prueba</button></div></div>
    ${PKEYS.map(pruebaCard).join('')}
    <h2 class="sec">Historial</h2>
    <div class="seg" style="margin-bottom:10px"><button class="${ui.opoHist === 'sueltas' ? '' : 'on'}" data-act="opoHist" data-v="sims">Simulacros (${sims.length})</button><button class="${ui.opoHist === 'sueltas' ? 'on' : ''}" data-act="opoHist" data-v="sueltas">Pruebas sueltas (${singles.length})</button></div>
    <div class="card tight">${hist.length ? hist.slice(0, 30).map(testItem).join('') : `<div class="muted small">${ui.opoHist === 'sueltas' ? 'Aún no hay pruebas sueltas.' : 'Aún no hay simulacros. Haz las 3 pruebas el mismo día y regístralas juntas.'}</div>`}</div>
    <div class="muted small" style="margin:14px 4px 0">⚠️ El baremo es orientativo (última convocatoria publicada para mujeres). Cuando salga la de la escala ejecutiva, revísalo y cámbialo en Ajustes.</div>`;
}

function sheetTest(s) {
  const d = s.draft;
  const ph = { agilidad: '11,4', suspension: '58', carrera: '3:58' };
  const row = p => {
    const v = parseClock(d.vals[p]);
    const n = points(p, v);
    return `<div class="field"><span>${PRUEBAS[p].icon} ${esc(PRUEBAS[p].name)} ${PRUEBAS[p].unit === 'min' ? '(m:ss)' : '(segundos)'}</span>
      <div class="row"><input class="input num grow" inputmode="${PRUEBAS[p].unit === 'min' ? 'text' : 'decimal'}" data-tv="${p}" value="${esc(d.vals[p] ?? '')}" placeholder="${ph[p]}">
      <span class="pts big ${ptsClass(n)}" id="tp-${p}">${n == null ? '–' : n}</span></div></div>`;
  };
  const ps = d.sim ? PKEYS : [d.prueba];
  return `<h3>${s.id ? 'Editar ' : ''}${d.sim ? 'Simulacro' : 'Prueba'}</h3>
    ${!d.sim ? `<div class="chips">${PKEYS.map(p => `<button class="chip ${p === d.prueba ? 'on' : ''}" data-act="testP" data-p="${p}">${PRUEBAS[p].icon} ${PRUEBAS[p].short}</button>`).join('')}</div>` : '<div class="muted small">Las tres pruebas del mismo día. Deja vacía la que no hayas hecho.</div>'}
    <label class="field"><span>Fecha</span><input class="input" type="date" data-tmeta="date" value="${d.date}"></label>
    ${ps.map(row).join('')}
    ${d.sim ? `<div class="howto" id="simOut">${simLine(d)}</div>` : ''}
    <label class="field"><span>Notas</span><textarea class="input" data-tmeta="notes" placeholder="Dónde, cómo te has sentido, qué falló…">${esc(d.notes || '')}</textarea></label>
    <button class="btn primary" data-act="saveTest">Guardar</button>
    ${s.id ? `<button class="btn danger" style="margin-top:6px" data-act="delTest">Borrar</button>` : ''}`;
}
function simLine(d) {
  const g = grade(Object.fromEntries(PKEYS.map(p => [p, parseClock(d.vals[p])])));
  if (!g) return 'Pon tus marcas para ver la nota.';
  return `Media <b>${fmtNum(Math.round(g.mean * 100) / 100)}</b> · ${g.apto ? '<b style="color:var(--ok)">APTA</b>' : g.complete ? '<b style="color:var(--danger)">NO APTA</b>' + (g.zero ? ' (hay un 0)' : '') : 'faltan pruebas'}`;
}

/* ================= Gráficas (SVG propio, sin librerías) ================= */
const C_BLUE = '#4ade80', C_RAW = '#8794a6', C_REF = '#facc15';
const charts = {};
function niceStep(span, n = 3) {
  if (span <= 0) return 1;
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
function chart(id, cfg) {
  const W = 330, H = cfg.h || 170, L = 42, R = 10, T = 14, B = 24;
  const pts = cfg.series.flatMap(s => s.pts);
  if (!pts.length) return '';
  const bars = cfg.series.some(s => s.kind === 'bars');
  let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
  const dx0 = x0, dx1 = x1;
  if (x1 - x0 < DAY) { x0 -= 3 * DAY; x1 += 3 * DAY; }
  if (bars) { const padX = (x1 - x0) * 0.06 + DAY; x0 -= padX; x1 += padX; }
  const ys = pts.map(p => p.y).concat(cfg.ref ? [cfg.ref.y] : []);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (bars) y0 = 0;
  if (y1 === y0) { y1 += 1; if (!bars) y0 -= 1; }
  const st = niceStep(y1 - y0);
  y0 = bars ? 0 : Math.floor(y0 / st) * st; y1 = Math.ceil(y1 / st) * st;
  if (y1 === y0) y1 += st;
  const inv = !!cfg.invert; // en tiempos, "mejor" (menos) se dibuja arriba
  const sx = x => L + (x - x0) / (x1 - x0) * (W - L - R);
  const sy = y => { const f = (y - y0) / (y1 - y0); return T + (inv ? f : 1 - f) * (H - T - B); };
  const tick = cfg.tick || (v => fmtNum(Math.round(v * 100) / 100));
  let g = '';
  for (let v = y0; v <= y1 + st / 1e6; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" class="grid"/><text x="${L - 6}" y="${sy(v) + 3.5}" class="ax" text-anchor="end">${esc(tick(v))}</text>`;
  const dl = x => esc(fmtDate(isoDate(new Date(x)), { day: 'numeric', month: 'short' }));
  g += `<text x="${sx(dx0)}" y="${H - 6}" class="ax" text-anchor="${dx0 === dx1 ? 'middle' : 'start'}">${dl(dx0)}</text>`;
  if (dx1 !== dx0) g += `<text x="${sx(dx1)}" y="${H - 6}" class="ax" text-anchor="end">${dl(dx1)}</text>`;
  if (cfg.ref) g += `<line x1="${L}" x2="${W - R}" y1="${sy(cfg.ref.y)}" y2="${sy(cfg.ref.y)}" stroke="${C_REF}" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${W - R}" y="${sy(cfg.ref.y) - 4}" class="ax" fill="${C_REF}" style="fill:${C_REF}" text-anchor="end">${esc(cfg.ref.name)}</text>`;
  let m = '';
  for (const s of cfg.series) {
    const p = [...s.pts].sort((a, b) => a.x - b.x);
    if (s.kind === 'dots') {
      m += p.map(q => `<circle cx="${sx(q.x)}" cy="${sy(q.y)}" r="3.5" fill="${s.color}" fill-opacity=".55"/>`).join('');
    } else {
      if (p.length > 1) m += `<path d="${p.map((q, i) => (i ? 'L' : 'M') + sx(q.x) + ',' + sy(q.y)).join('')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (s.dots || p.length === 1) m += p.map(q => `<circle cx="${sx(q.x)}" cy="${sy(q.y)}" r="4" fill="${s.color}" stroke="#0d1117" stroke-width="2"/>`).join('');
    }
  }
  charts[id] = { cfg, sx, sy, W, H, T, B };
  const legend = cfg.series.length > 1 ? `<div class="legend">${cfg.series.map(s => `<span><i class="${s.kind === 'dots' ? 'dot' : ''}" style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label || '')}">${g}${m}
    <line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="hd" r="5.5" fill="${C_BLUE}" stroke="#fff" stroke-width="2" visibility="hidden"/></svg><div class="tip"></div></div>${legend}`;
}
function chartHover(ev) {
  const wrap = ev.target.closest && ev.target.closest('.chart');
  if (!wrap) return;
  const c = charts[wrap.dataset.chart]; if (!c) return;
  const svg = wrap.querySelector('svg'), r = svg.getBoundingClientRect();
  const vx = (ev.clientX - r.left) / r.width * c.W;
  const main = c.cfg.series[c.cfg.series.length - 1].pts;
  let best = main[0];
  for (const p of main) if (Math.abs(c.sx(p.x) - vx) < Math.abs(c.sx(best.x) - vx)) best = p;
  const X = c.sx(best.x), Y = c.sy(best.y);
  const xh = svg.querySelector('.xh'), hd = svg.querySelector('.hd');
  xh.setAttribute('x1', X); xh.setAttribute('x2', X); xh.setAttribute('visibility', 'visible');
  hd.setAttribute('cx', X); hd.setAttribute('cy', Y); hd.setAttribute('visibility', 'visible');
  const tip = wrap.querySelector('.tip');
  tip.innerHTML = `<div class="tt-d">${esc(cap(fmtDate(isoDate(new Date(best.x)))))}</div>` + c.cfg.series.map(s => {
    const q = s.pts.find(p => p.x === best.x);
    return q ? `<div>${c.cfg.series.length > 1 ? `<i class="${s.kind === 'dots' ? 'dot' : ''}" style="background:${s.color}"></i>` : ''}${esc(s.name)}: <b>${esc(c.cfg.fmt(q.y))}</b></div>` : '';
  }).join('') + (best.note ? `<div class="muted">${esc(best.note)}</div>` : '');
  const pct = X / c.W * 100;
  tip.style.display = 'block';
  tip.style.left = pct + '%';
  tip.style.transform = `translateX(${pct < 25 ? '-10%' : pct > 75 ? '-90%' : '-50%'})`;
}
function chartLeave(ev) {
  const wrap = ev.target.closest && ev.target.closest('.chart'); if (!wrap) return;
  wrap.querySelector('.tip').style.display = 'none';
  wrap.querySelectorAll('.xh,.hd').forEach(e => e.setAttribute('visibility', 'hidden'));
}
function spark(vals) {
  if (vals.length < 2) return '<svg class="spark" viewBox="0 0 60 22"></svg>';
  const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 56 + 2).toFixed(1)},${(19 - (v - mn) / sp * 16).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 60 22"><polyline points="${pts}" fill="none" stroke="${C_BLUE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/* ---------- Progreso ---------- */
function viewProgreso() {
  const body = ui.prog === 'body';
  const seg = `<div class="seg"><button class="${body ? '' : 'on'}" data-act="progTab" data-v="ex">Ejercicios</button><button class="${body ? 'on' : ''}" data-act="progTab" data-v="body">Peso</button></div>`;
  return `<div class="top"><h1>Progreso</h1>${body ? '<button class="btn sm primary" data-act="newBody">＋ Peso</button>' : ''}</div>${seg}${body ? viewBody() : ui.progEx ? viewExDetail(ui.progEx) : viewExList()}`;
}
function viewExList() {
  const rows = Object.keys(state.exercises).map(id => ({ id, h: exHistory(id) })).filter(x => x.h.length)
    .sort((a, b) => a.h[a.h.length - 1].date < b.h[b.h.length - 1].date ? 1 : -1);
  if (!rows.length) return '<div class="card soon"><div class="ic">📈</div><b>Sin datos todavía</b>Apunta tu primer entreno y aquí verás cómo evoluciona cada ejercicio.</div>';
  const q = (ui.exSearch || '').toLowerCase();
  return `<label class="field" style="margin:12px 0 4px"><input class="input" id="exSearch" placeholder="Buscar ejercicio…" value="${esc(ui.exSearch || '')}" autocomplete="off"></label>
    <div class="card tight" id="exRows">${rows.map(({ id, h }) => {
      const e = ex(id), M = metricOf(id);
      const vals = h.map(x => M.f(x.sets));
      const diff = vals[vals.length - 1] - vals[0];
      const cls = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
      return `<button class="list-btn" data-act="progEx" data-id="${id}" data-name="${esc(e.name.toLowerCase())}" ${q && !e.name.toLowerCase().includes(q) ? 'style="display:none"' : ''}><div class="grow"><div class="ellipsis bold">${esc(e.name)}</div>
        <div class="muted small">${esc(M.fmt(vals[vals.length - 1]))} · ${h.length} ${h.length === 1 ? 'vez' : 'veces'} · ${esc(agoText(h[h.length - 1].date))}</div></div>
        ${spark(vals)}<div class="delta ${cls}">${diff > 0 ? '▲' : diff < 0 ? '▼' : '='}</div></button>`;
    }).join('')}</div>`;
}
function viewExDetail(id) {
  const e = ex(id), h = exHistory(id), M = metricOf(id);
  const vals = h.map(x => M.f(x.sets));
  const best = Math.max(...vals), last = vals[vals.length - 1];
  const cfg = { label: `${M.name} de ${e.name}`, fmt: M.fmt, tick: e.kind === 'tiempo' ? (v => fmtClock(v)) : null, series: [{ name: M.name, kind: 'line', dots: true, color: C_BLUE, pts: h.map((x, i) => ({ x: tsOf(x.date) + i, y: vals[i], note: setsTxt(e.kind, x.sets) })) }] };
  return `<button class="link" data-act="progBack" style="margin:8px 0 2px">‹ Todos los ejercicios</button>
    <h2 style="margin:4px 2px 0;font-size:22px">${esc(e.name)}</h2><div class="muted small" style="margin:2px 2px 0">${esc(KINDS[e.kind].name)} · ${h.length} ${h.length === 1 ? 'vez' : 'veces'}</div>
    <div class="stat-grid"><div class="stat"><div class="v num">${esc(M.fmt(best))}</div><div class="k">mejor</div></div><div class="stat"><div class="v num">${esc(M.fmt(last))}</div><div class="k">última vez</div></div><div class="stat"><div class="v num">${esc(agoText(h[h.length - 1].date))}</div><div class="k">último día</div></div></div>
    ${h.length > 1 ? `<div class="card"><div class="bold">${esc(M.name)}</div>${chart('exm', cfg)}</div>` : ''}
    <h2 class="sec">Todas las veces</h2>
    <div class="card tight"><table class="hist-mini">${[...h].reverse().map(x => `<tr><td class="muted">${esc(fmtDate(x.date, { day: 'numeric', month: 'short', year: '2-digit' }))}</td><td class="num">${esc(setsTxt(e.kind, x.sets))}</td></tr>`).join('')}</table></div>`;
}

/* --- Peso corporal --- */
const sortedBody = () => [...state.body].sort((a, b) => a.date < b.date ? -1 : 1);
const signed = (n, d = 1) => n == null ? '–' : (n > 0 ? '+' : n < 0 ? '−' : '') + fmtNum(Math.round(Math.abs(n) * 10 ** d) / 10 ** d);
function viewBody() {
  const all = sortedBody();
  if (!all.length) return `<div class="card soon"><div class="ic">⚖️</div><b>Aún no hay pesajes</b>Pésate cuando quieras (mejor siempre en las mismas condiciones: por la mañana, en ayunas) y aquí verás cómo evoluciona.<button class="btn primary" style="margin-top:16px" data-act="newBody">Registrar peso</button></div>`;
  const range = ui.bodyRange || 'Todo';
  const days = { '3M': 92, '6M': 183, '1A': 366, 'Todo': 1e5 }[range];
  const from = isoDate(new Date(Date.now() - days * DAY));
  const list = all.filter(b => b.date >= from);
  const first = all[0], last = all[all.length - 1];
  const monthAgo = [...all].reverse().find(b => daysAgo(b.date) >= 28);
  const cfg = { label: 'Peso corporal', fmt: v => `${fmtNum(Math.round(v * 10) / 10)} kg`, series: [{ name: 'Peso', kind: 'line', dots: true, color: C_BLUE, pts: list.map(b => ({ x: tsOf(b.date), y: b.kg, note: b.notes || '' })) }] };
  const delta = (a, b) => { const d = a - b; return `<div class="v num delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${signed(d)}</div>`; };
  return `
    <div class="stat-grid">
      <div class="stat"><div class="v num">${fmtNum(last.kg)}</div><div class="k">último · ${esc(agoText(last.date))}</div></div>
      <div class="stat">${monthAgo ? delta(last.kg, monthAgo.kg) : '<div class="v num">–</div>'}<div class="k">en el último mes</div></div>
      <div class="stat">${delta(last.kg, first.kg)}<div class="k">desde ${esc(fmtDate(first.date, { month: 'short', year: '2-digit' }))}</div></div>
    </div>
    <div class="chips" style="margin:0 0 10px;padding:0">${['3M', '6M', '1A', 'Todo'].map(r => `<button class="chip ${r === range ? 'on' : ''}" data-act="bodyRange" data-v="${r}">${r}</button>`).join('')}</div>
    <div class="card"><div class="bold">Peso corporal <span class="muted small">(kg)</span></div>${list.length ? chart('bw', cfg) : '<div class="muted small" style="padding:12px 0">Sin pesajes en este periodo.</div>'}</div>
    <h2 class="sec">Registros</h2>
    <div class="card tight">${[...all].reverse().slice(0, ui.bodyLimit || 15).map((b, i, arr) => {
      const prev = all[all.length - 2 - i];
      return `<button class="hist-item" data-act="editBody" data-id="${b.id}"><div class="grow"><div class="bold">${esc(cap(fmtDate(b.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })))}</div>${b.notes ? `<div class="muted small ellipsis">${esc(b.notes)}</div>` : ''}</div>
        <div style="text-align:right"><div class="bold num">${fmtNum(b.kg)} kg</div>${prev ? `<div class="small num ${b.kg - prev.kg > 0 ? 'up-t' : b.kg - prev.kg < 0 ? 'down-t' : 'muted'}">${signed(b.kg - prev.kg)}</div>` : ''}</div></button>`;
    }).join('')}
      ${all.length > (ui.bodyLimit || 15) ? `<button class="link" style="width:100%" data-act="moreBody">Ver más</button>` : ''}</div>`;
}
function sheetBody(s) {
  const d = s.draft;
  return `<h3>${s.id ? 'Editar peso' : 'Registrar peso'}</h3>
    <div class="howto">💡 Para comparar bien, pésate siempre en las mismas condiciones: por la mañana, en ayunas.</div>
    <label class="field"><span>Fecha</span><input class="input" type="date" data-bfield="date" value="${d.date}"></label>
    <div class="field"><span>Peso (kg)</span><div class="stepper big"><button data-act="bodyStep" data-d="-0.1">−</button><input class="num" inputmode="decimal" data-bfield="kg" value="${d.kg == null ? '' : fmtNum(d.kg)}" placeholder="kg"><button data-act="bodyStep" data-d="0.1">+</button></div></div>
    <label class="field"><span>Nota (opcional)</span><input class="input" data-bfield="notes" value="${esc(d.notes || '')}" placeholder="Ej.: después de vacaciones"></label>
    <button class="btn primary" style="margin-top:8px" data-act="saveBody">Guardar</button>
    ${s.id ? `<button class="btn danger" style="margin-top:6px" data-act="delBody">Borrar registro</button>` : ''}`;
}

/* ---------- Ajustes ---------- */
function viewAjustes() {
  const lb = state.settings.lastBackup;
  const used = new Set(state.sessions.flatMap(s => s.entries.map(e => e.exId)));
  const exList = Object.values(state.exercises).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return `<div class="top"><div class="row"><button class="icon-btn" data-act="tab" data-tab="hoy" aria-label="Volver" style="font-size:22px">‹</button><h1>Ajustes</h1></div></div>
    <h2 class="sec">Copia de seguridad</h2>
    <div class="card"><div class="muted small" style="margin-bottom:12px">Tus datos viven solo en este móvil. Exporta una copia cada semana y guárdala en Google Drive o envíatela.<br>Última copia: <b style="color:var(--text)">${lb ? esc(fmtDate(lb)) + ' (' + agoText(lb) + ')' : 'nunca'}</b></div>
      <div class="btns"><button class="btn primary" data-act="export">Exportar</button><button class="btn" data-act="import">Importar</button></div></div>
    <h2 class="sec">Baremo de las pruebas</h2>
    <div class="card"><div class="muted small">Marca necesaria para cada puntuación. Cámbialo cuando salga la convocatoria oficial.</div>
      ${PKEYS.map(p => `<details class="routine" style="margin-top:10px"><summary>${PRUEBAS[p].icon} ${esc(PRUEBAS[p].name)}</summary>
        <div class="baremo-edit">${state.baremos[p].map((v, i) => `<label><span>${i + 1} pt</span><input class="input num" inputmode="${PRUEBAS[p].unit === 'min' ? 'text' : 'decimal'}" data-bar="${p}" data-i="${i}" value="${esc(PRUEBAS[p].unit === 'min' ? fmtClock(v) : fmtNum(v))}"></label>`).join('')}</div>
        <button class="link" data-act="resetBaremo" data-p="${p}">Restaurar valores iniciales</button></details>`).join('')}</div>
    <h2 class="sec">Ejercicios (${exList.length})</h2>
    <div class="card tight">${exList.map(e => `<button class="list-btn" data-act="editEx" data-id="${e.id}"><div class="grow"><div class="ellipsis">${esc(e.name)}</div><div class="muted small">${esc(KINDS[e.kind].name)}${used.has(e.id) ? '' : ' · sin usar'}</div></div><span class="muted">›</span></button>`).join('')}
      <button class="list-btn" data-act="newExStandalone"><span class="plus">＋</span><span class="bold">Nuevo ejercicio</span></button></div>
    <div class="muted small" style="text-align:center;margin:24px 0">ANAfitness ${APP_VERSION} · datos guardados en este dispositivo</div>`;
}

/* ================= Hojas ================= */
function renderSheet() {
  const s = ui.sheet;
  const el = $('#sheet');
  if (!s) { el.innerHTML = ''; return; }
  const sheets = { sesSummary: sheetSesSummary, session: sheetSession, pick: sheetPick, exEdit: sheetExEdit, act: sheetAct, body: sheetBody, test: sheetTest };
  el.innerHTML = `<div class="backdrop" data-act="closeSheet"></div><div class="panel"><div class="grab"></div>${sheets[s.type](s)}</div>`;
}
function renderSheetKeepScroll() {
  const p = document.querySelector('#sheet .panel'); const y = p ? p.scrollTop : 0;
  renderSheet();
  const n = document.querySelector('#sheet .panel'); if (n) { n.scrollTop = y; n.style.animation = 'none'; }
}
function sessionTable(w) {
  return `<table class="hist-mini">${w.entries.map(e => `<tr><td>${esc(ex(e.exId).name)}</td><td class="num bold">${esc(setsTxt(ex(e.exId).kind, e.sets))}</td></tr>`).join('')}</table>
    ${w.notes ? `<div class="howto" style="white-space:pre-wrap">${esc(w.notes)}</div>` : ''}`;
}
function sheetSesSummary(s) {
  const w = state.sessions.find(x => x.id === s.id);
  if (!w) return '';
  return `<h3>¡Entreno guardado! 💪</h3><div class="muted">${esc(w.title || sesT(w.type).name)} · ${esc(fmtDate(w.date))}</div>
    ${s.prs.length ? `<div class="card" style="margin-top:12px"><div class="bold" style="margin-bottom:6px">🏆 Nuevas marcas</div>${s.prs.map(p => `<div class="pr">${esc(p)}</div>`).join('')}</div>` : ''}
    ${sessionTable(w)}
    <button class="btn primary" style="margin-top:10px" data-act="closeSheet">Hecho</button>`;
}
function sheetSession(s) {
  const w = state.sessions.find(x => x.id === s.id);
  if (!w) return '';
  return `<h3>${sesT(w.type).icon} ${esc(w.title || sesT(w.type).name)}</h3><div class="muted small">${esc(cap(fmtDate(w.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })))}</div>
    ${sessionTable(w)}
    <div class="btns" style="margin-top:10px"><button class="btn" data-act="editSession" data-id="${w.id}">Editar</button><button class="btn" data-act="repeatSession" data-id="${w.id}">Repetir hoy</button></div>
    <button class="btn danger" style="margin-top:6px" data-act="delSession" data-id="${w.id}">Borrar entreno</button>`;
}
function sheetPick() {
  const used = new Set(state.draft ? state.draft.entries.map(e => e.exId) : []);
  const lastUse = id => { const h = exHistory(id); return h.length ? h[h.length - 1].date : ''; };
  const list = Object.values(state.exercises).filter(e => !used.has(e.id))
    .sort((a, b) => { const la = lastUse(a.id), lb = lastUse(b.id); return la !== lb ? (la < lb ? 1 : -1) : a.name.localeCompare(b.name, 'es'); });
  return `<h3>Añadir ejercicio</h3>
    <label class="field"><input class="input" id="pickSearch" placeholder="Buscar…" autocomplete="off"></label>
    <button class="list-btn" data-act="newEx"><span class="plus">＋</span><span class="bold">Crear ejercicio nuevo</span></button>
    <div id="pickList">${list.map(e => { const l = lastUse(e.id); return `<button class="list-btn" data-act="pickOne" data-id="${e.id}" data-name="${esc(e.name.toLowerCase())}"><div class="grow"><div>${esc(e.name)}</div><div class="muted small">${esc(KINDS[e.kind].short)}${l ? ' · ' + esc(agoText(l)) : ''}</div></div></button>`; }).join('')}</div>`;
}
function sheetExEdit(s) {
  const e = s.id ? ex(s.id) : { name: s.name || '', kind: 'peso' };
  const kind = s.kind || e.kind;
  const used = s.id && state.sessions.some(w => w.entries.some(x => x.exId === s.id));
  return `<h3>${s.id ? 'Ejercicio' : 'Nuevo ejercicio'}</h3>
    <label class="field"><span>Nombre</span><input class="input" id="exName" value="${esc(s.name != null ? s.name : e.name)}" placeholder="Ej.: Clean and jerk"></label>
    <div class="field"><span>Qué apuntas en cada serie</span>${Object.entries(KINDS).map(([k, K]) => `<button class="opt ${kind === k ? 'on' : ''}" data-act="exKind" data-k="${k}"><b>${esc(K.name)}</b><span class="muted small">${esc(K.short)}</span></button>`).join('')}</div>
    ${used && s.kind && s.kind !== e.kind ? '<div class="howto" style="color:var(--warn)">Ya tiene registros: al cambiar el tipo, lo apuntado antes puede verse incompleto.</div>' : ''}
    <button class="btn primary" style="margin-top:10px" data-act="saveEx">Guardar</button>
    ${s.id && !used ? `<button class="btn danger" style="margin-top:6px" data-act="delEx">Borrar ejercicio</button>` : ''}`;
}

/* ================= Acciones ================= */
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}
const scrollTop = () => window.scrollTo(0, 0);
function scrollToEntry(i) {
  requestAnimationFrame(() => { const el = document.getElementById('en-' + i); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 110, behavior: 'smooth' }); });
}

const actions = {
  tab(d) { ui.tab = d.tab; ui.sheet = null; render(); scrollTop(); },
  install() { if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; render(); }); } },
  hideInstall() { state.settings.hideInstall = true; save(); render(); },
  dismissWelcome() { state.settings.welcomed = true; save(); render(); },
  goBody() { ui.tab = 'progreso'; ui.prog = 'body'; render(); scrollTop(); },

  /* Entreno */
  newSession(d) {
    if (state.draft) { ui.tab = 'entreno'; ui.sheet = null; render(); scrollTop(); toast('Tienes un entreno sin guardar'); return; }
    state.draft = newDraft(d.type); save(); ui.tab = 'entreno'; ui.sheet = null; render(); scrollTop();
  },
  moreSes() { ui.sesLimit = (ui.sesLimit || 20) + 30; render(); },
  openSession(d) { ui.sheet = { type: 'session', id: d.id }; renderSheet(); },
  editSession(d) {
    if (state.draft && !confirm('Tienes otro entreno sin guardar. ¿Descartarlo y editar este?')) return;
    const w = state.sessions.find(x => x.id === d.id); if (!w) return;
    state.draft = { id: w.id, type: w.type, date: w.date, title: w.title || '', notes: w.notes || '', entries: JSON.parse(JSON.stringify(w.entries)), open: null };
    save(); ui.sheet = null; ui.tab = 'entreno'; render(); scrollTop();
  },
  repeatSession(d) {
    if (state.draft && !confirm('Tienes otro entreno sin guardar. ¿Descartarlo?')) return;
    const w = state.sessions.find(x => x.id === d.id); if (!w) return;
    state.draft = newDraft(w.type); state.draft.title = w.title || '';
    w.entries.forEach(e => addEntry(e.exId)); state.draft.open = 0;
    save(); ui.sheet = null; ui.tab = 'entreno'; render(); scrollTop();
    toast('Copiado: ajusta lo que cambie hoy');
  },
  delSession(d) { if (!confirm('¿Borrar este entreno? No se puede deshacer.')) return; state.sessions = state.sessions.filter(w => w.id !== d.id); ui.sheet = null; save(); render(); },
  draftType(d) { state.draft.type = d.t; save(); render(); },
  toggleEntry(d) { const i = +d.i; state.draft.open = state.draft.open === i ? null : i; save(); render(); if (state.draft.open != null) scrollToEntry(i); },
  dstep(d) {
    const st = state.draft.entries[+d.i].sets[+d.s], f = d.df, F = FIELD[f];
    st[f] = Math.max(0, round2((st[f] || 0) + (+d.d) * F.step));
    save(); render();
  },
  addSet(d) {
    const en = state.draft.entries[+d.i];
    const l = en.sets[en.sets.length - 1];
    en.sets.push(l ? { ...l } : Object.fromEntries(KINDS[ex(en.exId).kind].fields.map(f => [f, null])));
    save(); render();
  },
  delSet(d) { const en = state.draft.entries[+d.i]; en.sets.splice(+d.s, 1); save(); render(); },
  copyLast(d) {
    const en = state.draft.entries[+d.i];
    const h = exHistory(en.exId, state.draft.id); const last = h[h.length - 1];
    if (last) { en.sets = last.sets.map(s => ({ ...s })); save(); render(); }
  },
  removeEntry(d) { if (!confirm('¿Quitar este ejercicio del entreno?')) return; state.draft.entries.splice(+d.i, 1); state.draft.open = null; save(); render(); },
  pickEx() { ui.sheet = { type: 'pick' }; renderSheet(); setTimeout(() => { const i = $('#pickSearch'); if (i) i.focus(); }, 300); },
  pickOne(d) { addEntry(d.id); ui.sheet = null; save(); render(); scrollToEntry(state.draft.open); },
  newEx() { const q = $('#pickSearch') ? $('#pickSearch').value.trim() : ''; ui.sheet = { type: 'exEdit', id: null, name: q ? cap(q) : '', kind: 'peso', fromPick: true }; renderSheet(); },
  newExStandalone() { ui.sheet = { type: 'exEdit', id: null, name: '', kind: 'peso' }; renderSheet(); },
  editEx(d) { ui.sheet = { type: 'exEdit', id: d.id, name: null, kind: null }; renderSheet(); },
  exKind(d) { ui.sheet.name = $('#exName').value; ui.sheet.kind = d.k; renderSheetKeepScroll(); },
  saveEx() {
    const s = ui.sheet, name = $('#exName').value.trim();
    if (!name) { toast('Pon un nombre'); return; }
    if (s.id) {
      const e = state.exercises[s.id]; e.name = name; if (s.kind) e.kind = s.kind;
      save(); ui.sheet = null; render(); toast('Guardado'); return;
    }
    const dup = Object.values(state.exercises).find(e => e.name.toLowerCase() === name.toLowerCase());
    if (dup) { toast('Ya existe un ejercicio con ese nombre'); return; }
    const id = 'ex-' + uid();
    state.exercises[id] = { id, name, kind: s.kind || 'peso' };
    if (s.fromPick && state.draft) { addEntry(id); ui.sheet = null; save(); render(); scrollToEntry(state.draft.open); }
    else { ui.sheet = null; save(); render(); }
    toast('Ejercicio creado');
  },
  delEx() {
    const e = state.exercises[ui.sheet.id];
    if (!e || !confirm(`¿Borrar "${e.name}"?`)) return;
    delete state.exercises[ui.sheet.id]; ui.sheet = null; save(); render();
  },
  saveDraft() { saveDraft(); },
  discardDraft() {
    const d = state.draft;
    if (!confirm(d.id ? '¿Salir sin guardar los cambios?' : '¿Descartar este entreno? Se perderá lo apuntado.')) return;
    state.draft = null; save(); render(); scrollTop();
  },

  /* Actividad */
  newAct(d) { ui.sheet = { type: 'act', draft: newActDraft(d.type || 'correr') }; renderSheet(); },
  editAct(d) {
    const a = state.activities.find(x => x.id === d.id); if (!a) return;
    ui.sheet = { type: 'act', id: a.id, draft: { ...a, intervals: (a.intervals || []).map(x => ({ ...x })) } }; renderSheet();
  },
  moreActs() { ui.actLimit = (ui.actLimit || 20) + 30; render(); },
  actFilter(d) { ui.actFilter = d.v; render(); },
  actType(d) { const dr = ui.sheet.draft; dr.type = d.t; if (d.t === 'baile' && !dr.min) dr.min = 60; renderSheetKeepScroll(); },
  actFeel(d) { const dr = ui.sheet.draft; dr.feel = dr.feel === +d.v ? null : +d.v; renderSheetKeepScroll(); },
  ivBuild() {
    const dr = ui.sheet.draft, m = num($('#ivM').value), n = parseInt($('#ivN').value, 10);
    if (!m || !n || n < 1 || n > 50) { toast('Pon metros y nº de series'); return; }
    dr.intervals = Array.from({ length: n }, (_, i) => ({ m, sec: dr.intervals[i] ? dr.intervals[i].sec : null }));
    renderSheetKeepScroll();
  },
  ivAdd() { const dr = ui.sheet.draft, l = dr.intervals[dr.intervals.length - 1]; dr.intervals.push({ m: l ? l.m : null, sec: null }); renderSheetKeepScroll(); },
  ivDel(d) { ui.sheet.draft.intervals.splice(+d.i, 1); renderSheetKeepScroll(); },
  saveAct() {
    const s = ui.sheet, dr = s.draft, T = actT(dr.type);
    if (!dr.date) { toast('Pon una fecha'); return; }
    const intervals = T.intervals ? dr.intervals.filter(x => x.m || x.sec) : [];
    if (T.intervals && !intervals.length) { toast('Prepara las series'); return; }
    const rec = { type: dr.type, date: dr.date, min: T.intervals ? null : (dr.min || null), km: T.km ? (dr.km || null) : null, feel: dr.feel || null, notes: (dr.notes || '').trim(), style: T.style ? (dr.style || '').trim() : '', intervals, rest: T.intervals ? (dr.rest || '').trim() : '' };
    if (s.id) Object.assign(state.activities.find(x => x.id === s.id), rec);
    else state.activities.push({ id: uid(), createdAt: Date.now(), ...rec });
    ui.sheet = null; save(); render(); toast(`${T.icon} ${T.name} guardado`);
  },
  delAct() { if (!confirm('¿Borrar esta actividad?')) return; state.activities = state.activities.filter(a => a.id !== ui.sheet.id); ui.sheet = null; save(); render(); },

  /* Oposición */
  newTest(d) { ui.sheet = { type: 'test', draft: { sim: false, prueba: d.p || 'agilidad', date: today(), vals: {}, notes: '' } }; renderSheet(); },
  newSim() { ui.sheet = { type: 'test', draft: { sim: true, date: today(), vals: {}, notes: '' } }; renderSheet(); },
  testP(d) { ui.sheet.draft.prueba = d.p; renderSheetKeepScroll(); },
  editTest(d) {
    const t = state.tests.find(x => x.id === d.id); if (!t) return;
    if (t.simId) {
      const items = state.tests.filter(x => x.simId === t.simId);
      const vals = Object.fromEntries(items.map(x => [x.prueba, PRUEBAS[x.prueba].unit === 'min' ? fmtClock(x.value) : fmtNum(x.value)]));
      ui.sheet = { type: 'test', id: t.id, simId: t.simId, draft: { sim: true, date: t.date, vals, notes: t.notes || '' } };
    } else {
      ui.sheet = { type: 'test', id: t.id, draft: { sim: false, prueba: t.prueba, date: t.date, vals: { [t.prueba]: PRUEBAS[t.prueba].unit === 'min' ? fmtClock(t.value) : fmtNum(t.value) }, notes: t.notes || '' } };
    }
    renderSheet();
  },
  opoHist(d) { ui.opoHist = d.v === 'sueltas' ? 'sueltas' : null; render(); },
  saveTest() {
    const s = ui.sheet, dr = s.draft;
    if (!dr.date) { toast('Pon una fecha'); return; }
    const ps = dr.sim ? PKEYS : [dr.prueba];
    const vals = ps.map(p => [p, parseClock(dr.vals[p])]).filter(([, v]) => v != null && v > 0);
    if (!vals.length) { toast('Pon al menos una marca'); return; }
    // Al editar, se borran los registros anteriores y se guardan de nuevo.
    if (s.simId) state.tests = state.tests.filter(t => t.simId !== s.simId);
    else if (s.id) state.tests = state.tests.filter(t => t.id !== s.id);
    const simId = dr.sim ? (s.simId || 'sim-' + uid()) : null;
    const now = Date.now();
    for (const [p, v] of vals) state.tests.push({ id: uid(), createdAt: now, date: dr.date, prueba: p, value: v, simId, notes: (dr.notes || '').trim() });
    const g = dr.sim ? grade(Object.fromEntries(vals)) : null;
    ui.sheet = null; save(); render();
    toast(g ? `Simulacro: ${fmtNum(Math.round(g.mean * 100) / 100)} ${g.apto ? '· APTA ✓' : ''}` : `${PRUEBAS[vals[0][0]].short}: ${points(vals[0][0], vals[0][1])} puntos`);
  },
  delTest() {
    const s = ui.sheet;
    if (!confirm(s.simId ? '¿Borrar este simulacro completo?' : '¿Borrar esta marca?')) return;
    state.tests = s.simId ? state.tests.filter(t => t.simId !== s.simId) : state.tests.filter(t => t.id !== s.id);
    ui.sheet = null; save(); render();
  },
  resetBaremo(d) { if (!confirm('¿Volver al baremo inicial de esta prueba?')) return; state.baremos[d.p] = [...PRUEBAS[d.p].base]; save(); render(); toast('Baremo restaurado'); },

  /* Progreso y peso */
  progTab(d) { ui.prog = d.v; ui.progEx = null; render(); },
  progEx(d) { ui.progEx = d.id; render(); scrollTop(); },
  progBack() { ui.progEx = null; render(); },
  bodyRange(d) { ui.bodyRange = d.v; render(); },
  moreBody() { ui.bodyLimit = (ui.bodyLimit || 15) + 30; render(); },
  newBody() {
    const all = sortedBody(), last = all[all.length - 1];
    const todays = all.find(b => b.date === today());
    ui.sheet = todays ? { type: 'body', id: todays.id, draft: { ...todays } } : { type: 'body', draft: { date: today(), kg: last ? last.kg : null, notes: '' } };
    renderSheet();
  },
  editBody(d) { const b = state.body.find(x => x.id === d.id); if (b) { ui.sheet = { type: 'body', id: b.id, draft: { ...b } }; renderSheet(); } },
  bodyStep(d) { const dr = ui.sheet.draft; dr.kg = Math.max(0, Math.round(((dr.kg != null ? dr.kg : 60) + (dr.kg != null ? +d.d : 0)) * 10) / 10); renderSheetKeepScroll(); },
  saveBody() {
    const s = ui.sheet, dr = s.draft;
    if (!dr.date) { toast('Pon una fecha'); return; }
    if (!dr.kg) { toast('Pon el peso'); return; }
    const rec = { date: dr.date, kg: dr.kg, notes: (dr.notes || '').trim() };
    const same = state.body.find(b => b.date === rec.date && b.id !== s.id);
    if (same && !confirm('Ya hay un peso ese día. ¿Reemplazarlo?')) return;
    if (same) state.body = state.body.filter(b => b !== same);
    if (s.id) Object.assign(state.body.find(b => b.id === s.id), rec);
    else state.body.push({ id: uid(), ...rec });
    ui.sheet = null; save(); render(); toast('⚖️ Guardado');
  },
  delBody() { if (!confirm('¿Borrar este registro?')) return; state.body = state.body.filter(b => b.id !== ui.sheet.id); ui.sheet = null; save(); render(); },

  closeSheet() { ui.sheet = null; render(); },
  export() { exportBackup(); },
  import() { $('#importFile').click(); },
};

/* ================= Copia de seguridad ================= */
async function exportBackup() {
  const name = `anafitness-copia-${today()}.json`;
  const data = JSON.stringify({ app: 'anafitness', exportedAt: new Date().toISOString(), ...state }, null, 1);
  const file = new File([data], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Copia de ANAfitness' });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    state.settings.lastBackup = today(); save(); render(); toast('Copia exportada ✓');
  } catch (e) { if (e.name !== 'AbortError') alert('No se pudo exportar: ' + e.message); }
}
$('#importFile').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  try {
    const obj = JSON.parse(await f.text());
    if (!obj || obj.app !== 'anafitness' || !obj.exercises || !Array.isArray(obj.sessions)) throw new Error('El archivo no es una copia de ANAfitness.');
    const n = obj.sessions.length + (obj.activities || []).length + (obj.tests || []).length + (obj.body || []).length;
    if (!confirm(`Copia del ${obj.exportedAt ? new Date(obj.exportedAt).toLocaleDateString('es-ES') : '?'} con ${n} registros.\n\nEsto REEMPLAZA todos los datos actuales. ¿Continuar?`)) return;
    delete obj.app; delete obj.exportedAt;
    state = migrate(obj); state.settings.welcomed = true; save(); ui.sheet = null; render(); toast('Copia importada ✓');
  } catch (e) { alert('No se pudo importar: ' + e.message); }
});

/* ================= Eventos ================= */
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) { ev.preventDefault(); fn(el.dataset, el); }
});

// Escritura en campos: se guarda sin redibujar, para no perder el foco del teclado.
function onField(el, final) {
  const ds = el.dataset;
  if (ds.df && state.draft) {
    const st = state.draft.entries[+ds.i].sets[+ds.s];
    if (ds.df === 'sec') st.sec = parseClock(el.value);
    else { const v = num(el.value); st[ds.df] = v == null ? null : ds.df === 'kg' ? Math.max(0, round2(v)) : Math.max(0, Math.round(v)); }
    save();
    if (final) { const en = state.draft.entries[+ds.i]; const tg = document.querySelector(`#en-${ds.i} .tgt`); if (tg) { const k = ex(en.exId).kind; const fl = en.sets.filter(s => !setEmpty(k, s)); tg.textContent = fl.length ? setsTxt(k, fl) : KINDS[k].short; } }
    return;
  }
  if (ds.dmeta && state.draft) {
    state.draft[ds.dmeta] = el.value; save();
    if (final && ds.dmeta === 'date') render();
    return;
  }
  const sh = ui.sheet;
  if (!sh) {
    if (ds.bar) {
      if (!final) return;
      const p = ds.bar, v = PRUEBAS[p].unit === 'min' ? parseClock(el.value) : num(el.value);
      if (v == null || v <= 0) { toast('Valor no válido'); render(); return; }
      state.baremos[p][+ds.i] = v; save(); toast('Baremo guardado');
    }
    return;
  }
  if (sh.type === 'act') {
    const dr = sh.draft;
    if (ds.afield) {
      const f = ds.afield;
      dr[f] = f === 'min' ? parseDur(el.value) : f === 'km' ? num(el.value) : el.value;
      const p = $('#paceOut'); if (p) p.innerHTML = paceLine(dr);
    } else if (ds.iv) {
      const x = dr.intervals[+ds.i]; if (!x) return;
      x[ds.iv] = ds.iv === 'sec' ? parseClock(el.value) : num(el.value);
      const o = $('#ivOut'); if (o) o.innerHTML = ivLine(dr);
    }
  } else if (sh.type === 'body' && ds.bfield) {
    sh.draft[ds.bfield] = ds.bfield === 'kg' ? num(el.value) : el.value;
  } else if (sh.type === 'test') {
    const dr = sh.draft;
    if (ds.tv) {
      dr.vals[ds.tv] = el.value;
      const n = points(ds.tv, parseClock(el.value));
      const b = $('#tp-' + ds.tv); if (b) { b.textContent = n == null ? '–' : n; b.className = `pts big ${ptsClass(n)}`; }
      const o = $('#simOut'); if (o) o.innerHTML = simLine(dr);
    } else if (ds.tmeta) dr[ds.tmeta] = el.value;
  }
}
document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.id === 'pickSearch') {
    const q = el.value.trim().toLowerCase();
    document.querySelectorAll('#pickList [data-name]').forEach(b => { b.style.display = b.dataset.name.includes(q) ? '' : 'none'; });
    return;
  }
  if (el.id === 'exSearch') {
    ui.exSearch = el.value; const q = el.value.trim().toLowerCase();
    document.querySelectorAll('#exRows [data-name]').forEach(b => { b.style.display = b.dataset.name.includes(q) ? '' : 'none'; });
    return;
  }
  onField(el, false);
});
document.addEventListener('change', ev => onField(ev.target, true));
document.addEventListener('focusin', ev => { if (ev.target.matches('.stepper input')) setTimeout(() => ev.target.select(), 0); });
document.addEventListener('toggle', ev => { if (ev.target.dataset && ev.target.dataset.prueba) ui.openPrueba = ev.target.open ? ev.target.dataset.prueba : null; }, true);
document.addEventListener('pointerdown', chartHover);
document.addEventListener('pointermove', chartHover);
document.addEventListener('pointerleave', chartLeave, true);
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.chart')) document.querySelectorAll('.chart').forEach(c => chartLeave({ target: c })); });

/* ================= Arranque ================= */
if (state.draft) ui.tab = 'entreno';
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
