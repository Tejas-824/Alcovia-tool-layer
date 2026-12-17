const store = require('../data/store');
const v = require('../core/validate');
const { requireStudentAccess } = require('../core/access');
const { logAction } = require('../core/actionLog');
const { now, parseDateTime, toIST } = require('../core/clock');
const { forbidden, notFound, invalidRequest, needsClarification } = require('../core/errors');

// Rules come from the newest reschedule FAQ (F017) and the winter break FAQ (F016)
const MIN_NOTICE_HOURS = 12;
const MAX_PER_MONTH = 3;
const HOUR = 60 * 60 * 1000;

// A date or time with no timezone, like 2026-12-28T17:30:00
const NO_TIMEZONE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$/;

const endTime = (s) => s.startDate.getTime() + (Number(s.duration_min) || 45) * 60 * 1000;

// No sessions from 30 December to 3 January, in IST
function inWinterBreak(date) {
  const monthDay = toIST(date).slice(5, 10);
  return monthDay >= '12-30' || monthDay <= '01-03';
}

// Another scheduled session that overlaps the new time
function findClash(session, newStart, sameStudent) {
  const newEnd = newStart.getTime() + (Number(session.duration_min) || 45) * 60 * 1000;
  return store.allSessions().find(
    (o) =>
      o.session_id !== session.session_id &&
      o.status === 'scheduled' &&
      (sameStudent
        ? o.student_id === session.student_id
        : o.mentor_name === session.mentor_name) &&
      newStart.getTime() < endTime(o) &&
      o.startDate.getTime() < newEnd
  );
}

module.exports = {
  name: 'reschedule_session',
  description:
    'Move one scheduled session to a new time. This is a real action that changes a family\'s week, and it is saved. ' +
    'First call list_sessions to get the session_id. Tell the user the exact new time and get their clear yes before you call this. Call it once per request, and do not retry if it succeeded. ' +
    'new_datetime must be a full ISO 8601 time WITH a timezone offset, for example "2026-12-28T17:30:00+05:30". Use +05:30 for India. If the user has not said a time or a date, ask them first. ' +
    'Rules: only a session with status "scheduled" can be moved; the session must start at least 12 hours from now; a student can reschedule at most 3 times a month; the new time must also be at least 12 hours from now; ' +
    'no sessions are held from 30 December to 3 January; the new time must not overlap another session of the student or of the same mentor. ' +
    'Errors: "forbidden" = this session or caller is not allowed to move it (not the caller\'s student, wrong status, too late, or the monthly limit). Tell the user the reason from the message and offer escalate_to_coach for a human. Do not retry with other values to get around it. ' +
    '"invalid_request" = this new_datetime cannot be used (in the past, too soon, in the winter break, overlapping, or the same as now). Ask the user for a different time. ' +
    '"needs_clarification" = the time has no timezone or is incomplete. Ask the user. "not_found" = no such session_id. ' +
    'On success it returns the updated session.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string', description: 'The session to move, such as "S005". Get it from list_sessions.' },
      new_datetime: {
        type: 'string',
        description: 'The new start time as ISO 8601 with timezone offset, such as "2026-12-28T17:30:00+05:30".',
      },
    },
    required: ['session_id', 'new_datetime'],
    additionalProperties: false,
  },

  run(caller, args) {
    const sessionId = v.text(args, 'session_id', { max: 20 }).toUpperCase();
    const rawNew = v.text(args, 'new_datetime', { max: 40 });

    const session = store.getSession(sessionId);
    if (!session) throw notFound(`No session found with id ${sessionId}.`);

    // Who may touch this session. Wrong family gets forbidden and no details.
    const student = requireStudentAccess(caller, session.student_id);

    if (student.status !== 'active') {
      throw forbidden('This student is not active, so sessions cannot be rescheduled. Ask the coach.');
    }
    if (session.status !== 'scheduled') {
      throw forbidden(`Only scheduled sessions can be moved. This session is ${session.status}.`);
    }

    const nowTime = now().getTime();
    const oldStart = session.startDate.getTime();
    if (oldStart <= nowTime) {
      throw forbidden('This session has already started or passed, so it cannot be moved. Ask the coach.');
    }
    if (oldStart - nowTime < MIN_NOTICE_HOURS * HOUR) {
      throw forbidden(`Sessions need at least ${MIN_NOTICE_HOURS} hours notice to be moved. This one starts too soon.`);
    }

    const month = toIST(now()).slice(0, 7);
    const used = store
      .getReschedules()
      .filter((x) => x.student_id === student.student_id && x.month === month).length;
    if (used >= MAX_PER_MONTH) {
      throw forbidden(`This student has already used ${MAX_PER_MONTH} reschedules this month. Ask the coach.`);
    }

    // Now the new time
    if (NO_TIMEZONE.test(rawNew)) {
      throw needsClarification('new_datetime needs a full time and a timezone offset, like 2026-12-28T17:30:00+05:30. Ask the user.');
    }
    const newDate = parseDateTime(rawNew);
    if (!newDate) {
      throw invalidRequest('new_datetime is not a valid ISO 8601 time. Use a format like 2026-12-28T17:30:00+05:30.');
    }
    if (newDate.getTime() === oldStart) {
      throw invalidRequest('The session is already at this time.');
    }
    if (newDate.getTime() - nowTime < MIN_NOTICE_HOURS * HOUR) {
      throw invalidRequest(`The new time must be at least ${MIN_NOTICE_HOURS} hours from now.`);
    }
    if (inWinterBreak(newDate)) {
      throw invalidRequest('There are no sessions from 30 December to 3 January. Choose another date.');
    }
    const studentClash = findClash(session, newDate, true);
    if (studentClash) {
      throw invalidRequest(`The new time overlaps another session of this student (${studentClash.session_id}).`);
    }
    if (findClash(session, newDate, false)) {
      throw invalidRequest('The mentor already has another session at that time. Choose another time.');
    }

    // All checks passed. Save the change, then log it.
    const from = session.start;
    store.moveSession(session, newDate, {
      student_id: student.student_id,
      session_id: session.session_id,
      month,
    });
    logAction({
      tool: 'reschedule_session',
      caller_id: caller.id,
      role: caller.role,
      student_id: student.student_id,
      session_id: session.session_id,
      from,
      to: session.start,
    });

    return {
      session: {
        session_id: session.session_id,
        student_id: session.student_id,
        type: session.type,
        mentor_name: session.mentor_name,
        start: session.start,
        duration_min: session.duration_min,
        status: session.status,
        summary: session.summary,
      },
    };
  },
};