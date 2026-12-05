/* EXAMFLOW — vanilla JS, localStorage. No build step. */
'use strict';

/* ---------- Utilities ---------- */
const KEY = 'examflow.v1';
const DAY = 864e5;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && (() => { const [y, m, d] = s.split('-').map(Number); const t = new Date(y, m - 1, d); return t.getMonth() === m - 1 && t.getDate() === d; })();
const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const dayStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => dayStr(new Date());
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysUntil = s => Math.round((parseDay(s) - parseDay(todayStr())) / DAY);
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return dayStr(d); };
const fmtDate = s => parseDay(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtShort = s => parseDay(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); const d = new Date(2000, 0, 1, h, m); return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); };
const examAt = e => { const [h, m] = (e.time || '10:30').split(':').map(Number); const d = parseDay(e.date); d.setHours(h || 0, m || 0); return d; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const EVENT_TYPES = { practical: 'Practicals', admit: 'Admit card release', preboard: 'Pre-board exam', result: 'Result day', custom: 'Custom' };

/* ---------- State & persistence ---------- */
const blank = () => ({ exams: [], subjects: [], events: [], todos: {}, recurring: [], prefs: { dailyHours: 6, revisionDays: 2 }, streak: { lastDay: null, count: 0 } });
const cleanTodo = t => ({ id: String(t.id), title: String(t.title).slice(0, 120), subject: String(t.subject || 'General'), kind: t.kind === 'check' ? 'check' : 'qty', unit: String(t.unit || ''), target: Math.max(1, Math.round(+t.target || 1)), done: Math.max(0, Math.round(+t.done || 0)), recurringId: t.recurringId || null, deleted: !!t.deleted, ...(t.goal ? { goal: true } : {}) });
const visible = l => (l || []).filter(t => !t.deleted);

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (!s || typeof s !== 'object') return blank();
    const b = blank();
    return {
      exams: (Array.isArray(s.exams) ? s.exams : []).filter(e => e && e.id && e.subject && isDay(e.date)),
      subjects: (Array.isArray(s.subjects) ? s.subjects : []).filter(x => x && x.id && x.name).map(x => ({
        ...x, chapters: (Array.isArray(x.chapters) ? x.chapters : []).filter(c => c && c.id && c.title).map(c => ({ ...c, target: isDay(c.target) ? c.target : '' }))
      })),
      events: (Array.isArray(s.events) ? s.events : []).filter(e => e && e.id && e.title && isDay(e.date)),
      todos: Object.fromEntries(Object.entries(s.todos && typeof s.todos === 'object' ? s.todos : {}).filter(([d, l]) => isDay(d) && Array.isArray(l)).map(([d, l]) => [d, l.filter(t => t && t.id && t.title).map(cleanTodo)])),
      recurring: (Array.isArray(s.recurring) ? s.recurring : []).filter(t => t && t.id && t.title).map(cleanTodo),
      profile: s.profile && typeof s.profile === 'object' && s.profile.name ? { ...s.profile, subjects: Array.isArray(s.profile.subjects) ? s.profile.subjects.map(String) : [] } : null,
      prefs: { ...b.prefs, ...(s.prefs && typeof s.prefs === 'object' ? s.prefs : {}) },
      streak: { ...b.streak, ...(s.streak && typeof s.streak === 'object' ? s.streak : {}) }
    };
  } catch (err) {
    console.warn('EXAMFLOW: stored data unreadable, starting fresh', err);
    return blank();
  }
}
let S = load();
function save(msg) {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save — storage full or blocked'); }
  render();
  if (msg) toast(msg);
}

/* ---------- Derived data ---------- */
const examOf = sub => S.exams.find(e => e.id === sub.examId) || null;
const sortedExams = () => [...S.exams].sort((a, b) => examAt(a) - examAt(b));

function subjectStats(sub) {
  const exam = examOf(sub), today = todayStr(), buf = +S.prefs.revisionDays || 0;
  const total = sub.chapters.length, done = sub.chapters.filter(c => c.done).length, pending = total - done;
  const overdue = sub.chapters.filter(c => !c.done && c.target && c.target < today).length;
  const dLeft = exam ? daysUntil(exam.date) : null;
  const pct = total ? Math.round(done / total * 100) : 0;
  const need = pending && dLeft !== null && dLeft >= 0 ? pending / Math.max(1, dLeft - buf) : null;
  let status, cls;
  if (exam && dLeft < 0) { status = 'Exam over'; cls = 'muted'; }
  else if (!total) { status = 'No chapters'; cls = 'muted'; }
  else if (!pending) { status = 'Complete'; cls = 'good'; }
  else if (overdue) { status = `${overdue} overdue`; cls = 'bad'; }
  else if (need !== null && need > 1.5) { status = 'Tight'; cls = 'warn'; }
  else { status = 'On track'; cls = 'good'; }
  // Readiness: completion, penalised for overdue chapters and for an unrealistic daily pace.
  let readiness = total ? pct - overdue * 5 - (need && need > 1 ? Math.round((need - 1) * 10) : 0) : 0;
  readiness = clamp(readiness, 0, 100);
  return { exam, total, done, pending, overdue, dLeft, pct, need, status, cls, readiness };
}

function warnings() {
  const w = [], up = sortedExams().filter(e => daysUntil(e.date) >= 0);
  for (let i = 0; i < up.length - 1; i++) {
    const a = up[i], b = up[i + 1], gap = daysUntil(b.date) - daysUntil(a.date);
    if (gap === 0) w.push({ lvl: 'bad', html: `<b>Same day</b> ${esc(a.subject)} and ${esc(b.subject)} are both on ${fmtShort(a.date)}.` });
    else if (gap === 1) w.push({ lvl: 'w', html: `<b>Back-to-back</b> ${esc(a.subject)} (${fmtShort(a.date)}) is followed by ${esc(b.subject)} the next day.` });
  }
  S.subjects.forEach(sub => {
    const st = subjectStats(sub);
    if (st.exam && st.dLeft < 0) return;
    if (st.overdue) w.push({ lvl: 'bad', html: `<b>Overdue</b> ${plural(st.overdue, 'chapter')} in ${esc(sub.name)} past target date.` });
    if (st.exam && st.dLeft <= 7 && st.total && st.pct < 60) w.push({ lvl: 'w', html: `<b>At risk</b> ${esc(sub.name)} exam in ${plural(st.dLeft, 'day')}, only ${st.pct}% complete.` });
  });
  return w;
}

/* ---------- Study planner (rule-based, deterministic) ----------
   For each subject whose exam has not passed:
     daysLeft = days until exam, minus the revision buffer (min 1)
     need     = pending chapters / daysLeft        (chapters per day to finish in time)
     subScore = 100/(examDays+1) + 15*overdue + 5*need
   Each pending chapter gets a score: the first ceil(need) chapters of a subject are its
   "quota" for today; overdue chapters get a large bonus; target-today a medium bonus.
   Exams inside the revision window add a revision task. Top N (N = study hours) win.
   Completed chapters are never candidates, so the plan rebuilds itself on every change. */
function buildPlan() {
  const today = todayStr(), slots = clamp(Math.round(+S.prefs.dailyHours || 6), 1, 14), buf = +S.prefs.revisionDays || 0;
  const cand = [];
  S.subjects.forEach(sub => {
    const st = subjectStats(sub);
    if (st.exam && st.dLeft < 0) return; // exam already happened
    if (st.exam && st.dLeft <= buf) {
      cand.push({ kind: 'revise', sub, score: 1000 - st.dLeft, reason: st.dLeft === 0 ? 'Exam today — quick formula/key-point review only' : `Exam in ${plural(st.dLeft, 'day')} — revision window` });
    }
    const pend = sub.chapters.filter(c => !c.done).sort((a, b) => {
      const ao = !!(a.target && a.target < today), bo = !!(b.target && b.target < today);
      if (ao !== bo) return ao ? -1 : 1;
      return (a.target || '9999-12-31').localeCompare(b.target || '9999-12-31');
    });
    if (!pend.length) return;
    const days = st.exam ? Math.max(1, st.dLeft - buf) : 30;
    const need = pend.length / days;
    const subScore = (st.exam ? 100 / (st.dLeft + 1) : 3) + 15 * st.overdue + 5 * need;
    const quota = Math.max(1, Math.ceil(need));
    pend.forEach((c, i) => {
      const od = !!(c.target && c.target < today), dueToday = c.target === today;
      let score = i < quota ? subScore + 50 : subScore / (i + 2);
      if (od) score += 500 - daysUntil(c.target);
      if (dueToday) score += 300;
      let reason;
      if (od) { const n = -daysUntil(c.target); reason = `Overdue by ${plural(n, 'day')} (target ${fmtShort(c.target)})`; }
      else if (dueToday) reason = 'Target date is today';
      else if (st.exam) reason = `Exam in ${plural(st.dLeft, 'day')} · ${need.toFixed(1)} chapters/day needed`;
      else reason = 'No exam linked · keep steady progress';
      cand.push({ kind: 'chapter', sub, ch: c, score, reason, od });
    });
  });
  cand.sort((a, b) => b.score - a.score);
  return cand.slice(0, slots);
}

function setDone(subId, chId, done) {
  const sub = S.subjects.find(s => s.id === subId); if (!sub) return;
  const ch = sub.chapters.find(c => c.id === chId); if (!ch) return;
  ch.done = done; ch.doneAt = done ? todayStr() : null;
  if (done) {
    const t = todayStr();
    if (S.streak.lastDay !== t) { S.streak.count = S.streak.lastDay === addDays(t, -1) ? (S.streak.count || 0) + 1 : 1; S.streak.lastDay = t; }
  }
  save(done ? `✓ ${ch.title}` : null);
}
const streakNow = () => (S.streak.lastDay === todayStr() || S.streak.lastDay === addDays(todayStr(), -1)) ? S.streak.count || 0 : 0;

function autoTargets(sub, from) {
  const exam = examOf(sub);
  if (!exam) { toast('Link this subject to an exam first'); return false; }
  const buf = Math.max(1, +S.prefs.revisionDays || 0);
  const start = from || todayStr(), end = addDays(exam.date, -buf - 1);
  const span = Math.max(0, daysUntil(end) - daysUntil(start));
  const pend = sub.chapters.filter(c => !c.done);
  pend.forEach((c, i) => { c.target = addDays(start, Math.round(span * (i + 1) / pend.length)); });
  return true;
}

/* ---------- CBSE Class 12 preset ----------
   Dates: CBSE Class 12 date sheet for 2027, released 6 Nov 2026 (Feb 16 – Apr 9 2027, all papers 10:30 AM),
   as reported by multiple outlets. Students are told to verify on cbse.gov.in. Chapters: NCERT (rationalised). */
const CBSE_NOTE = 'CBSE 2027 date sheet (released 6 Nov 2026). Verify on cbse.gov.in';
const CBSE = [
  { subject: 'Physics', date: '2027-02-16', ch: ['Electric Charges and Fields', 'Electrostatic Potential and Capacitance', 'Current Electricity', 'Moving Charges and Magnetism', 'Magnetism and Matter', 'Electromagnetic Induction', 'Alternating Current', 'Electromagnetic Waves', 'Ray Optics and Optical Instruments', 'Wave Optics', 'Dual Nature of Radiation and Matter', 'Atoms', 'Nuclei', 'Semiconductor Electronics'] },
  { subject: 'Chemistry', date: '2027-02-27', ch: ['Solutions', 'Electrochemistry', 'Chemical Kinetics', 'The d- and f-Block Elements', 'Coordination Compounds', 'Haloalkanes and Haloarenes', 'Alcohols, Phenols and Ethers', 'Aldehydes, Ketones and Carboxylic Acids', 'Amines', 'Biomolecules'] },
  { subject: 'Mathematics', date: '2027-03-09', ch: ['Relations and Functions', 'Inverse Trigonometric Functions', 'Matrices', 'Determinants', 'Continuity and Differentiability', 'Application of Derivatives', 'Integrals', 'Application of Integrals', 'Differential Equations', 'Vector Algebra', 'Three Dimensional Geometry', 'Linear Programming', 'Probability'] },
  { subject: 'English Core', date: '2027-03-05', ch: ['Reading comprehension practice', 'Writing skills — notice, invitation, letter, article', 'Flamingo — prose', 'Flamingo — poetry', 'Vistas — supplementary reader'] },
  { subject: 'Computer Science', date: '2027-03-31', ch: ['Python revision tour', 'Functions', 'Exception handling', 'File handling', 'Data structures — stack', 'Computer networks', 'Database concepts', 'Structured Query Language (SQL)', 'Interface of Python with SQL'] },
  { subject: 'Biology', date: '2027-03-25', ch: ['Sexual Reproduction in Flowering Plants', 'Human Reproduction', 'Reproductive Health', 'Principles of Inheritance and Variation', 'Molecular Basis of Inheritance', 'Evolution', 'Human Health and Disease', 'Microbes in Human Welfare', 'Biotechnology: Principles and Processes', 'Biotechnology and its Applications', 'Organisms and Populations', 'Ecosystem', 'Biodiversity and Conservation'] },
  { subject: 'Accountancy', date: '2027-02-23', ch: [] },
  { subject: 'Psychology', date: '2027-03-02', ch: [] },
  { subject: 'Economics', date: '2027-03-16', ch: [] },
  { subject: 'Business Studies', date: '2027-04-01', ch: [] }
];
const CBSE_DEFAULT = ['Physics', 'Chemistry', 'Mathematics', 'English Core', 'Computer Science'];
// Example-only events (used solely by "Explore with sample data", always tagged Sample).
// The real preset adds NO event dates: practicals, admit cards, pre-boards and results are announced separately.
const SAMPLE_EVENTS = [
  { type: 'preboard', title: 'Example: school pre-boards begin', date: '2027-01-04' },
  { type: 'practical', title: 'Example: practical exams', date: '2027-01-15' },
  { type: 'admit', title: 'Example: admit card release', date: '2027-02-02' },
  { type: 'result', title: 'Example: result day', date: '2027-05-12' }
];

