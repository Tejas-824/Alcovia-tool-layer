const store = require('../data/store');
const v = require('../core/validate');
const { requireStudentAccess } = require('../core/access');
const { notFound } = require('../core/errors');

module.exports = {
  name: 'get_roadmap',
  description:
    "Get one student's roadmap: their goals, and for each goal its milestones with status (done, in_progress or not_started) and due date. " +
    'Use for questions like "what is left on the roadmap?" or "which milestones are done?". ' +
    'Needs a student_id the caller can access (get it from list_students). ' +
    'Returns not_found if the student has no roadmap yet (for example a new student); say so and do not guess one.',
  inputSchema: {
    type: 'object',
    properties: {
      student_id: { type: 'string', description: 'The student id, such as "ST001".' },
    },
    required: ['student_id'],
    additionalProperties: false,
  },

  run(caller, args) {
    const student = requireStudentAccess(caller, v.text(args, 'student_id', { max: 20 }));
    const roadmap = store.getRoadmap(student.student_id);
    if (!roadmap) {
      throw notFound(`${student.student_id} has no roadmap yet.`);
    }
    // Copy it, so nobody can change the stored data by accident
    return structuredClone({
      student_id: roadmap.student_id,
      updated_at: roadmap.updated_at,
      goals: roadmap.goals,
    });
  },
};