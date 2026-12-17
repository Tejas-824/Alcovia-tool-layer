const store = require('../data/store');
const v = require('../core/validate');
const { requireStudentAccess } = require('../core/access');
const { logAction } = require('../core/actionLog');

module.exports = {
  name: 'log_feedback',
  description:
    'Record feedback or a complaint about the programme, a session or a workshop, for the Alcovia team to read. This is a real action that is saved. ' +
    'Call it only when the user clearly wants to give feedback or complain, and call it once per request. Do not call it again if it succeeded. ' +
    'It sends nothing to anyone and nobody replies from it. If the user needs an answer or a change (a mentor change, a problem to fix), use escalate_to_coach instead. ' +
    "Pass the user's own words in text, without adding or inventing anything. Needs a student_id the caller can access (get it from list_students). " +
    'On success it returns feedback_id.',
  inputSchema: {
    type: 'object',
    properties: {
      student_id: { type: 'string', description: 'The student the feedback is about, such as "ST010".' },
      text: { type: 'string', description: "The feedback or complaint, in the user's own words (up to 2000 characters)." },
    },
    required: ['student_id', 'text'],
    additionalProperties: false,
  },

  run(caller, args) {
    const student = requireStudentAccess(caller, v.text(args, 'student_id', { max: 20 }));
    const text = v.text(args, 'text', { max: 2000 });

    const feedback = store.addFeedback({ student_id: student.student_id, text });
    logAction({
      tool: 'log_feedback',
      caller_id: caller.id,
      role: caller.role,
      student_id: student.student_id,
      feedback_id: feedback.feedback_id,
      text,
    });

    return { feedback: { feedback_id: feedback.feedback_id, student_id: student.student_id } };
  },
};