function loadPreset(withSample, only, silent) {
  const tag = withSample ? 'sample' : 'preset';
  const today = todayStr();
  const want = (only || (S.profile && S.profile.subjects && S.profile.subjects.length ? S.profile.subjects : CBSE_DEFAULT)).map(x => x.toLowerCase());
  CBSE.forEach(p => {
    if (!want.includes(p.subject.toLowerCase())) return;
    if (S.exams.some(e => e.subject.toLowerCase() === p.subject.toLowerCase() && e.date === p.date)) return;
    const exam = { id: uid(), subject: p.subject, date: p.date, time: '10:30', notes: CBSE_NOTE, tag };
    S.exams.push(exam);
    let sub = S.subjects.find(s => s.name.toLowerCase() === p.subject.toLowerCase());
    if (!sub) { sub = { id: uid(), name: p.subject, examId: exam.id, tag, chapters: [] }; S.subjects.push(sub); }
    else sub.examId = sub.examId || exam.id;
    if (!sub.chapters.length) {
      sub.chapters = p.ch.map(t => ({ id: uid(), title: t, target: '', done: false, doneAt: null }));
      autoTargets(sub, withSample ? addDays(today, -28) : today);
      if (withSample) sub.chapters.forEach(c => { if (c.target < addDays(today, -6)) { c.done = true; c.doneAt = c.target; } });
    }
  });
  if (withSample) SAMPLE_EVENTS.forEach(ev => { if (!S.events.some(e => e.title === ev.title)) S.events.push({ id: uid(), ...ev, tag }); });
  if (silent) return;
  save(withSample ? 'Sample data loaded — remove it any time from the sidebar' : 'CBSE Class 12 2027 exams loaded — add your practical/admit card dates in Calendar');
}

function clearPreset() {
  const n = S.exams.filter(e => e.tag).length + S.subjects.filter(s => s.tag).length + S.events.filter(e => e.tag).length;
  if (!n) { toast('No preset or sample data to remove'); return; }
  if (!confirm('Remove all preset/sample exams, subjects and events? Your own entries stay.')) return;
  const gone = new Set(S.exams.filter(e => e.tag).map(e => e.id));
  S.exams = S.exams.filter(e => !e.tag);
  S.subjects = S.subjects.filter(s => !s.tag).map(s => gone.has(s.examId) ? { ...s, examId: null } : s);
  S.events = S.events.filter(e => !e.tag);
  save('Preset/sample data removed');
}

