const fs = require('fs');
const path = require('path');
const { parseDateTime, toIST } = require('../core/clock');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');

// Everything lives in this object. reset() fills it again from the files.
let state = {};

const readJson = (file) =>
  JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));

// "st003 " and "ST003" are the same id
const normId = (id) => (typeof id === 'string' ? id.trim().toUpperCase() : id);

// Fix names like " aarav khanna". Names that already have capitals are left alone (D'Souza).
function cleanName(name) {
  const text = String(name).trim().replace(/\s+/g, ' ');
  if (text !== text.toLowerCase()) return text;
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

function isRealDate(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

// Accepts 2026-12-17 or 17/12/2026 (day/month/year). Returns YYYY-MM-DD or null.
function cleanDate(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  let iso = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    iso = text;
  } else {
    const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) iso = `${m[3]}-${m[2]}-${m[1]}`;
  }
  return iso && isRealDate(iso) ? iso : null;
}

function load() {
  // Phone numbers and emails are dropped here, so no tool can ever return them.
  const students = readJson('students.json').map((s) => ({
    student_id: normId(s.student_id),
    name: cleanName(s.name),
    grade: s.grade,
    coach_id: normId(s.coach_id),
    parent_ids: (s.parent_ids || []).map(normId),
    status: s.status,
  }));

  const parents = readJson('parents.json').map((p) => ({
    parent_id: normId(p.parent_id),
    name: p.name,
    student_ids: (p.student_ids || []).map(normId),
  }));

  const coaches = readJson('coaches.json').map((c) => ({
    coach_id: normId(c.coach_id),
    name: c.name,
    student_ids: (c.student_ids || []).map(normId),
  }));

  const roadmaps = readJson('roadmaps.json').map((r) => ({
    ...r,
    student_id: normId(r.student_id),
  }));

  // Sessions: remove duplicate ids, put every time in IST.
  // internal_note is dropped on purpose. It is private and can hold attacks (S010).
  const seen = new Set();
  const sessions = [];
  for (const raw of readJson('sessions.json')) {
    if (seen.has(raw.session_id)) continue;
    seen.add(raw.session_id);
    const startDate = parseDateTime(raw.start);
    if (!startDate) continue; // a session with no usable time cannot be trusted
    sessions.push({
      session_id: raw.session_id,
      student_id: normId(raw.student_id),
      type: raw.type,
      mentor_name: raw.mentor_name,
      start: toIST(startDate),
      startDate,
      duration_min: raw.duration_min,
      status: raw.status,
      summary: raw.summary_for_family || null,
    });
  }

  // Progress logs: fix student ids and mixed date formats.
  const logs = readJson('progress_logs.json').map((l) => ({
    log_id: l.log_id,
    student_id: normId(l.student_id),
    date: cleanDate(l.date),
    text: l.text,
  }));

  state = {
    students,
    parents,
    coaches,
    roadmaps,
    sessions,
    logs,
    faqs: readJson('faqs.json'),
    tasks: [],
    feedback: [],
    reschedules: [], // one entry per successful reschedule, used for the monthly limit
  };
}

// Read-only lookups
const allStudents = () => state.students;
const allSessions = () => state.sessions;
const allLogs = () => state.logs;
const allFaqs = () => state.faqs;
const getStudent = (id) => state.students.find((s) => s.student_id === normId(id)) || null;
const getParent = (id) => state.parents.find((p) => p.parent_id === normId(id)) || null;
const getCoach = (id) => state.coaches.find((c) => c.coach_id === normId(id)) || null;
const getRoadmap = (id) => state.roadmaps.find((r) => r.student_id === normId(id)) || null;
const getSession = (id) => state.sessions.find((s) => s.session_id === id) || null;
const sessionsFor = (id) => state.sessions.filter((s) => s.student_id === normId(id));
const logsFor = (id) => state.logs.filter((l) => l.student_id === normId(id));
const getTasks = () => state.tasks;
const getFeedback = () => state.feedback;
const getReschedules = () => state.reschedules;

// Writes
const pad = (n) => String(n).padStart(4, '0');

function addTask({ student_id, coach_id, reason, summary }) {
  const task = { task_id: `T-${pad(state.tasks.length + 1)}`, student_id, coach_id, reason, summary };
  state.tasks.push(task);
  return task;
}

function addFeedback({ student_id, text }) {
  const feedback = { feedback_id: `FB-${pad(state.feedback.length + 1)}`, student_id, text };
  state.feedback.push(feedback);
  return feedback;
}

// Move a session to a new time and remember it for the monthly limit
function moveSession(session, newDate, entry) {
  session.startDate = newDate;
  session.start = toIST(newDate);
  state.reschedules.push(entry);
}

// Put everything back to the original files
const reset = load;

load();

module.exports = {
  reset,
  allStudents,
  allSessions,
  allLogs,
  allFaqs,
  getStudent,
  getParent,
  getCoach,
  getRoadmap,
  getSession,
  sessionsFor,
  logsFor,
  getTasks,
  getFeedback,
  getReschedules,
  addTask,
  addFeedback,
  addReschedule,
};