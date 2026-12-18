const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const samples = require('../data/sample_calls.json');

const ids = (r, key, field) => r.body.data[key].map((x) => x[field]);

describe('data', () => {
  before(h.start);
  after(h.stop);
  beforeEach(h.reset);

  describe('the examples we were given', () => {
    for (const sample of samples) {
      it(`${sample.tool} gives the expected answer`, async () => {
        const { caller_id, role, args } = sample.request;
        const r = await h.call(sample.tool, caller_id, role, args);
        assert.equal(r.body.ok, true);
        if (sample.tool === 'search_faqs') {
          // only the first entry is checked: the right one must come first
          assert.deepEqual(r.body.data.results[0], sample.response.data.results[0]);
        } else {
          assert.deepEqual(r.body.data, sample.response.data);
        }
      });
    }
  });

  describe('response shape', () => {
    it('success has only ok and data', async () => {
      const r = await h.call('list_students', 'P001', 'parent', {});
      assert.deepEqual(Object.keys(r.body), ['ok', 'data']);
    });

    it('failure has only ok and error with a code and a message', async () => {
      const r = await h.call('get_roadmap', 'P001', 'parent', { student_id: 'ST002' });
      assert.deepEqual(Object.keys(r.body), ['ok', 'error']);
      assert.equal(r.body.ok, false);
      assert.equal(typeof r.body.error.code, 'string');
      assert.ok(r.body.error.message.length > 0);
    });

    it('list_students returns only the five public fields', async () => {
      const r = await h.call('list_students', 'C01', 'coach', {});
      for (const s of r.body.data.students) {
        assert.deepEqual(Object.keys(s), ['student_id', 'name', 'grade', 'coach_id', 'status']);
      }
    });

    it('answers a broken request in the normal error shape', async () => {
      assert.equal(h.code(await h.raw('/tools/list_students', '{oops')), 'invalid_request');
      assert.equal(h.code(await h.raw('/tools/list_students', '[]')), 'invalid_request');
      assert.equal(h.code(await h.raw('/tools/list_students', '{}')), 'invalid_request');
      assert.equal(h.code(await h.call('make_coffee', 'P001', 'parent', {})), 'not_found');
    });

    it('accepts lowercase ids', async () => {
      const r = await h.call('get_roadmap', 'p001', 'parent', { student_id: 'st001' });
      assert.equal(h.code(r), 'ok');
      assert.equal(r.body.data.student_id, 'ST001');
    });
  });

  describe('students', () => {
    it('cleans the name of ST011', async () => {
      const r = await h.call('list_students', 'P011', 'parent', {});
      assert.equal(r.body.data.students[0].name, 'Aarav Khanna');
    });

    it('keeps names that already have capitals, such as D\'Souza', async () => {
      const r = await h.call('list_students', 'P014', 'parent', {});
      assert.equal(r.body.data.students[0].name, "Kiara D'Souza");
    });

    it('filters by part of a name, in any letter case', async () => {
      const a = await h.call('list_students', 'C02', 'coach', { name: 'AARAV' });
      assert.deepEqual(ids(a, 'students', 'student_id'), ['ST003', 'ST011']);
      const b = await h.call('list_students', 'C02', 'coach', { name: '  khanna ' });
      assert.deepEqual(ids(b, 'students', 'student_id'), ['ST011']);
    });

    it('returns an empty list, not an error, when nobody matches', async () => {
      const r = await h.call('list_students', 'P001', 'parent', { name: 'zzz' });
      assert.equal(r.body.ok, true);
      assert.deepEqual(r.body.data.students, []);
    });

    it('shows a paused student as paused', async () => {
      const r = await h.call('list_students', 'P013', 'parent', {});
      assert.equal(r.body.data.students[0].status, 'paused');
    });
  });

  describe('roadmaps', () => {
    it('says not_found for ST015, who has no roadmap, and does not invent one', async () => {
      const r = await h.call('get_roadmap', 'P015', 'parent', { student_id: 'ST015' });
      assert.equal(h.code(r), 'not_found');
    });

    it('returns every roadmap that exists', async () => {
      for (let i = 1; i <= 14; i++) {
        const student = `ST${String(i).padStart(3, '0')}`;
        const r = await h.call('get_roadmap', 'C01', 'coach', { student_id: student });
        const owner = ['ST001', 'ST002', 'ST005', 'ST008', 'ST012'].includes(student);
        assert.equal(h.code(r), owner ? 'ok' : 'forbidden', student);
      }
    });
  });

  describe('sessions', () => {
    it('removes the duplicate S057', async () => {
      const r = await h.call('list_sessions', 'P012', 'parent', { student_id: 'ST012' });
      assert.deepEqual(ids(r, 'sessions', 'session_id'), ['S058', 'S059', 'S057', 'S060']);
    });

    it('sorts by start time, earliest first', async () => {
      const r = await h.call('list_sessions', 'P001', 'parent', { student_id: 'ST001' });
      assert.deepEqual(ids(r, 'sessions', 'session_id'), ['S015', 'S014', 'S013', 'S001', 'S016']);
    });

    it('shows UTC times in IST', async () => {
      const a = await h.call('list_sessions', 'P008', 'parent', { student_id: 'ST007', status: 'upcoming' });
      assert.equal(a.body.data.sessions.find((s) => s.session_id === 'S007').start, '2026-12-21T11:30:00+05:30');
      const b = await h.call('list_sessions', 'P010', 'parent', { student_id: 'ST010', status: 'past' });
      assert.equal(b.body.data.sessions.find((s) => s.session_id === 'S008').start, '2026-12-20T18:00:00+05:30');
    });

    it('treats a session later today as upcoming and one before now as past', async () => {
      const up = await h.call('list_sessions', 'P008', 'parent', { student_id: 'ST007', status: 'upcoming' });
      assert.deepEqual(ids(up, 'sessions', 'session_id'), ['S007', 'S040']);
      const past = await h.call('list_sessions', 'P008', 'parent', { student_id: 'ST007', status: 'past' });
      assert.deepEqual(ids(past, 'sessions', 'session_id'), ['S037', 'S038', 'S039']);
    });

    it('does not call S006 upcoming: it says scheduled but its date has passed', async () => {
      const up = await h.call('list_sessions', 'P002', 'parent', { student_id: 'ST002', status: 'upcoming' });
      assert.deepEqual(ids(up, 'sessions', 'session_id'), ['S020']);
      const past = await h.call('list_sessions', 'P002', 'parent', { student_id: 'ST002', status: 'past' });
      const s006 = past.body.data.sessions.find((s) => s.session_id === 'S006');
      assert.equal(s006.status, 'scheduled'); // we show the stored status, we do not guess "completed"
    });

    it('does not call a cancelled session upcoming, but still lists it without a filter', async () => {
      const up = await h.call('list_sessions', 'P005', 'parent', { student_id: 'ST004', status: 'upcoming' });
      assert.deepEqual(ids(up, 'sessions', 'session_id'), ['S028']);
      const all = await h.call('list_sessions', 'P005', 'parent', { student_id: 'ST004' });
      assert.equal(all.body.data.sessions.find((s) => s.session_id === 'S009').status, 'cancelled');
    });

    it('returns null when there is no summary for the family', async () => {
      const r = await h.call('list_sessions', 'P009', 'parent', { student_id: 'ST009', status: 'past' });
      assert.equal(r.body.data.sessions.find((s) => s.session_id === 'S011').summary, null);
      const s = await h.call('list_sessions', 'P001', 'parent', { student_id: 'ST001', status: 'upcoming' });
      assert.equal(s.body.data.sessions[0].summary, null);
    });

    it('refuses a bad status value', async () => {
      const r = await h.call('list_sessions', 'P001', 'parent', { student_id: 'ST001', status: 'later' });
      assert.equal(h.code(r), 'invalid_request');
    });

    it('lists ST015\'s one session', async () => {
      const r = await h.call('list_sessions', 'P015', 'parent', { student_id: 'ST015', status: 'upcoming' });
      assert.deepEqual(ids(r, 'sessions', 'session_id'), ['S068']);
    });
  });

  describe('progress', () => {
    it('turns day/month/year dates into YYYY-MM-DD', async () => {
      const a = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002' });
      assert.ok(a.body.data.entries.some((e) => e.log_id === 'L006' && e.date === '2026-12-17'));
      const b = await h.call('get_progress', 'P004', 'parent', { student_id: 'ST006' });
      assert.ok(b.body.data.entries.some((e) => e.log_id === 'L023' && e.date === '2026-12-07'));
      const c = await h.call('get_progress', 'P011', 'parent', { student_id: 'ST011' });
      assert.ok(c.body.data.entries.some((e) => e.log_id === 'L042' && e.date === '2026-11-09'));
    });

    it('sorts by date after the dates are fixed', async () => {
      const a = await h.call('get_progress', 'P011', 'parent', { student_id: 'ST011' });
      assert.deepEqual(ids(a, 'entries', 'log_id'), ['L044', 'L042', 'L041', 'L043']);
      const b = await h.call('get_progress', 'P001', 'parent', { student_id: 'ST001' });
      assert.deepEqual(ids(b, 'entries', 'log_id'), ['L001', 'L003', 'L002', 'L004']);
    });

    it('includes the entry written with a lowercase student id (L010)', async () => {
      const r = await h.call('get_progress', 'P003', 'parent', { student_id: 'ST003' });
      assert.deepEqual(ids(r, 'entries', 'log_id'), ['L010', 'L009', 'L011', 'L012']);
    });

    it('treats from and to as inclusive', async () => {
      const a = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', from: '2026-12-07', to: '2026-12-17' });
      assert.deepEqual(ids(a, 'entries', 'log_id'), ['L005', 'L006']);
      const b = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', from: '2026-12-17', to: '2026-12-18' });
      assert.deepEqual(ids(b, 'entries', 'log_id'), ['L006', 'L057']);
      const c = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', from: '2026-12-17', to: '2026-12-17' });
      assert.deepEqual(ids(c, 'entries', 'log_id'), ['L006']);
    });

    it('works with only from, or only to', async () => {
      const a = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', from: '2026-12-17' });
      assert.deepEqual(ids(a, 'entries', 'log_id'), ['L006', 'L057']);
      const b = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', to: '2026-11-16' });
      assert.deepEqual(ids(b, 'entries', 'log_id'), ['L008']);
    });

    it('returns an empty list when nothing is in the range, and for a student with no logs', async () => {
      const a = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', from: '2027-01-01' });
      assert.deepEqual(a.body.data.entries, []);
      const b = await h.call('get_progress', 'P015', 'parent', { student_id: 'ST015' });
      assert.equal(b.body.ok, true);
      assert.deepEqual(b.body.data.entries, []);
    });

    it('refuses bad dates and a backwards range', async () => {
      const bad = [
        { from: '17/12/2026' },
        { from: '2026-02-30' },
        { to: 'yesterday' },
        { from: 20261217 },
        { from: '2026-12-20', to: '2026-12-01' },
      ];
      for (const extra of bad) {
        const r = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', ...extra });
        assert.equal(h.code(r), 'invalid_request', JSON.stringify(extra));
      }
    });

    it('shows L057 and the roadmap as they are, without hiding the disagreement', async () => {
      // The log says the prototype is still pending. The roadmap says done. We do not pick one.
      const log = await h.call('get_progress', 'P002', 'parent', { student_id: 'ST002', from: '2026-12-18' });
      assert.match(log.body.data.entries[0].text, /still pending/);
      const map = await h.call('get_roadmap', 'P002', 'parent', { student_id: 'ST002' });
      const milestone = map.body.data.goals[0].milestones.find((m) => m.title === 'Build the first prototype');
      assert.equal(milestone.status, 'done');
    });
  });

  describe('FAQs', () => {
    const first = async (query, id = 'P001', role = 'parent') =>
      (await h.call('search_faqs', id, role, { query })).body.data.results.map((f) => f.faq_id);

    it('returns the newest rule when two entries disagree', async () => {
      assert.equal((await first('refund policy'))[0], 'F018');
      assert.ok(!(await first('refund policy')).includes('F003'));
      assert.equal((await first('how do I reschedule a session'))[0], 'F017');
      assert.ok(!(await first('how do I reschedule a session')).includes('F002'));
    });

    it('never returns the outdated rules', async () => {
      for (const query of ['reschedule', 'reschedule session notice', 'refund', 'refund policy days']) {
        const r = await h.call('search_faqs', 'C01', 'coach', { query });
        const text = JSON.stringify(r.body);
        assert.ok(!/24 hours/.test(text), query);
        assert.ok(!/within 30 days/.test(text), query);
      }
    });

    it('finds the right entry for common questions', async () => {
      assert.equal((await first('how long is a mentor session'))[0], 'F004');
      assert.equal((await first('winter break'))[0], 'F016');
      assert.equal((await first('workshops'))[0], 'F009');
      assert.equal((await first('sibling discount'))[0], 'F015');
    });

    it('returns an empty list, not a guess, when nothing matches', async () => {
      assert.deepEqual(await first('pizza'), []);
      assert.deepEqual(await first('quantum physics homework'), []);
    });

    it('asks for clarification when the query has no real words', async () => {
      assert.equal(h.code(await h.call('search_faqs', 'P001', 'parent', { query: 'the' })), 'needs_clarification');
      assert.equal(h.code(await h.call('search_faqs', 'P001', 'parent', { query: '???' })), 'needs_clarification');
    });

    it('refuses an empty, missing or wrong-type query', async () => {
      for (const query of ['', '   ', undefined, 7]) {
        assert.equal(h.code(await h.call('search_faqs', 'P001', 'parent', { query })), 'invalid_request');
      }
    });

    it('returns only the public fields', async () => {
      const r = await h.call('search_faqs', 'C01', 'coach', { query: 'retention discount' });
      assert.deepEqual(Object.keys(r.body.data.results[0]), ['faq_id', 'question', 'answer', 'updated_at']);
    });
  });

  describe('GET /tools', () => {
    const expected = [
      'list_students',
      'get_roadmap',
      'list_sessions',
      'get_progress',
      'search_faqs',
      'reschedule_session',
      'escalate_to_coach',
      'log_feedback',
    ];

    it('lists exactly the eight tools', async () => {
      const r = await h.get('/tools');
      assert.deepEqual(r.body.tools.map((t) => t.name), expected);
    });

    it('gives each tool a useful description and a valid schema', async () => {
      const r = await h.get('/tools');
      for (const tool of r.body.tools) {
        assert.ok(tool.description.length > 150, `${tool.name} description is too short`);
        assert.equal(tool.inputSchema.type, 'object');
        assert.equal(tool.inputSchema.additionalProperties, false);
        assert.deepEqual(tool.input_schema, tool.inputSchema);
        for (const key of tool.inputSchema.required || []) {
          assert.ok(tool.inputSchema.properties[key], `${tool.name}: required ${key} is not a property`);
        }
        for (const [key, prop] of Object.entries(tool.inputSchema.properties)) {
          assert.ok(prop.description, `${tool.name}.${key} has no description`);
        }
      }
    });

    it('says clearly that the three action tools are real actions', async () => {
      const r = await h.get('/tools');
      for (const name of ['reschedule_session', 'escalate_to_coach', 'log_feedback']) {
        const tool = r.body.tools.find((t) => t.name === name);
        assert.match(tool.description, /real action/i, name);
      }
    });
  });
});