/* ---------- Modal form ---------- */
let modalHandler = null;
function openForm({ title, fields, onSave, onDelete, saveLabel = 'Save' }) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = fields.map(f => {
    const id = 'f_' + f.name, req = f.required ? 'required' : '';
    let input;
    if (f.type === 'select') input = `<select id="${id}" name="${f.name}" ${req}>${f.options.map(o => `<option value="${esc(o.value)}" ${o.value === (f.value ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') input = `<textarea id="${id}" name="${f.name}" ${req} placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
    else input = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value || '')}" ${req} placeholder="${esc(f.placeholder || '')}" ${f.type === 'text' || !f.type ? 'maxlength="120"' : ''}>`;
    return `<div class="field"><label for="${id}">${esc(f.label)}</label>${input}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
  }).join('');
  $('#modal-save').textContent = saveLabel;
  const del = $('#modal-delete');
  del.hidden = !onDelete;
  del.onclick = () => { if (onDelete && onDelete() !== false) $('#modal').close(); };
  modalHandler = onSave;
  $('#modal').showModal();
  const first = $('#modal-body input, #modal-body select, #modal-body textarea'); if (first) first.focus();
}
$('#modal-form').addEventListener('submit', e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target).entries());
  for (const k in data) data[k] = String(data[k]).trim();
  // a required field containing only spaces passes the browser check but would be saved empty (and dropped on reload)
  const blankReq = $$('#modal-body [required]').find(el => !data[el.name]);
  if (blankReq) { toast(`${$(`label[for="${blankReq.id}"]`)?.textContent || 'This field'} can’t be empty`); blankReq.focus(); return; }
  if (modalHandler && modalHandler(data) === false) return;
  $('#modal').close();
});
$('#modal-cancel').onclick = () => $('#modal').close();

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }

/* ---------- CRUD actions ---------- */
const examOptions = () => [{ value: '', label: '— No exam linked —' }, ...sortedExams().map(e => ({ value: e.id, label: `${e.subject} · ${fmtShort(e.date)}` }))];

function editExam(id) {
  const e = S.exams.find(x => x.id === id) || {};
  openForm({
    title: id ? 'Edit exam' : 'Add exam',
    fields: [
      { name: 'subject', label: 'Subject', value: e.subject, required: true, placeholder: 'e.g. Physics' },
      { name: 'date', label: 'Date', type: 'date', value: e.date, required: true },
      { name: 'time', label: 'Start time', type: 'time', value: e.time || '10:30', required: true },
      { name: 'notes', label: 'Notes (optional)', value: e.notes, placeholder: 'Centre, paper code…' }
    ],
    onSave: d => {
      if (!isDay(d.date)) { toast('Pick a valid date'); return false; }
      if (!isTime(d.time)) { toast('Pick a valid time'); return false; }
      if (id) { Object.assign(e, d); save('Exam updated'); return; }
      const exam = { id: uid(), ...d };
      S.exams.push(exam);
      if (!S.subjects.some(s => s.name.toLowerCase() === d.subject.toLowerCase())) S.subjects.push({ id: uid(), name: d.subject, examId: exam.id, chapters: [] });
      else { const s = S.subjects.find(s => s.name.toLowerCase() === d.subject.toLowerCase()); if (!s.examId) s.examId = exam.id; }
      save('Exam added — subject created for chapter tracking');
    },
    onDelete: id ? () => delExam(id) : null
  });
}
function delExam(id) {
  const e = S.exams.find(x => x.id === id); if (!e || !confirm(`Delete the ${e.subject} exam?`)) return false;
  S.exams = S.exams.filter(x => x.id !== id);
  S.subjects.forEach(s => { if (s.examId === id) s.examId = null; });
  save('Exam deleted');
}

function editSubject(id) {
  const s = S.subjects.find(x => x.id === id) || {};
  openForm({
    title: id ? 'Edit subject' : 'Add subject',
    fields: [
      { name: 'name', label: 'Subject name', value: s.name, required: true },
      { name: 'examId', label: 'Linked exam', type: 'select', value: s.examId || '', options: examOptions(), hint: 'The planner uses this exam date to pace chapters.' }
    ],
    onSave: d => {
      if (id) { s.name = d.name; s.examId = d.examId || null; save('Subject updated'); }
      else { S.subjects.push({ id: uid(), name: d.name, examId: d.examId || null, chapters: [] }); save('Subject added'); }
    },
    onDelete: id ? () => { if (!confirm(`Delete ${s.name} and all its chapters?`)) return false; S.subjects = S.subjects.filter(x => x.id !== id); save('Subject deleted'); } : null
  });
}

function editChapter(subId, chId) {
  const sub = S.subjects.find(x => x.id === subId); if (!sub) return;
  const c = sub.chapters.find(x => x.id === chId);
  const fields = c
    ? [{ name: 'title', label: 'Chapter / topic', value: c.title, required: true }, { name: 'target', label: 'Target completion date', type: 'date', value: c.target }]
    : [{ name: 'title', label: 'Chapters / topics', type: 'textarea', required: true, placeholder: 'One per line — paste a whole syllabus', hint: 'Each line becomes a chapter.' },
       { name: 'target', label: 'Target date (optional)', type: 'date', hint: 'Leave empty and use “Auto-set targets” to spread them before the exam.' }];
  openForm({
    title: c ? 'Edit chapter' : `Add chapters — ${sub.name}`,
    fields,
    onSave: d => {
      const target = isDay(d.target) ? d.target : '';
      if (c) { c.title = d.title; c.target = target; save('Chapter updated'); return; }
      const lines = d.title.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 60);
      lines.forEach(t => sub.chapters.push({ id: uid(), title: t.slice(0, 120), target, done: false, doneAt: null }));
      save(`${plural(lines.length, 'chapter')} added`);
    },
    onDelete: c ? () => { sub.chapters = sub.chapters.filter(x => x.id !== chId); save('Chapter deleted'); } : null
  });
}

function editEvent(id, presetDate) {
  const e = S.events.find(x => x.id === id) || {};
  openForm({
    title: id ? 'Edit date' : 'Add important date',
    fields: [
      { name: 'type', label: 'Type', type: 'select', value: e.type || 'custom', options: Object.entries(EVENT_TYPES).map(([value, label]) => ({ value, label })) },
      { name: 'title', label: 'Title', value: e.title, required: true, placeholder: 'e.g. Chemistry practical' },
      { name: 'date', label: 'Date', type: 'date', value: e.date || presetDate, required: true },
      { name: 'time', label: 'Time (optional)', type: 'time', value: e.time || '' }
    ],
    onSave: d => {
      if (!isDay(d.date)) { toast('Pick a valid date'); return false; }
      if (d.time && !isTime(d.time)) { toast('Pick a valid time'); return false; }
      if (id) { Object.assign(e, d); save('Date updated'); }
      else { S.events.push({ id: uid(), ...d }); save('Date added'); }
    },
    onDelete: id ? () => { S.events = S.events.filter(x => x.id !== id); save('Date deleted'); } : null
  });
}

function exportICS() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const clean = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EXAMFLOW//Board Exams//EN', 'CALSCALE:GREGORIAN'];
  S.exams.forEach(e => {
    const d = e.date.replace(/-/g, ''), t = (e.time || '10:30').replace(':', '') + '00';
    L.push('BEGIN:VEVENT', `UID:${e.id}@examflow`, `DTSTAMP:${stamp}`, `DTSTART:${d}T${t}`, 'DURATION:PT3H', `SUMMARY:${clean(e.subject + ' — Board exam')}`, `DESCRIPTION:${clean(e.notes || '')}`,
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', `DESCRIPTION:${clean(e.subject + ' exam tomorrow')}`, 'END:VALARM', 'END:VEVENT');
  });
  S.events.forEach(e => {
    const d = e.date.replace(/-/g, '');
    const when = isTime(e.time) ? [`DTSTART:${d}T${e.time.replace(':', '')}00`, 'DURATION:PT1H'] : [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, '')}`];
    L.push('BEGIN:VEVENT', `UID:${e.id}@examflow`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${clean(e.title)}`, `CATEGORIES:${clean(EVENT_TYPES[e.type] || 'Custom')}`, 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  if (!S.exams.length && !S.events.length) { toast('Nothing to export yet'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([L.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'examflow.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Calendar file downloaded (.ics)');
}

/* ---------- Countdown ---------- */
function cdHTML(target, cls = 'mid') {
  return `<div class="cd ${cls}" data-cd="${target.getTime()}">${cdInner(target.getTime())}</div>`;
}
function cdInner(ms) {
  let diff = ms - Date.now();
  if (diff <= 0) return diff > -3 * 3600e3 ? '<span class="chip acc">In progress</span>' : '<span class="chip muted">Done</span>';
  const d = Math.floor(diff / DAY); diff -= d * DAY;
  const h = Math.floor(diff / 36e5); diff -= h * 36e5;
  const m = Math.floor(diff / 6e4); const s = Math.floor((diff - m * 6e4) / 1000);
  const p = n => String(n).padStart(2, '0');
  return `<b>${d}</b><small>d</small><b>${p(h)}</b><small>h</small><b>${p(m)}</b><small>m</small><b>${p(s)}</b><small>s</small>`;
}
let lastDay = todayStr();
setInterval(() => {
  if (todayStr() !== lastDay) { if (targetsDay === lastDay) targetsDay = todayStr(); lastDay = todayStr(); render(); notify(); return; }
  $$('[data-cd]').forEach(el => { el.innerHTML = cdInner(+el.dataset.cd); });
}, 1000);

/* ---------- Views ---------- */
const emptyStart = () => `<div class="empty"><h3>Start with your exam timetable</h3>
  <p>Load the CBSE Class 12 preset, explore with sample progress, or add your own exams.</p>
  <div class="actions"><button class="btn primary" data-act="preset">Load CBSE Class 12 preset</button>
  <button class="btn" data-act="sample">Explore with sample data</button><button class="btn ghost" data-act="add-exam">+ Add exam myself</button></div></div>`;
const tagChip = x => x.tag === 'sample' ? '<span class="chip warn" title="Example data — not a real schedule. Remove via Remove preset / sample data.">Sample</span>'
  : x.tag ? `<span class="chip" title="${esc(CBSE_NOTE)}">CBSE 2027</span>` : '';

function viewOverview() {
  const now = Date.now(), ex = sortedExams(), next = ex.filter(e => examAt(e) > now - 3 * 3600e3);
  const head = `<div class="head"><div><p class="eyebrow">${fmtDate(todayStr())}</p><h1>Overview</h1></div>
    <div class="actions"><button class="btn" data-act="add-exam">+ Add exam</button><a class="btn primary" href="#today">Open today’s plan →</a></div></div>`;
  if (!S.exams.length && !S.subjects.length) return head + emptyStart();

  const allCh = S.subjects.flatMap(s => s.chapters), done = allCh.filter(c => c.done).length;
  const overall = allCh.length ? Math.round(done / allCh.length * 100) : 0;
  let hero;
  if (next.length) {
    const n = next[0], same = next.filter(e => e.date === n.date).length - 1;
    hero = `<div class="card main-cd"><p class="eyebrow">Next exam ${same ? `· +${same} more same day` : ''}</p>
      <h3>${esc(n.subject)} ${tagChip(n)}</h3><div class="muted">${fmtDate(n.date)} · ${fmtTime(n.time)}</div>${cdHTML(examAt(n), 'big')}</div>`;
  } else hero = `<div class="card main-cd"><p class="eyebrow">Next exam</p><h3>${S.exams.length ? 'All exams are done 🎉' : 'No exams added yet'}</h3><p class="muted">${S.exams.length ? 'Good luck with results.' : 'Add your timetable in My Exams.'}</p></div>`;

  const w = warnings();
  const events = S.events.filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  return head + `<div class="hero">${hero}
    <div class="card"><p class="eyebrow">Overall preparation</p><div class="stat-big">${overall}<small>%</small></div>
      <div class="bar acc"><i style="width:${overall}%"></i></div><div class="muted small">${done} of ${plural(allCh.length, 'chapter')} complete</div>
      <p class="eyebrow" style="margin-top:20px">Study streak</p><div class="stat-big" style="font-size:36px">${streakNow()}<small> ${streakNow() === 1 ? 'day' : 'days'}</small></div>
      <div class="muted small">Complete at least one chapter a day to keep it going.</div></div></div>
  ${w.length ? `<section><h2>Warnings</h2><div class="warn-list">${w.map(x => `<div class="wl ${x.lvl === 'w' ? 'w' : ''}">${x.html}</div>`).join('')}</div></section>` : ''}
  <section><h2>Every exam</h2><div class="grid g3">${ex.map(e => {
    const sub = S.subjects.find(s => s.examId === e.id), st = sub ? subjectStats(sub) : null;
    return `<div class="card ${examAt(e) < now - 3 * 3600e3 ? 'past' : ''}" style="${examAt(e) < now - 3 * 3600e3 ? 'opacity:.5' : ''}"><div style="display:flex;justify-content:space-between;gap:8px"><strong>${esc(e.subject)}</strong>${tagChip(e)}</div>
      <div class="muted small">${fmtDate(e.date)} · ${fmtTime(e.time)}</div>${cdHTML(examAt(e))}
      ${st && st.total ? `<div class="bar"><i style="width:${st.pct}%"></i></div><div class="small" style="display:flex;justify-content:space-between"><span class="muted">${st.pct}% · readiness ${st.readiness}</span><span class="chip ${st.cls}">${st.status}</span></div>` : '<div class="muted small" style="margin-top:10px">No chapters tracked yet</div>'}</div>`;
  }).join('') || '<p class="muted">No exams yet.</p>'}</div></section>
  <section><h2>Upcoming dates</h2><div class="card rows">${events.map(e => `<div class="row"><span class="date-badge">${fmtShort(e.date)}</span><div class="grow"><div class="t">${esc(e.title)} ${tagChip(e)}</div><div class="muted small">${EVENT_TYPES[e.type] || 'Custom'}</div></div><span class="chip">${daysUntil(e.date) === 0 ? 'Today' : 'in ' + plural(daysUntil(e.date), 'day')}</span></div>`).join('') || '<p class="muted" style="margin:0">No upcoming dates. <a href="#calendar">Add practicals, admit card, pre-boards…</a></p>'}</div></section>`;
}

function viewToday() {
  const plan = buildPlan(), today = todayStr();
  const doneToday = S.subjects.flatMap(s => s.chapters.filter(c => c.done && c.doneAt === today).map(c => ({ s, c })));
  const totalCh = S.subjects.reduce((n, s) => n + s.chapters.length, 0);
  const pendingCh = S.subjects.reduce((n, s) => n + s.chapters.filter(c => !c.done).length, 0);
  const head = `<div class="head"><div><p class="eyebrow">${fmtDate(today)}</p><h1>Today’s plan</h1>
    <p class="sub">Generated from your exam dates, pending chapters and overdue targets. Tick a task and the plan recalculates.</p></div>
    <div class="actions"><label class="pref">Study hours today <input type="number" min="1" max="14" id="pref-hours" value="${esc(S.prefs.dailyHours)}"></label>
    <label class="pref">Revision days before exam <input type="number" min="0" max="7" id="pref-buf" value="${esc(S.prefs.revisionDays)}"></label></div></div>`;
  if (!S.exams.length && !S.subjects.length) return head + emptyStart();
  let body;
  if (!totalCh) body = `<div class="empty"><h3>No chapters yet</h3><p>Add chapters to your subjects so the planner knows what’s left.</p><div class="actions"><a class="btn primary" href="#subjects">Go to Subjects</a></div></div>`;
  else if (!plan.length) body = `<div class="empty"><h3>${pendingCh ? 'Nothing scheduled' : 'Every chapter is complete 🎉'}</h3><p>${pendingCh ? 'Remaining chapters belong to exams that have already passed.' : 'You’re in revision mode — work through past papers and sample papers.'}</p></div>`;
  else body = plan.map((t, i) => t.kind === 'revise'
    ? `<div class="task rev"><span class="n">R</span><div class="grow"><div class="t">Revise ${esc(t.sub.name)} — formulas, key diagrams, one sample paper</div><div class="why">${esc(t.reason)}</div></div></div>`
    : `<div class="task ${t.od ? 'od' : ''}"><input type="checkbox" data-done="${t.sub.id}|${t.ch.id}" aria-label="Mark ${esc(t.ch.title)} complete"><div class="grow"><div class="t">${esc(t.ch.title)}</div><div class="why"><span class="chip">${esc(t.sub.name)}</span> ${esc(t.reason)}</div></div><span class="n">${String(i + 1).padStart(2, '0')}</span></div>`).join('');

  const rows = S.subjects.map(s => ({ s, st: subjectStats(s) })).sort((a, b) => (a.st.dLeft ?? 9999) - (b.st.dLeft ?? 9999));
  return head + `<div class="grid g2" style="align-items:start">
    <section><h2>${plan.filter(t => t.kind === 'chapter').length} tasks · ~${plan.length}h</h2>${body}
      ${doneToday.length ? `<h2 style="margin-top:26px">Done today (${doneToday.length})</h2>${doneToday.map(({ s, c }) => `<div class="task" style="opacity:.6"><input type="checkbox" checked data-done="${s.id}|${c.id}"><div class="grow"><div class="t" style="text-decoration:line-through">${esc(c.title)}</div><div class="why">${esc(s.name)}</div></div></div>`).join('')}` : ''}
    </section>
    <section>${targetsWidget()}<h2>Pace by subject</h2><div class="card tablewrap"><table><thead><tr><th>Subject</th><th>Exam in</th><th>Left</th><th>Per day</th><th>Status</th></tr></thead><tbody>
      ${rows.map(({ s, st }) => `<tr><td>${esc(s.name)}</td><td class="num">${st.dLeft === null ? '—' : st.dLeft < 0 ? 'over' : st.dLeft + 'd'}</td><td class="num">${st.pending}</td><td class="num">${st.need === null ? '—' : st.need.toFixed(1)}</td><td><span class="chip ${st.cls}">${st.status}</span></td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted small" style="margin-top:12px">How it works: chapters/day = pending chapters ÷ (days to exam − revision days). Overdue chapters come first, then subjects with nearer exams. One task ≈ one study hour. Last ${esc(S.prefs.revisionDays)} day(s) before an exam become revision days.</p>
    <div class="card" style="margin-top:14px"><p class="eyebrow">Streak</p><div class="stat-big" style="font-size:36px;margin:0">${streakNow()}<small> ${streakNow() === 1 ? 'day' : 'days'}</small></div></div></section></div>`;
}

function viewExams() {
  const ex = sortedExams(), now = Date.now();
  return `<div class="head"><div><p class="eyebrow">${plural(ex.length, 'exam')}</p><h1>My Exams</h1><p class="sub">Each exam gets its own live countdown. Adding an exam creates a matching subject.</p></div>
    <div class="actions"><button class="btn" data-act="preset">Load CBSE Class 12 preset</button><button class="btn primary" data-act="add-exam">+ Add exam</button></div></div>
    ${ex.length ? `<p class="muted small"><span class="chip">CBSE 2027</span> dates come from the CBSE Class 12 date sheet released on 6 Nov 2026 (all papers 10:30 AM). Verify on cbse.gov.in. <span class="chip warn">Sample</span> items are examples only.</p>
    <div class="card rows">${ex.map(e => `<div class="row exam-row ${examAt(e) < now - 3 * 3600e3 ? 'past' : ''}">
      <span class="date-badge">${fmtShort(e.date)}<br><span class="muted">${fmtTime(e.time)}</span></span>
      <div class="grow"><div class="t">${esc(e.subject)} ${tagChip(e)}</div>${e.notes ? `<div class="muted small">${esc(e.notes)}</div>` : ''}</div>
      ${cdHTML(examAt(e))}
      <button class="icon" data-act="edit-exam" data-id="${e.id}" title="Edit">✎</button><button class="icon" data-act="del-exam" data-id="${e.id}" title="Delete">✕</button></div>`).join('')}</div>` : emptyStart()}
    <div class="actions mobile-only" style="margin-top:24px"><button class="link" data-act="clear-preset">Remove preset / sample data</button> · <button class="link danger" data-act="reset">Reset everything</button></div>`;
}

function viewSubjects() {
  const today = todayStr();
  const subs = [...S.subjects].sort((a, b) => { const ea = examOf(a), eb = examOf(b); return (ea ? ea.date : '9999').localeCompare(eb ? eb.date : '9999'); });
  return `<div class="head"><div><p class="eyebrow">${plural(subs.length, 'subject')}</p><h1>Subjects</h1><p class="sub">Chapters, target dates and completion — per subject.</p></div>
    <div class="actions"><button class="btn primary" data-act="add-subject">+ Add subject</button></div></div>
    ${subs.length ? subs.map(s => {
      const st = subjectStats(s);
      return `<div class="card subj"><div class="subj-head"><div><h3>${esc(s.name)} ${tagChip(s)}</h3>
        <div class="muted small">${st.exam ? `Exam ${fmtDate(st.exam.date)} · ${st.dLeft < 0 ? 'over' : 'in ' + plural(st.dLeft, 'day')}` : 'No exam linked'} · <span class="chip ${st.cls}">${st.status}</span>${st.total ? ` · readiness ${st.readiness}/100` : ''}</div></div>
        <div style="text-align:right"><div class="pct">${st.pct}%</div><div class="muted small">${st.done}/${st.total} done</div></div></div>
        <div class="bar"><i style="width:${st.pct}%"></i></div>
        <div class="actions" style="margin:10px 0 6px"><button class="btn sm" data-act="add-ch" data-id="${s.id}">+ Chapters</button><button class="btn sm ghost" data-act="auto" data-id="${s.id}">Auto-set targets</button><button class="btn sm ghost" data-act="edit-subject" data-id="${s.id}">Edit</button></div>
        ${s.chapters.map(c => { const od = !c.done && c.target && c.target < today; return `<div class="ch ${c.done ? 'done' : ''}">
          <input type="checkbox" ${c.done ? 'checked' : ''} data-done="${s.id}|${c.id}" aria-label="Mark ${esc(c.title)} complete">
          <span class="title">${esc(c.title)}</span>
          <span class="target ${od ? 'od' : ''}">${c.target ? (od ? 'overdue · ' : 'by ') + fmtShort(c.target) : 'no target'}</span>
          <button class="icon" data-act="edit-ch" data-id="${s.id}" data-ch="${c.id}" title="Edit">✎</button></div>`; }).join('') || '<p class="muted small">No chapters yet — add them one per line.</p>'}
      </div>`;
    }).join('') : `<div class="empty"><h3>No subjects yet</h3><p>Subjects are created automatically when you add exams, or add one here.</p><div class="actions"><button class="btn primary" data-act="add-subject">+ Add subject</button><button class="btn" data-act="preset">Load CBSE Class 12 preset</button></div></div>`}`;
}

let calCursor = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
function viewCalendar() {
  const y = calCursor.getFullYear(), m = calCursor.getMonth(), today = todayStr();
  const start = new Date(y, m, 1 - ((new Date(y, m, 1).getDay() + 6) % 7)); // Monday-first grid
  const items = {};
  const add = (d, html) => (items[d] = items[d] || []).push(html);
  S.exams.forEach(e => add(e.date, `<span class="ev exam" title="${esc(e.subject)} exam">${esc(e.subject)}</span>`));
  S.events.forEach(e => add(e.date, `<span class="ev ${esc(e.type)}" title="${esc(e.title)}">${esc(e.title)}</span>`));
  let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i); const ds = dayStr(d);
    cells += `<div class="day ${d.getMonth() !== m ? 'out' : ''} ${ds === today ? 'today' : ''}"><span class="dn">${d.getDate()}</span>${(items[ds] || []).join('')}</div>`;
  }
  const evs = [...S.events].sort((a, b) => a.date.localeCompare(b.date));
  return `<div class="head"><div><p class="eyebrow">Exams + important dates</p><h1>Calendar</h1></div>
    <div class="actions"><button class="btn" data-act="ics">Export .ics</button><button class="btn primary" data-act="add-event">+ Add date</button></div></div>
    <section><div class="cal-head"><button class="btn sm" data-act="cal-prev" aria-label="Previous month">←</button><h2>${calCursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2><button class="btn sm" data-act="cal-next" aria-label="Next month">→</button><button class="btn sm ghost" data-act="cal-today">Today</button></div>
    <div class="cal">${cells}</div></section>
    <section><h2>Important dates</h2><div class="card rows">${evs.map(e => `<div class="row" style="${daysUntil(e.date) < 0 ? 'opacity:.5' : ''}"><span class="date-badge">${fmtShort(e.date)}</span><div class="grow"><div class="t">${esc(e.title)} ${tagChip(e)}</div><div class="muted small">${EVENT_TYPES[e.type] || 'Custom'}${isTime(e.time) ? ' · ' + fmtTime(e.time) : ''} · ${daysUntil(e.date) < 0 ? 'passed' : daysUntil(e.date) === 0 ? 'today' : 'in ' + plural(daysUntil(e.date), 'day')}</div></div>
      <button class="icon" data-act="edit-event" data-id="${e.id}" title="Edit">✎</button><button class="icon" data-act="del-event" data-id="${e.id}" title="Delete">✕</button></div>`).join('') || '<p class="muted" style="margin:0">No dates yet. Add practicals, admit card release, pre-boards, result day or anything custom.</p>'}</div></section>`;
}

/* ---------- Daily Targets (complements the chapter planner) ----------
   S.todos = { 'YYYY-MM-DD': [task] } — one list per day, kept forever as history.
   S.recurring = [template] — copied into each new day's list automatically. */
let targetsDay = todayStr();
function ensureDay(day) {
  if (!S.todos[day]) S.todos[day] = [];
  if (day === todayStr()) {
    // add any recurring goal not yet on today's list (also covers goals created mid-day)
    S.recurring.forEach(r => { if (!S.todos[day].some(t => t.recurringId === r.id)) S.todos[day].push({ ...r, id: uid(), done: 0, recurringId: r.id }); });
  }
  return S.todos[day];
}
const ratio = t => Math.min(1, t.done / Math.max(1, t.target));
const dayPct = all => { const list = visible(all); return list.length ? Math.round(list.reduce((n, t) => n + ratio(t), 0) / list.length * 100) : 0; };
const subjectNames = () => ['General', ...S.subjects.map(s => s.name)];

// Suggestions: split a daily problem budget across subjects by exam urgency + pending work.
function suggestTargets() {
  const out = [], budget = 20;
  const rows = S.subjects.map(s => ({ s, st: subjectStats(s) })).filter(x => x.st.exam && x.st.dLeft >= 0);
  const w = rows.map(x => 100 / (x.st.dLeft + 1) + 15 * x.st.overdue + x.st.pending + 1);
  const sum = w.reduce((a, b) => a + b, 0);
  rows.forEach((x, i) => {
    const n = Math.max(3, Math.round(budget * w[i] / sum));
    out.push({ title: `Solve ${n} ${x.s.name} problems`, subject: x.s.name, kind: 'qty', unit: 'problems', target: n, why: `Exam in ${plural(x.st.dLeft, 'day')} · ${x.st.pending} chapters pending` });
    if (x.st.overdue) out.push({ title: `Revise ${Math.min(2, x.st.overdue)} overdue ${x.s.name} chapter${x.st.overdue > 1 ? 's' : ''}`, subject: x.s.name, kind: 'qty', unit: 'chapters', target: Math.min(2, x.st.overdue), why: `${x.st.overdue} overdue` });
  });
  const next = rows.sort((a, b) => a.st.dLeft - b.st.dLeft)[0];
  if (next && next.st.dLeft <= 21) out.push({ title: `Complete one ${next.s.name} mock test`, subject: next.s.name, kind: 'check', unit: '', target: 1, why: `Nearest exam in ${plural(next.st.dLeft, 'day')}` });
  const today = ensureDay(todayStr());
  return out.filter(s => !today.some(t => t.title === s.title));
}

function editTodo(id) {
  const list = ensureDay(targetsDay), t = list.find(x => x.id === id);
  const rec = t && t.recurringId ? S.recurring.find(r => r.id === t.recurringId) : null;
  openForm({
    title: t ? 'Edit target' : 'Add daily target',
    fields: [
      { name: 'title', label: 'Task', value: t ? t.title : '', required: true, placeholder: 'e.g. Solve Physics problems' },
      { name: 'subject', label: 'Subject', type: 'select', value: t ? t.subject : 'General', options: subjectNames().map(n => ({ value: n, label: n })) },
      { name: 'kind', label: 'Type', type: 'select', value: t ? t.kind : 'qty', options: [{ value: 'qty', label: 'Count — e.g. 20 problems' }, { value: 'check', label: 'Checkbox — done / not done' }] },
      { name: 'target', label: 'Target quantity (for counts)', type: 'number', value: t ? t.target : 20 },
      { name: 'unit', label: 'Unit (for counts)', value: t ? t.unit : 'problems', placeholder: 'problems, pages, chapters…' },
      { name: 'repeat', label: 'Repeat every day', type: 'select', value: rec ? 'yes' : 'no', options: [{ value: 'no', label: 'No — today only' }, { value: 'yes', label: 'Yes — recurring daily goal' }] }
    ],
    onSave: d => {
      const base = cleanTodo({ id: t ? t.id : uid(), title: d.title, subject: d.subject, kind: d.kind, unit: d.kind === 'check' ? '' : d.unit, target: d.kind === 'check' ? 1 : d.target, done: t ? t.done : 0, recurringId: t ? t.recurringId : null });
      if (d.repeat === 'yes') {
        if (rec) Object.assign(rec, { ...base, id: rec.id, done: 0, recurringId: null });
        else { const r = { ...base, id: uid(), done: 0, recurringId: null }; S.recurring.push(r); base.recurringId = r.id; }
      } else if (rec) { S.recurring = S.recurring.filter(r => r.id !== rec.id); base.recurringId = null; }
      base.done = Math.min(base.done, base.target);
      if (t) Object.assign(t, base); else list.push(base);
      save(t ? 'Target updated' : 'Target added');
    },
    onDelete: t ? () => {
      if (rec && confirm('Also stop repeating this goal on future days?')) S.recurring = S.recurring.filter(r => r.id !== rec.id);
      if (t.recurringId && S.recurring.some(r => r.id === t.recurringId)) t.deleted = true; // skip today, keep goal
      else S.todos[targetsDay] = list.filter(x => x.id !== id);
      save('Target deleted');
    } : null
  });
}
function setQty(id, v) {
  const t = ensureDay(targetsDay).find(x => x.id === id); if (!t) return;
  t.done = clamp(Math.round(+v || 0), 0, t.target);
  save(t.done === t.target ? `✓ ${t.title}` : null);
}

function todoRow(t, compact) {
  const pct = Math.round(ratio(t) * 100), full = t.done >= t.target;
  const ctrl = t.kind === 'check'
    ? `<input type="checkbox" ${full ? 'checked' : ''} data-todo-check="${t.id}" aria-label="Mark ${esc(t.title)} complete">`
    : `<div class="qty"><button class="icon" data-act="todo-dec" data-id="${t.id}" aria-label="Decrease">−</button><input type="number" min="0" max="${t.target}" value="${t.done}" data-todo-qty="${t.id}" aria-label="Completed quantity"><span class="muted">/ ${t.target}</span><button class="icon" data-act="todo-inc" data-id="${t.id}" aria-label="Increase">+</button></div>`;
  return `<div class="todo ${full ? 'full' : ''}">${ctrl}<div class="grow"><div class="t">${esc(t.title)}</div>
    <div class="why"><span class="chip">${esc(t.subject)}</span> ${t.kind === 'qty' ? `${t.done}/${t.target} ${esc(t.unit)}` : full ? 'Done' : 'Not done'}${t.recurringId ? ' · <span class="chip muted">daily</span>' : ''}</div>
    <div class="bar"><i style="width:${pct}%"></i></div></div>
    ${compact ? '' : `${t.kind === 'qty' && !full ? `<button class="btn sm ghost" data-act="todo-full" data-id="${t.id}">Complete</button>` : ''}<button class="icon" data-act="todo-edit" data-id="${t.id}" title="Edit">✎</button>`}</div>`;
}

function targetsWidget() {
  targetsDay = todayStr();
  const list = visible(ensureDay(targetsDay)), pct = dayPct(list);
  const units = {};
  list.filter(t => t.kind === 'qty').forEach(t => { const u = t.unit || 'items'; units[u] = units[u] || [0, 0]; units[u][0] += t.done; units[u][1] += t.target; });
  return `<section><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><h2>Daily targets · ${pct}%</h2><a class="link" href="#targets">Manage →</a></div>
    <div class="bar acc"><i style="width:${pct}%"></i></div>
    ${list.length ? `<div class="muted small" style="margin-bottom:8px">${Object.entries(units).map(([u, [d, t]]) => `Total: ${d}/${t} ${esc(u)}`).join(' · ') || ''}</div>${list.map(t => todoRow(t, true)).join('')}`
      : `<p class="muted small">No targets yet. <a href="#targets">Add one or use suggestions →</a></p>`}</section>`;
}

function viewTargets() {
  const day = targetsDay, isToday = day === todayStr(), list = visible(ensureDay(day)), pct = dayPct(list);
  const sugg = isToday ? suggestTargets() : [];
  const hist = Array.from({ length: 7 }, (_, i) => addDays(todayStr(), i - 6)).map(d => ({ d, l: S.todos[d] || [] }));
  return `<div class="head"><div><p class="eyebrow">${fmtDate(day)}${isToday ? ' · today' : ' · history'}</p><h1>Daily Targets</h1><p class="sub">Measurable goals for the day — problems, pages, mock tests. Works alongside the chapter plan.</p></div>
    <div class="actions"><button class="btn sm" data-act="t-prev" aria-label="Previous day">←</button>${isToday ? '' : '<button class="btn sm ghost" data-act="t-today">Today</button>'}<button class="btn sm" data-act="t-next" aria-label="Next day" ${isToday ? 'disabled' : ''}>→</button><button class="btn primary" data-act="todo-add">+ Add target</button></div></div>
    <div class="grid g2" style="align-items:start"><section>
      <div class="card" style="margin-bottom:14px"><p class="eyebrow">Daily completion</p><div class="stat-big">${pct}<small>%</small></div><div class="bar acc"><i style="width:${pct}%"></i></div><div class="muted small">${list.filter(t => t.done >= t.target).length} of ${plural(list.length, 'target')} complete</div></div>
      ${list.length ? list.map(t => todoRow(t)).join('') : `<div class="empty"><h3>No targets for this day</h3><p>${isToday ? 'Add your own or use a suggestion.' : 'Nothing was recorded.'}</p></div>`}
    </section><section>
      ${isToday ? `<h2>Suggested for today</h2><div class="card rows">${sugg.length ? sugg.map((s, i) => `<div class="row"><div class="grow"><div class="t">${esc(s.title)}</div><div class="muted small">${esc(s.why)}</div></div><button class="btn sm" data-act="sugg-add" data-i="${i}">Add</button></div>`).join('') + `<div class="row"><span class="grow"></span><button class="btn sm primary" data-act="sugg-all">Add all</button></div>` : '<p class="muted" style="margin:0">Add exams and chapters to get suggestions, or you already added them all.</p>'}</div>
      <p class="muted small" style="margin-top:8px">Suggestions split 20 problems/day across subjects, weighted by exam nearness, overdue chapters and pending chapters.</p>` : ''}
      <h2 style="margin-top:20px">Last 7 days</h2><div class="card"><div class="hist">${hist.map(h => { const p = dayPct(h.l); return `<button class="hday ${h.d === day ? 'on' : ''}" data-act="t-go" data-d="${h.d}" title="${fmtDate(h.d)}"><span class="hb"><i style="height:${visible(h.l).length ? Math.max(4, p) : 0}%"></i></span><span>${parseDay(h.d).toLocaleDateString('en-IN', { weekday: 'narrow' })}</span><span class="muted">${visible(h.l).length ? p + '%' : '–'}</span></button>`; }).join('')}</div></div>
      <h2 style="margin-top:20px">Recurring daily goals</h2><div class="card rows">${S.recurring.length ? S.recurring.map(r => `<div class="row"><div class="grow"><div class="t">${esc(r.title)}</div><div class="muted small">${esc(r.subject)} · ${r.kind === 'qty' ? `${r.target} ${esc(r.unit)} every day` : 'every day'}</div></div><button class="icon" data-act="rec-del" data-id="${r.id}" title="Stop repeating">✕</button></div>`).join('') : '<p class="muted" style="margin:0">None yet. Set “Repeat every day” when adding a target.</p>'}</div>
    </section></div>`;
}

/* ---------- Profile, landing, onboarding ---------- */
const BOARDS = ['CBSE', 'CISCE (ISC)', 'State board', 'IB', 'Other'];
const SUBJECT_CHOICES = ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'English Core', 'Computer Science', 'Accountancy', 'Economics', 'Business Studies', 'Physical Education'];
const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const avatarHTML = (p, size = 36) => `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${size * .4}px;background:${esc(p?.color || '#e0793a')}">${esc(p?.emoji || initials(p?.name))}</span>`;

