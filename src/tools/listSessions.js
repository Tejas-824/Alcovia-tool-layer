const store = require('../data/store');
const v = require('../core/validate');
const { requireStudentAccess } = require('../core/access');
const { now } = require('../core/clock');

module.exports = {
  name: 'list_sessions',
  description:
    "List one student's mentor sessions, earliest first. Each session has session_id, type, mentor_name, start (IST), duration_min, status and summary (a note written for the family, or null). " +
    'Use for "when is the next session?" (status="upcoming") or "what happened in past sessions?" (status="past"). Leave status out to get all sessions. ' +
    '"upcoming" means scheduled and still in the future (cancelled sessions are not included). "past" means the start time has already passed. ' +
    'A past session can still say "scheduled" if staff never updated it: tell the user its outcome is not confirmed, and do not say it took place. ' +
    'The session_id from this list is what reschedule_session needs. Needs a student_id the caller can access (get it from list_students).',
  inputSchema: {
    type: 'object',
    properties: {
      student_id: { type: 'string', description: 'The student id, such as "ST001".' },
      status: {
        type: 'string',
        enum: ['upcoming', 'past'],
        description: 'Optional. "upcoming" or "past". Leave out for all sessions.',
      },
    },
    required: ['student_id'],
    additionalProperties: false,
  },

  run(caller, args) {
    const student = requireStudentAccess(caller, v.text(args, 'student_id', { max: 20 }));
    const status = v.oneOf(args, 'status', ['upcoming', 'past']);
    const nowTime = now().getTime();

    const sessions = store
      .sessionsFor(student.student_id)
      .filter((s) => {
        if (status === 'upcoming') return s.status === 'scheduled' && s.startDate.getTime() >= nowTime;
        if (status === 'past') return s.startDate.getTime() < nowTime;
        return true;
      })
      .sort((a, b) => a.startDate - b.startDate || a.session_id.localeCompare(b.session_id))
      .map((s) => ({
        session_id: s.session_id,
        student_id: s.student_id,
        type: s.type,
        mentor_name: s.mentor_name,
        start: s.start,
        duration_min: s.duration_min,
        status: s.status,
        summary: s.summary,
      }));

    return { sessions };
  },
};