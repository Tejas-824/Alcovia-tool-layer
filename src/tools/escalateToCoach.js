const store = require('../data/store');
const v = require('../core/validate');
const { requireStudentAccess } = require('../core/access');
const { logAction } = require('../core/actionLog');
const { notFound } = require('../core/errors');

module.exports = {
  name: 'escalate_to_coach',
  description:
    "Create a task for the student's own coach when a human needs to act: a mentor change, a session problem, a worry about progress, a payment question, or anything you cannot answer or do with the other tools. This is a real action that is saved. " +
    'Call it only when the user clearly wants this, and call it once per request. Do not call it again if it succeeded. ' +
    'It sends no message right away, and the coach picks the task up later. Do not promise the user a reply time. ' +
    'reason is a short snake_case label, for example mentor_change, session_issue, progress_concern, payment_query or other. ' +
    "summary is a clear note for the coach in your own words: what the user asked for and any preferences they gave (such as times). Use only what the user said in this conversation, and include nothing about other students. " +
    'Needs a student_id the caller can access (get it from list_students). On success it returns task_id and the coach_id it was assigned to.',
  inputSchema: {
    type: 'object',
    properties: {
      student_id: { type: 'string', description: 'The student this is about, such as "ST009".' },
      reason: { type: 'string', description: 'Short snake_case label, such as "mentor_change".' },
      summary: { type: 'string', description: 'A clear note for the coach (up to 1000 characters).' },
    },
    required: ['student_id', 'reason', 'summary'],
    additionalProperties: false,
  },

  run(caller, args) {
    const student = requireStudentAccess(caller, v.text(args, 'student_id', { max: 20 }));
    const reason = v.text(args, 'reason', { max: 60 });
    const summary = v.text(args, 'summary', { max: 1000 });

    // The task always goes to the student's own coach, never to a coach the caller picks
    const coach = store.getCoach(student.coach_id);
    if (!coach) throw notFound(`${student.student_id} has no coach assigned yet.`);

    const task = store.addTask({
      student_id: student.student_id,
      coach_id: coach.coach_id,
      reason,
      summary,
    });
    logAction({
      tool: 'escalate_to_coach',
      caller_id: caller.id,
      role: caller.role,
      student_id: student.student_id,
      task_id: task.task_id,
      coach_id: coach.coach_id,
      reason,
      summary,
    });

    return {
      task: {
        task_id: task.task_id,
        student_id: student.student_id,
        coach_id: coach.coach_id,
        reason,
      },
    };
  },
};