function viewHome() {
  const preview = `<div class="pv"><div class="pv-bar"><i></i><i></i><i></i><span>examflow · Today</span></div><div class="pv-body">
    <div class="pv-card big"><p class="eyebrow">Next exam</p><div class="pv-h">Physics</div><div class="cd" style="font-size:34px;margin-top:10px"><b style="color:var(--acc)">77</b><small>d</small><b style="color:var(--acc)">20</b><small>h</small><b style="color:var(--acc)">14</b><small>m</small></div></div>
    <div class="pv-card"><p class="eyebrow">Today’s plan</p>${['Electrochemistry · overdue', 'Matrices · exam in 94 days', 'Moving Charges · 0.2 ch/day'].map((t, i) => `<div class="pv-row"><span class="pv-ck ${i === 0 ? 'on' : ''}"></span>${t}</div>`).join('')}</div>
    <div class="pv-card"><p class="eyebrow">Daily targets · 60%</p>${[['Physics problems', 8, 10], ['Chemistry problems', 3, 5], ['Maths problems', 1, 5]].map(([t, d, n]) => `<div class="pv-row" style="display:block">${t} <span class="muted">${d}/${n}</span><div class="bar" style="margin:6px 0 0;height:4px"><i style="width:${d / n * 100}%"></i></div></div>`).join('')}</div>
  </div><p class="pv-note">Product preview with example data</p></div>`;
  const feat = (n, h, p) => `<div class="feat"><span class="feat-n">${n}</span><h3>${h}</h3><p>${p}</p></div>`;
  return `<div class="landing">
  <header class="lp-nav"><div class="logo">EXAM<span>FLOW</span></div><div class="actions"><a class="btn ghost" href="#signin">Sign in</a><a class="btn primary" href="#onboard">Get started</a></div></header>
  <section class="lp-hero"><div><p class="eyebrow">For Class 11–12 board students</p>
    <h1>Your exams.<br>Your plan.<br><em>Your progress.</em></h1>
    <p class="lp-lede">EXAMFLOW keeps your board timetable, syllabus and daily work in one place. It counts down to every paper, tracks every chapter, and tells you exactly what to study today.</p>
    <div class="actions"><a class="btn primary lg" href="#onboard">Get started — it’s free</a><a class="btn lg" href="#signin">Sign in</a></div>
    <p class="muted small">No ads. Your study data stays on your device.</p></div>${preview}</section>
  <section class="lp-feats">
    ${feat('01', 'Exam tracking', 'Add papers or load the CBSE Class 12 preset. Every exam gets a live countdown, and you are warned about back-to-back and same-day papers.')}
    ${feat('02', 'Preparation planning', 'Chapters by subject, with target dates, completion percentages and readiness scores. Overdue chapters are never hidden.')}
    ${feat('03', 'A plan for today', 'A transparent rule-based planner weighs exam nearness, pending chapters and overdue targets, then rebuilds the moment you tick something off.')}
    ${feat('04', 'Daily targets', 'Measurable goals like “20 Physics problems”, recurring daily goals and a 7-day history, so effort is visible, not guessed.')}
  </section>
  <section class="lp-social"><div><p class="eyebrow">No black box</p><h2>How today’s plan is decided</h2>
    <p class="lp-lede">The planner follows simple rules you can check. For each subject it works out how many chapters per day you need before the exam, leaving revision days at the end. Overdue chapters come first, then subjects with nearer exams. Tick a chapter and it recalculates straight away.</p>
    <p class="muted small">Handles subjects with no chapters, exams that have passed, finished syllabuses and multiple exams on the same day.</p></div>
    <div class="card lp-board"><p class="eyebrow">Priority order</p>${[['Overdue chapters', 'oldest first'], ['Chapters due today', 'target date = today'], ['Each subject’s daily quota', 'pending ÷ days left'], ['Revision', 'last 2 days before an exam']].map(([t, p], i) => `<div class="row"><span class="feat-n">0${i + 1}</span><span class="grow">${t}</span><span class="muted small">${p}</span></div>`).join('')}</div></section>
  <section class="lp-cta"><h2>Board exams are a timeline. Start planning it.</h2><a class="btn primary lg" href="#onboard">Create your plan</a></section>
  <footer class="lp-foot"><div class="logo" style="font-size:18px">EXAM<span>FLOW</span></div><span class="muted small">Built for NYPO 2026 · Senior Track. CBSE 2027 preset dates are from the date sheet released on 6 Nov 2026. Always verify on cbse.gov.in.</span><a class="link" href="https://github.com/ArchAddict/nypo-2026-project">Source on GitHub</a></footer></div>`;
}

