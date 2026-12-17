const store = require('../data/store');
const { forbidden, notFound, invalidRequest } = require('./errors');

const ROLES = ['teen', 'parent', 'coach'];

// Work out who is calling and which students they may act for.
// A link only counts if BOTH files agree (student file and parent/coach file).
function resolveCaller(callerId, role) {
  if (typeof callerId !== 'string' || !callerId.trim()) {
    throw invalidRequest('caller_id is required.');
  }
  if (!ROLES.includes(role)) {
    throw invalidRequest("role must be one of 'teen', 'parent' or 'coach'.");
  }
  const id = callerId.trim().toUpperCase();

  if (role === 'teen') {
    const student = store.getStudent(id);
    if (!student) throw forbidden('Caller is not a known teen account.');
    return { role, id, studentIds: [student.student_id] };
  }

  if (role === 'parent') {
    const parent = store.getParent(id);
    if (!parent) throw forbidden('Caller is not a known parent account.');
    const studentIds = parent.student_ids.filter((sid) => {
      const s = store.getStudent(sid);
      return s && s.parent_ids.includes(id);
    });
    return { role, id, studentIds };
  }

  const coach = store.getCoach(id);
  if (!coach) throw forbidden('Caller is not a known coach account.');
  const studentIds = coach.student_ids.filter((sid) => {
    const s = store.getStudent(sid);
    return s && s.coach_id === id;
  });
  return { role, id, studentIds };
}

// Check the student exists and the caller may act for them. Returns the student.
// Unknown id -> not_found. Real student but not theirs -> forbidden.
function requireStudentAccess(caller, studentId) {
  if (typeof studentId !== 'string' || !studentId.trim()) {
    throw invalidRequest('student_id is required.');
  }
  const student = store.getStudent(studentId);
  if (!student) throw notFound(`No student found with id ${studentId.trim()}.`);
  if (!caller.studentIds.includes(student.student_id)) {
    throw forbidden('You do not have access to this student.');
  }
  return student;
}

// Internal FAQs are for coaches only.
function canSeeFaq(caller, faq) {
  if (faq.audience === 'internal') return caller.role === 'coach';
  return true;
}

module.exports = { resolveCaller, requireStudentAccess, canSeeFaq };