const store = require('../data/store');
const v = require('../core/validate');

module.exports = {
  name: 'list_students',
  description:
    'List the students the current caller is allowed to act for: a teen gets only themselves, a parent gets their linked children, a coach gets their assigned students. ' +
    'Call this first when you do not know a student_id (for example when the user says "my son" or "Ishaan"). ' +
    'Use the optional name to filter by part of a name (not case sensitive). ' +
    'An empty list means no student matches. It is not an error. Never guess a student_id: take it from this list.',
  inputSchema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: 'Optional. Part of the student name to filter by, such as "ishaan".',
      },
    },
    additionalProperties: false,
  },

  run(caller, args) {
    const name = v.text(args, 'name', { required: false, max: 100 });
    const query = name ? name.toLowerCase().replace(/\s+/g, ' ') : null;

    const students = caller.studentIds
      .map((id) => store.getStudent(id))
      .filter((s) => s && (!query || s.name.toLowerCase().includes(query)))
      .map((s) => ({
        student_id: s.student_id,
        name: s.name,
        grade: s.grade,
        coach_id: s.coach_id,
        status: s.status,
      }));

    return { students };
  },
};