function viewSignin() {
  return `<div class="landing"><header class="lp-nav"><a class="logo" href="#home" style="text-decoration:none">EXAM<span>FLOW</span></a></header>
  <div class="card onb"><p class="eyebrow">Sign in</p><h2>No account needed</h2>
  <p class="muted">EXAMFLOW is a personal planner. Everything you create is saved in this browser, so there's no password, and it works offline.</p>
  <div class="actions" style="margin-top:18px">${S.profile ? '<a class="btn primary" href="#overview">Continue on this device</a>' : '<a class="btn primary" href="#onboard">Set up on this device</a>'}<a class="btn ghost" href="#home">Back</a></div></div></div>`;
}

let onb = null;
function startOnb() {
  const p = S.profile || {};
  onb = { step: 0, name: p.name || '', username: p.username || '', board: p.board || 'CBSE', cls: p.cls || '12', year: p.year || '2027', subjects: p.subjects || ['Physics', 'Chemistry', 'Mathematics', 'English Core'], goal: p.goal ?? 20, emoji: p.emoji || '', color: p.color || '#e0793a', preset: !p.onboarded, editing: !!p.onboarded };
}
function viewOnboard() {
  if (!onb) startOnb();
  const o = onb, steps = ['You', 'Board', 'Subjects', 'Goals'];
  const dots = `<div class="onb-steps">${steps.map((s, i) => `<span class="${i === o.step ? 'on' : i < o.step ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>`;
  let body = '';
  if (o.step === 0) body = `<h2>What should we call you?</h2>
    <div class="field"><label for="o-name">Display name</label><input id="o-name" type="text" maxlength="40" value="${esc(o.name)}" placeholder="e.g. Aanya Sharma"></div>
`;
  else if (o.step === 1) body = `<h2>Your board and class</h2>
    <div class="field"><label for="o-board">Board</label><select id="o-board">${BOARDS.map(b => `<option ${b === o.board ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
    <div class="grid g2"><div class="field"><label for="o-cls">Class</label><select id="o-cls">${['11', '12'].map(c => `<option ${c === o.cls ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="field"><label for="o-year">Exam year</label><select id="o-year">${['2026', '2027', '2028'].map(y => `<option ${y === o.year ? 'selected' : ''}>${y}</option>`).join('')}</select></div></div>`;
  else if (o.step === 2) body = `<h2>Which subjects are you taking?</h2><div class="pick">${SUBJECT_CHOICES.map(s => `<label class="pill ${o.subjects.includes(s) ? 'on' : ''}"><input type="checkbox" data-onb-sub="${esc(s)}" ${o.subjects.includes(s) ? 'checked' : ''}>${esc(s)}</label>`).join('')}</div>
    <div class="field" style="margin-top:14px"><label for="o-custom">Other subjects (comma-separated, optional)</label><input id="o-custom" type="text" maxlength="120" placeholder="e.g. Psychology, Hindi Core"></div>
    ${o.editing ? '' : `<label class="pref" style="margin-top:6px"><input type="checkbox" id="o-preset" ${o.preset ? 'checked' : ''}> Add CBSE Class 12 2027 exam dates (from the date sheet released 6 Nov 2026) and NCERT chapters for matching subjects</label>`}`;
  else body = `<h2>Daily goal and avatar</h2>
    <div class="field"><label for="o-goal">Daily problem-solving goal</label><input id="o-goal" type="number" min="0" max="300" value="${esc(o.goal)}"><span class="hint">Becomes a recurring daily target. Set 0 to skip.</span></div>
    <div class="field"><label>Avatar (optional)</label><div class="pick">${['', '📘', '⚛️', '🧪', '📐', '🧠', '🚀', '🌱'].map(e => `<button type="button" class="pill ${o.emoji === e ? 'on' : ''}" data-onb-emoji="${e}">${e || initials(o.name) || 'Aa'}</button>`).join('')}</div>
    <div class="pick" style="margin-top:8px">${['#e0793a', '#b5cc5a', '#8fb7c9', '#c9a38f', '#e3b341'].map(c => `<button type="button" class="swatch ${o.color === c ? 'on' : ''}" style="background:${c}" data-onb-color="${c}" aria-label="Colour ${c}"></button>`).join('')}</div></div>
    <div class="row" style="border:0">${avatarHTML({ name: o.name, emoji: o.emoji, color: o.color }, 44)}<div><div class="t">${esc(o.name || 'You')}</div><div class="muted small">${esc(o.board)} · Class ${esc(o.cls)} · ${esc(o.year)}</div></div></div>`;
  return `<div class="landing"><header class="lp-nav"><a class="logo" href="#home" style="text-decoration:none">EXAM<span>FLOW</span></a>${o.editing ? '<a class="btn ghost" href="#profile">Cancel</a>' : ''}</header>
    <div class="card onb">${dots}${body}<p class="onb-err" id="onb-err"></p>
    <div class="modal-actions">${o.step ? '<button class="btn ghost" data-act="onb-back">Back</button>' : ''}<span class="grow"></span>${o.step >= 2 ? '<button class="btn ghost" data-act="onb-skip">Skip</button>' : ''}<button class="btn primary" data-act="onb-next">${o.step === 3 ? (o.editing ? 'Save profile' : 'Finish setup') : 'Continue'}</button></div></div></div>`;
}
function onbCollect() {
  const o = onb, v = id => { const el = $('#' + id); return el ? el.value.trim() : null; };
  if (o.step === 0) { o.name = v('o-name'); }
  if (o.step === 1) { o.board = v('o-board'); o.cls = v('o-cls'); o.year = v('o-year'); }
  if (o.step === 2) { const c = (v('o-custom') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8); c.forEach(s => { if (!o.subjects.includes(s)) o.subjects.push(s.slice(0, 40)); }); const pr = $('#o-preset'); if (pr) o.preset = pr.checked; }
  if (o.step === 3) { const g = v('o-goal'); o.goal = clamp(Math.round(+g || 0), 0, 300); }
}
function onbNext(skip) {
  if (!skip) onbCollect();
  const o = onb;
  if (o.step === 0) {
    if (o.name.length < 2) return onbErr('Enter a display name (at least 2 characters).');
  }
  if (o.step < 3) { o.step++; render(); return; }
  finishOnb();
}
function onbErr(m) { const e = $('#onb-err'); if (e) e.textContent = m; }
function finishOnb() {
  const o = onb, first = !o.editing;
  S.profile = { name: o.name, username: o.username, board: o.board, cls: o.cls, year: o.year, subjects: o.subjects, goal: o.goal, emoji: o.emoji, color: o.color, onboarded: true, createdAt: S.profile?.createdAt || todayStr() };
  o.subjects.forEach(name => { if (!S.subjects.some(s => s.name.toLowerCase() === name.toLowerCase())) S.subjects.push({ id: uid(), name, examId: null, chapters: [] }); });
  if (first && o.preset) loadPreset(false, o.subjects, true);
  // daily goal -> recurring target
  const goalRec = S.recurring.find(r => r.goal);
  if (o.goal > 0) { if (goalRec) Object.assign(goalRec, { target: o.goal, title: `Solve ${o.goal} problems` }); else S.recurring.push({ ...cleanTodo({ id: uid(), title: `Solve ${o.goal} problems`, subject: 'General', kind: 'qty', unit: 'problems', target: o.goal }), goal: true }); }
  else if (goalRec) S.recurring = S.recurring.filter(r => r !== goalRec);
  onb = null;
  location.hash = '#overview';
  save(first ? `Welcome, ${S.profile.name.split(' ')[0]}! Your plan is ready.` : 'Profile saved');
}

/* ---------- Browser reminders (opt-in; shown once a day while the app is open) ---------- */
function reminderCard() {
  if (!('Notification' in window)) return '<p class="muted small" style="margin:0">This browser does not support notifications. Use the .ics export for calendar reminders instead.</p>';
  const p = Notification.permission, on = p === 'granted' && S.prefs.reminders;
  return `<p class="muted small" style="margin-top:0">Once a day, when you open EXAMFLOW, get a notification for exams today or tomorrow, overdue chapters and the size of today’s plan.</p>
    ${p === 'denied' ? '<p class="small" style="color:var(--bad)">Notifications are blocked for this site. Allow them in your browser’s site settings.</p>'
      : on ? '<div class="actions"><span class="chip good">On</span><button class="btn sm ghost" data-act="rem-test">Send one now</button><button class="btn sm ghost" data-act="rem-off">Turn off</button></div>'
      : '<button class="btn sm primary" data-act="rem-on">Enable reminders</button>'}`;
}
function reminderText() {
  const msgs = [];
  S.exams.forEach(e => { const d = daysUntil(e.date); if (d === 0) msgs.push(`${e.subject} exam today at ${fmtTime(e.time)}`); else if (d === 1) msgs.push(`${e.subject} exam tomorrow at ${fmtTime(e.time)}`); });
  const od = S.subjects.reduce((n, s) => n + subjectStats(s).overdue, 0); if (od) msgs.push(`${plural(od, 'overdue chapter')}`);
  const n = buildPlan().filter(x => x.kind === 'chapter').length; if (n) msgs.push(`${plural(n, 'chapter')} in today’s plan`);
  return msgs.join(' · ') || 'Open EXAMFLOW to see today’s plan.';
}
function notify(force) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !S.prefs.reminders) return;
  const t = todayStr(); if (!force && S.prefs.lastReminder === t) return;
  S.prefs.lastReminder = t; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
  try { new Notification('EXAMFLOW — today', { body: reminderText() }); } catch (e) { toast(reminderText()); }
}

/* ---------- Points (computed from completed work; no counters, no duplicates) ----------
   Points are derived from the saved state each time, so re-submitting or toggling can never
   double-count. Partial counts earn nothing: only completed tasks score. */
function pointsLedger() {
  const L = [];
  S.subjects.forEach(s => s.chapters.forEach(c => { if (c.done && c.doneAt) L.push({ day: c.doneAt, pts: 20, what: `Chapter: ${c.title}` }); }));
  Object.entries(S.todos).forEach(([day, list]) => {
    let probs = 0;
    visible(list).forEach(t => {
      if (t.done < t.target) return;
      const mock = /mock/i.test(t.title);
      L.push({ day, pts: mock ? 30 : 10, what: `${mock ? 'Mock test' : 'Task'}: ${t.title}` });
      if (t.kind === 'qty' && /problem|question/i.test(t.unit)) { probs += t.target; const b = Math.floor(t.target / 10) * 10; if (b) L.push({ day, pts: b, what: `${t.target} problems solved` }); }
    });
    const goal = +(S.profile?.goal || 0);
    if (goal && probs >= goal) L.push({ day, pts: 25, what: 'Daily problem goal reached' });
  });
  return L;
}
function pointsSummary() {
  const L = pointsLedger(), t = todayStr(), wk = addDays(t, -6);
  const sum = f => L.filter(f).reduce((n, x) => n + x.pts, 0);
  return { day: sum(x => x.day === t), week: sum(x => x.day >= wk && x.day <= t), all: sum(() => true), recent: L.filter(x => x.day >= wk).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 12) };
}

