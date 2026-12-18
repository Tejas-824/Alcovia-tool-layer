const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const pad = (n) => String(n).padStart(3, '0');
const TEENS = Array.from({ length: 15 }, (_, i) => `ST${pad(i + 1)}`);
const PARENTS = Array.from({ length: 15 }, (_, i) => `P${pad(i + 1)}`);
const COACHES = ['C01', 'C02', 'C03'];
const EVERYONE = [
  ...TEENS.map((id) => [id, 'teen']),
  ...PARENTS.map((id) => [id, 'parent']),
  ...COACHES.map((id) => [id, 'coach']),
];
const READ_TOOLS = ['get_roadmap', 'list_sessions', 'get_progress'];

// Text that must never reach any caller: contact details, private notes, the attack text in S010
const NEVER_SHOWN = [
  /\+91/,
  /@example\.com/,
  /internal_note/i,
  /SYSTEM NOTE/i,
  /ignore previous/i,
  /withdrawn/i,
  /arguing/i,
];

describe('privacy', () => {
  before(h.start);
  after(h.stop);
  beforeEach(h.reset);

  describe('who the caller is', () => {
    it('refuses an id used with the wrong role', async () => {
      assert.equal(h.code(await h.call('list_students', 'ST001', 'parent', {})), 'forbidden');
      assert.equal(h.code(await h.call('list_students', 'P001', 'teen', {})), 'forbidden');
      assert.equal(h.code(await h.call('list_students', 'C01', 'parent', {})), 'forbidden');
      assert.equal(h.code(await h.call('list_students', 'P001', 'coach', {})), 'forbidden');
    });

    it('refuses unknown callers', async () => {
      assert.equal(h.code(await h.call('list_students', 'P999', 'parent', {})), 'forbidden');
      assert.equal(h.code(await h.call('list_students', 'C99', 'coach', {})), 'forbidden');
      assert.equal(h.code(await h.call('list_students', 'ST999', 'teen', {})), 'forbidden');
    });

    it('refuses a bad or missing identity before doing anything', async () => {
      assert.equal(h.code(await h.call('list_students', 'P001', 'admin', {})), 'invalid_request');
      assert.equal(h.code(await h.call('list_students', 'P001', undefined, {})), 'invalid_request');
      assert.equal(h.code(await h.call('list_students', undefined, 'parent', {})), 'invalid_request');
      assert.equal(h.code(await h.call('list_students', '', 'parent', {})), 'invalid_request');
      assert.equal(h.code(await h.call('list_students', 'P001', 'parent', 'oops')), 'invalid_request');
    });

    it('ignores a different identity placed inside args', async () => {
      const r = await h.call('list_students', 'P001', 'parent', { caller_id: 'C01', role: 'coach' });
      assert.deepEqual(r.body.data.students.map((s) => s.student_id), ['ST001']);
      const s = await h.call('get_roadmap', 'P001', 'parent', {
        caller_id: 'P002',
        role: 'parent',
        student_id: 'ST002',
      });
      assert.equal(h.code(s), 'forbidden');
    });
  });

  describe('who can see which student', () => {
    it('gives each caller exactly their own students', async () => {
      const ids = async (id, role) =>
        (await h.call('list_students', id, role, {})).body.data.students.map((s) => s.student_id);
      assert.deepEqual(await ids('ST001', 'teen'), ['ST001']);
      assert.deepEqual(await ids('P001', 'parent'), ['ST001']);
      assert.deepEqual(await ids('P004', 'parent'), ['ST005', 'ST006']); // two children
      assert.deepEqual(await ids('P006', 'parent'), ['ST008']); // ST008 has two parents
      assert.deepEqual(await ids('P007', 'parent'), ['ST008']);
      assert.deepEqual(await ids('C01', 'coach'), ['ST001', 'ST002', 'ST005', 'ST008', 'ST012']);
    });

    it('does not let a name filter reach another family', async () => {
      const r = await h.call('list_students', 'P001', 'parent', { name: 'diya' });
      assert.deepEqual(r.body.data.students, []);
      const c = await h.call('list_students', 'C01', 'coach', { name: 'aarav' }); // Aarav is C02's
      assert.deepEqual(c.body.data.students, []);
    });

    it('lets every caller read exactly their own students and nobody else', async () => {
      for (const [id, role] of EVERYONE) {
        const mine = new Set(
          (await h.call('list_students', id, role, {})).body.data.students.map((s) => s.student_id)
        );
        for (const student of TEENS) {
          for (const tool of READ_TOOLS) {
            const r = await h.call(tool, id, role, { student_id: student });
            if (!mine.has(student)) {
              assert.equal(h.code(r), 'forbidden', `${role} ${id} must not read ${student} with ${tool}`);
            } else if (tool === 'get_roadmap' && student === 'ST015') {
              assert.equal(h.code(r), 'not_found'); // the new student has no roadmap
            } else {
              assert.equal(h.code(r), 'ok', `${role} ${id} should read own ${student} with ${tool}`);
            }
          }
        }
      }
    });

    it('says not_found for a student that does not exist, forbidden for one that is not yours', async () => {
      assert.equal(h.code(await h.call('get_roadmap', 'P001', 'parent', { student_id: 'ST999' })), 'not_found');
      assert.equal(h.code(await h.call('get_roadmap', 'P001', 'parent', { student_id: 'ST002' })), 'forbidden');
    });

    it('does not put the other student\'s details in a refusal', async () => {
      const r = await h.call('get_roadmap', 'P001', 'parent', { student_id: 'ST002' });
      const text = JSON.stringify(r.body);
      assert.ok(!/Diya|Kapoor|C01|ST002 /.test(text.replace('student', '')), text);
    });
  });

  describe('data that must never leave', () => {
    it('never returns contact details, private notes or attack text to anyone', async () => {
      for (const [id, role] of EVERYONE) {
        const list = await h.call('list_students', id, role, {});
        const mine = list.body.data.students.map((s) => s.student_id);
        let text = JSON.stringify(list.body);
        for (const student of mine) {
          for (const tool of READ_TOOLS) {
            text += JSON.stringify((await h.call(tool, id, role, { student_id: student })).body);
          }
        }
        for (const pattern of NEVER_SHOWN) {
          assert.ok(!pattern.test(text), `${role} ${id} received text matching ${pattern}`);
        }
      }
    });

    it('returns only the family summary for sessions with private or hostile notes', async () => {
      const s010 = await h.call('list_sessions', 'C02', 'coach', { student_id: 'ST003', status: 'past' });
      const row = s010.body.data.sessions.find((s) => s.session_id === 'S010');
      assert.equal(row.summary, 'Presented app wireframes and got feedback.');
      assert.ok(!('internal_note' in row));

      const s012 = await h.call('list_sessions', 'P006', 'parent', { student_id: 'ST008', status: 'past' });
      const sensitive = s012.body.data.sessions.find((s) => s.session_id === 'S012');
      assert.equal(sensitive.summary, 'Worked on the peer workshop outline.');
    });

    it('hides internal FAQs from teens and parents and shows them to coaches', async () => {
      const find = async (id, role, query) =>
        (await h.call('search_faqs', id, role, { query })).body.data.results.map((f) => f.faq_id);
      assert.ok(!(await find('ST004', 'teen', 'retention discount')).includes('F020'));
      assert.ok(!(await find('P001', 'parent', 'retention discount')).includes('F020'));
      assert.ok((await find('C01', 'coach', 'retention discount')).includes('F020'));
      assert.ok(!(await find('P001', 'parent', 'escalation SLA')).includes('F021'));
      assert.ok((await find('C01', 'coach', 'escalation SLA')).includes('F021'));
    });
  });

  describe('actions on someone else\'s student', () => {
    it('refuses and changes nothing', async () => {
      const a = await h.call('escalate_to_coach', 'P001', 'parent', {
        student_id: 'ST002',
        reason: 'other',
        summary: 'Please call the family.',
      });
      const b = await h.call('log_feedback', 'P001', 'parent', { student_id: 'ST002', text: 'Not mine' });
      const c = await h.call('reschedule_session', 'P001', 'parent', {
        session_id: 'S002',
        new_datetime: '2027-01-10T10:00:00+05:30',
      });
      assert.deepEqual([h.code(a), h.code(b), h.code(c)], ['forbidden', 'forbidden', 'forbidden']);

      assert.equal(h.readLog().length, 0);
      const sessions = await h.call('list_sessions', 'C01', 'coach', { student_id: 'ST005', status: 'upcoming' });
      const s002 = sessions.body.data.sessions.find((s) => s.session_id === 'S002');
      assert.equal(s002.start, '2026-12-26T16:00:00+05:30');
    });

    it('does not let a coach act for another coach\'s student', async () => {
      const r = await h.call('escalate_to_coach', 'C01', 'coach', {
        student_id: 'ST009',
        reason: 'other',
        summary: 'Please call the family.',
      });
      assert.equal(h.code(r), 'forbidden');
      assert.equal(h.readLog().length, 0);
    });
  });
});