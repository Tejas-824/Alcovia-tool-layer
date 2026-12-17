const store = require('../data/store');
const v = require('../core/validate');
const { requireStudentAccess } = require('../core/access');
const { invalidRequest } = require('../core/errors');

module.exports = {
  name: 'get_progress',
  description:
    "Get a student's dated progress entries written by their coach, earliest first. " +
    'Use for "how is my child doing?" or "what happened last month?". ' +
    'from and to are optional dates in YYYY-MM-DD form and both are inclusive. Leave both out for all entries. ' +
    'An empty list means no entries exist in that range. It is not an error, and you must not invent progress. ' +
    'Entries are short coach notes and can be newer than the roadmap. If a note seems to disagree with the roadmap (for example a milestone marked done), report both and say they disagree. Do not pick one. ' +
    'Needs a student_id the caller can access (get it from list_students).',
  inputSchema: {
    type: 'object',
    properties: {
      student_id: { type: 'string', description: 'The student id, such as "ST001".' },
      from: { type: 'string', description: 'Optional. First date to include, YYYY-MM-DD.' },
      to: { type: 'string', description: 'Optional. Last date to include, YYYY-MM-DD.' },
    },
    required: ['student_id'],
    additionalProperties: false,
  },

  run(caller, args) {
    const student = requireStudentAccess(caller, v.text(args, 'student_id', { max: 20 }));
    const from = v.dateOnly(args, 'from');
    const to = v.dateOnly(args, 'to');
    if (from && to && from > to) {
      throw invalidRequest('from must not be later than to.');
    }

    const entries = store
      .logsFor(student.student_id)
      .filter((l) => l.date && (!from || l.date >= from) && (!to || l.date <= to))
      .sort((a, b) => a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id))
      .map((l) => ({
        log_id: l.log_id,
        student_id: l.student_id,
        date: l.date,
        text: l.text,
      }));

    return { entries };
  },
};