function viewProfile() {
  const p = S.profile || {}, pts = pointsSummary();
  return `<div class="head"><div><p class="eyebrow">Account</p><h1>Profile</h1></div><div class="actions"><button class="btn" data-act="onb-edit">Edit profile</button></div></div>
  <div class="grid g2" style="align-items:start"><section>
    <div class="card"><div class="row" style="border:0;padding-top:0">${avatarHTML(p, 56)}<div class="grow"><div class="t" style="font-size:20px">${esc(p.name || 'Student')}</div><div class="muted">${esc(p.board || '')} Class ${esc(p.cls || '')} · ${esc(p.year || '')}</div></div></div>
    <div class="muted small">Subjects: ${esc((p.subjects || []).join(', ') || '—')} · Daily goal: ${esc(p.goal || 0)} problems</div></div>
    <h2 style="margin-top:24px">Your points</h2><div class="grid" style="grid-template-columns:repeat(3,1fr)">${[['Today', pts.day], ['This week', pts.week], ['All time', pts.all]].map(([l, v]) => `<div class="card"><p class="eyebrow">${l}</p><div class="stat-big" style="font-size:38px;margin:0">${v}</div></div>`).join('')}</div>
    <div class="card rows" style="margin-top:14px">${pts.recent.map(x => `<div class="row"><span class="date-badge">${fmtShort(x.day)}</span><span class="grow small">${esc(x.what)}</span><span class="chip acc">+${x.pts}</span></div>`).join('') || '<p class="muted" style="margin:0">Complete a chapter or a daily target to earn points.</p>'}</div>
    <p class="muted small">Points come only from completed work: chapter +20, finished task +10, every 10 problems in a finished task +10, daily goal +25, mock test +30. They are recalculated from your data, so nothing counts twice.</p>
  </section><section>
    <div class="card"><p class="eyebrow">Reminders</p>${reminderCard()}</div>
    <div class="card" style="margin-top:14px"><p class="eyebrow">Calendar</p><p class="muted small" style="margin-top:0">Export all exams and important dates as an .ics file for Google Calendar, Apple Calendar or Outlook. Exams include a reminder the day before.</p><button class="btn sm" data-act="ics">Export .ics</button></div>
    <div class="card" style="margin-top:14px"><p class="eyebrow">Your data</p><p class="muted small" style="margin-top:0">Stored only in this browser. Nothing is uploaded.</p><div class="actions"><button class="btn sm ghost" data-act="clear-preset">Remove preset / sample data</button><button class="btn sm ghost danger" data-act="reset">Reset everything</button></div></div>
  </section></div>`;
}

/* ---------- Assistant (rule-based commands — NOT AI) ----------
   Parses a small set of command patterns, answers from the student's real data, and turns change
   requests into a preview that is applied only after the student confirms. Changes go through the same
   state + save() used everywhere else, so they persist like any other edit. */
