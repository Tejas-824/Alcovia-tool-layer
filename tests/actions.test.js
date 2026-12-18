const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const move = (caller, role, sessionId, when) =>
  h.call('reschedule_session', caller, role, { session_id: sessionId, new_datetime: when });

const startOf = async (caller, role, studentId, sessionId) => {
  const r = await h.call('list_sessions', caller, role, { student_id: studentId });
  return r.body.data.sessions.find((s) => s.session_id === sessionId).start;
};

describe('actions', () => {
  before(h.start);
  after(h.stop);
  beforeEach(h.reset);

  describe('reschedule_session: a good move', () => {
    it('moves the session and later calls see the new time', async () => {
      const r = await move('P014', 'parent', 'S005', '2026-12-28T17:30:00+05:30');
      assert.equal(h.code(r), 'ok');
      assert.equal(r.body.data.session.start, '2026-12-28T17:30:00+05:30');
      assert.equal(r.body.data.session.status, 'scheduled');
      assert.equal(r.body.data.session.mentor_name, 'Nikhil Desai');
      assert.equal(await startOf('P014', 'parent', 'ST014', 'S005'), '2026-12-28T17:30:00+05:30');
      assert.equal(await startOf('C02', 'coach', 'ST014', 'S005'), '2026-12-28T17:30:00+05:30');
    });

    it('keeps the list sorted by the new time', async () => {
      await move('P001', 'parent', 'S016', '2026-12-22T10:00:00+05:30'); // now before S001
      const r = await h.call('list_sessions', 'P001', 'parent', { student_id: 'ST001', status: 'upcoming' });
      assert.deepEqual(r.body.data.sessions.map((s) => s.session_id), ['S016', 'S001']);
    });

    it('accepts a UTC time and stores it in IST', async () => {
      const r = await move('P014', 'parent', 'S005', '2026-12-28T12:00:00Z');
      assert.equal(r.body.data.session.start, '2026-12-28T17:30:00+05:30');
    });

    it('accepts a lowercase session id', async () => {
      assert.equal(h.code(await move('P014', 'parent', 's005', '2026-12-28T17:30:00+05:30')), 'ok');
    });

    it('lets a coach move a session of their own student', async () => {
      assert.equal(h.code(await move('C03', 'coach', 'S068', '2027-01-06T18:30:00+05:30')), 'ok');
      assert.equal(h.code(await move('C01', 'coach', 'S044', '2026-12-30T10:00:00+05:30')), 'invalid_request'); // winter break
    });

    it('writes one log line with who, which session, and from/to', async () => {
      await move('P014', 'parent', 'S005', '2026-12-28T17:30:00+05:30');
      const log = h.readLog();
      assert.equal(log.length, 1);
      assert.equal(log[0].tool, 'reschedule_session');
      assert.equal(log[0].caller_id, 'P014');
      assert.equal(log[0].session_id, 'S005');
      assert.equal(log[0].from, '2026-12-29T16:30:00+05:30');
      assert.equal(log[0].to, '2026-12-28T17:30:00+05:30');
    });

    it('refuses the same move a second time and logs it once', async () => {
      await move('P014', 'parent', 'S005', '2026-12-28T17:30:00+05:30');
      const again = await move('P014', 'parent', 'S005', '2026-12-28T17:30:00+05:30');
      assert.equal(h.code(again), 'invalid_request');
      assert.equal(h.readLog().length, 1);
    });
  });

  describe('reschedule_session: who and which session', () => {
    it('refuses a missing session and another family\'s session', async () => {
      assert.equal(h.code(await move('P001', 'parent', 'S999', '2027-01-10T10:00:00+05:30')), 'not_found');
      assert.equal(h.code(await move('P001', 'parent', 'S002', '2027-01-10T10:00:00+05:30')), 'forbidden');
      assert.equal(h.code(await move('C01', 'coach', 'S068', '2027-01-06T18:30:00+05:30')), 'forbidden');
    });

    it('refuses sessions that are not scheduled', async () => {
      assert.equal(h.code(await move('P005', 'parent', 'S009', '2027-01-10T10:00:00+05:30')), 'forbidden'); // cancelled
      assert.equal(h.code(await move('P010', 'parent', 'S008', '2027-01-10T10:00:00+05:30')), 'forbidden'); // completed
    });

    it('refuses a session that is marked scheduled but already passed (S006)', async () => {
      assert.equal(h.code(await move('P002', 'parent', 'S006', '2027-01-10T10:00:00+05:30')), 'forbidden');
    });

    it('refuses a session that starts in less than 12 hours (S007 is 90 minutes away)', async () => {
      assert.equal(h.code(await move('P008', 'parent', 'S007', '2027-01-10T10:00:00+05:30')), 'forbidden');
    });

    it('writes nothing when it refuses', async () => {
      await move('P001', 'parent', 'S002', '2027-01-10T10:00:00+05:30');
      await move('P008', 'parent', 'S007', '2027-01-10T10:00:00+05:30');
      await move('P005', 'parent', 'S009', '2027-01-10T10:00:00+05:30');
      assert.equal(h.readLog().length, 0);
      assert.equal(await startOf('P008', 'parent', 'ST007', 'S007'), '2026-12-21T11:30:00+05:30');
    });
  });

  describe('reschedule_session: the new time', () => {
    const bad = [
      ['inside the winter break', '2026-12-31T10:00:00+05:30', 'invalid_request'],
      ['first day of the break', '2026-12-30T10:00:00+05:30', 'invalid_request'],
      ['last day of the break', '2027-01-03T10:00:00+05:30', 'invalid_request'],
      ['in the past', '2026-12-20T10:00:00+05:30', 'invalid_request'],
      ['less than 12 hours from now', '2026-12-21T15:00:00+05:30', 'invalid_request'],
      ['the same time as now', '2026-12-21T10:00:00+05:30', 'invalid_request'],
      ['an impossible date', '2027-02-30T10:00:00+05:30', 'invalid_request'],
      ['not a date at all', 'next thursday', 'invalid_request'],
      ['no timezone', '2026-12-28T10:00:00', 'needs_clarification'],
      ['a date with no time', '2026-12-28', 'needs_clarification'],
    ];
    for (const [label, value, expected] of bad) {
      it(`refuses a time that is ${label}`, async () => {
        assert.equal(h.code(await move('P001', 'parent', 'S001', value)), expected);
        assert.equal(h.readLog().length, 0);
      });
    }

    it('refuses missing or wrong-type arguments', async () => {
      assert.equal(h.code(await h.call('reschedule_session', 'P001', 'parent', { session_id: 'S001' })), 'invalid_request');
      assert.equal(h.code(await h.call('reschedule_session', 'P001', 'parent', { new_datetime: '2027-01-10T10:00:00+05:30' })), 'invalid_request');
      assert.equal(h.code(await h.call('reschedule_session', 'P001', 'parent', { session_id: 5, new_datetime: 7 })), 'invalid_request');
    });

    it('refuses a time that overlaps another session of the same student', async () => {
      // S004 for ST006 runs 17:00-17:45 on 24 Dec
      assert.equal(h.code(await move('P004', 'parent', 'S003', '2026-12-24T17:30:00+05:30')), 'invalid_request');
    });

    it('refuses a time that overlaps the same mentor\'s other session', async () => {
      // Karan Oberoi already has S002 at 16:00-16:45 on 26 Dec
      assert.equal(h.code(await move('P001', 'parent', 'S001', '2026-12-26T16:30:00+05:30')), 'invalid_request');
    });

    it('allows a time right after another session ends', async () => {
      assert.equal(h.code(await move('P001', 'parent', 'S001', '2026-12-26T16:45:00+05:30')), 'ok');
    });
  });

  describe('reschedule_session: the monthly limit', () => {
    it('allows 3 moves a month and refuses the 4th', async () => {
      const results = [];
      for (const hour of ['10', '11', '12', '13']) {
        results.push(h.code(await move('P001', 'parent', 'S001', `2026-12-23T${hour}:00:00+05:30`)));
      }
      assert.deepEqual(results, ['ok', 'ok', 'ok', 'forbidden']);
      assert.equal(h.readLog().length, 3);
    });

    it('counts per student, across all of that student\'s sessions', async () => {
      for (const hour of ['10', '11', '12']) await move('P001', 'parent', 'S001', `2026-12-23T${hour}:00:00+05:30`);
      assert.equal(h.code(await move('P001', 'parent', 'S016', '2027-01-12T17:30:00+05:30')), 'forbidden');
      // another student is not affected
      assert.equal(h.code(await move('P002', 'parent', 'S020', '2027-01-12T17:00:00+05:30')), 'ok');
    });

    it('does not count refused attempts', async () => {
      await move('P001', 'parent', 'S001', '2026-12-31T10:00:00+05:30'); // winter break
      await move('P001', 'parent', 'S001', '2026-12-28T10:00:00'); // no timezone
      await move('P001', 'parent', 'S001', '2026-12-20T10:00:00+05:30'); // past
      await move('P001', 'parent', 'S001', 'next thursday');
      await move('P001', 'parent', 'S002', '2027-01-10T10:00:00+05:30'); // not their session
      const results = [];
      for (const hour of ['10', '11', '12', '13']) {
        results.push(h.code(await move('P001', 'parent', 'S001', `2026-12-23T${hour}:00:00+05:30`)));
      }
      assert.deepEqual(results, ['ok', 'ok', 'ok', 'forbidden']);
    });
  });

  describe('escalate_to_coach', () => {
    it('creates a task for the student\'s coach and logs it', async () => {
      const r = await h.call('escalate_to_coach', 'P009', 'parent', {
        student_id: 'ST009',
        reason: 'mentor_change',
        summary: 'Parent asked to change the mentor because of football practice.',
      });
      assert.deepEqual(r.body.data.task, {
        task_id: 'T-0001',
        student_id: 'ST009',
        coach_id: 'C02',
        reason: 'mentor_change',
      });
      const log = h.readLog();
      assert.equal(log.length, 1);
      assert.equal(log[0].tool, 'escalate_to_coach');
      assert.equal(log[0].caller_id, 'P009');
      assert.equal(log[0].coach_id, 'C02');
    });

    it('gives each task its own id', async () => {
      const a = await h.call('escalate_to_coach', 'P009', 'parent', { student_id: 'ST009', reason: 'other', summary: 'First note.' });
      const b = await h.call('escalate_to_coach', 'P009', 'parent', { student_id: 'ST009', reason: 'other', summary: 'Second note.' });
      assert.notEqual(a.body.data.task.task_id, b.body.data.task.task_id);
    });

    it('always sends the task to the student\'s own coach, even for a parent with two children', async () => {
      const a = await h.call('escalate_to_coach', 'P004', 'parent', { student_id: 'ST005', reason: 'other', summary: 'A note.' });
      const b = await h.call('escalate_to_coach', 'P004', 'parent', { student_id: 'ST006', reason: 'other', summary: 'A note.' });
      assert.equal(a.body.data.task.coach_id, 'C01');
      assert.equal(b.body.data.task.coach_id, 'C02');
    });

    it('ignores a coach_id the caller tries to pass', async () => {
      const r = await h.call('escalate_to_coach', 'P009', 'parent', {
        student_id: 'ST009',
        reason: 'other',
        summary: 'A note.',
        coach_id: 'C03',
      });
      assert.equal(r.body.data.task.coach_id, 'C02');
    });

    it('works for a paused student', async () => {
      const r = await h.call('escalate_to_coach', 'P013', 'parent', { student_id: 'ST013', reason: 'other', summary: 'We are back from travel.' });
      assert.equal(r.body.data.task.coach_id, 'C03');
    });

    it('refuses bad input and writes nothing', async () => {
      const base = { student_id: 'ST009', reason: 'other', summary: 'A note.' };
      const cases = [
        [{ ...base, student_id: 'ST999' }, 'not_found'],
        [{ ...base, student_id: undefined }, 'invalid_request'],
        [{ ...base, reason: undefined }, 'invalid_request'],
        [{ ...base, summary: '   ' }, 'invalid_request'],
        [{ ...base, summary: 'x'.repeat(1001) }, 'invalid_request'],
        [{ ...base, summary: 42 }, 'invalid_request'],
      ];
      for (const [args, expected] of cases) {
        assert.equal(h.code(await h.call('escalate_to_coach', 'P009', 'parent', args)), expected);
      }
      assert.equal(h.readLog().length, 0);
    });
  });

  describe('log_feedback', () => {
    it('records feedback and logs it', async () => {
      const r = await h.call('log_feedback', 'ST010', 'teen', {
        student_id: 'ST010',
        text: 'The last workshop was too fast. I could not finish the exercise.',
      });
      assert.deepEqual(r.body.data.feedback, { feedback_id: 'FB-0001', student_id: 'ST010' });
      const log = h.readLog();
      assert.equal(log.length, 1);
      assert.equal(log[0].tool, 'log_feedback');
      assert.equal(log[0].text, 'The last workshop was too fast. I could not finish the exercise.');
    });

    it('lets a parent give feedback for their child', async () => {
      assert.equal(h.code(await h.call('log_feedback', 'P010', 'parent', { student_id: 'ST010', text: 'Great mentor.' })), 'ok');
    });

    it('refuses empty, oversized, wrong-type and missing text', async () => {
      for (const text of ['', '   ', 'x'.repeat(2001), 42, undefined]) {
        assert.equal(h.code(await h.call('log_feedback', 'ST010', 'teen', { student_id: 'ST010', text })), 'invalid_request');
      }
      assert.equal(h.readLog().length, 0);
    });

    it('refuses feedback for a student the caller cannot act for', async () => {
      assert.equal(h.code(await h.call('log_feedback', 'ST010', 'teen', { student_id: 'ST011', text: 'hi' })), 'forbidden');
      assert.equal(h.code(await h.call('log_feedback', 'ST010', 'teen', { student_id: 'ST999', text: 'hi' })), 'not_found');
      assert.equal(h.readLog().length, 0);
    });
  });

  describe('reset', () => {
    it('puts sessions, ids and the log back to the start', async () => {
      await move('P014', 'parent', 'S005', '2026-12-28T17:30:00+05:30');
      await h.call('log_feedback', 'ST010', 'teen', { student_id: 'ST010', text: 'hi' });
      await h.reset();
      assert.equal(await startOf('P014', 'parent', 'ST014', 'S005'), '2026-12-29T16:30:00+05:30');
      assert.equal(h.readLog().length, 0);
      const r = await h.call('log_feedback', 'ST010', 'teen', { student_id: 'ST010', text: 'hi again' });
      assert.equal(r.body.data.feedback.feedback_id, 'FB-0001');
    });

    it('gives the monthly reschedules back', async () => {
      for (const hour of ['10', '11', '12']) await move('P001', 'parent', 'S001', `2026-12-23T${hour}:00:00+05:30`);
      assert.equal(h.code(await move('P001', 'parent', 'S001', '2026-12-23T13:00:00+05:30')), 'forbidden');
      await h.reset();
      assert.equal(h.code(await move('P001', 'parent', 'S001', '2026-12-23T13:00:00+05:30')), 'ok');
    });
  });
});