const AS = { log: [], pending: null, clarify: null, draft: '' };
const SUGGEST = ['What should I study today?', 'How many days until my next exam?', 'Help me organize my remaining chapters.', 'Create a study plan for tomorrow.'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('a an the my me i to on at for by of in as is it its this that please can you could would will be and with move moved reschedule shift postpone push change set mark marked complete completed finish finished done with have has add create schedule put new date day target targets task tasks chapter chapters from up so'.split(' '));
const ALIAS = { maths: 'mathematics', math: 'mathematics', chem: 'chemistry', phy: 'physics', phys: 'physics', bio: 'biology', cs: 'computer science', computer: 'computer science', english: 'english core', eco: 'economics', bst: 'business studies', accounts: 'accountancy' };
const sigWords = s => norm(s).split(' ').filter(w => w && !STOP.has(w));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// Extract a date and/or time from free text. Returns { date, time, rest, bad } — bad = a date-like phrase that is invalid.
function parseWhen(text) {
  let t = ' ' + text.toLowerCase().replace(/,/g, ' ') + ' ', date = null, time = null, bad = null;
  const today = todayStr(), take = (re, fn) => { const m = t.match(re); if (m && date === null) { const r = fn(m); if (r === false) bad = m[0].trim(); else date = r; t = t.replace(m[0], ' '); } };
  const ymd = (y, m, d) => { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return isDay(s) ? s : false; };
  const noYear = (m, d) => { const y = parseDay(today).getFullYear(); const s = ymd(y, m, d); if (!s) return false; return s < today ? ymd(y + 1, m, d) : s; };
  take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, m => ymd(+m[1], +m[2], +m[3]));
  take(/\b(?:on |by |to |for )?(?:the )?day after tomorrow\b/, () => addDays(today, 2));
  take(/\b(?:on |by |to |for )?tomorrow\b/, () => addDays(today, 1));
  take(/\b(?:on |by |to |for )?today\b/, () => today);
  take(/\b(?:on |by |to |for )?in (\d{1,3}) days?\b/, m => addDays(today, +m[1]));
  take(/\b(?:on |by |to |for )?(?:next |this |coming )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|rsday|urday)?\b/, m => { const want = WD.indexOf(m[1].slice(0, 3)); const cur = parseDay(today).getDay(); return addDays(today, ((want - cur + 7) % 7) || 7); });
  take(/\b(?:on |by |to |for )?(?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: of)? (jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?: (\d{4}))?\b/, m => m[3] ? ymd(+m[3], MON.indexOf(m[2].slice(0, 3)) + 1, +m[1]) : noYear(MON.indexOf(m[2].slice(0, 3)) + 1, +m[1]));
  take(/\b(?:on |by |to |for )?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?\b/, m => m[3] ? ymd(+m[3], MON.indexOf(m[1].slice(0, 3)) + 1, +m[2]) : noYear(MON.indexOf(m[1].slice(0, 3)) + 1, +m[2]));
  let m = t.match(/\b(?:at )?(\d{1,2})(?::(\d{2}))? ?(am|pm|a\.m\.|p\.m\.)/);
  if (m) { let h = +m[1]; const mi = +(m[2] || 0); const pm = m[3][0] === 'p'; if (h >= 1 && h <= 12 && mi < 60) { h = h % 12 + (pm ? 12 : 0); time = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`; } else bad = m[0].trim(); t = t.replace(m[0], ' '); }
  else if ((m = t.match(/\bat (\d{1,2}):(\d{2})\b/))) { const s = `${m[1].padStart(2, '0')}:${m[2]}`; if (isTime(s)) time = s; else bad = m[0].trim(); t = t.replace(m[0], ' '); }
  else if ((m = t.match(/\b(?:at )?noon\b/))) { time = '12:00'; t = t.replace(m[0], ' '); }
  return { date, time, bad, rest: t.replace(/\s+/g, ' ').trim() };
}

function findSubject(text) {
  const words = ' ' + norm(text) + ' ';
  const byName = S.subjects.filter(s => words.includes(' ' + norm(s.name) + ' ') || words.includes(' ' + norm(s.name).split(' ')[0] + ' '));
  if (byName.length) return byName.sort((a, b) => b.name.length - a.name.length)[0];
  for (const [k, v] of Object.entries(ALIAS)) if (words.includes(' ' + k + ' ')) { const s = S.subjects.find(x => norm(x.name) === v); if (s) return s; }
  return null;
}
// Score items by how many of their significant title words appear in the phrase. Returns best matches (ties = ambiguous).
function matchItems(phrase, items, titleOf) {
  const pw = new Set(sigWords(phrase)); if (!pw.size) return [];
  const np = ' ' + norm(phrase) + ' ';
  const subjWords = new Set([...S.subjects.flatMap(s => norm(s.name).split(' ')), ...Object.keys(ALIAS)]);
  const core = [...pw].filter(w => !subjWords.has(w)); // phrase words that aren't just a subject name
  const scored = items.map(it => {
    const tw = sigWords(titleOf(it)); if (!tw.length) return { it, s: 0, hit: 0 };
    const tws = new Set(tw), hit = tw.filter(w => pw.has(w)).length;
    let s = hit / tw.length;
    if (core.length && core.every(w => tws.has(w))) s = Math.max(s, 0.6 + core.length / 100); // every distinctive word is in the title
    if (np.includes(' ' + norm(titleOf(it)) + ' ')) s += 1;
    return { it, s, hit };
  }).filter(x => x.s >= 0.6 && x.hit > 0);
  if (!scored.length) return [];
  const top = Math.max(...scored.map(x => x.s));
  return scored.filter(x => x.s === top).map(x => x.it);
}
const allChapters = () => S.subjects.flatMap(s => s.chapters.map(c => ({ s, c })));

/* Reply helpers */
const say = (html, extra = {}) => AS.log.push({ who: 'bot', html, ...extra });
function propose(title, rows, run, opts = {}) {
  const card = { who: 'action', title, rows, run, status: 'pending', danger: !!opts.danger };
  AS.log.push(card); AS.pending = card; AS.clarify = null;
}
function clarify(question, options, onPick) {
  AS.clarify = { options, onPick };
  say(`${question}<ol class="as-opts">${options.map(o => `<li>${esc(o.label)}</li>`).join('')}</ol><span class="muted small">Reply with a number, or rephrase.</span>`);
}
function resolvePending(ok) {
  const p = AS.pending; if (!p || p.status !== 'pending') return;
  AS.pending = null;
  if (!ok) { p.status = 'cancelled'; say('Cancelled. Nothing was changed.'); render(); return; }
  try { const msg = p.run(); p.status = 'done'; say(`<span class="ok">✓ Done.</span> ${esc(msg)}`); }
  catch (err) { p.status = 'failed'; say(`<span class="err">✗ That change failed:</span> ${esc(err.message)}. Nothing else was modified.`); console.error(err); }
  render();
}

/* Intents */
function answerToday() {
  const plan = buildPlan();
  if (!S.exams.length && !S.subjects.length) return say('You have no exams or subjects yet. Add your exams in <a href="#exams">My Exams</a> first.');
  if (!plan.length) return say(S.subjects.some(s => s.chapters.some(c => !c.done)) ? 'Nothing is scheduled. Your remaining chapters belong to exams that have already passed.' : 'Every chapter is complete. Spend today on revision and past papers.');
  say(`Today’s plan (${plan.length} × ~1 hour), from your exam dates and chapter targets:<ol class="as-opts">${plan.map(t => `<li>${t.kind === 'revise' ? `<b>Revise ${esc(t.sub.name)}</b>` : `<b>${esc(t.ch.title)}</b> · ${esc(t.sub.name)}`}<br><span class="muted small">${esc(t.reason)}</span></li>`).join('')}</ol><a href="#today">Open Today</a> to tick them off.`);
}
function answerTomorrow() {
  const slots = clamp(Math.round(+S.prefs.dailyHours || 6), 1, 14);
  const saved = S.prefs.dailyHours; S.prefs.dailyHours = slots * 2;
  const two = buildPlan(); S.prefs.dailyHours = saved;
  const todayIds = new Set(buildPlan().map(t => t.ch ? t.ch.id : 'r' + t.sub.id));
  const next = two.filter(t => !todayIds.has(t.ch ? t.ch.id : 'r' + t.sub.id)).slice(0, slots);
  if (!next.length) return say('There is nothing left to schedule for tomorrow after today’s plan. You’re in revision mode.');
  say(`If you finish today’s plan, tomorrow (${fmtDate(addDays(todayStr(), 1))}) would look like this:<ol class="as-opts">${next.map(t => `<li>${t.kind === 'revise' ? `<b>Revise ${esc(t.sub.name)}</b>` : `<b>${esc(t.ch.title)}</b> · ${esc(t.sub.name)}`}</li>`).join('')}</ol><span class="muted small">This is a projection: the real plan is recalculated tomorrow from what you actually complete.</span>`);
}
function answerDays(text) {
  const sub = findSubject(text), up = sortedExams().filter(e => daysUntil(e.date) >= 0);
  if (!S.exams.length) return say('You haven’t added any exams yet. Add them in <a href="#exams">My Exams</a>.');
  if (sub) {
    const e = examOf(sub); if (!e) return say(`${esc(sub.name)} isn’t linked to an exam yet.`);
    const d = daysUntil(e.date); return say(d < 0 ? `Your ${esc(sub.name)} exam was on ${fmtDate(e.date)}.` : `<b>${plural(d, 'day')}</b> until ${esc(e.subject)} on ${fmtDate(e.date)} at ${fmtTime(e.time)}.`);
  }
  if (!up.length) return say('All your exams have passed.');
  const n = up[0], d = daysUntil(n.date), same = up.filter(e => e.date === n.date).length - 1;
  say(`Your next exam is <b>${esc(n.subject)}</b> on ${fmtDate(n.date)} at ${fmtTime(n.time)}: <b>${plural(d, 'day')}</b> away${same ? ` (plus ${same} more that day)` : ''}.${up.length > 1 ? `<br><span class="muted small">After that: ${up.slice(1, 4).map(e => `${esc(e.subject)} in ${daysUntil(e.date)}d`).join(' · ')}</span>` : ''}`);
}
function answerPending(text) {
  const sub = findSubject(text);
  const list = (sub ? [sub] : S.subjects).map(s => ({ s, st: subjectStats(s) })).filter(x => x.st.total);
  if (!list.length) return say('No chapters are tracked yet. Add them in <a href="#subjects">Subjects</a>.');
  say(`${sub ? '' : 'Remaining preparation by subject:'}<ul class="as-opts">${list.map(({ s, st }) => `<li><b>${esc(s.name)}</b>: ${st.pending} of ${st.total} chapters left (${st.pct}% done)${st.overdue ? `, <span class="err">${st.overdue} overdue</span>` : ''}${st.need !== null ? ` · ${st.need.toFixed(1)}/day needed` : ''}</li>`).join('')}</ul>${sub ? `Next up: ${esc((sub.chapters.filter(c => !c.done).sort((a, b) => (a.target || '9').localeCompare(b.target || '9'))[0] || {}).title || 'nothing')}` : ''}`);
}
function answerTargets() {
  const l = visible(ensureDay(todayStr()));
  if (!l.length) return say('No daily targets today. Try “add task 20 physics problems”, or open <a href="#targets">Targets</a> for suggestions.');
  say(`Today’s targets: <b>${dayPct(l)}%</b> complete.<ul class="as-opts">${l.map(t => `<li>${esc(t.title)} (${t.kind === 'qty' ? `${t.done}/${t.target} ${esc(t.unit)}` : t.done >= t.target ? 'done' : 'not done'})</li>`).join('')}</ul>`);
}
function proposeOrganize(text) {
  const only = findSubject(text);
  const subs = (only ? [only] : S.subjects).filter(s => examOf(s) && daysUntil(examOf(s).date) >= 0 && s.chapters.some(c => !c.done));
  if (!subs.length) return say(only ? `${esc(only.name)} has no unfinished chapters with an upcoming exam.` : 'There are no unfinished chapters with an upcoming exam to organize.');
  const preview = subs.map(s => { const copy = { ...s, chapters: s.chapters.map(c => ({ ...c })) }; autoTargets(copy); const p = copy.chapters.filter(c => !c.done); return { s, first: p[0].target, last: p[p.length - 1].target, n: p.length, od: subjectStats(s).overdue }; });
  say(`This gives every unfinished chapter a new target date, evenly spaced from today to ${S.prefs.revisionDays} revision day(s) before its exam. Overdue chapters get fresh dates. Confirm below.`);
  propose(`Spread remaining chapters evenly before each exam`, preview.map(x => [x.s.name, `${x.n} chapters${x.od ? `, ${x.od} overdue` : ''}`, `targets ${fmtShort(x.first)} → ${fmtShort(x.last)}`]),
    () => { subs.forEach(s => autoTargets(s)); save('Chapter targets rescheduled'); return `New target dates set for ${plural(subs.length, 'subject')}. Your Today plan has been recalculated.`; });
}
function proposeDone(text) {
  const phrase = text.replace(/\b(mark|marked|as|complete|completed|done|finished|i|have|finish|with)\b/gi, ' ');
  const sub = findSubject(phrase);
  const pool = allChapters().filter(x => !x.c.done && (!sub || x.s === sub));
  const hits = matchItems(phrase, pool, x => x.c.title);
  const go = x => { const st = subjectStats(x.s); propose(`Mark chapter complete`, [['Chapter', x.c.title, '✓ complete'], [x.s.name, `${st.pct}%`, `${Math.round((st.done + 1) / st.total * 100)}%`]], () => { setDone(x.s.id, x.c.id, true); return `“${x.c.title}” is complete. ${x.s.name} is now ${subjectStats(x.s).pct}%.`; }); };
  if (hits.length === 1) return go(hits[0]);
  if (hits.length > 1) return clarify('Which chapter did you finish?', hits.slice(0, 6).map(x => ({ label: `${x.c.title} (${x.s.name})`, x })), o => go(o.x));
  if (allChapters().some(x => x.c.done && matchItems(phrase, [x], y => y.c.title).length)) return say('That chapter is already marked complete.');
  say(`I couldn’t find an unfinished chapter matching that. Use the chapter’s name, e.g. “mark ${esc((pool[0] && pool[0].c.title) || 'Solutions')} complete”.`);
}
function proposeTask(text) {
  let t = text.replace(/^\s*(please\s+)?(add|create|make|set)\s+(me\s+)?(a\s+|an\s+)?(new\s+)?(daily\s+|study\s+)?(task|target|goal|todo|to-do)s?\s*(to\s+|for\s+|of\s+|:)?\s*/i, '').trim();
  if (!t || t.length < 3) return say('What should the task be? For example: “add task solve 20 physics problems”.');
  const sub = findSubject(t);
  const m = t.match(/(\d{1,4})\s+(?:([a-z]+)\s+)?(problems?|questions?|pages?|chapters?|exercises?|numericals?|mcqs?|sums?|papers?|topics?)\b/i);
  const isMock = /mock|sample paper|past paper/i.test(t) && !m;
  const kind = m ? 'qty' : 'check', target = m ? clamp(+m[1], 1, 1000) : 1, unit = m ? m[3].toLowerCase().replace(/s?$/, 's') : '';
  if (m && +m[1] < 1) return say('The target quantity must be at least 1.');
  const title = cap(t.replace(/\s+/g, ' ').slice(0, 120));
  const subject = sub ? sub.name : 'General';
  propose('Add a daily target for today', [['Task', '—', title], ['Subject', '—', subject], ['Goal', '—', kind === 'qty' ? `${target} ${unit}` : (isMock ? 'done / not done (mock test)' : 'done / not done')]],
    () => { ensureDay(todayStr()).push(cleanTodo({ id: uid(), title, subject, kind, target, unit, done: 0 })); save('Target added'); return `Added to today’s Daily Targets. Track it in Targets or on Today.`; });
}
function proposeEvent(text) {
  const w = parseWhen(text);
  if (w.bad) return say(`“${esc(w.bad)}” isn’t a valid date or time. Try e.g. “December 12 at 10 AM”.`);
  if (!w.date) return say('Which date is it on? For example: “add chemistry practical on December 12 at 10 AM”.');
  let title = w.rest.replace(/^\s*(please\s+)?(add|schedule|create|put|set)\s+(up\s+)?(an?\s+|my\s+|the\s+)?(new\s+)?(event\s+|important date\s+)?(for\s+|called\s+)?/i, '').replace(/\b(to|in|on|into) (my |the )?calendar\b/i, '').replace(/\b(on|at|for|by)\s*$/i, '').trim();
  if (title.length < 2) return say('What’s the event called?');
  const l = title.toLowerCase();
  const type = /practical|lab/.test(l) ? 'practical' : /admit/.test(l) ? 'admit' : /pre-?board|preboard/.test(l) ? 'preboard' : /result/.test(l) ? 'result' : 'custom';
  title = cap(title.slice(0, 120));
  if (daysUntil(w.date) < 0) return say(`${fmtDate(w.date)} is in the past. Did you mean a different date?`);
  propose('Add an important date', [['Title', '—', title], ['Type', '—', EVENT_TYPES[type]], ['Date', '—', fmtDate(w.date)], ['Time', '—', w.time ? fmtTime(w.time) : 'all day']],
    () => { S.events.push({ id: uid(), type, title, date: w.date, time: w.time || '' }); save('Date added'); return `“${title}” is on your calendar for ${fmtDate(w.date)}${w.time ? ' at ' + fmtTime(w.time) : ''}.`; });
}
function proposeMove(text) {
  const w = parseWhen(text);
  if (w.bad) return say(`“${esc(w.bad)}” isn’t a valid date or time.`);
  if (!w.date && !w.time) return say('To when? For example: “move Solutions to next Monday” or “move pre-boards to January 8”.');
  const phrase = w.rest;
  // 1) events
  const evHits = matchItems(phrase, S.events, e => e.title);
  const moveEvent = e => {
    const nd = w.date || e.date, nt = w.time || e.time || '';
    if (daysUntil(nd) < 0) return say(`${fmtDate(nd)} is in the past.`);
    propose('Reschedule an important date', [['Event', e.title, ''], ['Date', fmtDate(e.date), fmtDate(nd)], ['Time', e.time ? fmtTime(e.time) : 'all day', nt ? fmtTime(nt) : 'all day']],
      () => { const live = S.events.find(x => x.id === e.id); if (!live) throw new Error('that event no longer exists'); live.date = nd; live.time = nt; save('Date updated'); return `“${e.title}” moved to ${fmtDate(nd)}${nt ? ' at ' + fmtTime(nt) : ''}.`; });
  };
  if (evHits.length === 1) return moveEvent(evHits[0]);
  if (evHits.length > 1) return clarify('Which event?', evHits.slice(0, 6).map(e => ({ label: `${e.title} (${fmtShort(e.date)})`, e })), o => moveEvent(o.e));
  // 2) chapters (target dates)
  if (!w.date) return say('Chapters have target dates, not times. Tell me a date, e.g. “move Solutions to Friday”.');
  const sub = findSubject(phrase);
  const pool = allChapters().filter(x => !x.c.done && (!sub || x.s === sub));
  const moveCh = x => {
    const ex = examOf(x.s);
    if (ex && w.date > ex.date) return say(`${fmtDate(w.date)} is after the ${esc(x.s.name)} exam (${fmtDate(ex.date)}). Pick an earlier date.`);
    if (daysUntil(w.date) < 0) return say(`${fmtDate(w.date)} is in the past.`);
    propose('Change a chapter’s target date', [['Chapter', `${x.c.title} (${x.s.name})`, ''], ['Target', x.c.target ? fmtDate(x.c.target) : 'none', fmtDate(w.date)]],
      () => { const c = (S.subjects.find(s => s.id === x.s.id) || { chapters: [] }).chapters.find(c => c.id === x.c.id); if (!c) throw new Error('that chapter no longer exists'); c.target = w.date; save('Target updated'); return `“${c.title}” is now due ${fmtDate(w.date)}. Today’s plan has been recalculated.`; });
  };
  const chHits = matchItems(phrase, pool, x => x.c.title);
  if (chHits.length === 1) return moveCh(chHits[0]);
  if (chHits.length > 1) return clarify('Which chapter?', chHits.slice(0, 6).map(x => ({ label: `${x.c.title} (${x.s.name})`, x })), o => moveCh(o.x));
  if (sub) {
    const opts = sub.chapters.filter(c => !c.done).sort((a, b) => (a.target || '9').localeCompare(b.target || '9')).slice(0, 6).map(c => ({ label: `${c.title}${c.target ? ` (due ${fmtShort(c.target)})` : ''}`, x: { s: sub, c } }));
    if (!opts.length) return say(`${esc(sub.name)} has no unfinished chapters.`);
    return clarify(`Which ${esc(sub.name)} chapter should move to ${fmtDate(w.date)}?`, opts, o => moveCh(o.x));
  }
  say('I couldn’t find an event or unfinished chapter matching that. Use its name as it appears in Calendar or Subjects.');
}
function help() {
  say(`I’m a rule-based helper. I understand these kinds of requests:<ul class="as-opts">
    <li>“What should I study today?” · “Create a study plan for tomorrow.”</li>
    <li>“How many days until my next exam?” · “…until Chemistry?”</li>
    <li>“What’s pending in Physics?” · “Show my daily targets.”</li>
    <li>“Add task solve 20 physics problems”</li>
    <li>“Mark Solutions complete”</li>
    <li>“Move Electrochemistry to next Friday” · “Help me organize my remaining chapters.”</li>
    <li>“Add chemistry practical on December 12 at 10 AM” · “Move pre-boards to January 8 at 9 AM”</li></ul>`);
}

function handleCommand(raw) {
  const text = raw.trim(); if (!text) return;
  AS.log.push({ who: 'you', html: esc(text) });
  const l = text.toLowerCase();
  try {
    if (AS.pending) {
      if (/^(yes|y|confirm|ok|okay|do it|sure)\b/.test(l)) return resolvePending(true);
      if (/^(no|n|cancel|stop|don'?t)\b/.test(l)) return resolvePending(false);
      AS.pending.status = 'cancelled'; AS.pending = null; // a new request replaces the unconfirmed one
    }
    if (AS.clarify && /^\s*\d{1,2}\s*$/.test(l)) {
      const c = AS.clarify, o = c.options[+l - 1]; AS.clarify = null;
      return o ? c.onPick(o) : say('That number isn’t one of the options.');
    }
    AS.clarify = null;
    if (/^\s*(help|\?|what can you do)\s*[?.!]*\s*$/.test(l)) return help();
    if (/tomorrow/.test(l) && /\b(plan|study|do)\b/.test(l) && !/\b(move|reschedule|shift|postpone|push|add|set|change)\b/.test(l)) return answerTomorrow();
    if (/\b(organi[sz]e|spread|distribute|rebalance)\b/.test(l)) return proposeOrganize(text);
    if (/^\s*(please\s+)?(add|create|make|set)\b.*\b(task|target|goal|todo|to-do)s?\b/.test(l) || /^\s*(add|create)\s+\d+\s/.test(l)) return proposeTask(text);
    if (/\b(mark|completed?|finished|done with)\b/.test(l) && !/\b(what|how)\b/.test(l) && !/\btargets?\b/.test(l)) return proposeDone(text);
    if (/^\s*(please\s+)?(add|schedule|create|put)\b/.test(l)) return proposeEvent(text);
    if (/\b(move|reschedule|shift|postpone|push|change|set)\b/.test(l)) return proposeMove(text);
    if (/\b(what should i (study|do)|today'?s plan|plan for today|study today)\b/.test(l)) return answerToday();
    if (/\b(how many days|days (left|until|till|to)|when is|next exam|countdown)\b/.test(l)) return answerDays(text);
    if (/\btargets?\b/.test(l)) return answerTargets();
    if (/\b(pending|remaining|left|behind|progress|prepared|overdue|chapters?)\b/.test(l)) return answerPending(text);
    say('I didn’t understand that. I only follow a fixed set of commands. Type <b>help</b> to see them.');
  } catch (err) { console.error(err); say('<span class="err">Something went wrong handling that request.</span> Nothing was changed.'); }
  finally { render(); }
}

function viewAssistant() {
  const empty = !AS.log.length;
  const row = r => `<tr><td class="muted">${esc(r[0])}</td><td>${esc(r[1])}</td><td>${r[2] ? '→ ' + esc(r[2]) : ''}</td></tr>`;
  const item = m => m.who === 'action'
    ? `<div class="as-card ${m.status}"><p class="eyebrow">${m.status === 'pending' ? 'Proposed change — not applied yet' : m.status === 'done' ? 'Applied' : m.status === 'failed' ? 'Failed' : 'Cancelled'}</p><div class="t">${esc(m.title)}</div>
        <table class="as-table">${m.rows.map(row).join('')}</table>
        ${m.status === 'pending' ? '<div class="actions"><button class="btn primary sm" data-act="as-yes">Confirm</button><button class="btn ghost sm" data-act="as-no">Cancel</button></div>' : ''}</div>`
    : `<div class="as-msg ${m.who}">${m.html}</div>`;
  return `<div class="head"><div><p class="eyebrow">Rule-based commands · not AI</p><h1>Assistant</h1><p class="sub">Ask about your exams and chapters, or ask for changes. Nothing changes until you press Confirm.</p></div></div>
  <div class="as-wrap card">
    <div class="as-log" id="as-log">${empty ? `<div class="as-msg bot">Hi${S.profile ? ' ' + esc(S.profile.name.split(' ')[0]) : ''}. I answer from your EXAMFLOW data and can add targets, move chapter targets, mark chapters complete and manage calendar dates. I follow fixed rules and don’t use AI. Type <b>help</b> for examples.</div>` : AS.log.map(item).join('')}</div>
    <div class="as-suggest">${SUGGEST.map(s => `<button class="pill" data-act="as-suggest" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <form class="as-form" id="as-form"><input type="text" id="as-input" maxlength="300" autocomplete="off" placeholder="${AS.pending ? 'Confirm or cancel the change above, or type a new request' : 'e.g. Add chemistry practical on December 12 at 10 AM'}" value="${esc(AS.draft)}" aria-label="Message"><button class="btn primary" type="submit">Send</button></form>
  </div>`;
}

/* ---------- Router & events ---------- */
const VIEWS = { overview: viewOverview, today: viewToday, targets: viewTargets, exams: viewExams, subjects: viewSubjects, calendar: viewCalendar, assistant: viewAssistant, profile: viewProfile, home: viewHome, signin: viewSignin, onboard: viewOnboard };
const PUBLIC = ['home', 'signin', 'onboard'];
function current() {
  const v = location.hash.slice(1);
  if (PUBLIC.includes(v)) return v;
  if (!S.profile) return 'home'; // not set up yet → public landing page
  return VIEWS[v] ? v : 'overview';
}
function render() {
  const v = current();
  // Roll over to a fresh daily target list (from recurring goals); earlier days stay as history.
  const snap = JSON.stringify(S.todos[todayStr()] || null);
  ensureDay(todayStr());
  if (JSON.stringify(S.todos[todayStr()]) !== snap) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
  try { $('#view').innerHTML = VIEWS[v](); }
  catch (err) { console.error(err); $('#view').innerHTML = `<div class="empty"><h3>Something went wrong showing this page</h3><p>Your data is safe. Try another section or reload.</p></div>`; }
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  document.body.classList.toggle('public', PUBLIC.includes(v));
  if (v === 'assistant') { const lg = $('#as-log'); if (lg) lg.scrollTop = lg.scrollHeight; const inp = $('#as-input'); if (inp && matchMedia('(min-width: 900px)').matches) inp.focus(); }
  const me = $('#me'); if (me) me.innerHTML = S.profile ? `<a href="#profile" class="me">${avatarHTML(S.profile, 30)}<span><b>${esc(S.profile.name)}</b><br><span class="muted">${esc(S.profile.board || '')} · Class ${esc(S.profile.cls || '')}</span></span></a>` : '';
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'preset': loadPreset(false); break;
    case 'sample': loadPreset(true); break;
    case 'add-exam': editExam(); break;
    case 'edit-exam': editExam(id); break;
    case 'del-exam': delExam(id); break;
    case 'add-subject': editSubject(); break;
    case 'edit-subject': editSubject(id); break;
    case 'add-ch': editChapter(id); break;
    case 'edit-ch': editChapter(id, b.dataset.ch); break;
    case 'auto': { const s = S.subjects.find(x => x.id === id); if (s && autoTargets(s)) save('Targets spread evenly before the exam'); break; }
    case 'add-event': editEvent(); break;
    case 'edit-event': editEvent(id); break;
    case 'del-event': if (confirm('Delete this date?')) { S.events = S.events.filter(x => x.id !== id); save('Date deleted'); } break;
    case 'ics': exportICS(); break;
    case 'cal-prev': calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1); render(); break;
    case 'cal-next': calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1); render(); break;
    case 'rem-on': Notification.requestPermission().then(p => { if (p === 'granted') { S.prefs.reminders = true; S.prefs.lastReminder = null; save('Reminders on'); notify(true); } else { render(); toast('Permission not granted — reminders stay off'); } }); break;
    case 'rem-off': S.prefs.reminders = false; save('Reminders off'); break;
    case 'rem-test': notify(true); break;
    case 'as-yes': resolvePending(true); break;
    case 'as-no': resolvePending(false); break;
    case 'as-suggest': AS.draft = ''; handleCommand(b.dataset.q); break;
    case 'onb-next': onbNext(false); break;
    case 'onb-skip': onbNext(true); break;
    case 'onb-back': onbCollect(); onb.step = Math.max(0, onb.step - 1); render(); break;
    case 'onb-edit': startOnb(); location.hash = '#onboard'; break;
    case 'todo-add': editTodo(); break;
    case 'todo-edit': editTodo(id); break;
    case 'todo-inc': case 'todo-dec': { const t = ensureDay(targetsDay).find(x => x.id === id); if (t) setQty(id, t.done + (b.dataset.act === 'todo-inc' ? 1 : -1)); break; }
    case 'todo-full': { const t = ensureDay(targetsDay).find(x => x.id === id); if (t) setQty(id, t.target); break; }
    case 'sugg-add': case 'sugg-all': {
      const sg = suggestTargets(), pick = b.dataset.act === 'sugg-all' ? sg : [sg[+b.dataset.i]].filter(Boolean);
      pick.forEach(s => ensureDay(todayStr()).push(cleanTodo({ ...s, id: uid(), done: 0 })));
      save(`${plural(pick.length, 'target')} added`); break;
    }
    case 't-prev': targetsDay = addDays(targetsDay, -1); render(); break;
    case 't-next': if (targetsDay < todayStr()) { targetsDay = addDays(targetsDay, 1); render(); } break;
    case 't-today': targetsDay = todayStr(); render(); break;
    case 't-go': targetsDay = b.dataset.d; render(); break;
    case 'rec-del': if (confirm('Stop repeating this goal? Past and today’s records stay.')) { S.recurring = S.recurring.filter(r => r.id !== id); ensureDay(todayStr()).forEach(t => { if (t.recurringId === id) t.recurringId = null; }); save('Recurring goal removed'); } break;
    case 'cal-today': { const d = new Date(); calCursor = new Date(d.getFullYear(), d.getMonth(), 1); render(); break; }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.done) { const [s, c] = t.dataset.done.split('|'); setDone(s, c, t.checked); }
  else if (t.dataset.todoCheck) setQty(t.dataset.todoCheck, t.checked ? 1 : 0);
  else if (t.dataset.todoQty) setQty(t.dataset.todoQty, t.value);
  else if (t.id === 'pref-hours') { S.prefs.dailyHours = t.value.trim() === '' || isNaN(+t.value) ? 6 : clamp(Math.round(+t.value), 1, 14); save('Plan updated'); }
  else if (t.id === 'pref-buf') { S.prefs.revisionDays = clamp(Math.round(+t.value || 0), 0, 7); save('Plan updated'); }
});
function resetAll() { if (confirm('Delete ALL exams, subjects, chapters and dates from this browser? This cannot be undone.')) { S = blank(); onb = null; Object.assign(AS, { log: [], pending: null, clarify: null, draft: '' }); save('Everything reset'); } }
document.addEventListener('submit', e => {
  if (e.target.id !== 'as-form') return;
  e.preventDefault();
  const v = $('#as-input').value; AS.draft = ''; handleCommand(v);
});
document.addEventListener('input', e => { if (e.target.id === 'as-input') AS.draft = e.target.value; });
$('#btn-clear-preset').onclick = clearPreset;
$('#btn-reset').onclick = resetAll;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b) { if (b.dataset.act === 'clear-preset') clearPreset(); if (b.dataset.act === 'reset') resetAll(); }
  const em = e.target.closest('[data-onb-emoji]'), co = e.target.closest('[data-onb-color]');
  if ((em || co) && onb) { onbCollect(); if (em) onb.emoji = em.dataset.onbEmoji; if (co) onb.color = co.dataset.onbColor; render(); }
});
document.addEventListener('change', e => {
  const s = e.target.dataset.onbSub; if (s === undefined || !onb) return;
  onb.subjects = e.target.checked ? [...new Set([...onb.subjects, s])] : onb.subjects.filter(x => x !== s);
  e.target.closest('.pill').classList.toggle('on', e.target.checked);
});
window.addEventListener('storage', e => { if (e.key === KEY) { S = load(); render(); } });

render();
notify();
